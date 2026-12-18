import { describe, expect, it, vi } from 'vitest';
import {
	BufferGeometry,
	Float32BufferAttribute,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera,
	Scene,
	ShaderLib,
	Texture,
	type WebGLRenderer,
} from 'three';
import {
	createParallaxCardMaterial,
	parallaxCardOutputBound,
	readFurnitureParallaxCard,
	type FurnitureParallaxCard,
	type ParallaxCardRuntime,
} from '../../src/materials/effects/parallaxCardShader.js';
import {
	createDeferredParallaxCardPreviewMaterial,
	installParallaxCardPreviewContext,
	notifyParallaxCardPresented,
} from '../../src/materials/effects/parallaxCardPreview.js';
import {
	restoreCurrentParallaxCardGeometry,
	transformCurrentParallaxCardGeometry,
} from '../../src/materials/effects/parallaxCardCurrentGeometry.js';

function createV3Profile(): FurnitureParallaxCard {
	const uniforms = Array.from({ length: 11 }, () => [0, 0, 0, 0]);
	uniforms[0] = [1, 1, 1, 1];
	uniforms[1] = [0.5, 0.5, 0.5, 1];
	uniforms[2] = [0.2, 0.2, 0.2, 1];
	uniforms[3] = [0.1, 0.1, 0.1, 1];
	uniforms[4] = [0.4, 0.4, 0.4, 1];
	uniforms[5] = [0.2, 0.2, 0.2, 1];
	uniforms[6] = [1, 1, 1, 1];
	uniforms[7] = [1, 0.25, 0, 1];
	uniforms[8] = [0, 1, 1, 0.15];
	uniforms[9] = [0, 0, 0, 0];
	uniforms[10] = [0, 0, 0, 0];

	return {
		version: 3,
		family: 'parallax-card',
		geometry: 'parallax-card-current-native-frame-v3',
		coverage: 'native-mask-constant-one-not-character-alpha',
		sourceOutputBound: 6,
		nativeViewClamp: 'editor-source-bound-times-pre-exposure',
		preview: 'parallax-card-v3',
		scalars: {},
		colors: {
			'Emissive Base Color': [1, 1, 1, 1],
			'Emissive Base Color Night': [0.5, 0.5, 0.5, 1],
			'Emissive BG Color': [0.2, 0.2, 0.2, 1],
			'Emissive BG Color Night': [0.1, 0.1, 0.1, 1],
			'Emissive Character Color': [0.4, 0.4, 0.4, 1],
			'Emissive Character Color Night': [0.2, 0.2, 0.2, 1],
			CharacterColor: [1, 1, 1, 1],
			SelectionColor: [0, 0, 0, 0],
		},
		current: { vertexFactory: 'FLocalVertexFactory', uniforms },
		textures: Object.fromEntries(
			['D', 'D1', 'T', 'T1', 'O'].map((role) => [
				role,
				{
					parameter: role,
					sRGB: role === 'D' || role === 'D1',
					rgbScale: 1,
					addressX: 'TA_Wrap',
					addressY: 'TA_Wrap',
					mipmaps: true,
					nearest: false,
					cube: false,
				},
			]),
		),
	};
}

