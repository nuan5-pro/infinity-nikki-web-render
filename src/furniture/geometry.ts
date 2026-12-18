import {
	Box3,
	DoubleSide,
	Float32BufferAttribute,
	FrontSide,
	Matrix4,
	MeshStandardMaterial,
	Quaternion,
	TangentSpaceNormalMap,
	Vector3,
	type BufferGeometry,
	type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
	FurnitureModelConfig,
	FurnitureAssetSelection,
	FurnitureMeshConfig,
} from './types.js';
import type { MeshAssetData } from './assets.js';
import {
	createPlainMaterialBuilder,
	cloneSourceMaterialForItem,
	mergeMaterialRegistry,
	type MaterialRegistry,
} from '../materials/factory.js';
import { readFurnitureSurface, SURFACE_EMISSION_ATTRIBUTE } from '../materials/surface/surfaceShader.js';
import { homeWallBasis } from '../materials/surface/homeSurfaceFeatures.js';
import { readFurnitureSurfaceExtra, surfaceExtraUVChannels } from '../materials/surface/surfaceExtraShader.js';
import {
	readFurnitureFoliage,
	FOLIAGE_ALPHA_ATTRIBUTE,
	FOLIAGE_RED_ATTRIBUTE,
	FOLIAGE_GRADIENT_ATTRIBUTE,
	FOLIAGE_SPECULAR_UV_ATTRIBUTE,
} from '../materials/foliage/foliageShader.js';
import { EFFECT_UV1_ATTRIBUTE, readFurnitureEffect } from '../materials/effects/effectShader.js';
import {
	BOTTLE_POSITION_ATTRIBUTE,
	readFurnitureGlass,
	setBottleLiquidCoordinates,
} from '../materials/glass/glassShader.js';
import { FOAM_MASK_ATTRIBUTE, readFurnitureFoam } from '../materials/effects/foamShader.js';
import { readFurnitureCloth } from '../materials/cloth/clothShader.js';
import { readFurnitureClothStaticCore } from '../materials/cloth/clothStaticCoreShader.js';
import { readFurnitureLongFeather, validateLongFeatherGeometry } from '../materials/cloth/longFeatherShader.js';
import { readFurnitureMirror, validateMirrorGeometry } from '../materials/glass/mirrorShader.js';
import { readFurnitureLayered } from '../materials/layered/layeredShader.js';
import {
	ROCK_PROJECTION_RAW_ATTRIBUTES,
	mergeRockProjectionSections,
	transformRockProjectionRawBasis,
} from '../materials/layered/rockProjectionRawBasis.js';
import { readFurnitureJewel } from '../materials/jewel/jewelShader.js';
import { GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE, readFurnitureGameplayGlass } from '../materials/glass/gameplayGlassShader.js';
import { CLOTH_CRYSTAL_LOCAL, setClothCrystalLocal } from '../materials/glass/clothCrystalGeometry.js';
import { readFurnitureGameplayEye } from '../materials/surface/gameplayEyeShader.js';
import { readFurnitureMiscSurface } from '../materials/surface/miscSurfaceShader.js';
import {
	JEWEL_HEIGHT_ATTRIBUTE,
	restoreJewelFPP23OpalHeight,
	restoreJewelGeometryProof,
} from '../materials/jewel/jewelGeometry.js';
import { readFurnitureTranslucentCrystal } from '../materials/glass/translucentCrystalShader.js';
import {
	mergeTranslucentCrystalGeometryProofs,
	restoreTranslucentCrystalGeometryProof,
} from '../materials/glass/translucentCrystalGeometry.js';
import { readFurnitureParallaxCard } from '../materials/effects/parallaxCardShader.js';
import {
	PARALLAX_CARD_BASIS_V2_ATTRIBUTES,
	restoreParallaxCardBasisV2,
	mergeParallaxCardBasisV2,
	transformParallaxCardBasisV2,
} from '../materials/effects/parallaxCardBasisV2.js';
import {
	CURRENT_PARALLAX_CARD_ATTRIBUTES,
	restoreCurrentParallaxCardGeometry,
	transformCurrentParallaxCardGeometry,
} from '../materials/effects/parallaxCardCurrentGeometry.js';
import { readFurnitureCharacterJewel } from '../materials/jewel/characterJewelShader.js';
import {
	CHARACTER_JEWEL_ATTRIBUTES,
	restoreCharacterJewelGeometry,
	transformCharacterJewelGeometry,
} from '../materials/jewel/characterJewelGeometry.js';
import { readFurnitureIntStaticMeshCurrent } from '../materials/surface/intStaticMeshCurrentShader.js';
import {
	INT_STATIC_MESH_CURRENT_ATTRIBUTES,
	restoreIntStaticMeshCurrentGeometry,
	transformIntStaticMeshCurrentGeometry,
} from '../materials/surface/intStaticMeshCurrentGeometry.js';
import { readFurnitureSceneJewelCurrent } from '../materials/jewel/jewelCurrentShader.js';
import {
	SCENE_JEWEL_CURRENT_ATTRIBUTES,
	restoreSceneJewelCurrentGeometry,
	transformSceneJewelCurrentGeometry,
} from '../materials/jewel/jewelCurrentGeometry.js';
import { readFurnitureSphereBillboardCurrent } from '../materials/effects/sphereBillboardCurrentShader.js';
import {
	SPHERE_BILLBOARD_CURRENT_ATTRIBUTES,
	restoreSphereBillboardCurrentGeometry,
	transformSphereBillboardCurrentGeometry,
} from '../materials/effects/sphereBillboardCurrentGeometry.js';
import { readFurnitureABSFXCurrent } from '../materials/effects/absFxCurrentShader.js';
import { readFurnitureAnimalSimpleTrans } from '../materials/effects/animalSimpleTransShader.js';
import { readFurnitureNNClothUA2Preview } from '../materials/nncloth/nnclothUA2PreviewShader.js';
import { readFurnitureWaterSmallProp } from '../materials/water/waterSmallPropShader.js';
import { readFurnitureWaterGlintDetail } from '../materials/water/waterGlintDetailShader.js';
import { readFurnitureInkPreview } from '../materials/effects/inkPreviewShader.js';
import { readFurnitureLiquidVolumeStatic } from '../materials/glass/liquidVolumeStaticShader.js';
import {
	readFurnitureIceStatic,
	setStaticGlassCoordinates,
	transformStaticGlassCoordinates,
	STATIC_GLASS_PIVOT_ATTRIBUTE,
	STATIC_GLASS_VERTEX_R_ATTRIBUTE,
} from '../materials/glass/iceShader.js';
import { readFurnitureStainedGlassStatic } from '../materials/glass/stainedGlassShader.js';
import { readFurnitureCrystalPreview } from '../materials/glass/crystalPreviewShader.js';
import { readFurnitureDiamondBillboardCurrent } from '../materials/effects/diamondBillboardCurrentShader.js';
import {
	DIAMOND_BILLBOARD_CURRENT_ATTRIBUTES,
	restoreDiamondBillboardCurrentGeometry,
	transformDiamondBillboardCurrentGeometry,
} from '../materials/effects/diamondBillboardCurrentGeometry.js';
import { readFurnitureAnimalMaskedCurrent } from '../materials/effects/animalMaskedCurrentShader.js';
import {
	ANIMAL_MASKED_CURRENT_ATTRIBUTES,
	restoreAnimalMaskedCurrentGeometry,
	transformAnimalMaskedCurrentGeometry,
} from '../materials/effects/animalMaskedCurrentGeometry.js';
import { readFurnitureLEDSignPreview } from '../materials/effects/ledSignPreviewShader.js';
import {
	ABS_FX_CURRENT_ATTRIBUTES,
	restoreABSFXCurrentGeometry,
	transformABSFXCurrentGeometry,
} from '../materials/effects/absFxCurrentGeometry.js';
import { readFurnitureParallaxStar } from '../materials/effects/parallaxStarShader.js';
import { readFurnitureWater } from '../materials/water/waterShader.js';
import { assertWaterSLWGeometry } from '../materials/water/waterSLW.js';
import { readFurnitureScene } from '../materials/sceneShader.js';
import { readWaterFX } from '../materials/water/waterFx.js';
import {
	restoreWaterFxGeometry,
	padWaterFxMergeAttributes,
	mergeWaterFxDomains,
} from '../materials/water/waterFxGeometry.js';
import { type WaterFxMaterialOptions } from '../materials/water/waterFxMaterial.js';
import { prepareGeometryBuffers, type GeometryProcessing } from './geometryProcessor.js';

