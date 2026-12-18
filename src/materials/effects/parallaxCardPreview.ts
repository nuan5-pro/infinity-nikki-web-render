import {
	Matrix3,
	type BufferGeometry,
	type Material,
	type MeshBasicMaterial,
	type Scene,
	type Texture,
	type WebGLRenderer,
} from 'three';
import {
	createParallaxCardMaterial,
	readFurnitureParallaxCard,
	type FurnitureParallaxCard,
	type ParallaxCardRuntime,
} from './parallaxCardShader.js';
import { parallaxCardBasisV2DrawProof, type ParallaxCardBasisV2Proof } from './parallaxCardBasisV2.js';
import { CURRENT_PARALLAX_CARD_ATTRIBUTES } from './parallaxCardCurrentGeometry.js';
import { hasParallaxCardAnimation } from '../../runtime/materialAnimation.js';
import { textureChannelVaries } from '../../runtime/textureChannels.js';

interface Context {
	renderer: WebGLRenderer;
	scene: Scene;
	clock: () => number;
	swapLightFactor?: () => number;
	draw: () => void;
	active: boolean;
}

const contextKey = Symbol.for('building-momo.parallax-card-preview-context-v1');

type PreviewScene = Scene & { [contextKey]?: Context };

export function notifyParallaxCardPresented(renderer: WebGLRenderer, scene: Scene, material: Material): void {
	const context = (scene as PreviewScene)[contextKey];
	if (
		!context?.active ||
		context.renderer !== renderer ||
		context.scene !== scene ||
		!material.visible ||
		material.userData.parallaxCardDisposed
	) return;

	const profile = readFurnitureParallaxCard(material.userData.parallaxCard);
	if (
		!profile ||
		!Number.isInteger(material.userData.parallaxCardRendererFrame) ||
		material.userData.parallaxCardAnimated === false ||
		!hasParallaxCardAnimation(profile)
	) return;

	context.draw();
}

export function installParallaxCardPreviewContext(
	renderer: WebGLRenderer,
	scene: Scene,
	options: { invalidate: () => void; clock?: () => number; swapLightFactor?: () => number; isAnimating?: () => boolean },
): () => void {
	const owner = scene as PreviewScene;
	const prior = owner[contextKey];
	if (prior?.active) throw new Error('[ModelManager][ParallaxCard] dispose prior scene provider before ready replacement');

	let pending: number | undefined;

	const context: Context = {
		renderer,
		scene,
		clock: options.clock ?? (() => performance.now() * 0.001),
		swapLightFactor: options.swapLightFactor,
		active: true,

		draw: () => {
			if (
				pending !== undefined ||
				!context.active ||
				options.isAnimating?.() === false ||
				typeof requestAnimationFrame !== 'function'
			) return;

			pending = requestAnimationFrame(() => {
				pending = undefined;
				if (context.active && options.isAnimating?.() !== false) options.invalidate();
			});
		},
	};

	owner[contextKey] = context;
	return () => {
		context.active = false;
		if (pending !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pending);
		pending = undefined;
		if (owner[contextKey] === context) delete owner[contextKey];
	};
}

const validatedV3Geometries = new WeakSet<BufferGeometry>();

export function createDeferredParallaxCardPreviewMaterial(
	profile: FurnitureParallaxCard,
	sources: Partial<Record<string, Texture | null>>,
): MeshBasicMaterial {
	const animated = hasParallaxCardAnimation(profile) && textureChannelVaries(sources.O, 0);

	const runtime: ParallaxCardRuntime = {
		gameTime: 0,
		swapLightFactor: 1,
		materialTextureMipBias: 0,
		preExposure: 1,
		outputClamp: Math.max(profile.sourceOutputBound, Number.MIN_VALUE),
		nativeCullingSign: 1,
		nativePrimitiveDeterminantSign: 1,
		nativeFrontFaceParity: 1,
	};

	let sourceFrame: Matrix3 | undefined;
	let sourceWindingUniform: { value: unknown } | undefined;

	const update: MeshBasicMaterial['onBeforeRender'] = (renderer, scene, camera, geometry, object, group) => {
		const context = (scene as PreviewScene)[contextKey];
		if (!context?.active || context.renderer !== renderer) throw new Error('[ModelManager][ParallaxCard] actual editor scene/frame provider required');

		let sourceBasis: ParallaxCardBasisV2Proof | undefined;
		if (profile.version === 3) {
			if (!validatedV3Geometries.has(geometry)) {
				const count = geometry.getAttribute('position')?.count;
				if (
					!geometry.userData.currentParallaxCard ||
					!count ||
					CURRENT_PARALLAX_CARD_ATTRIBUTES.some((name) => geometry.getAttribute(name)?.count !== count)
				) throw new Error('[ModelManager][ParallaxCard] current native VF attributes lost');
				validatedV3Geometries.add(geometry);
			}
		} else {
			sourceBasis = parallaxCardBasisV2DrawProof(geometry, group);
		}

		const sign = (Math.sign(object.matrixWorld.determinant()) || 1) as 1 | -1;
		const sourceWindingParity = (sourceBasis?.sourceWindingParity ?? 1) as 1 | -1;
		runtime.nativePrimitiveDeterminantSign = (sign * sourceWindingParity) as 1 | -1;
		runtime.nativeFrontFaceParity = (-sign * sourceWindingParity) as 1 | -1;
		runtime.nativeCullingSign = (Math.sign(camera.matrixWorld.determinant()) || 1) as 1 | -1;
		runtime.gameTime = Math.fround(context.clock());
		if (profile.version === 3 && context.swapLightFactor) {
			runtime.swapLightFactor = context.swapLightFactor();
			runtime.preExposure = 1;
			runtime.outputClamp = Math.max(profile.sourceOutputBound, Number.MIN_VALUE);
		}

		if (sourceBasis && sourceFrame && sourceWindingUniform) {
			sourceFrame.fromArray(sourceBasis.sourceToGeometry);
			sourceWindingUniform.value = sourceBasis.sourceWindingParity;
		}

		refresh();
		material.userData.parallaxCardRendererFrame = renderer.info.render.frame;
		material.userData.parallaxCardAnimated = animated;
		if (animated && !renderer.getRenderTarget() && object.visible) context.draw();
	};

	const material = createParallaxCardMaterial(profile, sources, runtime, update);
	material.userData.parallaxCardAnimated = animated;
	const refresh = material.userData.parallaxCardRefreshUniforms as () => void;
	if (profile.version === 2) {
		const uniforms = material.userData.parallaxCardUniforms as Record<string, { value: unknown }>;
		sourceFrame = uniforms.cardSourceToGeometry!.value as Matrix3;
		sourceWindingUniform = uniforms.cardSourceWindingParity!;
	}
	material.addEventListener('dispose', () => {
		material.userData.parallaxCardDisposed = true;
	});
	return material;
}
