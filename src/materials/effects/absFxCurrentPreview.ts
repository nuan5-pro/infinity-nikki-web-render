import { type BufferGeometry, type MeshBasicMaterial, type Texture } from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { ABS_FX_CURRENT_ATTRIBUTES } from './absFxCurrentGeometry.js';
import {
	createABSFXCurrentMaterial,
	type ABSFXCurrentRuntime,
	type FurnitureABSFXCurrent,
} from './absFxCurrentShader.js';
import { hasABSFXAnimation } from '../../runtime/materialAnimation.js';

const validatedGeometries = new WeakSet<BufferGeometry>();

export function createDeferredABSFXCurrentMaterial(
	profile: FurnitureABSFXCurrent,
	sources: Partial<Record<string, Texture | null>>,
): MeshBasicMaterial {
	const animated = hasABSFXAnimation(profile);

	const runtime: ABSFXCurrentRuntime = {
		gameTime: 0,
		unpausedTime: 0,
		textureMipBias: 0,
		inversePreExposure: 1,
		preExposure: 1,
		opacitySuppression: 0,
		collection: {
			...profile.collection,
			baseColor: [...profile.collection.baseColor],
			emissiveColor: [...profile.collection.emissiveColor],
			post: [...profile.collection.post],
		},
		nativeCullingSign: 1,
		nativePrimitiveDeterminantSign: 1,
		nativeFrontFaceParity: 1,
	};

	const update: MeshBasicMaterial['onBeforeRender'] = (renderer, scene, camera, geometry, object) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		if (!validatedGeometries.has(geometry)) {
			const count = geometry.getAttribute('position')?.count;
			if (
				!geometry.userData.absFxCurrentNativeFrame ||
				!count ||
				ABS_FX_CURRENT_ATTRIBUTES.some((name) => geometry.getAttribute(name)?.count !== count)
			) throw new Error('[ABSFX] actual current native VF/primitive streams lost');
			validatedGeometries.add(geometry);
		}

		const sign = (Math.sign(object.matrixWorld.determinant()) || 1) as 1 | -1;
		const cameraSign = (Math.sign(camera.matrixWorld.determinant()) || 1) as 1 | -1;
		runtime.gameTime = runtime.unpausedTime = Math.fround(context.clock());
		runtime.nativeCullingSign = cameraSign;
		runtime.nativePrimitiveDeterminantSign = sign;
		runtime.nativeFrontFaceParity = sign;
		refresh();
		if (animated && !renderer.getRenderTarget() && object.visible) context.draw();
	};

	const material = createABSFXCurrentMaterial(profile, sources, runtime, update);
	const refresh = material.userData.absFxCurrentRefreshUniforms as () => void;
	return material;
}
