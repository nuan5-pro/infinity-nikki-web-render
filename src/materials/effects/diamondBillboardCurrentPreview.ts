import { Vector4, type BufferGeometry, type MeshStandardMaterial, type Texture } from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { DIAMOND_BILLBOARD_CURRENT_ATTRIBUTES } from './diamondBillboardCurrentGeometry.js';
import {
	createDiamondBillboardCurrentMaterial,
	type DiamondBillboardCurrentRuntime,
	type FurnitureDiamondBillboardCurrent,
} from './diamondBillboardCurrentShader.js';
import { applyEnvironmentLighting } from '../../runtime/environmentLighting.js';

const validatedGeometries = new WeakSet<BufferGeometry>();

export function createDeferredDiamondBillboardCurrentMaterial(
	profile: FurnitureDiamondBillboardCurrent,
	sources: Partial<Record<string, Texture | null>>,
): MeshStandardMaterial {
	const primaryDirection = [0, 0, 1];
	const primaryColor = [1, 1, 1];
	const sunDirection = [...profile.collection.dirLightVectorLimited];
	const viewportSize = [1, 1];

	const runtime: DiamondBillboardCurrentRuntime = {
		primaryDirection,
		primaryColor,
		sunDirection,
		swapLightFactor: 1,
		timeOfDayHours: 12,
		viewport: viewportSize,
		inverseProjectionX: 1,
	};

	const viewport = new Vector4();

	const update: MeshStandardMaterial['onBeforeRender'] = (renderer, scene, camera, geometry) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		if (!validatedGeometries.has(geometry)) {
			const count = geometry.getAttribute('position')?.count;
			if (
				!geometry.userData.diamondBillboardCurrentNativeFrame ||
				!count ||
				DIAMOND_BILLBOARD_CURRENT_ATTRIBUTES.some((name) => geometry.getAttribute(name)?.count !== count)
			) throw new Error('[DiamondBillboard] native source streams lost');
			validatedGeometries.add(geometry);
		}

		const view = context.lighting();
		primaryDirection[0] = view.primaryDirection[0];
		primaryDirection[1] = -view.primaryDirection[1];
		primaryDirection[2] = view.primaryDirection[2];
		primaryColor[0] = view.primaryColor[0];
		primaryColor[1] = view.primaryColor[1];
		primaryColor[2] = view.primaryColor[2];
		sunDirection[0] = view.tod.sunDirectionWorld[0];
		sunDirection[1] = -view.tod.sunDirectionWorld[1];
		sunDirection[2] = view.tod.sunDirectionWorld[2];
		runtime.swapLightFactor = view.tod.swapLightFactor;
		runtime.timeOfDayHours = view.tod.minute / 60;
		renderer.getCurrentViewport(viewport);
		viewportSize[0] = viewport.z || 1;
		viewportSize[1] = viewport.w || 1;
		runtime.inverseProjectionX = 1 / (camera.projectionMatrix.elements[0] || 1);
		refresh();
	};

	const material = applyEnvironmentLighting(createDiamondBillboardCurrentMaterial(profile, sources, runtime, update));
	const refresh = material.userData.diamondBillboardCurrentRefresh as () => void;
	return material;
}
