import { describe, expect, it } from 'vitest';
import { DoubleSide, NearestFilter, NoColorSpace, Scene, ShaderLib, SRGBColorSpace, Texture, type Vector3, type Vector4 } from 'three';
import {
	bindFoliageCycleAtlas,
	createFoliageMaterial,
	disposeFoliageCycleAtlases,
	readFurnitureFoliage,
	type FurnitureFoliage,
} from '../../src/materials/foliage/foliageShader.js';
import { bindPaperMaterial } from '../../src/furniture/paperMaterial.js';
import { CustomDataBuffer } from '../../src/furniture/customData.js';
import type { FurnitureResourceReader } from '../../src/resources/resources.js';
import { applyShadingQuality } from '../../src/runtime/shadingQuality.js';
import { applyFoliageTransmission } from '../../src/materials/foliage/foliageTransmission.js';

function config(maskSRGB: boolean): FurnitureFoliage {
	return {
		family: 'foliage-3tex-array-v02-1',
		version: 1,
		mode: 'static-core-preview',
		sourceAlpha: true,
		textureSRGB: [true, false, maskSRGB, false, false],
		color: [1, 1, 1],
		colorBack: [1, 1, 1],
		gradient: [1, 1, 1],
		separateTint: 0,
		roughnessFront: [0.2, 0.8],
		roughnessBack: [0.3, 0.9],
		specular: [0.1, 1, 1.7, 0.8],
		ao: [0.4, 1],
		metallic: 0,
		uvScale: 1,
		normalFlatness: 0,
		cutoff: 0.3333,
		emissive: [0, 0, 0],
		emissiveBaseColor: 0,
	};
}

function homeConfig(): FurnitureFoliage {
	return {
		...config(false),
		family: 'foliage-home-array-st9',
		sourceAlpha: false,
		nearest: [true, true, true, true, true],
		home: {
			vertexMask: 'source-red',
			tintStrength: 0.5,
			hue: 0.2,
			opacityMask: 0.8,
			specularTexture: true,
			specularUv: 3,
			specularChannel: [0, 1, 0],
			specularIntensity: [0.06, 0.06],
			gradient: { grid: [3, 2], params: [0, 1.5, 0.2, 0], raw: 1 },
		},
	};
}