function createV3Geometry(profile: FurnitureParallaxCard): BufferGeometry {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
	geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
	geometry.setAttribute('_card_native_tangent', new Float32BufferAttribute([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4));
	geometry.setAttribute('_card_native_normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
	restoreCurrentParallaxCardGeometry(geometry, profile);
	return geometry;
}

describe('actual Parallax source domain and preview boundary', () => {
	it('requests animation only after a moving card has drawn and stops for hidden or disposed materials', () => {
		const request = vi.fn(() => 73);
		vi.stubGlobal('requestAnimationFrame', request);
		vi.stubGlobal('cancelAnimationFrame', vi.fn());
		const scene = new Scene();
		const renderer = {} as WebGLRenderer;
		const dispose = installParallaxCardPreviewContext(renderer, scene, { invalidate: vi.fn() });
		const material = new MeshBasicMaterial();
		const profile = createV3Profile();
		const uniforms = profile.current!.uniforms;
		uniforms[7]![3] = 1;
		uniforms[8]![1] = 1;
		material.userData.parallaxCard = profile;
		try {
			notifyParallaxCardPresented(renderer, scene, material);
			expect(request).not.toHaveBeenCalled();
			material.userData.parallaxCardRendererFrame = 9;
			material.visible = false;
			notifyParallaxCardPresented(renderer, scene, material);
			expect(request).not.toHaveBeenCalled();
			material.visible = true;
			material.userData.parallaxCardDisposed = true;
			notifyParallaxCardPresented(renderer, scene, material);
			expect(request).not.toHaveBeenCalled();
			material.userData.parallaxCardDisposed = false;
			uniforms[7]![3] = 0;
			notifyParallaxCardPresented(renderer, scene, material);
			expect(request).not.toHaveBeenCalled();
			uniforms[7]![3] = 1;
			material.userData.parallaxCardAnimated = false;
			notifyParallaxCardPresented(renderer, scene, material);
			expect(request).not.toHaveBeenCalled();
			material.userData.parallaxCardAnimated = true;
			notifyParallaxCardPresented(renderer, scene, material);
			expect(request).toHaveBeenCalledOnce();
		} finally {
			dispose();
			material.dispose();
			vi.unstubAllGlobals();
		}
	});

	it('compiles shader with safe grazing signedNdotV clamp and preserves output bound math', () => {
		const profile = createV3Profile();
		expect(readFurnitureParallaxCard(profile)).toBe(profile);
		expect(parallaxCardOutputBound({ ...profile, scalars: { 'Noise Intensity': 1 } })).toBeGreaterThan(0);

		const textures = Object.fromEntries(Object.keys(profile.textures).map((role) => [role, new Texture()]));
		const runtime: ParallaxCardRuntime = {
			gameTime: 53.1,
			swapLightFactor: 1,
			materialTextureMipBias: 0,
			preExposure: 1,
			outputClamp: 6,
			nativeCullingSign: 1,
			nativePrimitiveDeterminantSign: 1,
			nativeFrontFaceParity: -1,
		};

		const material = createParallaxCardMaterial(profile, textures, runtime, () => {});
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
		};
		material.onBeforeCompile(shader as never, {} as never);

		expect(shader.fragmentShader).toContain('float safeNdotV=signedNdotV>=0.0?max(signedNdotV,1e-3):min(signedNdotV,-1e-3);');
		expect(shader.fragmentShader).toContain('cardDepthBG/safeNdotV');
		expect(shader.fragmentShader).toContain('cardDepth/safeNdotV');
		expect(shader.fragmentShader).not.toContain('/signedNdotV');
		expect(shader.vertexShader).toContain('attribute vec4 cardNativeTangent; attribute vec3 cardNativeNormal;');
		expect(material.alphaTest).toBe(0);
		expect(material.transparent).toBe(false);

		material.dispose();
		Object.values(textures).forEach((texture) => texture.dispose());
	});

	it('handles non-uniform scale in geometry baking and preview draws without orthogonality throws', () => {
		const profile = createV3Profile();
		const geometry = createV3Geometry(profile);
		const textures = Object.fromEntries(Object.keys(profile.textures).map((role) => [role, new Texture()]));

		const nonUniform = new Matrix4().makeScale(2, 0.5, 3);
		expect(() => transformCurrentParallaxCardGeometry(geometry, nonUniform)).not.toThrow();

		const scene = new Scene();
		const renderer = {
			info: { render: { frame: 4 } },
			getRenderTarget: () => null,
		} as unknown as WebGLRenderer;
		const disposeContext = installParallaxCardPreviewContext(renderer, scene, {
			invalidate: vi.fn(),
			clock: () => 12.5,
			swapLightFactor: () => 0.75,
		});

		const material = createDeferredParallaxCardPreviewMaterial(profile, textures);
		const mesh = new Mesh(geometry, material);
		mesh.scale.set(2.5, 0.4, 1.75);
		mesh.updateMatrixWorld(true);
		const camera = new PerspectiveCamera();
		camera.updateMatrixWorld(true);

		try {
			expect(() =>
				Reflect.apply(material.onBeforeRender, material, [renderer, scene, camera, geometry, mesh, null]),
			).not.toThrow();
			expect(material.userData.parallaxCardUniforms.cardGameTime.value).toBe(Math.fround(12.5));
			expect(material.userData.parallaxCardUniforms.cardSwapLightFactor.value).toBe(0.75);
		} finally {
			disposeContext();
			material.dispose();
			geometry.dispose();
			Object.values(textures).forEach((texture) => texture.dispose());
		}
	});

	it('ready provider is scene-scoped, has no idle scheduling, cancels on dispose and accepts ready replacement', () => {
		const request = vi.fn(() => 73);
		const cancel = vi.fn();
		vi.stubGlobal('requestAnimationFrame', request);
		vi.stubGlobal('cancelAnimationFrame', cancel);

		const scene = new Scene();
		const renderer = {} as WebGLRenderer;
		const invalidate = vi.fn();
		const dispose = installParallaxCardPreviewContext(renderer, scene, { invalidate });
		expect(request).not.toHaveBeenCalled();

		const context = (scene as any)[Symbol.for('building-momo.parallax-card-preview-context-v1')];
		context.draw();
		context.draw();
		expect(request).toHaveBeenCalledTimes(1);
		dispose();
		expect(cancel).toHaveBeenCalledWith(73);
		expect(context.active).toBe(false);
		installParallaxCardPreviewContext(renderer, scene, { invalidate })();
		vi.unstubAllGlobals();
	});
});