const LAYER_COLOR_ATTRIBUTE = 'ueLayerColor';
const FOLIAGE_CYCLE_ATTRIBUTE = 'foliageCycleU';

export interface GeometryData {
	geometry: BufferGeometry;
	plainMaterials: Material[];
	meshBaseNames: (string | null)[];
	slotMeshIndices: number[];
	mergedMaterial: Material | Material[];
	materialRegistry: MaterialRegistry;
	boundingBox: Box3;
	meshMaterialCounts: number[];
}

const MERGED_GEOMETRY_FLAGS = [
	'currentParallaxCard',
	'characterJewelNativeFrame',
	'intStaticMeshCurrentNativeFrame',
	'sceneJewelCurrentNativeFrame',
	'sphereBillboardCurrentNativeFrame',
	'diamondBillboardCurrentNativeFrame',
	'animalMaskedCurrentNativeFrame',
	'absFxCurrentNativeFrame',
] as const;

function copyMergedGeometryFlags(target: BufferGeometry, sources: BufferGeometry[]): void {
	for (const flag of MERGED_GEOMETRY_FLAGS) {
		if (sources.some((section) => section.userData[flag])) target.userData[flag] = true;
	}

	const projectionProofs = sources.flatMap((section) =>
		section.userData.ueLayerWorldFrameProof?.sourceProofs ??
		(section.userData.ueLayerWorldFrameProof ? [section.userData.ueLayerWorldFrameProof] : []),
	);
	if (projectionProofs.length > 0) {
		target.userData.ueLayerWorldFrameProof = {
			...projectionProofs[0],
			sourceProofs: projectionProofs,
		};
	}

	const nullWhiteProofs = sources.flatMap((section) => section.userData.ueLayerNullWhiteProofs ?? []);
	if (nullWhiteProofs.length > 0) target.userData.ueLayerNullWhiteProofs = nullWhiteProofs;
}

function needsIsolatedDrawGroup(geom: BufferGeometry, material: Material): boolean {
	return Boolean(
		geom.userData.ueProjectionRawBasisProof ||
		geom.userData.ueJewelPrimitiveProof ||
		geom.userData.ueTranslucentCrystalProof ||
		geom.userData.parallaxCardBasisV2 ||
		geom.userData.waterFxGeometry ||
		geom.userData.waterObjectCenter ||
		material.userData.waterFx,
	);
}

/** Preserve shared attributes and pad material-specific streams with neutral values. */
function normalizeGeometryAttributes(geometries: BufferGeometry[]): void {
	if (geometries.length <= 1) return;

	const attributeSets = geometries.map((geom) => new Set(Object.keys(geom.attributes)));
	const commonAttributes = new Set(attributeSets[0]);

	for (let index = 1; index < attributeSets.length; index++) {
		const currentSet = attributeSets[index]!;
		for (const attr of commonAttributes) {
			if (!currentSet.has(attr)) commonAttributes.delete(attr);
		}
	}

	const unionAttributes = new Set<string>();

	for (const attrSet of attributeSets) {
		for (const attr of attrSet) {
			if (
				ANIMAL_MASKED_CURRENT_ATTRIBUTES.includes(attr) ||
				DIAMOND_BILLBOARD_CURRENT_ATTRIBUTES.includes(attr) ||
				ROCK_PROJECTION_RAW_ATTRIBUTES.includes(attr) ||
				PARALLAX_CARD_BASIS_V2_ATTRIBUTES.includes(attr) ||
				CURRENT_PARALLAX_CARD_ATTRIBUTES.some((name) => name === attr) ||
				CHARACTER_JEWEL_ATTRIBUTES.includes(attr) ||
				INT_STATIC_MESH_CURRENT_ATTRIBUTES.includes(attr) ||
				SCENE_JEWEL_CURRENT_ATTRIBUTES.includes(attr) ||
				SPHERE_BILLBOARD_CURRENT_ATTRIBUTES.includes(attr) ||
				ABS_FX_CURRENT_ATTRIBUTES.includes(attr) ||
				attr === 'color' ||
				attr.startsWith('color_') ||
				['uv1', 'uv2', 'uv3'].includes(attr) ||
				[
					LAYER_COLOR_ATTRIBUTE,
					GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE,
					CLOTH_CRYSTAL_LOCAL,
					'animalNativeLocal',
					STATIC_GLASS_PIVOT_ATTRIBUTE,
					STATIC_GLASS_VERTEX_R_ATTRIBUTE,
					'ueLongFeatherColor',
					FOLIAGE_RED_ATTRIBUTE,
					FOLIAGE_GRADIENT_ATTRIBUTE,
					FOLIAGE_SPECULAR_UV_ATTRIBUTE,
					FOLIAGE_CYCLE_ATTRIBUTE,
					JEWEL_HEIGHT_ATTRIBUTE,
				].includes(attr) ||
				attr === EFFECT_UV1_ATTRIBUTE ||
				attr === BOTTLE_POSITION_ATTRIBUTE ||
				attr === SURFACE_EMISSION_ATTRIBUTE ||
				attr === FOLIAGE_ALPHA_ATTRIBUTE ||
				attr === FOAM_MASK_ATTRIBUTE
			) {
				unionAttributes.add(attr);
			}
		}
	}

	for (const geom of geometries) {
		const attrs = Object.keys(geom.attributes);

		for (const attr of attrs) {
			if (!commonAttributes.has(attr) && !unionAttributes.has(attr)) {
				geom.deleteAttribute(attr);
			}
		}

		for (const unionAttr of unionAttributes) {
			if (geom.attributes[unionAttr]) continue;

			const vertexCount = geom.attributes.position?.count;
			if (!vertexCount) continue;

			let referenceAttr = null;
			for (const refGeom of geometries) {
				if (refGeom.attributes[unionAttr]) {
					referenceAttr = refGeom.attributes[unionAttr];
					break;
				}
			}

			if (!referenceAttr) continue;

			const itemSize = referenceAttr.itemSize;
			const normalized = referenceAttr.normalized;
			const ArrayType = referenceAttr.array.constructor as any;
			const dataArray = new ArrayType(vertexCount * itemSize);

			const isColorAttr =
				unionAttr === 'color' ||
				unionAttr.startsWith('color_') ||
				unionAttr === FOLIAGE_ALPHA_ATTRIBUTE ||
				unionAttr === STATIC_GLASS_VERTEX_R_ATTRIBUTE ||
				unionAttr === FOAM_MASK_ATTRIBUTE;
			const fillValue = isColorAttr ? (ArrayType === Float32Array ? 1.0 : 255) : 0;
			for (let index = 0; index < dataArray.length; index++) {
				dataArray[index] = fillValue;
			}

			const BufferAttrType = referenceAttr.constructor as any;
			geom.setAttribute(unionAttr, new BufferAttrType(dataArray, itemSize, normalized));
		}
	}
}

