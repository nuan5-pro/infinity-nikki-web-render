import { Float32BufferAttribute, type BufferGeometry, type Material } from 'three';
import type { FurnitureJewel } from './jewelShader.js';

export const JEWEL_HEIGHT_ATTRIBUTE = '_jewel_object_height';

export function restoreJewelFPP23OpalHeight(geometry: BufferGeometry): void {
	const position = geometry.getAttribute('position');
	if (!position || position.itemSize !== 3 || !position.count) throw new Error('[ModelManager] Opal requires original local POSITION');

	// CUE exports UE Z centimeters as glTF Y meters. Keep the scalar before
	// the furniture assembler bakes placement or merges other primitives.
	const height = new Float32Array(position.count);
	for (let i = 0; i < height.length; i++) height[i] = position.getY(i) * 100;

	geometry.setAttribute(JEWEL_HEIGHT_ATTRIBUTE, new Float32BufferAttribute(height, 1));
}

export function restoreJewelGeometryProof(geometry: BufferGeometry, _material: Material, jewel: Pick<FurnitureJewel, 'opal'>): void {
	geometry.deleteAttribute('_jewel_proof_index');
	if (!jewel.opal) return;

	const count = geometry.getAttribute('position')?.count;
	if (
		jewel.opal.parallax &&
		(!count || geometry.getAttribute('tangent')?.itemSize !== 4 || geometry.getAttribute('tangent')?.count !== count)
	) throw new Error('[ModelManager] Opal native tangent missing');

	if (jewel.opal.heightGradient) {
		const height = geometry.getAttribute(JEWEL_HEIGHT_ATTRIBUTE);
		if (!count || !height || height.itemSize !== 1 || height.count !== count) {
			throw new Error('[ModelManager] Opal before-bake native height missing');
		}
	}
}