describe('native foliage role transfer', () => {
	it.each(['original', 'performance', 'economy'] as const)('uses the selected raw array D before tint for transmission in %s', (quality) => {
		const texture = new Texture();
		const material = createFoliageMaterial(config(false), texture, texture, texture);
		material.userData.render = { foliageTransmission: { model: 'mask-step', colorA: [.1, .2, .3], colorB: [.4, .5, .6], baseColorInfluence: 1, stepMask: 1, threshold: .5, singleSided: 0, mask: { role: 'O', uvScale: 1 } } };
		applyFoliageTransmission(material, texture);
		applyShadingQuality(material, quality, 'foliage');
		const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		material.onBeforeCompile(shader as never, undefined as never);
		const fragment = shader.fragmentShader;
		expect(fragment).toContain('texture2D( map, vFoliageUv )');
		expect(fragment.indexOf('foliageTransmissionAlbedo=sampledDiffuseColor.rgb;')).toBeLessThan(fragment.indexOf('diffuseColor.rgb = clamp(foliageAlbedo * foliageTint'));
		expect(fragment).toContain('textureGrad(foliageTransmissionMask,foliageSssUv,foliageSssDx,foliageSssDy)');
		material.dispose();
		texture.dispose();
	});
	it.each(['original', 'performance', 'economy'] as const)('keeps authored orientation when %s disables normal-map sampling', (quality) => {
		for (const input of [config(false), homeConfig()]) {
			const texture = new Texture();
			const material = createFoliageMaterial(input, texture, texture, texture, texture, texture);
			applyShadingQuality(material, quality, 'foliage');
			const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
			material.onBeforeCompile(shader as never, undefined as never);
			const fragment = shader.fragmentShader;
			expect(fragment).toContain('#if !defined(USE_NORMALMAP_TANGENTSPACE) && !defined(USE_NORMALMAP_OBJECTSPACE)');
			expect(fragment).toContain('normal *= faceDirection;\n#endif\n#else');
			// Native mapped normals flatten toward +Z before applying faceDirection.
			expect(fragment).toContain('mix(foliageNormal, vec3(0.0, 0.0, 1.0), foliageNormalFlatness) * faceDirection');
			if (quality !== 'original') expect(fragment).toContain('#undef USE_NORMALMAP_TANGENTSPACE');
			if (quality === 'economy') expect(fragment).toContain('#define EDITOR_SIMPLE_FOLIAGE');
			material.dispose();
			texture.dispose();
		}
	});

	for (const srgb of [false, true]) {
		it(`preserves the independently sampled mask transfer (${srgb}) without changing shared textures`, () => {
			const diffuse = new Texture();
			const normal = new Texture();
			const mask = new Texture();
			const material = createFoliageMaterial(config(srgb), diffuse, normal, mask);
			expect(material.map!.colorSpace).toBe(SRGBColorSpace);
			expect(material.normalMap!.colorSpace).toBe(NoColorSpace);
			expect(material.aoMap!.colorSpace).toBe(srgb ? SRGBColorSpace : NoColorSpace);
			expect(mask.colorSpace).toBe(NoColorSpace);
			expect(material.aoMap).not.toBe(mask);
			expect(material.userData.foliage.roughnessFront).toEqual([0.2, 0.8]);
			material.dispose();
			diffuse.dispose();
			normal.dispose();
			mask.dispose();
		});
	}

	it('rejects malformed transfer flags', () => {
		expect(readFurnitureFoliage({ ...config(true), textureSRGB: [true, false] })).toBeNull();
		expect(readFurnitureFoliage({ ...config(true), textureSRGB: [true, false, 1, false, false] })).toBeNull();
	});

	it('keeps native normal RG until after its sRGB sample, then converts handedness once', () => {
		const source = new Texture();
		const p = config(false);
		p.textureSRGB![1] = true;

		const material = createFoliageMaterial(p, source, source, source, null, null, {
			normalEncoding: 'native-rg',
		});

		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		material.onBeforeCompile(shader as never, undefined as never);
		expect(material.normalMap!.colorSpace).toBe(SRGBColorSpace);
		expect(shader.fragmentShader).toContain('foliageNormalRG.y = -foliageNormalRG.y;');
		expect(shader.fragmentShader.indexOf('texture2D(normalMap, vFoliageUv)')).toBeLessThan(
			shader.fragmentShader.indexOf('foliageNormalRG.y = -foliageNormalRG.y;'),
		);
		material.dispose();
		source.dispose();
	});

	it.each(['ordinary', 'home', 'uco'] as const)('rejects %s coverage before mask/tint shading with original coordinate gradients', (mode) => {
		const source = new Texture();
		const input = mode === 'ordinary' ? config(false) : homeConfig();
		if (mode === 'uco') input.home!.coverage = { mode: 'uco-static-noise-zero', cutoff: 0.4 };
		const material = createFoliageMaterial(input, source, source, source, source, source);
		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, undefined as never);
			const fragment = shader.fragmentShader;
			const coverage = fragment.indexOf(
				mode === 'ordinary'
					? '#include <alphatest_fragment>'
					: mode === 'uco'
						? 'float foliageUcoCoverage ='
						: 'if (diffuseColor.a < foliageCoverageCutoff) discard;',
			);
			expect(coverage).toBeGreaterThan(0);
			expect(fragment.indexOf('vec4 sampledDiffuseColor =')).toBeLessThan(coverage);
			expect(fragment.indexOf('dFdx(vFoliageUv)')).toBeLessThan(coverage);
			expect(fragment.indexOf('#include <alphamap_fragment>')).toBeLessThan(coverage);
			expect(coverage).toBeLessThan(fragment.indexOf('textureGrad(foliageMaskMap,'));
			expect(fragment.indexOf('foliageSpecular = clamp(')).toBeLessThan(fragment.indexOf('diffuseColor.rgb *= vFoliageHighlight;'));
			expect(material.side).toBe(DoubleSide);
			expect(material.alphaTest).toBe(input.home ? input.cutoff / input.home.opacityMask : input.cutoff);
			if (input.home) {
				for (const coordinate of ['foliageAtlasUv', 'foliageAtlasUvB', 'vFoliageSpecularUv']) {
					expect(fragment.indexOf(`dFdx(${coordinate})`)).toBeGreaterThan(0);
					expect(fragment.indexOf(`dFdx(${coordinate})`)).toBeLessThan(coverage);
				}
				expect(material.aoMap!.minFilter).toBe(NearestFilter);
				expect(material.aoMap!.generateMipmaps).toBe(false);
			}
		} finally {
			material.dispose();
			source.dispose();
		}
	});

	it('keeps Paper array layers separate from the two-dimensional mask gradients', () => {
		const source = new Texture();
		source.userData.paperLayer = 'raw';
		const material = createFoliageMaterial(config(false), source, null, source);
		material.userData.textureInputs = { O: { paperLayer: 'raw' } };
		material.userData.render = { foliageTransmission: { model: 'mask-step', colorA: [1, 0, 0], colorB: [0, 1, 0], baseColorInfluence: 1, stepMask: 0, threshold: .5, singleSided: 0, mask: { role: 'O', uvScale: 1 } } };
		applyFoliageTransmission(material, source);
		const buffer = new CustomDataBuffer([1], 1, 64);
		bindPaperMaterial(material, buffer);
		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, undefined as never);
			expect(shader.fragmentShader).toContain('uniform highp sampler2DArray foliageMaskMap;');
			expect(shader.fragmentShader).toContain('uniform highp sampler2DArray foliageTransmissionMask;');
			expect(shader.fragmentShader).toMatch(/textureGrad\(foliageTransmissionMask, vec3\(\s*foliageSssUv, [^\n]+\),foliageSssDx,foliageSssDy\)/);
			expect(shader.fragmentShader).toMatch(/textureGrad\(foliageMaskMap, vec3\(\s*vFoliageUv, [^\n]+\), foliageUvDx, foliageUvDy\)/);
			expect(shader.fragmentShader.indexOf('dFdx(vFoliageUv)')).toBeLessThan(shader.fragmentShader.indexOf('if ( diffuseColor.a < alphaTest ) discard;'));
		} finally {
			buffer.dispose();
			material.dispose();
			source.dispose();
		}
	});

	it.each([false, true])('retains its one-mip cycle atlas, with additive glow=%s', async (cycleGlow) => {
		const input = homeConfig();
		delete input.home!.gradient;
		input.home!.specularTexture = false;
		input.home!.specularConstant = [0, 0.06, 0];
		input.home!.cycle = {
			uv: 1,
			width: 2,
			nightIndex: 0,
			useRaw: 1,
			raw: 1,
			atlas: {
				width: 2,
				height: 2,
				resource: 'r-0000000000000000',
				byteOffset: 0,
				byteLength: 32,
				nearest: false,
				addressX: 'TA_Wrap',
				addressY: 'TA_Clamp',
			},
		};
		if (cycleGlow) {
			input.home!.glow = {
				day: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
				night: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
				uvSelect: [1, 0, 0, 0],
				tile: 1,
				maskTile: 2,
				addToCycle: true,
				speeds: [0, 0, 0.1, 0.1],
				breathSpeed: 0.1,
				params: [8, 1, 0.2, 1],
				mask: [1, 0],
				textureSRGB: [false, false],
				nearest: [false, false],
			};
		}
		let atlas: Texture | undefined;
		const resources: FurnitureResourceReader = {
			read: async () => new Uint8Array(32),
			texture: async (_key, load) => {
				atlas = await load();
				return atlas;
			},
		};
		await bindFoliageCycleAtlas(input.home!.cycle.atlas, resources);
		const source = new Texture();
		const material = createFoliageMaterial(input, source, source, source, null, null, { glow: source, glowMask: source });
		const shader = {
			uniforms: {} as Record<string, { value: Texture }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, undefined as never);
			const fragment = shader.fragmentShader;
			const coverage = fragment.indexOf('if (diffuseColor.a < foliageCoverageCutoff) discard;');
			expect(fragment.indexOf('dFdx(foliageCycleUv)')).toBeLessThan(coverage);
			expect(coverage).toBeLessThan(fragment.indexOf('textureGrad(foliageTintMap, foliageCycleUv,'));
			expect(fragment).not.toContain('dFdx(vFoliageSpecularUv)');
			expect(shader.uniforms.foliageTintMap!.value.generateMipmaps).toBe(false);
			if (cycleGlow) {
				expect(fragment.indexOf('dFdx(foliageGlowMaskUv)')).toBeLessThan(coverage);
				expect(fragment.match(/textureGrad\(foliageGlow(?:Mask)?Map,/g)).toHaveLength(2);
				expect(fragment).toContain('foliageCycleBase + foliageGlowContribution');
				expect(fragment).toContain('vec3 foliageEmission = foliageCycleBase;');
			}
		} finally {
			material.dispose();
			source.dispose();
			disposeFoliageCycleAtlases(resources);
			atlas?.dispose();
		}
	});

	it('preserves mipmap alpha coverage, neutral UCO coverage, and economy canopy shading', () => {
		const source = new Texture();
		const mipMat = createFoliageMaterial(config(false), source, source, source);
		applyShadingQuality(mipMat, 'economy', 'foliage');
		const mipShader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		mipMat.onBeforeCompile(mipShader as never, undefined as never);
		expect(mipMat.map!.anisotropy).toBe(4);
		expect(mipShader.fragmentShader).toContain('diffuseColor.a *= 1.0 + foliageMip * 0.35;');
		expect(mipShader.fragmentShader).toContain('float foliageNormalLen = length( vNormal );');
		expect(mipShader.fragmentShader).toContain('normal *= faceDirection;\nvec3 nonPerturbedNormal = normal;');
		expect(mipShader.fragmentShader).not.toContain('#ifndef EDITOR_SIMPLE_FOLIAGE\n#ifdef USE_AOMAP');
		expect(mipShader.fragmentShader).toContain('clamp(mix(max(foliageAoRange.x, 0.28), foliageAoRange.y, vFoliageAlpha), 0.0, 1.0)');
		expect(mipShader.fragmentShader).toContain('float roughnessFactor = clamp(mix(foliageRoughnessFront.x, foliageRoughnessFront.y, 0.90), 0.78, 1.0);');
		expect(mipShader.fragmentShader).toContain('foliageSpecular = clamp(0.5 * (foliageSpecularRange.x + foliageSpecularRange.y) * foliageSpecularRange.w * 0.08, 0.0, 0.12);');
		expect(mipMat.customProgramCacheKey()).toContain('furniture_foliage-3tex-array-v02-1_v7_');
		mipMat.dispose();

		const ucoStatic = homeConfig();
		ucoStatic.nearest = [false, false, false, false, false];
		ucoStatic.home!.coverage = { mode: 'uco-static-noise-zero', cutoff: 0.5 };
		const staticMat = createFoliageMaterial(ucoStatic, source, source, source, source, source);
		const staticShader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		staticMat.onBeforeCompile(staticShader as never, undefined as never);
		expect(staticShader.fragmentShader).toContain('float foliageUcoCoverage = clamp(4.0 * (diffuseColor.a - 0.5), 0.0, 1.0);');
		expect(staticShader.fragmentShader.indexOf('diffuseColor.a *= 1.0 + foliageMip * 0.35;')).toBeLessThan(
			staticShader.fragmentShader.indexOf('float foliageUcoCoverage ='),
		);
		staticMat.dispose();

		const ucoView = homeConfig();
		ucoView.home!.coverage = { mode: 'uco-view-noise-zero', cutoff: 0.005 };
		const viewMat = createFoliageMaterial(ucoView, source, source, source, source, source);
		const viewShader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		viewMat.onBeforeCompile(viewShader as never, undefined as never);
		expect(viewShader.fragmentShader).toContain('clamp(4.0 * (diffuseColor.a * (1.0 - 0.5 * leafEdge * leafEdge) - 0.5), 0.0, 1.0)');
		expect(viewShader.fragmentShader).not.toContain('foliageMip');
		viewMat.dispose();
		source.dispose();
	});

	it('switches home.cycle and home.glow between day and night via scene.userData.homeDayWeight', async () => {
		const atlasDesc = {
			width: 2,
			height: 2,
			resource: 'r-0000000000000001',
			byteOffset: 0,
			byteLength: 32,
			nearest: false,
			addressX: 'TA_Clamp' as const,
			addressY: 'TA_Clamp' as const,
		};
		let atlas: Texture | undefined;
		const resources: FurnitureResourceReader = {
			read: async () => new Uint8Array(32),
			texture: async (_key, load) => {
				atlas = await load();
				return atlas;
			},
		};
		await bindFoliageCycleAtlas(atlasDesc, resources);

		const input = homeConfig();
		delete input.home!.gradient;
		input.home!.specularTexture = false;
		input.home!.specularConstant = [0, 0.06, 0];
		input.home!.specularIntensity = [0.5, 1.5];
		input.home!.cycle = { uv: 1, width: 2, nightIndex: 1, useRaw: 0, raw: 0, atlas: atlasDesc };
		input.home!.glow = {
			day: [[10, 6, 4], [1, 1, 1], [0, 0, 0]],
			night: [[2, 1, 3], [0, 0, 0], [0, 0, 0]],
			uvSelect: [1, 0, 0, 0],
			tile: 1,
			speeds: [0, 0, 0, 0],
			breathSpeed: 0.1,
			params: [1, 1, 0, 0],
			mask: [1, 0],
			textureSRGB: [false, false],
			nearest: [false, false],
		};

		const source = new Texture();
		const material = createFoliageMaterial(input, source, source, source, null, null, { glow: source, glowMask: source });
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		const neutral = homeConfig();
		delete neutral.home!.gradient;
		neutral.home!.specularTexture = false;
		neutral.home!.specularConstant = [0, 0.06, 0];
		neutral.home!.cycle = { uv: 1, width: 2, nightIndex: 32, useRaw: 0, raw: 0, atlas: atlasDesc };
		const neutralMat = createFoliageMaterial(neutral, source, source, source);
		const neutralShader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, undefined as never);
			// Home glow stays active even under EDITOR_SIMPLE_FOLIAGE (BM LOW) and compresses extreme HDR glow cleanly.
			expect(shader.fragmentShader).not.toContain('#ifndef EDITOR_SIMPLE_FOLIAGE\nvec3 foliageEmission =');
			expect(shader.fragmentShader).toContain('foliageGlowContribution /= 1.0 + 0.30 * foliageGlowMax;');
			expect(shader.fragmentShader).toContain('foliageEmission *= mix(vec3(1.0), foliageCycleBase, foliageGlowParams.w);');
			expect(shader.fragmentShader).toContain('float roughnessFactor = clamp(mix(foliageRoughnessFront.x, foliageRoughnessFront.y, foliagePacked.r), 0.72, 1.0);');
			expect(shader.fragmentShader).toContain('if (foliageLumaOut > 0.065)');
			expect(shader.fragmentShader).toContain('material.specularF90 *= 0.45;');
			const params = shader.uniforms.foliageCycleParams!.value as Vector4;
			const glow = shader.uniforms.foliageGlowColors!.value as Vector3[];
			const glowExp = shader.uniforms.foliageGlowExposure!;
			const specInt = shader.uniforms.foliageSpecularIntensity!;
			// Default before render and when homeDayWeight is undefined -> daytime (row 0, day glow, day specular)
			expect(params.y).toBe(0);
			expect(glow[0]!.toArray()).toEqual([10, 6, 4]);
			expect(glowExp.value).toBeCloseTo(0.42, 5);
			expect(specInt.value).toBeCloseTo(0.5, 5);

			const scene = new Scene();
			material.onBeforeRender({} as never, scene, {} as never, {} as never, {} as never, null as never);
			expect(params.y).toBe(0);
			expect(glow[0]!.toArray()).toEqual([10, 6, 4]);
			expect(glowExp.value).toBeCloseTo(0.42, 5);
			expect(specInt.value).toBeCloseTo(0.5, 5);

			scene.userData.homeDayWeight = 0;
			material.onBeforeRender({} as never, scene, {} as never, {} as never, {} as never, null as never);
			expect(params.y).toBe(1);
			expect(glow[0]!.toArray()).toEqual([2, 1, 3]);
			expect(glowExp.value).toBeCloseTo(0.55, 5);
			expect(specInt.value).toBeCloseTo(1.5, 5);

			scene.userData.homeDayWeight = 0.5;
			material.onBeforeRender({} as never, scene, {} as never, {} as never, {} as never, null as never);
			expect(params.y).toBeCloseTo(0.5, 5);
			expect(glow[0]!.toArray()).toEqual([6, 3.5, 3.5]);
			expect(glowExp.value).toBeCloseTo(0.485, 5);
			expect(specInt.value).toBeCloseTo(1.0, 5);

			// Neutral master-default row 32 stays 32 during daytime
			neutralMat.onBeforeCompile(neutralShader as never, undefined as never);
			const neutralParams = neutralShader.uniforms.foliageCycleParams!.value as Vector4;
			expect(neutralParams.y).toBe(32);
			scene.userData.homeDayWeight = 1;
			neutralMat.onBeforeRender({} as never, scene, {} as never, {} as never, {} as never, null as never);
			expect(neutralParams.y).toBe(32);
		} finally {
			material.dispose();
			neutralMat.dispose();
			source.dispose();
			disposeFoliageCycleAtlases(resources);
			atlas?.dispose();
		}
	});
});
