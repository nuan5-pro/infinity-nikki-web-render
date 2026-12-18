import { describe, expect, it } from 'vitest';
import {
	readWaterFX,
	waterFxActiveInputs,
	waterFxStaticShader,
	waterFxTextureKeys,
	waterFxUniforms,
	type WaterFX,
} from '../../src/materials/water/waterFx.js';

function fixture(blend: WaterFX['blend'] = 'additive'): WaterFX {
	const material = Array.from({ length: 35 }, () => [0, 0, 0, 0]);
	material[27] = [0.1, 0, 0.65, 1.05];
	material[30] = [0, 2, 0.7, 0];
	material[32] = [0, 0, 0, 1];
	material[33] = [1, 0.5, 4, 90];
	material[34] = [200, 0, 1, 0.8];
	return {
		blend,
		material,
		textures: Object.fromEntries(waterFxTextureKeys.map((key) => [key, `/source/${key}`])),
		shader: 'any-shader-id',
		requires: ['native-color-rgba'],
	};
}

describe('captured X6FX fountain program', () => {
	it('validates structural contract without hardcoded shader SHA policing', () => {
		const config = fixture();
		expect(readWaterFX(config)).toBe(config);
		expect(readWaterFX({ ...config, blend: 'translucent' })).not.toBeNull();
		expect(readWaterFX({ ...config, blend: 'masked' })).toBeNull();
		expect(readWaterFX({ ...config, material: config.material.slice(0, 34) })).toBeNull();

		config.material[0]![0] = NaN;
		expect(readWaterFX(config)).toBeNull();
	});

	it('folds material rows into static shader constants for dead-sampler elimination', () => {
		const config = fixture();
		const glsl = waterFxStaticShader(config);
		expect(glsl).toContain('const vec4 fxM[35]=vec4[35](');
		expect(glsl).not.toContain('uniform vec4 fxM[35];');
	});

	it('tracks active samplers from authored rows', () => {
		const active = waterFxActiveInputs(fixture(), false);
		expect(active.textures.has('DissolveMap')).toBe(true);
		expect(active.textures.has('MaskMap')).toBe(true);
		expect(active.textures.has('Cubemap')).toBe(false);
	});

	it('refuses absent active textures instead of faking resources', () => {
		expect(() => waterFxUniforms(fixture(), {})).toThrow('NormalMap');
	});
});
