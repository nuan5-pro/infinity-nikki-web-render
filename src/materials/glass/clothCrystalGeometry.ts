import { Float32BufferAttribute, type BufferGeometry } from 'three';

export const CLOTH_CRYSTAL_LOCAL = 'ggPrimitiveLocal';

/** The native glint hash uses the primitive's own centimetres, before furniture assembly. */
export function setClothCrystalLocal(geometry: BufferGeometry) {
	const pos = geometry.getAttribute('position');
	if (!pos || geometry.getAttribute('tangent')?.itemSize !== 4 || geometry.getAttribute('tangent').count !== pos.count)
		throw new Error('[ClothCrystal] source POSITION and signed tangent required');
	const local = new Float32Array(pos.count * 3);
	for (let i = 0; i < pos.count; i++) {
		local[i * 3] = pos.getX(i) * 100;
		local[i * 3 + 1] = pos.getZ(i) * 100;
		local[i * 3 + 2] = pos.getY(i) * 100;
	}
	geometry.setAttribute(CLOTH_CRYSTAL_LOCAL, new Float32BufferAttribute(local, 3));
}
