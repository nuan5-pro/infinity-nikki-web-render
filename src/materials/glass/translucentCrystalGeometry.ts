import type { BufferGeometry, Material } from 'three';
import type { FurnitureTranslucentCrystal } from './translucentCrystalShader.js';

export function restoreTranslucentCrystalGeometryProof(geometry: BufferGeometry, _material: Material, profile: FurnitureTranslucentCrystal): void {
	geometry.deleteAttribute('_crystal_proof_index');

	const count = geometry.getAttribute('position')?.count;
	for (const name of [
		'position',
		'normal',
		'tangent',
		...profile.requiredUv.map((uv) => (uv === 0 ? 'uv' : `uv${uv}`)),
	]) {
		const attribute = geometry.getAttribute(name);
		const size = name === 'tangent' ? 4 : name === 'position' || name === 'normal' ? 3 : 2;
		if (!count || !attribute || attribute.itemSize !== size || attribute.count !== count) {
			throw new Error(`[ModelManager][Crystal] native ${name} stream missing`);
		}
	}

	geometry.userData.ueTranslucentCrystalProof = true;
}

export function mergeTranslucentCrystalGeometryProofs(geometry: BufferGeometry, sources: BufferGeometry[]): void {
	if (sources.some((source) => source.userData.ueTranslucentCrystalProof)) {
		geometry.userData.ueTranslucentCrystalProof = true;
	}
}
