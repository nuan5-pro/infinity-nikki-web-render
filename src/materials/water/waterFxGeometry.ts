import {
	BufferAttribute,
	Float32BufferAttribute,
	InterleavedBufferAttribute,
	type BufferGeometry,
	type Vector3,
} from 'three';
import { type WaterFX } from './waterFx.js';
import { bindWaterFxNativeColor } from './waterFxResources.js';

export interface WaterFxMergedDomain {
	vertexStart: number;
	vertexCount: number;
	objectCenter: [number, number, number];
}

/** Bind ueWaterFxColor and detach interleaved attributes before mergeGeometries. */
export async function restoreWaterFxGeometry(geometry: BufferGeometry, config: WaterFX): Promise<void> {
	bindWaterFxNativeColor(geometry);
	geometry.userData.isWaterFx = true;

	for (const name of [
		'position',
		'normal',
		'tangent',
		'uv',
		...(config.material[13]![1] !== 0 ? ['uv1'] : []),
	]) {
		const attribute = geometry.getAttribute(name);
		if (!attribute || !('isInterleavedBufferAttribute' in attribute) || !attribute.isInterleavedBufferAttribute)
			continue;

		const values = new Float32Array(attribute.count * attribute.itemSize);
		for (let i = 0; i < attribute.count; i++) {
			values[i * attribute.itemSize] = attribute.getX(i);
			if (attribute.itemSize > 1) values[i * attribute.itemSize + 1] = attribute.getY(i);
			if (attribute.itemSize > 2) values[i * attribute.itemSize + 2] = attribute.getZ(i);
			if (attribute.itemSize > 3) values[i * attribute.itemSize + 3] = attribute.getW(i);
		}

		geometry.setAttribute(name, new Float32BufferAttribute(values, attribute.itemSize));
	}

	geometry.deleteAttribute('_layer_color');
	geometry.deleteAttribute('_ue_vertex_index');
	geometry.deleteAttribute('_water_fx_vertex_index');
}

/** De-interleave attributes and zero-pad ueWaterFxColor on sibling geometries before mergeGeometries. */
export function padWaterFxMergeAttributes(geometries: BufferGeometry[]): void {
	if (!geometries.some((geometry) => geometry.hasAttribute('ueWaterFxColor'))) return;

	for (const geometry of geometries) {
		for (const [name, attribute] of Object.entries(geometry.attributes)) {
			if (!(attribute instanceof InterleavedBufferAttribute)) continue;

			const data = attribute.data.array.slice(0, attribute.count * attribute.itemSize);
			for (let i = 0; i < attribute.count; i++) {
				for (let lane = 0; lane < attribute.itemSize; lane++) {
					data[i * attribute.itemSize + lane] =
						attribute.data.array[i * attribute.data.stride + attribute.offset + lane]!;
				}
			}

			geometry.setAttribute(name, new BufferAttribute(data, attribute.itemSize, attribute.normalized));
		}

		if (geometry.hasAttribute('ueWaterFxColor')) continue;
		if (geometry.userData.isWaterFx || geometry.userData.waterFxGeometry)
			throw new Error('X6FX native RGBA carrier required before merge padding');

		const count = geometry.getAttribute('position')?.count;
		if (!count) throw new Error('X6FX merge padding needs valid non-FX positions');

		geometry.setAttribute('ueWaterFxColor', new Float32BufferAttribute(new Float32Array(count * 4), 4));
	}
}

export function mergeWaterFxDomains(
	merged: BufferGeometry,
	sections: BufferGeometry[],
	centers: Map<number, Vector3>,
): void {
	const domains: Record<number, WaterFxMergedDomain> = {};
	let vertexStart = 0;

	sections.forEach((section, slot) => {
		const count = section.getAttribute('position')?.count ?? 0;
		const isWaterFx = Boolean(section.userData.isWaterFx || section.userData.waterFxGeometry);
		const center = centers.get(slot);
		if (isWaterFx && center && [center.x, center.y, center.z].every(Number.isFinite)) {
			domains[slot] = {
				vertexStart,
				vertexCount: count,
				objectCenter: center.toArray(),
			};
		}

		vertexStart += count;
	});

	if (Object.keys(domains).length) merged.userData.waterFxDomains = domains;
}
