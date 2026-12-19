import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AdditiveBlending,
	NormalBlending,
	ShaderLib,
	BufferGeometry,
	CubeTexture,
	DataTexture,
	Float32BufferAttribute,
	Mesh,
	PerspectiveCamera,
	Scene,
	type WebGLRenderer,
} from 'three';
import {
	createLightweightWaterFxMaterial,
	type WaterFxMaterialOptions,
} from '../../src/materials/water/waterFxMaterial.js';
import {
	waterFxActiveInputs,
	waterFxTextureKeys,
	type WaterFX,
} from '../../src/materials/water/waterFx.js';
import { createMaterialClock, installMaterialClock } from '../../src/runtime/materialClock.js';

afterEach(() => {
	vi.unstubAllGlobals();
});

function fixture(): WaterFX {
	const material = Array.from({ length: 35 }, () => [0, 0, 0, 0]);
	material[0] = [1, 0, 0, 0];
	material[21] = [0.3, 0.3, 0.3, 1];
	material[22] = [0, 1, 1, 1];
	material[25] = [0, 0, 0, 0];
	material[27] = [0.1, 0, 0.65, 1];
	material[30] = [0, 2, 0.7, 0];
	material[32] = [0, 0, 0, 1];
	material[33] = [1, 0.5, 4, 90];
	material[34] = [200, 0, 1, 0.8];
	return {
		blend: 'additive',
		material,
		textures: Object.fromEntries(waterFxTextureKeys.map((key) => [key, `/native/${key}`])),
		shader: 'cd1d929db9a76a43e10b8bfe42bc8abbf6845982',
		requires: [],
	};
}

const options: WaterFxMaterialOptions = {
	lighting: 'editor-standard-preview',
	nativeBitangentSign: -1,
	emissiveScale: 1,
	preExposure: 1,
	roughness: 0.04,
	metalness: 0,
	primitiveHoldout: 0,
	nativePrimitiveSign: 1,
	objectCenter: [0, 0, 0],
	previewTimeOfDay: 0.25,
};

const textures = () =>
	Object.fromEntries(
		waterFxTextureKeys.map((key) => [
			key,
			key === 'Cubemap' ? new CubeTexture() : new DataTexture(),
		]),
	);

