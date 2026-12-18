import { describe, expect, it } from 'vitest';
import {
	BufferGeometry,
	Float32BufferAttribute,
	InterleavedBuffer,
	InterleavedBufferAttribute,
	Uint32BufferAttribute,
	Vector3,
} from 'three';
import {
	mergeWaterFxDomains,
	padWaterFxMergeAttributes,
	restoreWaterFxGeometry,
} from '../../src/materials/water/waterFxGeometry.js';
import { waterFxTextureKeys, type WaterFX } from '../../src/materials/water/waterFx.js';

const config: WaterFX = {
	blend: 'additive',
	shader: 'cd1d929db9a76a43e10b8bfe42bc8abbf6845982',
	requires: [],
	material: Array.from({ length: 35 }, () => [0, 0, 0, 0]),
	textures: Object.fromEntries(waterFxTextureKeys.map((key) => [key, `/native/${key}`])),
};

function fixture() {
	const geometry = new BufferGeometry();
	const interleaved = new InterleavedBuffer(
		new Float32Array([
			0, 0, 0, 0, 0, 1,
			1, 0, 0, 0, 0, 1,
			0, 1, 0, 0, 0, 1,
		]),
		6,
	);
	geometry.setAttribute('position', new InterleavedBufferAttribute(interleaved, 3, 0));
	geometry.setAttribute('normal', new InterleavedBufferAttribute(interleaved, 3, 3));
	geometry.setAttribute('tangent', new Float32BufferAttribute([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4));
	geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
	geometry.setAttribute('_layer_color', new Float32BufferAttribute([1, 0.5, 0.25, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 1], 4));
	geometry.setAttribute('_ue_vertex_index', new Uint32BufferAttribute([0, 1, 2], 1));
	geometry.setIndex(new Uint32BufferAttribute([0, 1, 2], 1));
	return geometry;
}

describe('WaterFX geometry preparation and merging', () => {
	it('binds ueWaterFxColor, detaches interleaved buffers and cleans temporary carrier attributes', async () => {
		const geometry = fixture();
		await restoreWaterFxGeometry(geometry, config);

		expect(geometry.hasAttribute('ueWaterFxColor')).toBe(true);
		expect(geometry.hasAttribute('_layer_color')).toBe(false);
		expect(geometry.hasAttribute('_ue_vertex_index')).toBe(false);
		expect(geometry.userData.isWaterFx).toBe(true);

		const position = geometry.getAttribute('position');
		const normal = geometry.getAttribute('normal');
		expect('isInterleavedBufferAttribute' in position).toBe(false);
		expect('isInterleavedBufferAttribute' in normal).toBe(false);
		expect(Array.from(position.array)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
		expect(Array.from(normal.array)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
	});

	it('strips _water_fx_vertex_index alongside _layer_color', async () => {
		const geometry = fixture();
		geometry.setAttribute('_water_fx_vertex_index', geometry.getAttribute('_ue_vertex_index'));
		geometry.deleteAttribute('_ue_vertex_index');
		await restoreWaterFxGeometry(geometry, config);
		expect(geometry.hasAttribute('ueWaterFxColor')).toBe(true);
		expect(geometry.hasAttribute('_water_fx_vertex_index')).toBe(false);
	});

	it('pads only non-FX slots and records vertexStart/vertexCount/objectCenter for merged FX sections', async () => {
		const fx = fixture();
		await restoreWaterFxGeometry(fx, config);

		const ordinary = new BufferGeometry();
		ordinary.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
		padWaterFxMergeAttributes([ordinary, fx]);
		expect(Array.from(ordinary.getAttribute('ueWaterFxColor').array)).toEqual([0, 0, 0, 0]);

		const merged = new BufferGeometry();
		mergeWaterFxDomains(merged, [ordinary, fx], new Map([[1, new Vector3(5, 6, 7)]]));
		expect(merged.userData.waterFxDomains[0]).toBeUndefined();
		expect(merged.userData.waterFxDomains[1]).toEqual({
			vertexStart: 1,
			vertexCount: 3,
			objectCenter: [5, 6, 7],
		});

		const missing = fixture();
		missing.userData.waterFxGeometry = { domain: 'x6fx-source-streams-lossless-v1' };
		expect(() => padWaterFxMergeAttributes([ordinary, missing])).toThrow('native RGBA carrier required');
	});
});
