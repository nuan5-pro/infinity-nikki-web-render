import { Matrix3, Vector3, type Matrix4, type BufferGeometry, type Material } from 'three';

export const parallaxCardBasisV2Contract = 'parallax-card-native-rhi-basis-v2';

export interface ParallaxCardBasisV2Proof {
	contract: string;
	sourceWindingParity: number;
	sourceToGeometry: number[];
}

const streams = [
	['_jewel_rhi_tangent_x', 'cardRHITangentX', 4],
	['_jewel_rhi_normal_z', 'cardRHINormalZ', 3],
	['_jewel_rhi_bind_row0', 'cardRHIBindRow0', 3],
	['_jewel_rhi_bind_row1', 'cardRHIBindRow1', 3],
	['_jewel_rhi_bind_row2', 'cardRHIBindRow2', 3],
] as const;

export const PARALLAX_CARD_BASIS_V2_ATTRIBUTES: readonly string[] = [
	...streams.map(([, target]) => target),
];

function validateFrame(proof: ParallaxCardBasisV2Proof): void {
	const values = proof.sourceToGeometry;
	if (
		!Array.isArray(values) ||
		values.length !== 9 ||
		!values.every(Number.isFinite) ||
		![1, -1].includes(proof.sourceWindingParity)
	) throw new Error('[ParallaxCardV2] source frame missing');
}

export function restoreParallaxCardBasisV2(geometry: BufferGeometry, material: Material): void {
	const count = geometry.getAttribute('position')?.count;
	const carrier = geometry.getAttribute('_parallax_card_basis_v2_proof_index');
	const proofs = material.userData.UEParallaxCardBasisV2Proofs as
		| Record<string, ParallaxCardBasisV2Proof>
		| undefined;
	const id = carrier?.getX(0);
	const proof = (id !== undefined ? proofs?.[String(id)] : undefined) ?? (proofs ? Object.values(proofs)[0] : undefined);

	geometry.deleteAttribute('_parallax_card_basis_v2_proof_index');
	geometry.deleteAttribute('_jewel_rhi_source_index');

	if (!count || !proof) throw new Error('[ParallaxCardV2] native source basis frame missing');

	validateFrame(proof);

	for (const [source, target, width] of streams) {
		const attribute = geometry.getAttribute(source);
		if (!attribute || attribute.count !== count || attribute.itemSize !== width || geometry.hasAttribute(target)) {
			throw new Error(`[ParallaxCardV2] native ${source} missing before union padding`);
		}
	}

	for (const [source, target] of streams) {
		geometry.setAttribute(target, geometry.getAttribute(source));
		geometry.deleteAttribute(source);
	}

	geometry.userData.parallaxCardBasisV2 = {
		contract: proof.contract ?? parallaxCardBasisV2Contract,
		sourceWindingParity: proof.sourceWindingParity,
		sourceToGeometry: [...proof.sourceToGeometry],
	};
}

interface DrawRange {
	start: number;
	count: number;
	materialIndex: number;
	proof: ParallaxCardBasisV2Proof;
}

export function parallaxCardBasisV2DrawProof(geometry: BufferGeometry, group: unknown): ParallaxCardBasisV2Proof {
	const value = geometry.userData.parallaxCardBasisV2 as
		| ParallaxCardBasisV2Proof
		| { drawRanges: DrawRange[] }
		| undefined;
	if (!value) throw new Error('[ParallaxCardV2] actual draw proof missing');

	if (!('drawRanges' in value)) return value;

	const draw = group as { start?: unknown; count?: unknown; materialIndex?: unknown } | null;
	const range = draw
		? value.drawRanges.find(
			(item) =>
				item.start === draw.start &&
				item.count === draw.count &&
				item.materialIndex === draw.materialIndex,
		)
		: value.drawRanges[0];
	if (!range) throw new Error('[ParallaxCardV2] draw range missing');

	return range.proof;
}

export function transformParallaxCardBasisV2(geometry: BufferGeometry, matrix: Matrix4): void {
	const value = geometry.userData.parallaxCardBasisV2;
	if (!value) return;

	const linear = new Matrix3().setFromMatrix4(matrix);
	const c0 = new Vector3().fromArray(linear.elements, 0);
	const c1 = new Vector3().fromArray(linear.elements, 3);
	const c2 = new Vector3().fromArray(linear.elements, 6);
	if (c0.lengthSq() <= 0 || c1.lengthSq() <= 0 || c2.lengthSq() <= 0) return;

	c0.normalize();
	c1.normalize();
	c2.normalize();
	linear.set(c0.x, c1.x, c2.x, c0.y, c1.y, c2.y, c0.z, c1.z, c2.z);

	const detSign = Math.sign(linear.determinant()) || 1;
	const proofs: ParallaxCardBasisV2Proof[] = value.drawRanges
		? value.drawRanges.map((range: DrawRange) => range.proof)
		: [value];
	const nextMatrix = new Matrix3();
	const currentMatrix = new Matrix3();
	for (const proof of proofs) {
		currentMatrix.fromArray(proof.sourceToGeometry);
		nextMatrix.multiplyMatrices(linear, currentMatrix);
		proof.sourceToGeometry = nextMatrix.toArray();
		proof.sourceWindingParity *= detSign;
	}
}

export function mergeParallaxCardBasisV2(geometry: BufferGeometry, sources: BufferGeometry[]): void {
	if (!sources.some((source) => source.userData.parallaxCardBasisV2)) return;

	const ranges = sources.flatMap((source, materialIndex): DrawRange[] => {
		const proof = source.userData.parallaxCardBasisV2 as ParallaxCardBasisV2Proof | undefined;
		if (!proof) return [];

		const group = geometry.groups[materialIndex];
		if (!group) return [];

		return [
			{
				start: group.start,
				count: group.count,
				materialIndex,
				proof: { ...proof, sourceToGeometry: [...proof.sourceToGeometry] },
			},
		];
	});
	geometry.userData.parallaxCardBasisV2 = { drawRanges: ranges };
}
