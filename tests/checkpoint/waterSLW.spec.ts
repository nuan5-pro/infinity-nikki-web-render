import { describe, expect, it } from 'vitest';
import native from './fixtures/waterSLWFountain.json';
import {
	readWaterSLW,
	waterSLWShader,
	waterSLWUniforms,
	type WaterSLW,
} from '../../src/materials/water/waterSLW.js';

const source = native as WaterSLW;

describe('captured wavy SLW sampling core', () => {
	it('preserves the complete native finite parameter transport', () => {
		expect(readWaterSLW(source)).toBe(source);
		expect(source.detailIntensity[0]).toBe(11);
		expect(source.directionalShape[0][0]).toBe(-5);
		expect(source.waveSpeed[1]).toBe(2);
		expect(readWaterSLW({ ...source, iterations: 65 })).toBeNull();
		expect(readWaterSLW({ ...source, iterations: 1.5 })).toBeNull();
		expect(
			readWaterSLW({
				...source,
				directional: [
					[1, 2],
					[3, 4],
				],
			}),
		).toBeNull();
		expect(readWaterSLW({ ...source, finalFlatten: NaN })).toBeNull();

		const uniforms = waterSLWUniforms(source);
		expect(uniforms.waterSLWDirectional0).toEqual({ value: source.directional[0] });
		expect(uniforms.waterSLWDetailIntensity).toEqual({ value: [11, 1] });
		expect(uniforms).not.toHaveProperty('waterSLWDirectional');
	});

	it('consumes four real RG samples, ordered RNM and authored flatten only', () => {
		expect(waterSLWShader.match(/texture2D\(waterSLWBaseNormal/g)).toHaveLength(2);
		expect(waterSLWShader.match(/texture2D\(waterSLWDetailNormal/g)).toHaveLength(2);
		expect(waterSLWShader).toContain('waterSLWRNM(d2, d1)');
		expect(waterSLWShader).toContain('displacement.xy * waterSLWVelocity.y');
		expect(waterSLWShader).toContain('float steepness = clamp(shape.y * 0.25, -0.35, 0.35);');
		expect(waterSLWShader).toContain('float amplitudeScale = mix(0.5, waterSLWMainHeight, nearWeight) * 0.25;');
		expect(waterSLWShader).toContain('min(waterSLWDetailIntensity, vec2(1.2))');
		expect(waterSLWShader).toContain('dot(sourceTBN[0], procedural)');
		expect(waterSLWShader).not.toMatch(/normalIntensity|FlowIntensity|baseColor|coverage|alpha|WaterBaseColor/);
	});
});
