import { type BufferGeometry, type MeshStandardMaterial, type Texture } from 'three';
import { getEditorMaterialPreviewContext } from './characterJewelPreview.js';
import { SCENE_JEWEL_CURRENT_ATTRIBUTES } from './jewelCurrentGeometry.js';
import {
	createSceneJewelCurrentMaterial,
	type FurnitureSceneJewelCurrent,
	type SceneJewelCurrentRuntime,
} from './jewelCurrentShader.js';
import { applyEnvironmentLighting } from '../../runtime/environmentLighting.js';

const validatedGeometries = new WeakSet<BufferGeometry>();

export function createDeferredSceneJewelCurrentMaterial(
	profile: FurnitureSceneJewelCurrent,
	sources: Partial<Record<string, Texture | null>>,
): MeshStandardMaterial {
	const primaryDirection: [number, number, number] = [0, 0, 1];
	const primaryColor: [number, number, number] = [1, 1, 1];
	const limitedDirection: [number, number, number] = [...profile.collection.limitedDirection];

	const runtime: SceneJewelCurrentRuntime = {
		primaryDirection,
		primaryColor,
		ready: profile.collection.ready,
		limitedDirection,
		sunColor: [...profile.collection.sunColor],
		normalOverride: [0, 0, 0, 1],
		preExposure: 1,
		swapLightFactor: profile.collection.swapLightFactor,
		nativeCullingSign: 1,
		nativePrimitiveDeterminantSign: 1,
		nativeFrontFaceParity: -1,
	};

	const update: MeshStandardMaterial['onBeforeRender'] = (renderer, scene, camera, geometry, object) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		if (!validatedGeometries.has(geometry)) {
			const count = geometry.getAttribute('position')?.count;
			if (
				!geometry.userData.sceneJewelCurrentNativeFrame ||
				!count ||
				SCENE_JEWEL_CURRENT_ATTRIBUTES.some((name) => geometry.getAttribute(name)?.count !== count)
			) throw new Error('[SceneJewel] actual current native VF streams lost');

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
		limitedDirection[0] = view.tod.sunDirectionWorld[0];
		limitedDirection[1] = -view.tod.sunDirectionWorld[1];
		limitedDirection[2] = view.tod.sunDirectionWorld[2];
		runtime.swapLightFactor = view.tod.swapLightFactor;
		runtime.nativeCullingSign = cameraSign;
		runtime.nativePrimitiveDeterminantSign = sign;
		runtime.nativeFrontFaceParity = -sign as 1 | -1;
		refresh();
	};

	const material = applyEnvironmentLighting(createSceneJewelCurrentMaterial(profile, sources, runtime, update));
	const refresh = material.userData.sceneJewelCurrentRefreshUniforms as () => void;
	return material;
}
