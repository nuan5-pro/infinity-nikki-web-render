import type { MeshStandardMaterial, Texture } from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { INT_STATIC_MESH_CURRENT_ATTRIBUTES } from './intStaticMeshCurrentGeometry.js';
import {
	createIntStaticMeshCurrentMaterial,
	type FurnitureIntStaticMeshCurrent,
	type IntStaticMeshCurrentRuntime,
} from './intStaticMeshCurrentShader.js';
import { hasIntStaticMeshAnimation } from '../../runtime/materialAnimation.js';

export function createIntStaticMeshCurrentPreviewMaterial(
	profile: FurnitureIntStaticMeshCurrent,
	sources: Partial<Record<string, Texture | null>>,
): MeshStandardMaterial {
	const animated = hasIntStaticMeshAnimation(profile);
	const runtime: IntStaticMeshCurrentRuntime = {
		primaryDirection: [0, 0, 1],
		primaryColor: [1, 1, 1],
		ready: profile.collection.ready,
		limitedDirection: [...profile.collection.limitedDirection],
		sunColor: [...profile.collection.sunColor],
		normalOverride: [0, 0, 0, 1],
		preExposure: 1,
		gameTime: 0,
		unpausedTime: 0,
		textureMipBias: 0,
		timeOfDayHours: 12,
		swapLightFactor: profile.collection.swapLightFactor,
		globalFactor: profile.collection.globalFactor,
		glintMode: profile.collection.glintMode,
		nativeCullingSign: 1,
		nativePrimitiveDeterminantSign: 1,
		nativeFrontFaceParity: 1,
	};

	const material = createIntStaticMeshCurrentMaterial(profile, sources, runtime, (renderer, scene, camera, geometry, object) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		const count = geometry.getAttribute('position')?.count;
		if (!geometry.userData.intStaticMeshCurrentNativeFrame || !count) {
			throw new Error('[IntStaticMesh] actual current native VF streams lost');
		}
		for (const name of INT_STATIC_MESH_CURRENT_ATTRIBUTES) {
			if (geometry.getAttribute(name)?.count !== count) {
				throw new Error('[IntStaticMesh] actual current native VF streams lost');
			}
		}

		const sign = Math.sign(object.matrixWorld.determinant());
		const cameraSign = Math.sign(camera.matrixWorld.determinant());
		if ((sign !== 1 && sign !== -1) || (cameraSign !== 1 && cameraSign !== -1)) {
			throw new Error('[IntStaticMesh] nonsingular actual object/camera required');
		}

		const view = context.lighting();
		runtime.primaryDirection[0] = view.primaryDirection[0]!;
		runtime.primaryDirection[1] = -view.primaryDirection[1]!;
		runtime.primaryDirection[2] = view.primaryDirection[2]!;
		runtime.primaryColor[0] = view.primaryColor[0]!;
		runtime.primaryColor[1] = view.primaryColor[1]!;
		runtime.primaryColor[2] = view.primaryColor[2]!;
		runtime.limitedDirection[0] = view.tod.sunDirectionWorld[0]!;
		runtime.limitedDirection[1] = -view.tod.sunDirectionWorld[1]!;
		runtime.limitedDirection[2] = view.tod.sunDirectionWorld[2]!;
		runtime.swapLightFactor = view.tod.swapLightFactor;
		runtime.timeOfDayHours = view.tod.minute / 60;
		runtime.gameTime = runtime.unpausedTime = Math.fround(context.clock());
		runtime.nativeCullingSign = cameraSign as 1 | -1;
		runtime.nativePrimitiveDeterminantSign = sign as 1 | -1;
		// Three.js already flips gl.frontFace when det(object.matrixWorld) < 0, so gl_FrontFacing
		// is +1 on visible front faces regardless of root.scale.y.
		runtime.nativeFrontFaceParity = 1;
		material.userData.intStaticMeshCurrentRefreshUniforms();
		if (animated && !renderer.getRenderTarget() && object.visible) context.draw();
	});

	return material;
}

export { createIntStaticMeshCurrentPreviewMaterial as createDeferredIntStaticMeshCurrentMaterial };
