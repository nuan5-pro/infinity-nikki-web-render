import { describe, expect, it } from 'vitest';
import { ShaderLib, Texture } from 'three';
import {
	readWaterCommon,
	waterCommonShader,
	waterCommonUniforms,
	waterNatureCausticsShader,
	readWaterCaustics,
	type WaterCommon,
} from '../../src/materials/water/waterCommon.js';
import {
	createWaterMaterial,
	type FurnitureWater,
} from '../../src/materials/water/waterShader.js';

const common: WaterCommon = {
	baseWave01: [-0.45, -0.5, 100, 50],
	baseWave02: [0.5, 0.5, 100, 50],
	detailWave01: [0.5, -0.01, 600, 600],
	detailWave02: [-0.5, -0.5, 600, 600],
	waveSpeed: [0.005, 0.01],
	distanceFade: [1723.5403, 1 / 1181.6653, 8995.371, 1 / 10586.287],
	baseIntensity: [0.5, 0.2],
	detailIntensity: [0.5, 0.5],
	normalFlatten: [0, 0, 0.2],
	heightFade: [1549.5503, 1 / 1669.0197, 0, 0],
	horizon: [0, 0.07, 1],
	finalFlatten: 0,
	normalIntensity: 0.75,
	causticsProject: [0.5, 0.5, 1 / 130],
	causticsAtlas: [4, 4, 0.5, 1 / 500],
	causticsLight: [0.3, 0.1, 0.2, 1],
	causticsDark: 0.1,
	selectionColor: [0, 0, 0, 0],
};

function baseWater(): FurnitureWater {
	return {
		family: 'translucent-water',
		core: 'common-trans',
		absorption: [0.017, 0.013, 0.014],
		scattering: [0.00013, 0.0002, 0.00019],
		proxyDepth: 20,
		transmittance: 1,
		baseAlpha: 1,
		alphaBlend: 0,
		alphaPower: 1,
		alphaFresnel: [0, 1],
		tint: [1, 1, 1],
		emissive: [0, 0, 0],
		textureSRGB: [false, false, false, true],
		textureMipmaps: [false, true, true, false],
		color: [0.2, 0.4, 0.5],
		baseBrightness: 1,
		basePower: 1,
		opacity: [0.2, 0.5],
		coverage: 0.5,
		metalness: 0,
		roughness: 0.05,
		f0: 0.04,
		normalStrength: 1,
		uv: [1, 1, 0, 0],
		normalUv: [1, 1, 0, 0],
		flow: [0, 0],
		normalFlow: [0, 0],
		ripple: [0, 0],
	};
}

