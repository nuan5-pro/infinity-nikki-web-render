import { describe, expect, it } from 'vitest';
import { AdditiveBlending, ClampToEdgeWrapping, LinearFilter, NoColorSpace, SRGBColorSpace, ShaderLib, Texture } from 'three';
import {
	createBubbleNativeMaterial,
	readBubbleNative,
	type FurnitureBubbleNative,
} from '../../src/materials/effects/bubbleNativeShader.js';
import {
	createEffectMultiMaterial,
	readFurnitureEffectMulti,
	type FurnitureEffectMulti,
} from '../../src/materials/effects/effectMultiShader.js';
import {
	createEffectNeonMaterial,
	readFurnitureEffectNeon,
	type FurnitureEffectNeon,
} from '../../src/materials/effects/effectNeonShader.js';
import {
	createEffectDiamondMaterial,
	readFurnitureEffectDiamond,
	type FurnitureEffectDiamond,
} from '../../src/materials/effects/effectDiamondShader.js';
import {
	createEffectMaterial,
	readFurnitureEffect,
	type FurnitureEffect,
} from '../../src/materials/effects/effectShader.js';

function fixture(): FurnitureEffect {
	return {
		family: 'effect-base',
		version: 1,
		vertexMask: 'none',
		textureSRGB: [true, false, true, true],
		textureNearest: [false, false, false, false],
		base: {
			color: [1, 1, 1],
			baseUv: [1, 1, 0, 0],
			secondUv: [1, 1, 0, 0],
			alphaUv: [1, 1, 0, 0],
			uvBlend: [0, 0, 0],
			rotation: [0, 0, 0],
			clamp: [0, 0, 0, 0],
			baseChannel: [0, 0, 0, 1],
			alphaChannel: [0, 1, 0, 0],
			baseRefine: [1, 1, 1, 0],
			secondControl: [0, 1],
			alpha: [1, 1, 1, 1],
			baseAdd: 0,
			secondAdd: 0,
			clothAlpha: 1,
		},
	};
}

function shaderSource(material: ReturnType<typeof createEffectMaterial>) {
	const shader = {
		uniforms: {},
		vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
		fragmentShader: '#include <common>\n#include <map_fragment>\n#include <alphamap_fragment>',
	};

	material.onBeforeCompile(shader as never, {} as never);
	return shader;
}

