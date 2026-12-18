import {
	OneFactor,
	OneMinusSrcAlphaFactor,
	ZeroFactor,
	type GeometryGroup,
	type MeshStandardMaterial,
	type WebGLRenderer,
} from 'three';
import { registerMaterialDependencies } from '../../runtime/materialPreparation.js';

const FULL_DRAW_GROUP: GeometryGroup = { start: 0, count: Infinity };
const rendererCanvasAlpha = new WeakMap<WebGLRenderer, boolean>();

function hasCanvasAlpha(renderer: WebGLRenderer): boolean {
	let alpha = rendererCanvasAlpha.get(renderer);
	if (alpha === undefined) {
		alpha = renderer.getContext?.()?.getContextAttributes?.()?.alpha === true;
		rendererCanvasAlpha.set(renderer, alpha);
	}
	return alpha;
}

function isDrawGroup(value: unknown): value is GeometryGroup {
	if (!value || typeof value !== 'object' || !('start' in value) || !('count' in value)) return false;
	if (
		typeof value.start !== 'number' ||
		!Number.isSafeInteger(value.start) ||
		value.start < 0 ||
		typeof value.count !== 'number' ||
		(value.count !== Infinity && !Number.isSafeInteger(value.count)) ||
		value.count < 0
	) return false;

	return (
		!('materialIndex' in value) ||
		value.materialIndex === undefined ||
		(typeof value.materialIndex === 'number' &&
			Number.isSafeInteger(value.materialIndex) &&
			value.materialIndex >= 0)
	);
}

export function translucentLaceDrawGroup(value: unknown): GeometryGroup {
	if (value === null || value === undefined) return FULL_DRAW_GROUP;
	if (!isDrawGroup(value)) throw new Error('Invalid translucent lace geometry draw group');

	return value;
}

/** Editor approximation: each actual geometry/group draw gets its own paired
 * coverage-depth draw first. Native queue0/queue1 do not prove global ordering.
 */
export function installTranslucentLacePrepass(color: MeshStandardMaterial, depth: MeshStandardMaterial): void {
	const previous = color.onBeforeRender;
	registerMaterialDependencies(color, [depth]);
	color.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
		previous.call(this, renderer, scene, camera, geometry, object, group);

		const canvasOpacity = hasCanvasAlpha(renderer) && renderer.getRenderTarget() === null;
		color.blendSrcAlpha = canvasOpacity ? OneFactor : ZeroFactor;
		color.blendDstAlpha = OneMinusSrcAlphaFactor;
		renderer.renderBufferDirect(camera, scene, geometry, depth, object, translucentLaceDrawGroup(group));
	};
	color.addEventListener('dispose', () => depth.dispose());
}
