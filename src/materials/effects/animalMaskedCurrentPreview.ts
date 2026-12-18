import { type BufferGeometry, type MeshStandardMaterial, type Texture } from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { ANIMAL_MASKED_CURRENT_ATTRIBUTES } from './animalMaskedCurrentGeometry.js';
import {
	createAnimalMaskedCurrentMaterial,
	type AnimalMaskedCurrentRuntime,
	type FurnitureAnimalMaskedCurrent,
} from './animalMaskedCurrentShader.js';
import { applyEnvironmentLighting } from '../../runtime/environmentLighting.js';

const validatedGeometries = new WeakSet<BufferGeometry>();

export function createDeferredAnimalMaskedCurrentMaterial(
	profile: FurnitureAnimalMaskedCurrent,
	sources: Partial<Record<string, Texture | null>>,
): MeshStandardMaterial {
	const primaryDirection = [0, 0, 1];
	const primaryColor = [1, 1, 1];
	const sunDirection = [...profile.collection.dirLightVectorLimited];

	const runtime: AnimalMaskedCurrentRuntime = {
		primaryDirection,
		primaryColor,
		sunDirection,
		swapLightFactor: 1,
		cameraSign: 1,
	};

	const update: MeshStandardMaterial['onBeforeRender'] = (renderer, scene, camera, geometry) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		if (!validatedGeometries.has(geometry)) {
			const count = geometry.getAttribute('position')?.count;
			if (
				!geometry.userData.animalMaskedCurrentNativeFrame ||
				!count ||
				ANIMAL_MASKED_CURRENT_ATTRIBUTES.some((name) => geometry.getAttribute(name)?.count !== count)
			) throw new Error('[AnimalMasked] current native source frame lost');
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
		runtime.cameraSign = Math.sign(camera.matrixWorld.determinant()) || 1;
		refresh();
	};

	const material = applyEnvironmentLighting(createAnimalMaskedCurrentMaterial(profile, sources, runtime, update));
	const refresh = material.userData.animalMaskedCurrentRefresh as () => void;
	return material;
}