describe('EffectBase native noise', () => {
	it('retains three samples for the existing zero-noise contract', () => {
		const material = createEffectMaterial(fixture(), new Texture(), new Texture(), new Texture());
		const shader = shaderSource(material);
		expect(shader.fragmentShader.match(/texture2D\(/g)).toHaveLength(3);
		expect(shader.fragmentShader).not.toContain('effectNoise1');
		material.dispose();
	});

	it('binds mip-zero native noise without mutating source textures', () => {
		const effect = fixture();
		effect.base!.noise = {
			uv: [
				[2, 3, 0.1, 0.2],
				[4, 5, 0, 0],
			],
			uvBlend: 0.25,
			offset: -0.5,
			strength: 0.001,
			amount: [1, 2, 0.5],
			srgb: [true, false],
			nearest: [false, false],
			wrap: [
				['TA_Clamp', 'TA_Wrap'],
				['TA_Wrap', 'TA_Wrap'],
			],
		};
		expect(readFurnitureEffect(effect)).toBe(effect);

		const source = new Texture();
		source.colorSpace = NoColorSpace;

		const material = createEffectMaterial(effect, new Texture(), new Texture(), new Texture(), source, source);
		const shader = shaderSource(material);
		const uniforms = shader.uniforms as Record<string, { value: Texture }>;
		expect(shader.fragmentShader.match(/texture2D\(/g)).toHaveLength(5);
		expect(shader.fragmentShader).toContain('(texture2D(effectNoise2, effectNuv2).r + effectNoiseOffset)) * effectNoiseStrength');
		expect(shader.fragmentShader).toContain(' + vec2(effectNoise * effectNoiseAmount.x), effectClamp.x');
		expect(shader.vertexShader).toContain('attribute vec2 effectUv1;');
		expect(uniforms.effectNoise1!.value.colorSpace).toBe(SRGBColorSpace);
		expect(uniforms.effectNoise2!.value.colorSpace).toBe(NoColorSpace);
		expect(uniforms.effectNoise1!.value.minFilter).toBe(LinearFilter);
		expect(uniforms.effectNoise1!.value.wrapS).toBe(ClampToEdgeWrapping);
		expect(uniforms.effectNoise1!.value.generateMipmaps).toBe(false);
		expect(source.colorSpace).toBe(NoColorSpace);
		material.dispose();
		expect(() => createEffectMaterial(effect, source, source, source)).toThrow('both native textures');
	});

	it('clamps bubble HSV saturation and applies highlight shoulder for edge bubbles', () => {
		const bubbleEffect: FurnitureEffect = {
			family: 'bubble',
			version: 1,
			vertexMask: 'none',
			textureSRGB: [true, false, true, true],
			textureNearest: [false, false, false, false],
			bubble: {
				mode: 'edge',
				color: [2, 2, 0.6],
				edgeColor: [5, 4.5, 3.5],
				smokeColor: [3, 2, 0.6],
				specColor: [1, 1, 0.7],
				exponents: [1, 1, 1],
				opacity: [0.85, -0.2, 1, 0.4],
				smokeOpacity: -0.65,
				smokeEdge: 0.25,
				emissivePower: 5,
				warpIntensity: 0.01,
				specSize: 2.35,
				edgeLight: [3, 2, 0.6],
				edgeRange: [4.6, -0.05, 0.7],
				saturation: 0.2,
			},
		};
		const material = createEffectMaterial(bubbleEffect, new Texture(), new Texture(), new Texture());
		try {
			const shader = shaderSource(material);
			expect(material.customProgramCacheKey()).toContain('furniture_effect_v3_bubble_edge_');
			expect(shader.fragmentShader).toContain('hsv.y = clamp(hsv.y + amount, 0.0, 1.0);');
			expect(shader.fragmentShader).toContain('if (effectPeak > 0.85)');
		} finally {
			material.dispose();
		}
	});
});

describe('Layered additive effect', () => {
	it('renders all three masks in one additive pass with shared noise and an RGB mask', () => {
		const layer: FurnitureEffectMulti['layers'][number] = {
			uv: [[1, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 0]],
			noise: [1, 1, 0], refine: [1, 1, 1, 0], source: [1, 0, 0, 0], layerMask: [0, 1, 0, 0],
			mask: [0.5, 1, 1, 0], base: [0, 1], second: [0, 2, 0], tint: [1, 1, 1], strength: 1,
		};
		const roles = ['D', 'O', 'T', 'D1', 'O1', 'N1', 'D2', 'O2', 'N2', 'B', 'M'];
		const textures = Object.fromEntries(roles.map((role) => [role, { srgb: role === 'D', mipmaps: true }]));
		const config = readFurnitureEffectMulti({
			layers: [layer, layer, layer], textures, noise: [1, 1, 0.1], maskUv: [1, 1, 0, 0],
			opacity: 1, viewFade: [5, 4, -900],
		})!;
		expect(config).not.toBeNull();

		const source = new Texture();
		const inputs = Object.fromEntries(roles.map((role) => [role, source]));
		const material = createEffectMultiMaterial(config, inputs);
		const shader = shaderSource(material);
		const uniforms = shader.uniforms as Record<string, { value: Texture }>;
		expect(material.blending).toBe(AdditiveBlending);
		expect(material.forceSinglePass).toBe(true);
		expect(material.depthWrite).toBe(false);
		expect(shader.fragmentShader.match(/texture2D\(/g)).toHaveLength(11);
		expect(shader.fragmentShader.match(/texture2D\(fxM,/g)).toHaveLength(1);
		for (const channel of [0, 1, 2]) expect(shader.fragmentShader).toContain(`* globalMask[${channel}]`);
		expect(shader.vertexShader).toContain('vFxViewNormal = transformedNormal;');
		expect(uniforms.fxD!.value.colorSpace).toBe(SRGBColorSpace);
		expect(uniforms.fxM!.value.colorSpace).toBe(NoColorSpace);
		expect(source.colorSpace).toBe(NoColorSpace);
		material.dispose();
	});
});

describe('Second-UV bubble', () => {
	it('uses the original second UV map without compiling glint or the long parallax loop', () => {
		const bindings = {
			D: 'T_Bubble_D', O: 'T_BubbleSpec', T: 'T_BubbleWarp', O1: 'T_Parallax_LineRM',
			D1: 'T_Parallax_Line', D2: 'T_Bubble_D_2U', S: 'T_Bubble_HDR',
		};
		const uniforms: FurnitureBubbleNative['uniforms'] = Array.from({ length: 26 }, () => [0, 0, 0, 0]);
		uniforms[1] = [4, 8, 0, 0];
		uniforms[2]![3] = uniforms[3]![0] = 1;
		uniforms[10]![3] = 0.5;
		uniforms[12]![1] = 1;
		uniforms[14]![0] = 1;
		const config: FurnitureBubbleNative = {
			uniforms, secondary: { uv: [1, 1, 0, 0], saturation: 0.05 },
			textures: Object.fromEntries(Object.entries(bindings).map(([role, parameter]) => [role, {
				parameter, sRGB: role !== 'S', rgbScale: 1, addressX: 'TA_Wrap', addressY: 'TA_Wrap',
				mipmaps: true, nearest: false, cube: role === 'S',
			}])),
		};
		expect(readBubbleNative(config)).toBe(config);
		expect(readBubbleNative({ ...config, secondary: undefined })).toBeNull();

		const source = new Texture();
		const material = createBubbleNativeMaterial(config, Object.fromEntries(Object.keys(bindings).map((role) => [role, source])));
		const shader = shaderSource(material);
		expect(material.forceSinglePass).toBe(true);
		expect(shader.vertexShader).toContain('vBubbleUv1=effectUv1;');
		expect(shader.fragmentShader).toContain('texture2D(bubbleD2,vBubbleUv1*bubbleSecondaryUv.xy');
		expect(shader.fragmentShader).toContain('for(int i=0;i<10;i++)');
		expect(shader.fragmentShader).not.toContain('glintRgb');
		material.dispose();
	});
});

describe('Neon preview', () => {
	it('renders the LCD in one opaque lighting pass and omits redundant white and inactive glint masks', () => {
		const roles = ['D', 'O', 'T'];
		const config: FurnitureEffectNeon = {
			textures: Object.fromEntries(roles.map((role) => [role, {
				srgb: role !== 'T', mipmaps: true, filter: 'TF_Default', addressX: 'TA_Wrap', addressY: 'TA_Wrap',
			}])),
			tint: [1, 1, 1], emission: 0.5, roughness: 0.1,
			lineUv: [1, 1, 0, 0], lineGrid: [2, 3, 0, 0], lineTint: [0.4, 0.6, 0.9], line: [1.2, 1, 0.03, 0],
			lcd: {
				idUv: [1, 1, 0, 0], cellTint: [1, 0, 2], cell: [0.15, 0.1, 1, 1], sweepTint: [1, 1, 1],
				sweep: [0.65, 1, 1, 0], display: [512, 0.5, 0.012, 1.5], depth: [0.01, 0.004, 0.65],
			},
		};
		expect(readFurnitureEffectNeon(config)).toBe(config);
		const sources = Object.fromEntries(roles.map((role) => [role, new Texture()]));
		const material = createEffectNeonMaterial(config, sources);
		const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		material.onBeforeCompile(shader as never, {} as never);
		expect(material.transparent).toBe(false);
		expect(material.depthWrite).toBe(true);
		expect(shader.fragmentShader.match(/texture2D\(/g)).toHaveLength(3);
		expect(shader.fragmentShader).toContain('fwidth(pixels)');
		expect(shader.fragmentShader).toContain('totalEmissiveRadiance += max(neonLight');
		expect(shader.fragmentShader).not.toContain('neonGlintWeight');
		material.dispose();
	});
});

describe('Masked diamond', () => {
	it('uses its authored alpha and a single diffuse sample in the masked pass', () => {
		const parameters = { D: 'Gem_T_D', N: 'Gem_T_Normal', O: 'Gem_CausticTex', S: 'Gem_T_HDR' } as const;
		const roles = Object.keys(parameters) as Array<keyof typeof parameters>;
		const textures = Object.fromEntries(roles.map((role) => [role, {
			parameter: parameters[role], sRGB: role === 'D' || role === 'O', mipmaps: true, rgbScale: 1,
		}])) as FurnitureEffectDiamond['textures'];
		const config: FurnitureEffectDiamond = {
			textures, tint: [1, 1, 1], specular: [1, 1, 1], caustic: [1, 20, 2, 1.8], reflection: [0.6, 40000, 0.9],
		};
		expect(readFurnitureEffectDiamond(config)).toBe(config);
		const material = createEffectDiamondMaterial(config, Object.fromEntries(roles.map((role) => [role, new Texture()])));
		const shader = { uniforms: {}, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader };
		material.onBeforeCompile(shader as never, {} as never);
		expect(material.alphaTest).toBe(0.3333);
		expect(material.map).toBeTruthy();
		expect(material.transparent).toBe(false);
		expect(shader.fragmentShader.match(/texture2D\(map,/g)).toHaveLength(1);
		expect(shader.fragmentShader).toContain('+ b * rg.y / max(length(b),0.00001)');
		expect(shader.fragmentShader).toContain('diffuseColor.a *= paint.a');
		expect(shader.fragmentShader).toContain('#include <alphatest_fragment>');
		material.dispose();

		const tinted = { ...config, fresnel: { base: [0.02, 0.02, 0.05], edge: [1, 0.6, 0.8], range: 2 } } satisfies FurnitureEffectDiamond;
		expect(readFurnitureEffectDiamond(tinted)).toBe(tinted);
		const withRim = createEffectDiamondMaterial(tinted, Object.fromEntries(roles.map((role) => [role, new Texture()])));
		const rimShader = { uniforms: {}, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader };
		withRim.onBeforeCompile(rimShader as never, {} as never);
		expect(rimShader.fragmentShader.match(/texture2D\(map,/g)).toHaveLength(1);
		expect(rimShader.fragmentShader).toContain('diffuseColor.rgb += diamondRimBase + diamondRimEdge');
		expect(withRim.alphaTest).toBe(material.alphaTest);
		withRim.dispose();
	});
});