describe('WaterFX material factory contracts', () => {
	it('builds local straight-alpha additive and translucent flow with no depth binding or proof throws', () => {
		for (const blend of ['additive', 'translucent'] as const) {
			const config = { ...fixture(), blend };
			const material = createLightweightWaterFxMaterial(config, textures(), options);

			const shader = {
				uniforms: {},
				vertexShader: ShaderLib.standard.vertexShader,
				fragmentShader: ShaderLib.standard.fragmentShader,
			};

			material.onBeforeCompile(shader as never, undefined as never);
			expect(material.blending).toBe(blend === 'additive' ? AdditiveBlending : NormalBlending);
			expect(material.toneMapped).toBe(true);
			expect(material.depthWrite).toBe(false);
			expect(shader.fragmentShader).not.toMatch(/fxSceneDepth|waterFxDepthDeltaCm|coverage\*=clamp\(depthDeltaCm/);
			expect(shader.fragmentShader).toContain('#include <tonemapping_fragment>');
			expect(shader.fragmentShader).toContain('#include <colorspace_fragment>');
			expect(shader.fragmentShader).toContain('cross(fxNativeN,fxNativeT)*vFxTangentSign*fxBitangentSign*vFxDeterminant');
			expect(shader.fragmentShader).toContain('float fxFaceSign=(gl_FrontFacing ? 1.0 : -1.0)*vFxInstanceDeterminant*fxPrimitiveSign;');
			expect(shader.fragmentShader).toContain('#ifndef USE_SHADOWMAP\noutgoingLight*=0.72;\n#endif');
			expect(shader.fragmentShader).toContain('gl_FragColor=vec4(outgoingLight,fxValue.coverage*(1.0-fxHoldout))');

			const geometry = new BufferGeometry();
			geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
			geometry.setAttribute('uv', new Float32BufferAttribute([0, 0], 2));
			geometry.setAttribute('normal', new Float32BufferAttribute([0, 0, 1], 3));
			geometry.setAttribute('tangent', new Float32BufferAttribute([1, 0, 0, 1], 4));
			geometry.setAttribute('ueWaterFxColor', new Float32BufferAttribute([1, 1, 1, 1], 4));

			const mesh = new Mesh(geometry, material);
			const renderer = { getRenderTarget: () => null } as unknown as WebGLRenderer;
			expect(() => material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), geometry, mesh, null as never)).not.toThrow();
			geometry.dispose();
			material.dispose();
		}
	});

	it('schedules demand-render redraws via notifyMaterialAnimated when panning speeds are non-zero', () => {
		const callbacks: Array<() => void> = [];
		vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
			callbacks.push(cb);
			return callbacks.length;
		});
		vi.stubGlobal('cancelAnimationFrame', vi.fn());

		const renderer = { getRenderTarget: () => null } as unknown as WebGLRenderer;
		const onAnimate = vi.fn();
		const clock = createMaterialClock(() => 2, true);
		const cleanup = installMaterialClock(renderer, clock, onAnimate);

		const material = createLightweightWaterFxMaterial(fixture(), textures(), options);
		const geometry = new BufferGeometry();
		const mesh = new Mesh(geometry, material);

		try {
			material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), geometry, mesh, null as never);
			expect(callbacks).toHaveLength(1);
			callbacks[0]!();
			expect(onAnimate).toHaveBeenCalledTimes(1);

			// Paused clock must not schedule further redraws.
			clock.setEnabled(false);
			material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), geometry, mesh, null as never);
			expect(callbacks).toHaveLength(1);
		} finally {
			cleanup();
			material.dispose();
			geometry.dispose();
		}
	});

	it('reuses uniform-only variants but separates statically folded authored parameters', () => {
		const a = createLightweightWaterFxMaterial(fixture(), textures(), options);
		const b = createLightweightWaterFxMaterial(fixture(), textures(), {
			...options,
			roughness: 0.5,
			emissiveScale: 2,
		});
		expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());

		const changed = fixture();
		changed.material[30]![2] = 0.26;
		expect(createLightweightWaterFxMaterial(changed, textures(), options).customProgramCacheKey()).not.toBe(a.customProgramCacheKey());
	});

	it('borrows caller textures and rejects an invalid local TOD selection', () => {
		const bindings = textures();
		const disposal = Object.values(bindings).map((texture) => vi.spyOn(texture, 'dispose'));
		createLightweightWaterFxMaterial(fixture(), bindings, options).dispose();
		for (const spy of disposal) expect(spy).not.toHaveBeenCalled();

		expect(() => createLightweightWaterFxMaterial(fixture(), bindings, { ...options, previewTimeOfDay: 2 })).toThrow(/TOD/);
	});

	it('rejects invalid basis signs and non-finite view parameters', () => {
		expect(() => createLightweightWaterFxMaterial(fixture(), textures(), { ...options, nativeBitangentSign: 0 as never })).toThrow('basis signs');
		expect(() => createLightweightWaterFxMaterial(fixture(), textures(), { ...options, preExposure: NaN })).toThrow('finite preview parameters');
	});

	it('does not demand dead emission resources in a source-unlit leaf', () => {
		const config = fixture();
		const active = waterFxActiveInputs(config, false);
		expect(active.textures.has('SMaskMap')).toBe(false);
		expect(active.textures.has('OccMap')).toBe(false);
		expect(active.textures.has('Cubemap')).toBe(true);

		const supplied = Object.fromEntries(Object.entries(textures()).filter(([key]) => active.textures.has(key)));
		createLightweightWaterFxMaterial(config, supplied, {
			...options,
			lighting: 'source-unlit-proven',
		}).dispose();
	});

	it('drives fxTimeOfDay from scene homeDayWeight (defaulting to noon) unless previewTimeOfDay is pinned', () => {
		const dynamicOptions = { ...options, previewTimeOfDay: undefined };
		const dynamicMat = createLightweightWaterFxMaterial(fixture(), textures(), dynamicOptions);
		const dynamicShader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		const pinnedMat = createLightweightWaterFxMaterial(fixture(), textures(), options);
		const pinnedShader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		const renderer = { getRenderTarget: () => null } as unknown as WebGLRenderer;
		const geometry = new BufferGeometry();
		const mesh = new Mesh(geometry, dynamicMat);
		const camera = new PerspectiveCamera();

		try {
			dynamicMat.onBeforeCompile(dynamicShader as never, renderer);
			pinnedMat.onBeforeCompile(pinnedShader as never, renderer);
			expect(dynamicShader.uniforms.fxTimeOfDay!.value).toBe(0.5);
			expect(pinnedShader.uniforms.fxTimeOfDay!.value).toBe(0.25);

			const studioScene = new Scene();
			dynamicMat.onBeforeRender(renderer, studioScene, camera, geometry, mesh, null as never);
			expect(dynamicShader.uniforms.fxTimeOfDay!.value).toBe(0.5);

			const outdoorScene = new Scene();
			outdoorScene.userData.homeDayWeight = 0;
			dynamicMat.onBeforeRender(renderer, outdoorScene, camera, geometry, mesh, null as never);
			pinnedMat.onBeforeRender(renderer, outdoorScene, camera, geometry, mesh, null as never);
			expect(dynamicShader.uniforms.fxTimeOfDay!.value).toBe(0);
			expect(pinnedShader.uniforms.fxTimeOfDay!.value).toBe(0.25);

			outdoorScene.userData.homeDayWeight = 0.5;
			dynamicMat.onBeforeRender(renderer, outdoorScene, camera, geometry, mesh, null as never);
			expect(dynamicShader.uniforms.fxTimeOfDay!.value).toBe(0.25);

			outdoorScene.userData.homeDayWeight = 1.5;
			dynamicMat.onBeforeRender(renderer, outdoorScene, camera, geometry, mesh, null as never);
			expect(dynamicShader.uniforms.fxTimeOfDay!.value).toBe(0.5);
		} finally {
			dynamicMat.dispose();
			pinnedMat.dispose();
			geometry.dispose();
		}
	});
});