describe('captured CommonTrans sampling core', () => {
	it('retains finite source fields without appearance clamps', () => {
		expect(readWaterCommon(common)).toBe(common);
		expect(readWaterCommon({ ...common, normalIntensity: 2 })).not.toBeNull();
		expect(readWaterCommon({ ...common, baseWave01: [1, 2] })).toBeNull();
		expect(readWaterCommon({ ...common, causticsDark: NaN })).toBeNull();
		expect(waterCommonUniforms(common).waterCommonNormalIntensity).toEqual({ value: 0.75 });
	});

	it('has four RG normal samples and a distinct linearized atlas consumer', () => {
		expect(waterCommonShader.match(/texture2D\(waterCommonBaseNormal/g)).toHaveLength(2);
		expect(waterCommonShader.match(/texture2D\(waterCommonDetailNormal/g)).toHaveLength(2);
		expect(waterCommonShader.match(/texture2D\(waterCommonCausticsTex/g)).toHaveLength(1);
		expect(waterCommonShader).toContain('waterCommonRNM(d2, d1)');
		expect(waterCommonShader).not.toContain('mix(n, vec3(0.0, 0.0, 1.0), waterCommonNormalIntensity)');
		expect(waterCommonShader).toContain('mix(n, vec3(0.0, 0.0, 1.0), waterCommonFinalFlatten)');
		expect(waterCommonShader).not.toMatch(/waterColor|WaterBaseColor|coverage|alpha|pow\(caustic/);
	});

	it('keeps Nature behind-water transport separate from Common emission', () => {
		const nature = {
			causticsProject: [0, 0, 1 / 451] as [number, number, number],
			causticsAtlas: [4, 4, 1, 1 / 200] as [number, number, number, number],
			brightness: 6,
		};

		expect(readWaterCaustics(nature)).toBe(nature);
		expect(readWaterCaustics({ ...nature, brightness: Infinity })).toBeNull();
		expect(waterNatureCausticsShader).toContain('waterCausticsSourceUV');
		expect(waterNatureCausticsShader).not.toMatch(/SelectionColor|CausticsDark|edge/);
	});

	it('wires waterCommonCausticsEmission and waterNatureColorScaleBehindWater into compiled water fragment shaders', () => {
		const tex = new Texture();
		const commonMat = createWaterMaterial(
			{
				...baseWater(),
				core: 'common-trans',
				family: 'translucent-water',
				common: { ...common, detailIntensity: [11, 1] },
			},
			null,
			tex,
			undefined,
			tex,
			tex,
		);
		const commonShader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		commonMat.onBeforeCompile(commonShader as never, undefined as never);
		expect(commonShader.uniforms.waterCommonCausticsTex?.value).toBeInstanceOf(Texture);
		expect(commonShader.uniforms.waterCommonDetailIntensity?.value).toEqual([1.2, 1]);
		expect(commonShader.fragmentShader).toContain('vec3 waterDirectSun = vec3(0.0);');
		expect(commonShader.fragmentShader).toContain(
			'vec3 waterBaseColor = clamp(mix(waterRawColor, waterBehind, waterWeight), 0.0, 1.0);',
		);
		expect(commonShader.fragmentShader).toContain(
			'float waterNativeAlpha = clamp(waterLoss * waterCommonEdge * clamp(waterDepthTrans, 0.0, 0.99), 0.0, 1.0);',
		);
		expect(commonShader.fragmentShader).toContain('waterEmission = waterCommonLight * waterBaseColor;');
		expect(commonShader.fragmentShader).toContain('#ifndef USE_SHADOWMAP');
		expect(commonShader.fragmentShader).toContain('vec3 waterCommonDirectSpec = reflectedLight.directSpecular / (vec3(1.0) + 0.45 * reflectedLight.directSpecular);');
		expect(commonShader.fragmentShader).toContain('reflectedLight.directDiffuse * 0.09 + reflectedLight.indirectDiffuse * 1.25');
		expect(commonShader.fragmentShader).toContain('vec3 waterReflection = waterCommonDirectSpec + reflectedLight.indirectSpecular * 1.15;');
		expect(commonShader.fragmentShader).toContain('clamp(waterDirectSun * RECIPROCAL_PI * 0.14, vec3(0.0), vec3(0.16)) * waterCommonNoShadow');
		expect(commonShader.fragmentShader).toContain('waterCommonCausticsEmission(');
		expect(commonShader.fragmentShader).toContain('waterCausticsBehindCm, vWaterObjectCenterZ, waterBedLight, waterCausticsDepthCm, waterCausticsEdge, waterTime');
		expect(commonShader.fragmentShader).toContain('waterCommonSunScale');
		expect(commonShader.fragmentShader).toContain('outgoingLight = waterStraight;');
		expect(commonShader.fragmentShader).not.toContain('waterPremultiplied / waterCoverage');
		commonMat.dispose();

		const natureMat = createWaterMaterial(
			{
				...baseWater(),
				core: 'nature-pool',
				family: 'single-layer-water',
				caustics: {
					causticsProject: [0, 0, 1 / 451],
					causticsAtlas: [4, 4, 1, 1 / 200],
					brightness: 6,
				},
				nature: {
					dustUv: [1, 1, 0, 0],
					dustSpeed: [0, 0],
					dustBrightness: 1,
					noise: [1, 0, 1],
					nebulaUv: [1, 1, 0, 0],
					nebulaBrightness: 1,
					flowUv: [1, 1, 0, 0],
					flow: [0, 0, 0, 0],
					hue: 0,
					circle: [0.5, 0.5, 1, 1],
					depth: [0, 1, 0, 1],
					opacity: 0.2,
					surfaceOpacity: [0, 0.8],
					anisotropy: 0,
				},
			},
			tex,
			tex,
			undefined,
			tex,
			tex,
			tex,
		);
		const natureShader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		natureMat.onBeforeCompile(natureShader as never, undefined as never);
		expect(natureShader.uniforms.waterNatureCausticsTex?.value).toBeInstanceOf(Texture);
		expect(natureShader.fragmentShader).toContain('vec3 waterCausticsScale = waterNatureColorScaleBehindWater(');
		expect(natureShader.fragmentShader).toContain('waterDestination * min(max(waterCausticsScale - vec3(1.0), vec3(0.0)), vec3(1.2)) * (waterDirectSun * RECIPROCAL_PI * (0.008 * waterSlwSunScale))');
		expect(natureShader.fragmentShader).not.toContain('waterScatter * waterCausticsScale');
		natureMat.dispose();
		tex.dispose();
	});
});