/** Restore front-face winding after mirror baking. */
function reverseGeometryWinding(geometry: BufferGeometry): void {
	const index = geometry.getIndex();

	if (index) {
		const array = index.array;
		for (let cursor = 0; cursor < array.length; cursor += 3) {
			const second = array[cursor + 1];
			array[cursor + 1] = array[cursor + 2]!;
			array[cursor + 2] = second!;
		}

		index.needsUpdate = true;
		return;
	}

	for (const attribute of Object.values(geometry.attributes)) {
		for (let vertexIndex = 0; vertexIndex < attribute.count; vertexIndex += 3) {
			for (let componentIndex = 0; componentIndex < attribute.itemSize; componentIndex++) {
				const second = attribute.getComponent(vertexIndex + 1, componentIndex);
				const third = attribute.getComponent(vertexIndex + 2, componentIndex);
				attribute.setComponent(vertexIndex + 1, componentIndex, third);
				attribute.setComponent(vertexIndex + 2, componentIndex, second);
			}
		}

		attribute.needsUpdate = true;
	}
}

/** Bake transforms without changing the authored normal-map basis. */
export function applyGeometryTransform(geometry: BufferGeometry, matrix: Matrix4): void {
	transformGeometryFrame(geometry, matrix);
	geometry.applyMatrix4(matrix);
	if (matrix.determinant() < 0) reflectGeometry(geometry);
}

function transformGeometryFrame(geometry: BufferGeometry, matrix: Matrix4): void {
	transformStaticGlassCoordinates(geometry, matrix);
	transformParallaxCardBasisV2(geometry, matrix);
	transformCurrentParallaxCardGeometry(geometry, matrix);
	transformCharacterJewelGeometry(geometry, matrix);
	transformIntStaticMeshCurrentGeometry(geometry, matrix);
	transformSceneJewelCurrentGeometry(geometry, matrix);
	transformSphereBillboardCurrentGeometry(geometry, matrix);
	transformDiamondBillboardCurrentGeometry(geometry, matrix);
	transformAnimalMaskedCurrentGeometry(geometry, matrix);
	transformABSFXCurrentGeometry(geometry, matrix);
	transformRockProjectionRawBasis(geometry, matrix);
}

function reflectGeometry(geometry: BufferGeometry): void {
	reverseGeometryWinding(geometry);

	// Three.js transforms tangent.xyz only; B = cross(N, T) * w needs the mirror sign too.
	const tangent = geometry.getAttribute('tangent');
	if (!tangent) return;

	for (let index = 0; index < tangent.count; index++) {
		tangent.setW(index, -tangent.getW(index));
	}

	tangent.needsUpdate = true;
}

interface SectionMeta {
	geometry: BufferGeometry;
	material: Material;
	baseName: string | null;
	sourceIndex: number;
	originMaterialUuid: string;
	slotId?: string;
	admission?: Record<string, unknown>;
	hadTangent: boolean;
	lightOff: boolean;
}

const TWIN_SHELL_CELL_METERS = 0.08;
const TWIN_SHELL_MAX_DIST_SQ = TWIN_SHELL_CELL_METERS * TWIN_SHELL_CELL_METERS;
const TWIN_SHELL_OPPOSITE_DOT = -0.85;

/** Detect transparent meshes whose panes already author both outer and inner opposite-normal shells. */
export function isTwinShellGlassSection(geometry: BufferGeometry): boolean {
	const position = geometry.getAttribute('position');
	const normal = geometry.getAttribute('normal');
	if (!position || !normal || position.itemSize !== 3 || normal.itemSize !== 3) return false;

	const index = geometry.getIndex();
	const faceCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
	if (faceCount < 12) return false;

	const cx = new Float32Array(faceCount);
	const cy = new Float32Array(faceCount);
	const cz = new Float32Array(faceCount);
	const nx = new Float32Array(faceCount);
	const ny = new Float32Array(faceCount);
	const nz = new Float32Array(faceCount);
	const grid = new Map<string, number[]>();

	for (let face = 0; face < faceCount; face++) {
		const base = face * 3;
		const a = index ? index.getX(base) : base;
		const b = index ? index.getX(base + 1) : base + 1;
		const c = index ? index.getX(base + 2) : base + 2;

		const px = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
		const py = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
		const pz = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
		cx[face] = px;
		cy[face] = py;
		cz[face] = pz;

		const fnx = normal.getX(a) + normal.getX(b) + normal.getX(c);
		const fny = normal.getY(a) + normal.getY(b) + normal.getY(c);
		const fnz = normal.getZ(a) + normal.getZ(b) + normal.getZ(c);
		const invLen = 1 / Math.max(Math.hypot(fnx, fny, fnz), 1e-6);
		nx[face] = fnx * invLen;
		ny[face] = fny * invLen;
		nz[face] = fnz * invLen;

		const gx = Math.floor(px / TWIN_SHELL_CELL_METERS);
		const gy = Math.floor(py / TWIN_SHELL_CELL_METERS);
		const gz = Math.floor(pz / TWIN_SHELL_CELL_METERS);
		const key = `${gx},${gy},${gz}`;
		let cell = grid.get(key);
		if (!cell) {
			cell = [];
			grid.set(key, cell);
		}
		cell.push(face);
	}

	const step = Math.max(1, Math.floor(faceCount / 1024));
	let sampled = 0;
	let matched = 0;

	for (let face = 0; face < faceCount; face += step) {
		sampled++;
		const px = cx[face]!;
		const py = cy[face]!;
		const pz = cz[face]!;
		const fnx = nx[face]!;
		const fny = ny[face]!;
		const fnz = nz[face]!;
		const gx = Math.floor(px / TWIN_SHELL_CELL_METERS);
		const gy = Math.floor(py / TWIN_SHELL_CELL_METERS);
		const gz = Math.floor(pz / TWIN_SHELL_CELL_METERS);

		let foundTwin = false;
		for (let dx = -1; dx <= 1 && !foundTwin; dx++) {
			for (let dy = -1; dy <= 1 && !foundTwin; dy++) {
				for (let dz = -1; dz <= 1 && !foundTwin; dz++) {
					const candidates = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
					if (!candidates) continue;

					for (const other of candidates) {
						if (other === face) continue;

						const ox = cx[other]! - px;
						const oy = cy[other]! - py;
						const oz = cz[other]! - pz;
						if (ox * ox + oy * oy + oz * oz > TWIN_SHELL_MAX_DIST_SQ) continue;

						const dot = fnx * nx[other]! + fny * ny[other]! + fnz * nz[other]!;
						if (dot <= TWIN_SHELL_OPPOSITE_DOT) {
							foundTwin = true;
							break;
						}
					}
				}
			}
		}

		if (foundTwin) matched++;
	}

	return sampled > 0 && matched >= sampled * 0.85;
}

function resolveRequiredUvChannels(input: {
	hasFixedUv0: boolean;
	requiredLists: ReadonlyArray<readonly number[] | undefined>;
	surfaceExtra: ReturnType<typeof readFurnitureSurfaceExtra>;
	hasLightmassBody: boolean;
}): readonly number[] | null {
	if (input.hasFixedUv0) return [0];

	for (const list of input.requiredLists) {
		if (list) return list;
	}

	if (input.surfaceExtra) return surfaceExtraUVChannels(input.surfaceExtra);
	if (input.hasLightmassBody) return [0];

	return null;
}

