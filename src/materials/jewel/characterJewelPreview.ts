import {
	Vector4,
	type BufferGeometry,
	type MeshStandardMaterial,
	type Scene,
	type Texture,
	type WebGLRenderer,
} from 'three';
import type { HomeTodSample } from '../../runtime/lighting.js';
import { CHARACTER_JEWEL_ATTRIBUTES } from './characterJewelGeometry.js';
import {
	createCharacterJewelMaterial,
	type CharacterJewelRuntime,
	type FurnitureCharacterJewel,
} from './characterJewelShader.js';
import { applyEnvironmentLighting } from '../../runtime/environmentLighting.js';
import { hasCharacterJewelAnimation } from '../../runtime/materialAnimation.js';

interface LightingView {
	primaryDirection: [number, number, number];
	primaryColor: [number, number, number];
	tod: HomeTodSample;
}

interface Context {
	renderer: WebGLRenderer;
	clock: () => number;
	lighting: () => LightingView;
	draw: () => void;
	active: boolean;
}

const contextKey = Symbol.for('building-momo.character-jewel-preview-context-v1');

type PreviewScene = Scene & { [contextKey]?: Context };

export function getEditorMaterialPreviewContext(renderer: WebGLRenderer, scene: Scene): Context {
	const context = (scene as PreviewScene)[contextKey];
	if (!context?.active || context.renderer !== renderer) throw new Error('[Furniture] actual scene View/TOD provider required');

	return context;
}

export function installCharacterJewelPreviewContext(
	renderer: WebGLRenderer,
	scene: Scene,
	options: { invalidate: () => void; lighting: () => LightingView; clock?: () => number; isAnimating?: () => boolean },
): () => void {
	const owner = scene as PreviewScene;
	if (owner[contextKey]?.active) throw new Error('[CharacterJewel] dispose prior scene provider before replacement');

	let pending: number | undefined;

	const context: Context = {
		renderer,
		clock: options.clock ?? (() => performance.now() * 0.001),
		lighting: options.lighting,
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
		if (owner[contextKey] === context) delete owner[contextKey];
	};
}

const validatedGeometries = new WeakSet<BufferGeometry>();

export function createDeferredCharacterJewelPreviewMaterial(
	profile: FurnitureCharacterJewel,
	sources: Partial<Record<string, Texture | null>>,
): MeshStandardMaterial {
	const animated = hasCharacterJewelAnimation(profile);
	const collection = profile.collection;

	const primaryDirection: [number, number, number] = [0, 0, 1];
	const primaryColor: [number, number, number] = [1, 1, 1];
	const dirLightVectorLimited: [number, number, number] = [...collection.dirLightVectorLimited];
	const viewportSize: [number, number] = [1, 1];

	const runtime: CharacterJewelRuntime = {
		lighting: {
			...collection,
			primaryDirection,
			primaryColor,
			dirLightVectorLimited,
		},
		gameTime: 0,
		aaMethod: collection.aaMethod,
		globalFactor: collection.globalFactor,
		swapLightFactor: 1,
		timeOfDayHours: 12,
		materialTextureMipBias: 0,
		preExposure: 1,
		inversePreExposure: 1,
		normalOverride: [0, 0, 0, 1],
		nativeCullingSign: 1,
		nativePrimitiveDeterminantSign: 1,
		nativeFrontFaceParity: 1,
		viewportSize,
		inverseProjectionX: 1,
	};

	const viewport = new Vector4();

	const update: MeshStandardMaterial['onBeforeRender'] = (renderer, scene, camera, geometry, object) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		if (!validatedGeometries.has(geometry)) {
			const count = geometry.getAttribute('position')?.count;
			if (
				!geometry.userData.characterJewelNativeFrame ||
				!count ||
				CHARACTER_JEWEL_ATTRIBUTES.some((name) => geometry.getAttribute(name)?.count !== count)
			) throw new Error('[CharacterJewel] current native VF/local-coordinate streams lost');

			validatedGeometries.add(geometry);
		}

		const sign = (Math.sign(object.matrixWorld.determinant()) || 1) as 1 | -1;
		const cameraSign = (Math.sign(camera.matrixWorld.determinant()) || 1) as 1 | -1;
		const view = context.lighting();

		primaryDirection[0] = view.primaryDirection[0];
		primaryDirection[1] = -view.primaryDirection[1];
		primaryDirection[2] = view.primaryDirection[2];
		primaryColor[0] = view.primaryColor[0];
		primaryColor[1] = view.primaryColor[1];
		primaryColor[2] = view.primaryColor[2];
		dirLightVectorLimited[0] = view.tod.sunDirectionWorld[0];
		dirLightVectorLimited[1] = -view.tod.sunDirectionWorld[1];
		dirLightVectorLimited[2] = view.tod.sunDirectionWorld[2];

		runtime.swapLightFactor = view.tod.swapLightFactor;
		runtime.timeOfDayHours = view.tod.minute / 60;
		runtime.gameTime = Math.fround(context.clock());
		runtime.nativeCullingSign = cameraSign;
		runtime.nativePrimitiveDeterminantSign = sign;
		runtime.nativeFrontFaceParity = sign;
		renderer.getCurrentViewport(viewport);
		viewportSize[0] = viewport.z || 1;
		viewportSize[1] = viewport.w || 1;
		runtime.inverseProjectionX = 1 / (camera.projectionMatrix.elements[0] || 1);
		refresh();
		if (animated && !renderer.getRenderTarget() && object.visible) context.draw();
	};

	const material = applyEnvironmentLighting(createCharacterJewelMaterial(profile, sources, runtime, update));
	const refresh = material.userData.characterJewelRefreshUniforms as () => void;
	return material;
}
