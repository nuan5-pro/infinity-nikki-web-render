import { describe, expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Scene, ShaderLib, Texture, type Vector3, type WebGLRenderer } from 'three';
import { setEnvironmentReflection } from '../../src/runtime/environmentLighting.js';
import { createMaterialClock, installMaterialClock } from '../../src/runtime/materialClock.js';
import {
	createWaterSmallPropMaterial,
	readFurnitureWaterSmallProp,
	type FurnitureWaterSmallProp,
} from '../../src/materials/water/waterSmallPropShader.js';

function fixture(): FurnitureWaterSmallProp {
	const texture = (parameter: string, cube: boolean) => ({
		parameter,
		cube,
		sRGB: false,
		rgbScale: 1,
		addressX: 'TA_Wrap',
		addressY: 'TA_Wrap',
		mipmaps: true,
		nearest: false,
	});

	return {
		version: 1,
		family: 'water-small-prop',
		requiredUv: [0],
		proxyDepth: 1.25,
		scalars: {
			DeepDepthScale: 1.7,
			DepthDeepHardness: 1,
			CubeMap_Contrast: 2,
			LocalUV: 0,
			NormalScale: 3000,
			NormalIntensity: 0.1,
			CubeMap_Fresnel: 2.5,
			'Brightness-Day': 1,
			EdgeDepthScale: 130,
			EdgeHardness: 0.4,
			Opacity: 2,
			UseMultiplyBlend: 0,
			WPO: 0,
		},
		colors: {
			Color_Shallow: [0.270833, 0.802792, 1, 1],
			Color_Deep: [0, 0.297491, 0.4, 1],
			NormalFlowDirection: [-0.005, 0.005, -0.001, -0.001],
			CubeMap_Tint: [0.361816, 0.516046, 0.609375, 1.5],
		},
		textures: { N: texture('NormalTex', false), O: texture('CubeMap', true) },
	};
}

describe('WaterSmallProp retained native colour core', () => {
	it('uses the shared paused material clock even when another interaction draws the scene', () => {
		let time = 100;
		const renderer = {} as WebGLRenderer;
		const clock = createMaterialClock(() => time, false);
		const release = installMaterialClock(renderer, clock);
		const sources = { N: new Texture(), O: new Texture() };
		const material = createWaterSmallPropMaterial(fixture(), sources);
		const geometry = new BufferGeometry();
		geometry.setAttribute('uv', new Float32BufferAttribute([0, 0], 2));
		const shader = { uniforms: {}, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader };
		material.onBeforeCompile(shader as never, renderer);
		const draw = () => material.onBeforeRender(renderer, {} as never, {} as never, geometry, {} as never, null as never);
		try {
			draw();
			expect((shader.uniforms as any).wspTime.value).toBe(0);
			time = 200;
			draw();
			expect((shader.uniforms as any).wspTime.value).toBe(0);
			clock.setEnabled(true);
			time = 202;
			draw();
			expect((shader.uniforms as any).wspTime.value).toBe(2);
			clock.setEnabled(false);
			time = 500;
			draw();
			expect((shader.uniforms as any).wspTime.value).toBe(2);
		} finally {
			release();
			material.dispose();
			geometry.dispose();
			Object.values(sources).forEach(texture => texture.dispose());
		}
	});

	it('keeps two normal reads and R-only cube in one production-tone-mapped pass', () => {
		const config = fixture();
		expect(readFurnitureWaterSmallProp(config)).toBe(config);

		const material = createWaterSmallPropMaterial(config, { N: new Texture(), O: new Texture() });

		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
		};

		material.onBeforeCompile(shader as never, {} as never);
		expect(material.forceSinglePass).toBe(true);
		expect(material.depthWrite).toBe(false);
		expect(shader.vertexShader).toContain('vWSPWorld=vec3(wspWorld.x,-wspWorld.y,wspWorld.z)');
		expect(shader.fragmentShader).toContain('wspDecode(baseUV+wspNormalFlowDirection.xy*wspTime)');
		expect(shader.fragmentShader).not.toContain('rg.y=-rg.y');
		expect(shader.fragmentShader).toContain('wspDecode(baseUV+wspNormalFlowDirection.zw*wspTime)');
		expect(shader.fragmentShader).toContain('texture2D(wspCube,cubeUV).r*wspCubeScale');
		expect(shader.fragmentShader).toContain('(1.0+2.0*wspCubeMap_Contrast)-wspCubeMap_Contrast');
		expect(shader.fragmentShader).toContain('float effDepth=max(wspProxyDepth,min(wspEdgeDepthScale*0.08,12.0));');
		expect(shader.fragmentShader).toContain('float todScale=mix(0.24,0.68,smoothstep(0.06,0.55,envLuma));');
		expect(shader.fragmentShader).toContain('diffuseColor.rgb=body*wspBrightness_Day*edge*envChroma*todScale;');
		expect(shader.fragmentShader).toContain('diffuseColor.a=clamp(max(edge*wspOpacity,0.85*min(wspOpacity,1.0)),0.0,1.0);');
		expect(shader.fragmentShader).toContain('#include <tonemapping_fragment>');
		expect(shader.fragmentShader).toContain('#include <colorspace_fragment>');
		expect(material.polygonOffset).toBe(true);
		expect(material.customProgramCacheKey()).toBe('water-small-prop-rnm-cube-edge-v6');
		material.dispose();
	});

	it('scales unlit small-prop water by live renderer environment tint across day and night', () => {
		const renderer = { getRenderTarget: () => null } as unknown as WebGLRenderer;
		const sources = { N: new Texture(), O: new Texture() };
		const material = createWaterSmallPropMaterial(fixture(), sources);
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
		};
		const scene = new Scene();
		const geometry = new BufferGeometry();
		try {
			material.onBeforeCompile(shader as never, renderer);
			const tint = shader.uniforms.wspEnvTint!.value as Vector3;
			expect(tint.toArray()).toEqual([1, 1, 1]);

			setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [0.0656, 0.0708, 0.09], [0.02, 0.02, 0.02]);
			scene.environmentIntensity = 4.5;
			material.onBeforeRender(renderer, scene, {} as never, geometry, { visible: false } as never, null as never);
			expect(tint.x).toBeCloseTo(0.11808, 4);
			expect(tint.y).toBeCloseTo(0.12744, 4);
			expect(tint.z).toBeCloseTo(0.162, 4);
		} finally {
			material.dispose();
			geometry.dispose();
			Object.values(sources).forEach((texture) => texture.dispose());
		}
	});

	it('rejects absent cube and unsupported multiply/WPO instead of silently going flat', () => {
		const p = fixture();
		delete p.textures.O;
		expect(readFurnitureWaterSmallProp(p)).toBeNull();

		const multiply = fixture();
		multiply.scalars.UseMultiplyBlend = 1;
		expect(readFurnitureWaterSmallProp(multiply)).toBeNull();
		expect(() => createWaterSmallPropMaterial(fixture(), { N: new Texture() })).toThrow('missing O');
	});
});