function sectionCoalesceKey(section: SectionMeta): string | null {
	if (needsIsolatedDrawGroup(section.geometry, section.material)) return null;

	const mat = section.material;
	const std = mat instanceof MeshStandardMaterial ? mat : null;
	const cc = std && 'clearcoatNormalScale' in std ? (std.clearcoatNormalScale as { x: number; y: number }) : null;
	const id = section.slotId ? `s:${section.slotId}` : `m:${section.originMaterialUuid}`;
	const admission = section.admission && Object.keys(section.admission).length ? JSON.stringify(section.admission) : '';
	const wallBasis = mat.userData.homeWallBasis ? JSON.stringify(mat.userData.homeWallBasis) : '';
	return `${id}|${section.baseName ?? ''}|${mat.side}|${mat.vertexColors ? 1 : 0}|${std ? `${std.flatShading ? 1 : 0}:${std.normalScale.x},${std.normalScale.y}` : ''}|${cc ? `${cc.x},${cc.y}` : ''}|${section.lightOff ? 1 : 0}|${admission}|${wallBasis}`;
}

/** Transform and merge admitted geometry sections with catalog-local material slots. */
export async function processGeometryForItem(
	itemId: number,
	config: FurnitureModelConfig,
	selection: FurnitureAssetSelection,
	getMeshAsset: (
		mesh: FurnitureMeshConfig,
		selection: FurnitureAssetSelection,
	) => Promise<MeshAssetData | null>,
	processing?: GeometryProcessing,
): Promise<GeometryData | undefined> {
	const sections: SectionMeta[] = [];
	const allGeometries: BufferGeometry[] = [];
	const transforms: Matrix4[] = [];

	const ownedGeometries = new Set<BufferGeometry>();
	const ownedMaterials = new Set<Material>();
	let retainedGeometry: BufferGeometry | undefined;
	const retainedMaterials = new Set<Material>();

	const meshMaterialCounts: number[] = [];
	const materialRegistry: MaterialRegistry = new Map();

	const tempMatrix = new Matrix4();
	const tempQuat = new Quaternion();
	const tempScale = new Vector3();
	const tempTrans = new Vector3();

	// Load shared mesh assets before ordered assembly.
	const assetResults = await Promise.allSettled(config.meshes.map((meshConfig) => getMeshAsset(meshConfig, selection)));
	const loadFailure = assetResults.find((result) => result.status === 'rejected');
	if (loadFailure?.status === 'rejected') {
		for (const result of assetResults) if (result.status === 'fulfilled') result.value?.dispose();

		throw loadFailure.reason;
	}

	const meshAssets = assetResults.map((result) => result.status === 'fulfilled' ? result.value : null);

	try {
		// Preserve source component and material slot order.
		for (let meshIdx = 0; meshIdx < config.meshes.length; meshIdx++) {
			const meshConfig = config.meshes[meshIdx]!;
			const meshPath = meshConfig.models[selection.model]?.path;
			const meshAsset = meshAssets[meshIdx];

			if (!meshAsset) {
				console.warn(`[ModelManager] Failed to load mesh: ${meshPath}`);
				meshMaterialCounts.push(0);
				continue;
			}

			const materialCountBefore = sections.length;
			mergeMaterialRegistry(materialRegistry, meshAsset.materialRegistry);

			let sourceBounds: Box3 | null = null;
			if (
				meshAsset.meshEntries.some(({ material }) =>
					readFurnitureGlass(material.userData.glass)?.bottleLiquid ||
					readFurnitureGameplayGlass(material.userData.gameplayGlass)?.family === 'fresnel')
			) {
				sourceBounds = new Box3();
				// All sections of this source asset, never the merged furniture bounds.
				for (const entry of meshAsset.meshEntries) {
					if (!entry.geometry.boundingBox) entry.geometry.computeBoundingBox();
					if (entry.geometry.boundingBox) sourceBounds.union(entry.geometry.boundingBox);
				}
			}

			let waterCenter: Vector3 | null = null;
			if (
				meshAsset.meshEntries.some((entry) => {
					const water = readFurnitureWater(entry.material.userData.water);
					return water?.common || water?.caustics || entry.material.userData.waterFx;
				})
			) {
				// Compute the component bounding center across all material sections.
				const bounds = new Box3();
				for (const entry of meshAsset.meshEntries) {
					if (!entry.geometry.boundingBox) entry.geometry.computeBoundingBox();
					if (entry.geometry.boundingBox)
						bounds.union(entry.geometry.boundingBox.clone().applyMatrix4(entry.localMatrix));
				}

				if (bounds.isEmpty()) throw new Error(`[ModelManager] ${meshPath}: water component bounds missing`);

				waterCenter = bounds.getCenter(new Vector3());
			}

			for (const meshEntry of meshAsset.meshEntries) {
				const geom = meshEntry.geometry.clone();
				// BufferGeometry.clone shares userData; keep assembly-local metadata isolated from the cache.
				geom.userData = { ...meshEntry.geometry.userData };
				ownedGeometries.add(geom);
				// Furniture uses ordinary InstancedMesh in static rest pose, not skinning.
				// Keeping unused joint streams also prevents merging uint8/uint16 Draco IDs.
				for (const attribute of ['skinIndex', 'skinWeight', 'joints_1', 'weights_1']) {
					geom.deleteAttribute(attribute);
				}

				const foliageAlpha = geom.getAttribute('_foliage_alpha');
				if (foliageAlpha) {
					geom.setAttribute(FOLIAGE_ALPHA_ATTRIBUTE, foliageAlpha);
					geom.deleteAttribute('_foliage_alpha');
				}

				const emissionMask = geom.getAttribute('_surface_emission');
				if (emissionMask) {
					geom.setAttribute(SURFACE_EMISSION_ATTRIBUTE, emissionMask);
					geom.deleteAttribute('_surface_emission');
				}

				const foamMask = geom.getAttribute('_foam_mask');
				if (foamMask) {
					geom.setAttribute(FOAM_MASK_ATTRIBUTE, foamMask);
					geom.deleteAttribute('_foam_mask');
				}

				const sourceMaterial = cloneSourceMaterialForItem(meshEntry.material);
				ownedMaterials.add(sourceMaterial);
				if (
					sourceMaterial.userData.glass &&
					sourceMaterial.transparent &&
					sourceMaterial.side === DoubleSide &&
					isTwinShellGlassSection(geom)
				) {
					sourceMaterial.side = FrontSide;
				}

				const waterFx = readWaterFX(sourceMaterial.userData.waterFx);
				if (sourceMaterial.userData.waterFx && !waterFx) throw new Error(`[ModelManager] ${meshPath}: invalid native WaterFX profile`);

				if (waterFx) await restoreWaterFxGeometry(geom, waterFx);

				const water = readFurnitureWater(sourceMaterial.userData.water);
				const scene = readFurnitureScene(sourceMaterial.userData.scene);
				const gameplayGlass = readFurnitureGameplayGlass(sourceMaterial.userData.gameplayGlass);
				if (gameplayGlass?.family === 'cloth-crystal') setClothCrystalLocal(geom);
				const gameplayEye = readFurnitureGameplayEye(sourceMaterial.userData.gameplayEye);
				const miscSurface = readFurnitureMiscSurface(sourceMaterial.userData.miscSurface);
				const effect = readFurnitureEffect(sourceMaterial.userData.effect);
				if (gameplayGlass?.family === 'fresnel') {
					const position = geom.getAttribute('position');
					if (!sourceBounds || sourceBounds.max.y <= sourceBounds.min.y) throw new Error(`[ModelManager] ${meshPath}: Fresnel requires source height bounds`);
					const height = new Float32Array(position.count);
					const extent = sourceBounds.max.y - sourceBounds.min.y;
					for (let i = 0; i < height.length; i++) height[i] = (position.getY(i) - sourceBounds.min.y) / extent;
					geom.setAttribute(GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE, new Float32BufferAttribute(height, 1));
				}
				if (water?.slw || water?.slwStatic || water?.nature?.wave) assertWaterSLWGeometry(geom);
				if (
					scene?.detailNormal &&
					(!geom.hasAttribute('tangent') ||
						(scene.detailNormal.adjust[0] !== 0 && !geom.hasAttribute('uv1')))
				) throw new Error(`[ModelManager] ${meshPath}: Scene detail normal requires its original tangent/UV inputs`);
				if (scene?.relief &&
					(geom.getAttribute('tangent')?.itemSize !== 4 ||
					 geom.getAttribute('tangent')?.count !== geom.getAttribute('position').count))
					throw new Error(`[ModelManager] ${meshPath}: Scene relief requires its original tangent frame`);

				const foliage = readFurnitureFoliage(sourceMaterial.userData.foliage);
				if (sourceMaterial.userData.foliage && !foliage) throw new Error(`[ModelManager] ${meshPath}: invalid foliage material contract`);
				if (sourceMaterial.userData.render?.foliageTransmission?.vertex) {
					const red = geom.getAttribute('_foliage_red') ?? geom.getAttribute(FOLIAGE_RED_ATTRIBUTE);
					if (!red || red.itemSize !== 1 || red.count !== geom.getAttribute('position').count || red.normalized || !(red.array instanceof Float32Array)) throw new Error(`[ModelManager] ${meshPath}: foliage transmission requires source red`);
					geom.setAttribute(FOLIAGE_RED_ATTRIBUTE, red);
					geom.deleteAttribute('_foliage_red');
				}

				if (foliage?.home) {
					for (const [source, target] of [
						['_foliage_red', FOLIAGE_RED_ATTRIBUTE],
						['_foliage_gradient', FOLIAGE_GRADIENT_ATTRIBUTE],
						['_foliage_specular_uv', FOLIAGE_SPECULAR_UV_ATTRIBUTE],
						['_foliage_cycle_u', FOLIAGE_CYCLE_ATTRIBUTE],
					] as const) {
						const attribute = geom.getAttribute(source);
						if (attribute) {
							geom.setAttribute(target, attribute);
							geom.deleteAttribute(source);
						}
					}

					const count = geom.getAttribute('position').count;
					const required: Array<[string, number]> = [[FOLIAGE_RED_ATTRIBUTE, 1]];
					if (foliage.home.gradient) required.push([FOLIAGE_GRADIENT_ATTRIBUTE, 1]);
					if (foliage.home.specularTexture) required.push([FOLIAGE_SPECULAR_UV_ATTRIBUTE, 2]);
					if (foliage.home.cycle) required.push([FOLIAGE_CYCLE_ATTRIBUTE, 1]);
					for (const [name, size] of required) {
						const attribute = geom.getAttribute(name);
						if (
							!attribute ||
							attribute.itemSize !== size ||
							attribute.count !== count ||
							attribute.normalized ||
							!(attribute.array instanceof Float32Array)
						) throw new Error(`[ModelManager] ${meshPath}: Home foliage requires source ${name}`);
					}
				}

				const layered = readFurnitureLayered(sourceMaterial.userData.layered);
				const surfaceExtra = readFurnitureSurfaceExtra(sourceMaterial.userData.surfaceExtra);
				if (sourceMaterial.userData.surfaceExtra && !surfaceExtra) {
					throw new Error(`[ModelManager] ${meshPath}: invalid SurfaceExtra contract`);
				}

				const jewel = readFurnitureJewel(sourceMaterial.userData.jewel);
				if (sourceMaterial.userData.jewel && !jewel) {
					throw new Error(`[ModelManager] ${meshPath}: invalid Jewel contract`);
				}
				if (jewel?.family === 'opal-skin-parallax' || gameplayEye?.family === 'lash') {
					restoreJewelFPP23OpalHeight(geom);
				} else if (jewel?.opal) {
					restoreJewelGeometryProof(geom, sourceMaterial, jewel);
				}

				const star = readFurnitureParallaxStar(sourceMaterial.userData.parallaxStar);
				if (sourceMaterial.userData.parallaxStar && !star) {
					throw new Error(`[ModelManager] ${meshPath}: invalid ParallaxStar contract`);
				}

				const crystal = readFurnitureTranslucentCrystal(sourceMaterial.userData.translucentCrystal);
				if (sourceMaterial.userData.translucentCrystal && !crystal) {
					throw new Error(`[ModelManager] ${meshPath}: invalid Crystal contract`);
				}
				if (crystal) restoreTranslucentCrystalGeometryProof(geom, sourceMaterial, crystal);

				const card = readFurnitureParallaxCard(sourceMaterial.userData.parallaxCard);
				if (sourceMaterial.userData.parallaxCard && !card) {
					throw new Error(`[ModelManager] ${meshPath}: invalid ParallaxCard contract`);
				}
				if (card?.version === 3) restoreCurrentParallaxCardGeometry(geom, card);
				else if (card?.version === 2) restoreParallaxCardBasisV2(geom, sourceMaterial);

				const character = readFurnitureCharacterJewel(sourceMaterial.userData.characterJewel);
				if (sourceMaterial.userData.characterJewel && !character) {
					throw new Error(`[ModelManager] ${meshPath}: invalid CharacterJewel contract`);
				}
				if (character) restoreCharacterJewelGeometry(geom, character);

				const intStatic = readFurnitureIntStaticMeshCurrent(sourceMaterial.userData.intStaticMeshCurrent);
				if (sourceMaterial.userData.intStaticMeshCurrent && !intStatic) {
					throw new Error(`[ModelManager] ${meshPath}: invalid IntStaticMesh contract`);
				}
				if (intStatic) restoreIntStaticMeshCurrentGeometry(geom);

				const sceneJewel = readFurnitureSceneJewelCurrent(sourceMaterial.userData.sceneJewelCurrent);
				if (sourceMaterial.userData.sceneJewelCurrent && !sceneJewel) {
					throw new Error(`[ModelManager] ${meshPath}: invalid scene Jewel contract`);
				}
				if (sceneJewel) restoreSceneJewelCurrentGeometry(geom);

				const sphere = readFurnitureSphereBillboardCurrent(sourceMaterial.userData.sphereBillboardCurrent);
				if (sourceMaterial.userData.sphereBillboardCurrent && !sphere) {
					throw new Error(`[ModelManager] ${meshPath}: invalid SphereBillboard preview contract`);
				}
				if (sphere) restoreSphereBillboardCurrentGeometry(geom);

				const diamond = readFurnitureDiamondBillboardCurrent(sourceMaterial.userData.diamondBillboardCurrent);
				if (sourceMaterial.userData.diamondBillboardCurrent && !diamond) {
					throw new Error(`[ModelManager] ${meshPath}: invalid DiamondBillboard contract`);
				}
				if (diamond) restoreDiamondBillboardCurrentGeometry(geom);

				const animalMasked = readFurnitureAnimalMaskedCurrent(sourceMaterial.userData.animalMaskedCurrent);
				if (sourceMaterial.userData.animalMaskedCurrent && !animalMasked) {
					throw new Error(`[ModelManager] ${meshPath}: invalid AnimalMasked contract`);
				}
				if (animalMasked) restoreAnimalMaskedCurrentGeometry(geom);

				const absFx = readFurnitureABSFXCurrent(sourceMaterial.userData.absFxCurrent);
				if (sourceMaterial.userData.absFxCurrent && !absFx) {
					throw new Error(`[ModelManager] ${meshPath}: invalid ABS FX contract`);
				}
				if (absFx) restoreABSFXCurrentGeometry(geom);

				const animal = readFurnitureAnimalSimpleTrans(sourceMaterial.userData.animalSimpleTrans);
				if (sourceMaterial.userData.animalSimpleTrans && !animal) {
					throw new Error(`[ModelManager] ${meshPath}: invalid AnimalSimpleTrans contract`);
				}
				if (animal?.variant === 'pattern-glints-coverage') {
					// The glint cell hash consumes UE local XYZ centimeters before component placement.
					const position = geom.getAttribute('position');
					const native = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
					for (let i = 0; i < position.count; i++) {
						native.setXYZ(i, position.getX(i) * 100, position.getZ(i) * 100, position.getY(i) * 100);
					}
					geom.setAttribute('animalNativeLocal', native);
				}

				const ua2 = readFurnitureNNClothUA2Preview(sourceMaterial.userData.nnclothUA2Preview);
				if (sourceMaterial.userData.nnclothUA2Preview && !ua2) {
					throw new Error(`[ModelManager] ${meshPath}: invalid NNCloth UA2 contract`);
				}

				const waterSmallProp = readFurnitureWaterSmallProp(sourceMaterial.userData.waterSmallProp);
				if (sourceMaterial.userData.waterSmallProp && !waterSmallProp) {
					throw new Error(`[ModelManager] ${meshPath}: invalid WaterSmallProp contract`);
				}

				const ledSignPreview = readFurnitureLEDSignPreview(sourceMaterial.userData.ledSignPreview);
				if (sourceMaterial.userData.ledSignPreview && !ledSignPreview) {
					throw new Error(`[ModelManager] ${meshPath}: invalid LEDSign contract`);
				}

				const glintDetail = readFurnitureWaterGlintDetail(sourceMaterial.userData.waterGlintDetail);
				if (sourceMaterial.userData.waterGlintDetail && !glintDetail) {
					throw new Error(`[ModelManager] ${meshPath}: invalid WaterGlintDetail contract`);
				}

				const inkPreview = readFurnitureInkPreview(sourceMaterial.userData.inkPreview);
				if (sourceMaterial.userData.inkPreview && !inkPreview) {
					throw new Error(`[ModelManager] ${meshPath}: invalid InkPreview contract`);
				}

				const ice = readFurnitureIceStatic(sourceMaterial.userData.iceStatic);
				if (sourceMaterial.userData.iceStatic && !ice) {
					throw new Error(`[ModelManager] ${meshPath}: invalid IceStatic contract`);
				}

				const stainedGlass = readFurnitureStainedGlassStatic(sourceMaterial.userData.stainedGlassStatic);
				if (sourceMaterial.userData.stainedGlassStatic && !stainedGlass) {
					throw new Error(`[ModelManager] ${meshPath}: invalid StainedGlassStatic contract`);
				}

				const staticGlass = ice ?? stainedGlass;
				if (staticGlass) setStaticGlassCoordinates(geom, staticGlass);

				const liquid = readFurnitureLiquidVolumeStatic(sourceMaterial.userData.liquidVolumeStatic);
				if (sourceMaterial.userData.liquidVolumeStatic && !liquid) {
					throw new Error(`[ModelManager] ${meshPath}: invalid LiquidVolumeStatic contract`);
				}

				const crystalPreview = readFurnitureCrystalPreview(sourceMaterial.userData.crystalPreview);
				if (sourceMaterial.userData.crystalPreview && !crystalPreview) {
					throw new Error(`[ModelManager] ${meshPath}: invalid CrystalPreview contract`);
				}

				const nativeUV = resolveRequiredUvChannels({
					hasFixedUv0: Boolean(glintDetail || scene?.relief || effect?.dripping),
					requiredLists: [
						gameplayGlass?.requiredUV,
						gameplayEye?.requiredUV,
						miscSurface?.requiredUv,
						staticGlass?.requiredUV,
						liquid?.requiredUv,
						crystalPreview?.requiredUv,
						inkPreview?.requiredUv,
						ledSignPreview?.requiredUv,
						waterSmallProp?.requiredUv,
						ua2?.requiredUv,
						animal?.requiredUv,
						crystal?.requiredUv,
						jewel?.requiredUv,
						star?.requiredUv,
					],
					surfaceExtra,
					hasLightmassBody: Boolean(sourceMaterial.userData.lightmassBody),
				});
				if (nativeUV) {
					const count = geom.getAttribute('position').count;
					for (const channel of nativeUV) {
						const uv = geom.getAttribute(channel === 0 ? 'uv' : `uv${channel}`);
						if (!uv || uv.itemSize !== 2 || uv.count !== count) {
							throw new Error(`[ModelManager] ${meshPath}: ${sourceMaterial.name} requires source UV${channel}`);
						}
					}

					const normal = geom.getAttribute('normal');
					if (!normal || normal.itemSize !== 3 || normal.count !== count) {
						throw new Error(`[ModelManager] ${meshPath}: ${sourceMaterial.name} requires source normals`);
					}
				}

				if (sourceMaterial.userData.layered && !layered) {
					throw new Error(`[ModelManager] ${meshPath}: invalid layered material contract`);
				}

				if (layered) {
					const worldFrame =
						layered.projection?.worldFrame ??
						layered.rockHome?.worldFrame ??
						layered.rockTop?.worldFrame;
					if (worldFrame) {
						if (geom.getAttribute('tangent')?.itemSize !== 4) {
							throw new Error(`[ModelManager] ${meshPath}: projection requires source tangent frame`);
						}
						if (layered.colorSource === 'local-vf-null-white' && geom.userData.ueLayerWorldFrameProof) {
							geom.userData.ueLayerNullWhiteProofs = [geom.userData.ueLayerWorldFrameProof];
						}
					}

					const layerColor = geom.getAttribute('_layer_color');
					if (layerColor) {
						geom.setAttribute(LAYER_COLOR_ATTRIBUTE, layerColor);
						geom.deleteAttribute('_layer_color');
					}

					const count = geom.getAttribute('position').count;
					for (const channel of layered.requiredUv) {
						const uv = geom.getAttribute(channel === 0 ? 'uv' : `uv${channel}`);
						if (!uv || uv.itemSize !== 2 || uv.count !== count) {
							throw new Error(`[ModelManager] ${meshPath}: layered requires source UV${channel}`);
						}
					}

					if (layered.colorMask) {
						const mask = geom.getAttribute(LAYER_COLOR_ATTRIBUTE);
						if (
							!mask ||
							mask.itemSize !== 4 ||
							mask.count !== count ||
							mask.normalized ||
							!(mask.array instanceof Float32Array)
						) {
							throw new Error(`[ModelManager] ${meshPath}: layered requires original RGBA mask`);
						}
					}

					const normal = geom.getAttribute('normal');
					if (!normal || normal.itemSize !== 3 || normal.count !== count) throw new Error(`[ModelManager] ${meshPath}: layered requires source normals`);
					if (layered.vcHeight && geom.getAttribute('tangent')?.itemSize !== 4) throw new Error(
						`[ModelManager] ${meshPath}: VCHeight requires its original tangent stream`,
					);
				}

				const clothStatic = readFurnitureClothStaticCore(sourceMaterial.userData.clothStaticCore);
				if (sourceMaterial.userData.clothStaticCore && !clothStatic) throw new Error(`[ModelManager] ${meshPath}: invalid ClothStaticCore contract`);

				const cloth = readFurnitureCloth(sourceMaterial.userData.cloth) ?? clothStatic?.cloth;
				const mirror = readFurnitureMirror(sourceMaterial.userData.mirror);
				if (sourceMaterial.userData.mirror && !mirror) throw new Error(`[ModelManager] ${meshPath}: invalid Mirror contract`);

				if (mirror) validateMirrorGeometry(geom, mirror);
				const feather = readFurnitureLongFeather(sourceMaterial.userData.longFeather);
				if (sourceMaterial.userData.longFeather && !feather) throw new Error(`[ModelManager] ${meshPath}: invalid LongFeather contract`);

				if (feather) {
					validateLongFeatherGeometry(geom, feather);
					geom.deleteAttribute('_layer_color');
				}

				if (cloth) {
					const count = geom.getAttribute('position').count;
					for (const [attribute, itemSize] of [
						['normal', 3],
						['tangent', 4],
						['uv', 2],
					] as const) {
						const source = geom.getAttribute(attribute);
						if (!source || source.itemSize !== itemSize || source.count !== count) throw new Error(
							`[ModelManager] ${meshPath}: captured cloth requires valid source ${attribute}`,
						);
					}

					const channels = new Set([cloth.mainUvChannel]);
					if (cloth.fourthRole === 'mask' && cloth.textureActive[3])
						channels.add(cloth.maskUvChannel);

					if (
						cloth.fourthRole === 'palette' &&
						cloth.textureActive[3] &&
						cloth.paletteUvBlend !== 0
					)
						channels.add(2);

					for (const channel of channels) {
						const uv = geom.getAttribute(channel === 0 ? 'uv' : `uv${channel}`);
						if (!uv || uv.itemSize !== 2 || uv.count !== count) throw new Error(
							`[ModelManager] ${meshPath}: captured cloth requires source UV${channel}`,
						);
					}
				}

				if (readFurnitureFoam(sourceMaterial.userData.foam)) {
					const mask = geom.getAttribute(FOAM_MASK_ATTRIBUTE);
					if (
						!mask ||
						mask.itemSize !== 4 ||
						mask.normalized ||
						!(mask.array instanceof Float32Array) ||
						mask.count !== geom.getAttribute('position').count
					) throw new Error(`[ModelManager] ${meshPath}: captured foam requires its proven source RGBA mask`);
				}

				if (readFurnitureGlass(sourceMaterial.userData.glass)?.bottleLiquid) {
					if (!sourceBounds || !setBottleLiquidCoordinates(geom, sourceBounds)) throw new Error(
						`[ModelManager] ${meshPath}: captured bottle liquid requires valid source coordinates and bounds`,
					);
				}

				const surface = surfaceExtra?.core ?? readFurnitureSurface(sourceMaterial.userData.surface);
				if (surface?.vertexEmissive === 'source-blue') {
					const mask = geom.getAttribute(SURFACE_EMISSION_ATTRIBUTE);
					if (!mask || mask.itemSize !== 1 || mask.count !== geom.getAttribute('position').count) throw new Error(`[ModelManager] ${meshPath}: Surface requires original emission mask`);
				}

				const base = effect?.base;
				if (base || effect?.bubble?.native?.secondary) {
					const uv1 = geom.getAttribute('uv1');
					if (uv1) {
						geom.setAttribute(EFFECT_UV1_ATTRIBUTE, uv1.clone());
					} else if (
						effect?.bubble?.native?.secondary || base?.uvBlend.some((value) => value !== 0) ||
						(base?.noise?.uvBlend ?? 0) !== 0
					) throw new Error(`[ModelManager] ${meshPath}: effect requires original source UV1`);
				}

				if (foliage?.sourceAlpha && !geom.hasAttribute(FOLIAGE_ALPHA_ATTRIBUTE)) throw new Error(`[ModelManager] ${meshPath}: foliage requires original source alpha`);

				if (
					readFurnitureSurface(meshEntry.material.userData.surface) &&
					!geom.hasAttribute('uv2')
				) {
					// The captured LocalVF clamps UV channel 2 to the last available channel.
					const uv = geom.getAttribute('uv1') ?? geom.getAttribute('uv');
					if (uv) geom.setAttribute('uv2', uv.clone());
				}
				// Only missing normals need a fallback. Recomputing imported normals changes
				// smoothing and breaks the basis against which the normal map was authored.
				if (!geom.hasAttribute('normal')) geom.computeVertexNormals();
				transformGeometryFrame(geom, meshEntry.localMatrix);
				if (meshEntry.localMatrix.determinant() < 0) reflectGeometry(geom);

				// Transport native XYZ centimeters through the export frame.
				tempScale.set(meshConfig.scale.x, meshConfig.scale.z, meshConfig.scale.y);
				tempQuat.set(meshConfig.rotation.x, meshConfig.rotation.z, meshConfig.rotation.y, meshConfig.rotation.w);
				tempTrans.set(meshConfig.trans.x / 100, meshConfig.trans.z / 100, -meshConfig.trans.y / 100);
				tempMatrix.compose(tempTrans, tempQuat, tempScale);
				transformGeometryFrame(geom, tempMatrix);
				if (tempMatrix.determinant() < 0) reflectGeometry(geom);
				transforms.push(tempMatrix.clone().multiply(meshEntry.localMatrix));
				if (readFurnitureSurface(sourceMaterial.userData.surface)?.homeUv) {
					sourceMaterial.userData.homeWallBasis = homeWallBasis(tempMatrix.clone().multiply(meshEntry.localMatrix));
				}

				if (water?.common || water?.caustics || waterFx) {
					if (!waterCenter) throw new Error(`[ModelManager] ${meshPath}: water world-sampling bounds missing`);

					geom.userData.waterObjectCenter = waterCenter.clone().applyMatrix4(tempMatrix);
				}

				geom.setAttribute('nuanSourceMesh', new Float32BufferAttribute(
					new Float32Array(geom.getAttribute('position').count).fill(meshConfig.sourceIndex), 1));
				const lightSlot = config.lightPreview === 'home-object-light-off'
					? config.meshes[meshConfig.sourceIndex]?.slots[0]
					: undefined;
				const lightOff = Boolean(lightSlot && meshEntry.baseName?.startsWith(`${lightSlot}:`));
				allGeometries.push(geom);
				sections.push({
					geometry: geom,
					material: sourceMaterial,
					baseName: meshEntry.baseName,
					sourceIndex: meshConfig.sourceIndex,
					originMaterialUuid: meshEntry.material.uuid,
					slotId: meshEntry.slotId,
					admission: meshEntry.admission,
					hadTangent: false,
					lightOff,
				});
			}

			meshMaterialCounts.push(sections.length - materialCountBefore);
		}

		if (allGeometries.length === 0) {
			console.warn(`[ModelManager] No geometries loaded for itemId: ${itemId}`);
			return undefined;
		}
		await prepareGeometryBuffers(allGeometries, transforms, processing);

		const hadTangents = allGeometries.map((geom, index) => {
			const present = geom.hasAttribute('tangent');
			sections[index]!.hadTangent = present;
			return present;
		});
		const allMaterials = sections.map((section) => section.material);
		if (allGeometries.some(geom => geom.hasAttribute(CLOTH_CRYSTAL_LOCAL)) && hadTangents.some(present => !present))
			throw new Error(`[ModelManager] ${itemId}: merging would discard the cloth-crystal tangent frame`);
		if (
			allMaterials.some((material) => material.userData.waterFx) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard native WaterFX TBN`);

		padWaterFxMergeAttributes(allGeometries);

		if (
			allMaterials.some((material) => readFurnitureLayered(material.userData.layered)?.vcHeight) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard the captured VCHeight tangent stream`);
		if (
			allGeometries.some((geom) => geom.userData.ueTranslucentCrystalProof) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard the Crystal tangent stream`);
		if (
			allMaterials.some((material) => {
				const layered = readFurnitureLayered(material.userData.layered);
				return Boolean(layered?.projection?.worldFrame ?? layered?.rockHome?.worldFrame ?? layered?.rockTop?.worldFrame);
			}) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard the projection tangent stream`);
		if (
			allMaterials.some((material) => readFurnitureJewel(material.userData.jewel)?.opal?.parallax) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard the Opal tangent stream`);
		if (
			allMaterials.some((material) => {
				const scene = readFurnitureScene(material.userData.scene);
				return scene?.detailNormal || scene?.relief;
			}) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard the Scene tangent stream`);
		if (
			allMaterials.some((material) => {
				const water = readFurnitureWater(material.userData.water);
				return water?.slw || water?.slwStatic;
			}) &&
			hadTangents.some((present) => !present)
		) throw new Error(`[ModelManager] ${itemId}: merging would discard the captured SLW source tangent stream`);

		if (allGeometries.length > 1) normalizeGeometryAttributes(allGeometries);
		if (allMaterials.some((material) => material.userData.waterFx)) {
			allGeometries.forEach((section, slot) => {
				for (const [name, attribute] of Object.entries(section.attributes)) {
					if (!attribute.array) throw new Error(
						`[ModelManager][X6FX] source slot ${slot} interleaved ${name} requires exact de-interleaving before native merge`,
					);
				}
			});
		}

		// Adjust normalScale before coalescing so slots that dropped tangents via
		// attribute intersection can share a single draw group with non-tangent slots.
		if (!allGeometries[0]!.hasAttribute('tangent')) {
			for (const section of sections) {
				if (
					section.hadTangent &&
					section.material instanceof MeshStandardMaterial &&
					section.material.normalMapType === TangentSpaceNormalMap
				) {
					section.material.normalScale.y *= -1;
				}
			}
		}

		const buckets: SectionMeta[][] = [];
		const bucketByKey = new Map<string, SectionMeta[]>();
		for (const section of sections) {
			const key = sectionCoalesceKey(section);
			if (key === null) {
				buckets.push([section]);
				continue;
			}
			let bucket = bucketByKey.get(key);
			if (!bucket) {
				bucket = [];
				bucketByKey.set(key, bucket);
				buckets.push(bucket);
			}
			bucket.push(section);
		}

		const coalescedGeometries: BufferGeometry[] = [];
		const sourceMaterials: Material[] = [];
		const meshBaseNames: (string | null)[] = [];
		const slotMeshIndices: number[] = [];
		for (const bucket of buckets) {
			const first = bucket[0]!;
			let bucketGeometry: BufferGeometry;
			if (bucket.length === 1) {
				bucketGeometry = first.geometry;
			} else {
				const groupGeoms = bucket.map((section) => section.geometry);
				const mergedBucket = mergeGeometries(groupGeoms, false);
				if (!mergedBucket) {
					console.warn(`[ModelManager] Failed to merge geometries for itemId: ${itemId}`);
					return undefined;
				}
				ownedGeometries.add(mergedBucket);
				copyMergedGeometryFlags(mergedBucket, groupGeoms);
				bucketGeometry = mergedBucket;
			}
			coalescedGeometries.push(bucketGeometry);
			sourceMaterials.push(first.material);
			meshBaseNames.push(first.baseName);
			slotMeshIndices.push(first.sourceIndex);
		}

		let geometry: BufferGeometry;
		if (coalescedGeometries.length === 1) {
			geometry = coalescedGeometries[0]!;
		} else {
			const merged = mergeGeometries(coalescedGeometries, true);
			if (!merged) {
				console.warn(`[ModelManager] Failed to merge geometries for itemId: ${itemId}`);
				return undefined;
			}

			geometry = merged;
			ownedGeometries.add(geometry);
			mergeRockProjectionSections(geometry, coalescedGeometries);
			mergeTranslucentCrystalGeometryProofs(geometry, coalescedGeometries);
			mergeParallaxCardBasisV2(geometry, coalescedGeometries);
			copyMergedGeometryFlags(geometry, coalescedGeometries);
		}

		// Apply the root offset in meters, then restore centimeter scale and the preview frame.
		const offset = config.root_offset;
		const rootMatrix = new Matrix4()
			.makeRotationX(Math.PI / 2)
			.multiply(new Matrix4().makeRotationY(Math.PI / 2))
			.multiply(new Matrix4().makeScale(-100, 100, 100))
			.multiply(new Matrix4().makeTranslation(offset.y / 100, offset.z / 100, offset.x / 100));
		transformGeometryFrame(geometry, rootMatrix);
		reflectGeometry(geometry);

		const waterCenters: Record<number, number[]> = {};
		coalescedGeometries.forEach((source, materialIndex) => {
			const center = source.userData.waterObjectCenter as Vector3 | undefined;
			if (center) waterCenters[materialIndex] = center.clone().applyMatrix4(rootMatrix).toArray();
		});
		if (Object.keys(waterCenters).length) geometry.userData.waterObjectCenters = waterCenters;
		mergeWaterFxDomains(
			geometry,
			coalescedGeometries,
			new Map(
				Object.entries(waterCenters).map(([slot, center]) => [
					Number(slot),
					new Vector3().fromArray(center),
				]),
			),
		);
		sourceMaterials.forEach((source, slot) => {
			if (!source.userData.waterFx) return;

			const center = waterCenters[slot];
			if (!center || !(source instanceof MeshStandardMaterial)) throw new Error(
				`[ModelManager] ${itemId}: native WaterFX source material/component center missing`,
			);

			const options: WaterFxMaterialOptions = {
				lighting: 'editor-standard-preview',
				nativeBitangentSign: -1,
				emissiveScale: 1,
				preExposure: 1,
				roughness: source.roughness,
				metalness: source.metalness,
				primitiveHoldout: 0,
				nativePrimitiveSign: 1,
				objectCenter: [center[0]!, center[1]!, center[2]!],
				previewTimeOfDay: 0.25,
				geometryProofSlot: slot,
			};

			source.userData.waterFxMaterialOptions = options;
		});

		await prepareGeometryBuffers([geometry], [rootMatrix], processing, true);
		if (!geometry.boundingBox || !processing) geometry.computeBoundingBox();

		const boundingBox = geometry.boundingBox!.clone();

		// Build materials after native streams and source frames are ready.
		const buildPlainMaterial = createPlainMaterialBuilder(materialRegistry);
		const plainResults = await Promise.allSettled(
			sourceMaterials.map(async (sourceMat, idx) => {
				const material = await buildPlainMaterial(sourceMat, meshBaseNames[idx] ?? null);
				ownedMaterials.add(material);
				return material;
			}),
		);
		const plainMaterials = plainResults.map((result) => {
			if (result.status === 'rejected') throw result.reason;

			return result.value;
		});

		const mergedMaterial: Material | Material[] = plainMaterials.length > 1 ? plainMaterials : (plainMaterials[0] ?? new MeshStandardMaterial());

		retainedGeometry = geometry;
		for (const material of plainMaterials) retainedMaterials.add(material);

		return {
			geometry,
			plainMaterials,
			meshBaseNames,
			slotMeshIndices,
			mergedMaterial,
			materialRegistry,
			boundingBox,
			meshMaterialCounts,
		};
	} finally {
		for (const geometry of ownedGeometries) if (geometry !== retainedGeometry) geometry.dispose();

		for (const material of ownedMaterials) if (!retainedMaterials.has(material)) material.dispose();

		for (const asset of meshAssets) asset?.dispose();
	}
}
