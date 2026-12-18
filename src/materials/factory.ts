import {
	Color,
	AdditiveBlending,
	DoubleSide,
	MeshStandardMaterial,
	MeshBasicMaterial,
	MultiplyBlending,
	Vector2,
	Material,
	type MeshStandardMaterialParameters,
	Texture,
} from 'three';
import type { FurnitureMaterialDefinition, ModelAssetProfile } from '../furniture/types.js';
import type { FurnitureResources } from '../resources/resources.js';
import { applySurfaceShader, readFurnitureSurface } from './surface/surfaceShader.js';
import { applyTranslucentHbcShader } from './glass/translucentHbcShader.js';
import { applyHomeSurfaceFeatures } from './surface/homeSurfaceFeatures.js';
import { applyTriplanarHbcShader } from './surface/triplanarHbcShader.js';
import { applySurfaceExtraShader, readFurnitureSurfaceExtra } from './surface/surfaceExtraShader.js';
import { createGlassMaterial, isOpaqueEquivalentGlass, readFurnitureGlass } from './glass/glassShader.js';
import { createGameplayGlassMaterial, readFurnitureGameplayGlass } from './glass/gameplayGlassShader.js';
import { createGameplayEyeMaterial, readFurnitureGameplayEye } from './surface/gameplayEyeShader.js';
import { applyMiscSurfaceShader, readFurnitureMiscSurface } from './surface/miscSurfaceShader.js';
import { createIceStaticMaterial, readFurnitureIceStatic } from './glass/iceShader.js';
import { createStainedGlassStaticMaterial, readFurnitureStainedGlassStatic } from './glass/stainedGlassShader.js';
import { createJewelMaterial, readFurnitureJewel } from './jewel/jewelShader.js';
import { readFurnitureTranslucentCrystal } from './glass/translucentCrystalShader.js';
import { createDeferredTranslucentCrystalPreviewMaterial } from './glass/translucentCrystalPreview.js';
import { readFurnitureParallaxCard } from './effects/parallaxCardShader.js';
import { createDeferredParallaxCardPreviewMaterial } from './effects/parallaxCardPreview.js';
import { createParallaxStarMaterial, readFurnitureParallaxStar } from './effects/parallaxStarShader.js';
import { createLightmassBodyMaterial, type LightmassBody } from './surface/lightmassBodyShader.js';
import { createLightmassCurrentMaterial, readLightmassCurrent } from './surface/lightmassCurrentShader.js';
import { createFXPBRMaterial, readFurnitureFXPBR } from './effects/fxPbrShader.js';
import { createWaterMaterial, readFurnitureWater } from './water/waterShader.js';
import { applyWaterGlintDetail, readFurnitureWaterGlintDetail } from './water/waterGlintDetailShader.js';
import {
	createStaticEffectCarrierMaterial,
	readFurnitureStaticEffectCarrier,
} from './effects/staticEffectCarrier.js';
import { createInkPreviewMaterial, readFurnitureInkPreview } from './effects/inkPreviewShader.js';
import {
	createLiquidVolumeStaticMaterial,
	readFurnitureLiquidVolumeStatic,
} from './glass/liquidVolumeStaticShader.js';
import {
	createClothStaticCoreMaterial,
	readFurnitureClothStaticCore,
} from './cloth/clothStaticCoreShader.js';
import { createCrystalPreviewMaterial, readFurnitureCrystalPreview } from './glass/crystalPreviewShader.js';
import { readFurnitureDiamondBillboardCurrent } from './effects/diamondBillboardCurrentShader.js';
import { createDeferredDiamondBillboardCurrentMaterial } from './effects/diamondBillboardCurrentPreview.js';
import { readFurnitureAnimalMaskedCurrent } from './effects/animalMaskedCurrentShader.js';
import { createDeferredAnimalMaskedCurrentMaterial } from './effects/animalMaskedCurrentPreview.js';
import { createFoliageMaterial, readFurnitureFoliage } from './foliage/foliageShader.js';
import { applyFoliageNormals } from './foliage/foliageNormals.js';
import { applyFoliageTransmission } from './foliage/foliageTransmission.js';
import { createEffectMaterial, readFurnitureEffect, type FurnitureEffect } from './effects/effectShader.js';
import { createEffectNeonMaterial } from './effects/effectNeonShader.js';
import { createEffectDrippingMaterial } from './effects/effectDrippingShader.js';
import { createEffectDiamondMaterial } from './effects/effectDiamondShader.js';
import { createSceneMaterial, readFurnitureScene } from './sceneShader.js';
import { createFoamMaterial, readFurnitureFoam } from './effects/foamShader.js';
import { createClothMaterial, readFurnitureCloth } from './cloth/clothShader.js';
import { createLongFeatherMaterial, readFurnitureLongFeather } from './cloth/longFeatherShader.js';
import { createMirrorMaterial, readFurnitureMirror } from './glass/mirrorShader.js';
import { readFurnitureCharacterJewel } from './jewel/characterJewelShader.js';
import { createDeferredCharacterJewelPreviewMaterial } from './jewel/characterJewelPreview.js';
import { readFurnitureIntStaticMeshCurrent } from './surface/intStaticMeshCurrentShader.js';
import { createIntStaticMeshCurrentPreviewMaterial } from './surface/intStaticMeshCurrentPreview.js';
import { readFurnitureSceneJewelCurrent } from './jewel/jewelCurrentShader.js';
import { createDeferredSceneJewelCurrentMaterial } from './jewel/jewelCurrentPreview.js';
import {
	createSphereBillboardCurrentMaterial,
	readFurnitureSphereBillboardCurrent,
} from './effects/sphereBillboardCurrentShader.js';
import { readFurnitureABSFXCurrent } from './effects/absFxCurrentShader.js';
import { createDeferredABSFXCurrentMaterial } from './effects/absFxCurrentPreview.js';
import {
	createAnimalSimpleTransMaterial,
	readFurnitureAnimalSimpleTrans,
} from './effects/animalSimpleTransShader.js';
import {
	createNNClothUA2PreviewMaterial,
	readFurnitureNNClothUA2Preview,
} from './nncloth/nnclothUA2PreviewShader.js';
import { createWaterSmallPropMaterial, readFurnitureWaterSmallProp } from './water/waterSmallPropShader.js';
import { createLEDSignPreviewMaterial, readFurnitureLEDSignPreview } from './effects/ledSignPreviewShader.js';
import {
	createTranslucentLaceMaterial,
	readFurnitureTranslucentLace,
	translucentLaceNormalSigns,
} from './glass/translucentLaceShader.js';
import { createLayeredMaterial, readFurnitureLayered } from './layered/layeredShader.js';
import { createNNClothPreviewMaterial, readNNClothPreview } from './nncloth/nnclothPreview.js';
import { createEditorMaterialPreview, readEditorMaterialPreview } from './editorMaterialPreview.js';
import { createWaterFxResourceMaterial } from './water/waterFxAsset.js';
import { type WaterFxMaterialOptions } from './water/waterFxMaterial.js';
import {
	cloneTextureInput,
	readTextureInputs,
	sameTextureBinding,
	TEXTURE_SLOTS,
	type TextureSlot,
} from './textureInputs.js';
import { applyEnvironmentLighting } from '../runtime/environmentLighting.js';

const standardTextureSlots = [
	'map',
	'normalMap',
	'roughnessMap',
	'metalnessMap',
	'aoMap',
	'emissiveMap',
] as const;

type StandardTextureSlot = (typeof standardTextureSlots)[number];

type StandardTextures = Partial<Record<StandardTextureSlot, Texture | null>>;

/** Share pending image decoding and cache successful results. */
export interface TextureRef {
	_cache?: Texture;
	_loading?: Promise<Texture>;
	_disposed?: boolean;
	resource: string;
	resources: FurnitureResources;
	quality: ModelAssetProfile;
	standardSlots?: StandardTextureSlot[];
}

/** Lazy image variants grouped by native texture role. */
export type MaterialRegistryEntry = Record<TextureSlot, Map<number, TextureRef>>;

/** Material names map to their native texture variants. */
export type MaterialRegistry = Map<string, MaterialRegistryEntry>;

interface ResolvedMaterialTextures {
	slots: Partial<Record<TextureSlot, Texture | null>>;
	standardBindings?: Array<{ role: TextureSlot; slot: StandardTextureSlot; binding: Texture }>;
	standardMaps?: StandardTextures;
	diffuse: Texture | null;
	mask: Texture | null;
	normal: Texture | null;
	orm: Texture | null;
	tint: Texture | null;
}

export interface TextureSourceSummary {
	textureReferences: number;
}

type SourceIdentityMode = 'none' | 'name' | 'basic' | 'full' | 'side';

interface CustomFamilySpec<T = any> {
	key: string;
	label: string;
	read: (value: unknown) => T | null;
	build: (config: T, textures: ResolvedMaterialTextures, source: Material) => Material;
	selfSampling?: boolean | ((source: Material) => boolean);
	identity?: SourceIdentityMode;
}

const EXTRA_PROFILE_KEYS = ['waterGlintDetail', 'surfaceExtra', 'surface', 'render'] as const;

function getOrCreateRegistryEntry(registry: MaterialRegistry, baseName: string): MaterialRegistryEntry {
	let entry = registry.get(baseName);
	if (!entry) {
		entry = Object.fromEntries(TEXTURE_SLOTS.map((slot) => [slot, new Map()])) as MaterialRegistryEntry;
		registry.set(baseName, entry);
	}

	return entry;
}

export function resolveMaterialBaseName(mat: Material): string | null {
	if (!readTextureInputs(mat.userData)) return null;
	if (!mat.name.trim()) throw new Error('Material textureInputs requires a stable source material name');

	return mat.name;
}

/** Reuse pending decoding across concurrent image requests. */
export async function resolveTextureRef(ref: TextureRef): Promise<Texture> {
	if (ref._disposed) throw new Error('[Furniture] Material image reference disposed');
	if (ref._cache) return ref._cache;
	if (ref._loading) return ref._loading;

	const texturePromise = ref.resources.image(ref.resource, ref.quality);

	ref._loading = texturePromise
		.then((texture) => {
			if (ref._disposed) throw new Error('[Furniture] Material reference disposed during image decoding');

			ref._cache = texture;
			ref._loading = undefined;
			return ref._cache;
		})
		.catch((error) => {
			ref._loading = undefined;
			delete ref._cache;
			throw error;
		});

	return ref._loading;
}

function extractTexture(mat: Material, type: 'D' | 'N' | 'O'): Texture | null {
	if (type === 'D' && (mat as any).isMeshBasicMaterial) return (mat as any).map ?? null;
	if (!(mat as any).isMeshStandardMaterial) return null;

	const stdMat = mat as MeshStandardMaterial;
	switch (type) {
	case 'D':
		return stdMat.map ?? null;
	case 'N':
		return stdMat.normalMap ?? null;
	case 'O':
		return stdMat.roughnessMap ?? stdMat.metalnessMap ?? null;
	}
}

/** Standard TextureInfo maps are constructed directly from the current inline definition. */
function getSourceMaterialTextures(sourceMat: Material): ResolvedMaterialTextures {
	return {
		slots: {},
		diffuse: extractTexture(sourceMat, 'D'),
		mask: null,
		normal: extractTexture(sourceMat, 'N'),
		orm: extractTexture(sourceMat, 'O'),
		tint: null,
	};
}

function hasResolvedTextures(textures: ResolvedMaterialTextures): boolean {
	return !!(
		textures.diffuse ||
		textures.mask ||
		textures.normal ||
		textures.orm ||
		textures.tint ||
		Object.values(textures.slots).some(Boolean)
	);
}

/** Native array selection clamps within the complete declared slice table. */
function getTextureVariantRef(
	entry: MaterialRegistryEntry | undefined,
	type: keyof MaterialRegistryEntry,
	variantIdx: number,
	sourceMat: Material,
): TextureRef | undefined {
	if (!entry || !entry[type].size) return undefined;

	const depth = sourceMat.userData.arrayDepths?.[type] ?? entry[type].size;
	if (
		!Number.isSafeInteger(depth) ||
		depth !== entry[type].size ||
		!Number.isSafeInteger(variantIdx)
	) throw new Error('[Furniture] Invalid declared texture slice domain');

	return entry[type].get(Math.max(0, Math.min(depth - 1, variantIdx)));
}

/** Assemble fixed inputs and complete native arrays once per material owner. */
async function resolveMaterialTextures({
	sourceMat,
	registryEntry,
}: {
	sourceMat: Material;
	registryEntry?: MaterialRegistryEntry;
}): Promise<ResolvedMaterialTextures> {
	const inputs = readTextureInputs(sourceMat.userData);
	if (!inputs) return getSourceMaterialTextures(sourceMat);

	const slots: Partial<Record<TextureSlot, Texture | null>> = {};
	const standardBindings: NonNullable<ResolvedMaterialTextures['standardBindings']> = [];
	const ua2 = readFurnitureNNClothUA2Preview(sourceMat.userData.nnclothUA2Preview);
	if (sourceMat.userData.nnclothUA2Preview && !ua2) throw new Error(`[ModelManager] ${sourceMat.name}: invalid NNCloth UA2 contract`);

	await Promise.all(
		Object.entries(inputs).map(async ([key, input]) => {
			const role = key as TextureSlot;
			if (input.paperLayer) {
				const entries = registryEntry?.[role];
				const refs = input.images.map((name, index) => {
					const ref = entries?.get(index);
					if (!ref || ref.resource !== name) throw new Error(`[Furniture] Missing native ${role} array layer ${index}`);

					return ref;
				});
				const first = refs[0]!;
				if (refs.some((ref) => ref.resources !== first.resources || ref.quality !== first.quality)) throw new Error('[Furniture] Array layers require one resource owner and quality');

				slots[role] = await first.resources.paperArray(refs.map((ref) => ref.resource), first.quality);
				for (const slot of first.standardSlots ?? []) {
					const binding = (sourceMat as Material & StandardTextures)[slot];
					if (binding) standardBindings.push({ role, slot, binding });
				}

				return;
			}

			if (
				(sourceMat.userData.sphereBillboardCurrent && role === 'B') ||
				(ua2 && (role === 'B' || role === 'C'))
			) {
				const depth = ua2 ? ua2.textures[role]?.depth : sourceMat.userData.arrayDepths?.B;
				const entries = registryEntry?.[role];
				if (
					!entries ||
					!Number.isSafeInteger(depth) ||
					depth !== input.images.length ||
					entries.size !== depth
				) throw new Error(`[ModelManager] ${sourceMat.name}: complete native ${role} array required`);

				const refs = input.images.map((name, index) => {
					const ref = entries.get(index);
					if (!ref || ref.resource !== name) throw new Error(`[ModelManager] ${sourceMat.name}: missing ${role} array layer ${index}`);

					return ref;
				});
				const first = refs[0]!;
				if (
					refs.some((ref) => ref.resources !== first.resources || ref.quality !== first.quality)
				) throw new Error('[Furniture] Array layers require one resource owner and quality');

				slots[role] = await first.resources.arrayImage(refs.map((ref) => ref.resource), first.quality);
				return;
			}

			const ref = getTextureVariantRef(registryEntry, role, 0, sourceMat);
			if (!ref || !input.images.includes(ref.resource)) throw new Error(
				`[ModelManager] ${sourceMat.name}: missing declared native texture input ${role}`,
			);

			const texture = await resolveTextureRef(ref);
			slots[role] = texture;
			for (const slot of ref.standardSlots ?? []) {
				const binding = (sourceMat as Material & StandardTextures)[slot];
				if (binding) standardBindings.push({ role, slot, binding });
			}
		}),
	);
	return {
		slots,
		standardBindings,
		diffuse: slots.D ?? null,
		mask: slots.M ?? null,
		normal: slots.N ?? null,
		orm: slots.O ?? null,
		tint: slots.T ?? null,
	};
}

function readLightmassBody(value: unknown): LightmassBody | null {
	if (!value || typeof value !== 'object') return null;

	const c = value as LightmassBody;
	if (c.family !== 'lightmass-body' || c.version !== 1) return null;

	for (const key of [
		'diffuseOcc',
		'specOcc',
		'roughBias',
		'materialAO',
		'uvScale',
		'normalUvScale',
		'normalIntensity',
	] as const) {
		if (!Number.isFinite(c[key])) return null;
	}

	for (const [key, size] of [
		['tint', 3],
		['occColor', 3],
		['primitive33', 4],
		['ao', 2],
		['roughness', 2],
		['metalness', 2],
	] as const) {
		if (!Array.isArray(c[key]) || c[key].length !== size || !c[key].every(Number.isFinite)) return null;
	}

	if (
		![c.srgb, c.mipmaps].every(
			(values) =>
				Array.isArray(values) &&
				values.length === 3 &&
				values.every((item) => typeof item === 'boolean'),
		)
	) return null;

	return c;
}

function applyIdentity(
	material: Material,
	source: Material,
	key: string,
	config: unknown,
	mode: SourceIdentityMode,
): Material {
	if (mode === 'none') return material;

	material.name = source.name;
	material.userData = { ...source.userData, ...material.userData, [key]: config };
	if (mode === 'name') return material;

	material.visible = source.visible;
	material.toneMapped = source.toneMapped;
	if (mode === 'basic') return material;

	material.depthTest = source.depthTest;
	material.colorWrite = source.colorWrite;
	if (mode === 'side') material.side = source.side;
	return material;
}

function buildEffectMaterial(effect: FurnitureEffect, textures: ResolvedMaterialTextures, source: Material): Material {
	if (effect.dripping) {
		const material = createEffectDrippingMaterial(effect.dripping, textures.slots);
		copyMaterialPresentation(material, source);
		material.color.setRGB(1, 1, 1);
		material.opacity = 1;
		material.transparent = true;
		material.alphaTest = 0;
		material.depthWrite = false;
		material.forceSinglePass = true;
		return material;
	}
	if (effect.fakePbr) {
		const material = new MeshBasicMaterial();
		copyMaterialPresentation(material, source);
		material.color.setRGB(...effect.fakePbr.color);
		material.opacity = 1;
		material.transparent = false;
		material.alphaTest = 0;
		material.depthWrite = true;
		return material;
	}
	if (effect.diamond) {
		const material = createEffectDiamondMaterial(effect.diamond, textures.slots);
		copyMaterialPresentation(material, source);
		material.userData.effect = effect;
		material.color.setRGB(1, 1, 1);
		material.opacity = 1;
		material.vertexColors = false;
		material.transparent = false;
		material.alphaTest = 0.3333;
		material.depthWrite = true;
		return material;
	}
	if (effect.neon) {
		const material = createEffectNeonMaterial(effect.neon, textures.slots);
		copyMaterialPresentation(material, source);
		material.userData.effect = effect;
		material.color.setRGB(1, 1, 1);
		material.vertexColors = false;
		material.transparent = false;
		material.alphaTest = 0;
		material.depthWrite = true;
		return material;
	}

	const material = createEffectMaterial(
		effect,
		textures.diffuse,
		textures.orm,
		textures.tint,
		textures.slots.D1 ?? null,
		textures.slots.D2 ?? null,
		textures.slots,
	);
	const color = material.color.clone();
	const opacity = material.opacity;
	const blending = material.blending;
	copyMaterialPresentation(material, source);
	material.color.copy(color);
	material.opacity = opacity;
	material.blending = blending;
	material.vertexColors = false;
	material.transparent = true;
	material.alphaTest = 0;
	material.depthWrite = false;
	return material;
}

function customFamily<T>(
	key: string,
	label: string,
	read: (value: unknown) => T | null,
	build: (config: T, textures: ResolvedMaterialTextures, source: Material) => Material,
	options?: { selfSampling?: boolean | ((source: Material) => boolean); identity?: SourceIdentityMode },
): CustomFamilySpec<T> {
	return { key, label, read, build, ...options };
}

function selfSlots<T>(
	key: string,
	label: string,
	read: (value: unknown) => T | null,
	create: (config: T, slots: ResolvedMaterialTextures['slots']) => Material,
	identity: SourceIdentityMode = 'basic',
): CustomFamilySpec<T> {
	return customFamily(key, label, read, (c, t) => create(c, t.slots), { selfSampling: true, identity });
}

const CUSTOM_FAMILIES: readonly CustomFamilySpec[] = [
	selfSlots('gameplayGlass', 'GameplayGlass', readFurnitureGameplayGlass, createGameplayGlassMaterial, 'full'),
	selfSlots('gameplayEye', 'GameplayEye', readFurnitureGameplayEye, createGameplayEyeMaterial, 'full'),
	selfSlots('miscSurface', 'MiscSurface', readFurnitureMiscSurface, (c, slots) => {
		const material = new MeshStandardMaterial();
		applyMiscSurfaceShader(material, c, slots);
		return material;
	}, 'full'),
	selfSlots('crystalPreview', 'CrystalPreview', readFurnitureCrystalPreview, createCrystalPreviewMaterial),
	selfSlots('inkPreview', 'InkPreview', readFurnitureInkPreview, createInkPreviewMaterial),
	customFamily('clothStaticCore', 'ClothStaticCore', readFurnitureClothStaticCore, (c, t, s) => createClothStaticCoreMaterial(c, t.slots, s), { selfSampling: true, identity: 'basic' }),
	selfSlots('iceStatic', 'IceStatic', readFurnitureIceStatic, createIceStaticMaterial),
	selfSlots('stainedGlassStatic', 'StainedGlassStatic', readFurnitureStainedGlassStatic, createStainedGlassStaticMaterial),
	selfSlots('liquidVolumeStatic', 'LiquidVolumeStatic', readFurnitureLiquidVolumeStatic, createLiquidVolumeStaticMaterial),
	customFamily('staticEffectCarrier', 'StaticEffectCarrier', readFurnitureStaticEffectCarrier, createStaticEffectCarrierMaterial, { identity: 'name' }),
	selfSlots('ledSignPreview', 'LEDSign', readFurnitureLEDSignPreview, createLEDSignPreviewMaterial),
	selfSlots('waterSmallProp', 'WaterSmallProp', readFurnitureWaterSmallProp, createWaterSmallPropMaterial),
	selfSlots('nnclothUA2Preview', 'NNCloth UA2', readFurnitureNNClothUA2Preview, createNNClothUA2PreviewMaterial),
	selfSlots('animalSimpleTrans', 'AnimalSimpleTrans', readFurnitureAnimalSimpleTrans, createAnimalSimpleTransMaterial),
	selfSlots('animalMaskedCurrent', 'AnimalMasked', readFurnitureAnimalMaskedCurrent, createDeferredAnimalMaskedCurrentMaterial),
	selfSlots('diamondBillboardCurrent', 'DiamondBillboard', readFurnitureDiamondBillboardCurrent, createDeferredDiamondBillboardCurrentMaterial),
	selfSlots('sphereBillboardCurrent', 'SphereBillboard preview', readFurnitureSphereBillboardCurrent, createSphereBillboardCurrentMaterial),
	selfSlots('sceneJewelCurrent', 'scene Jewel', readFurnitureSceneJewelCurrent, createDeferredSceneJewelCurrentMaterial),
	selfSlots('absFxCurrent', 'ABS FX', readFurnitureABSFXCurrent, createDeferredABSFXCurrentMaterial),
	selfSlots('intStaticMeshCurrent', 'IntStaticMesh', readFurnitureIntStaticMeshCurrent, createIntStaticMeshCurrentPreviewMaterial),
	selfSlots('characterJewel', 'CharacterJewel', readFurnitureCharacterJewel, createDeferredCharacterJewelPreviewMaterial),
	customFamily('editorPreview', 'editor material preview', readEditorMaterialPreview, (c, t, s) => createEditorMaterialPreview(c, t.slots, s)),
	customFamily('nnclothPreview', 'NNCloth editor preview', readNNClothPreview, (c, t, s) => createNNClothPreviewMaterial(c, t.slots, s)),
	selfSlots('parallaxCard', 'ParallaxCard', readFurnitureParallaxCard, createDeferredParallaxCardPreviewMaterial, 'side'),
	customFamily('translucentCrystal', 'TranslucentCrystal', readFurnitureTranslucentCrystal, (c, t) => createDeferredTranslucentCrystalPreviewMaterial(c, t.slots), { identity: 'side' }),
	customFamily('fxPbr', 'FXPBR', readFurnitureFXPBR, (c, t, s) => {
		if (!(s instanceof MeshStandardMaterial)) throw new Error(`[ModelManager] ${s.name}: FXPBR requires source Standard material`);

		const material = createFXPBRMaterial(c, t.diffuse, t.normal, t.orm, s);
		copyMaterialPresentation(material, s);
		material.color.setRGB(1, 1, 1);
		material.transparent = false;
		material.depthWrite = true;
		material.opacity = 1;
		material.alphaTest = 0;
		return material;
	}),
	customFamily('lightmassCurrent', 'current Lightmass', readLightmassCurrent, (c, t, s) => {
		if (!t.diffuse || !t.normal || !t.orm || !(s instanceof MeshStandardMaterial)) {
			throw new Error(`[ModelManager] ${s.name}: current Lightmass requires actual D/N/O and Standard material`);
		}

		return createLightmassCurrentMaterial(c, t.diffuse, t.normal, t.orm, s);
	}),
	customFamily('lightmassBody', 'LightmassBody', readLightmassBody, (c, t, s) => {
		if (!t.diffuse || !t.normal || !t.orm || !(s instanceof MeshStandardMaterial)) {
			throw new Error(`[ModelManager] ${s.name}: LightmassBody requires D/N/O and original Standard material`);
		}

		return createLightmassBodyMaterial(c, t.diffuse, t.normal, t.orm, s);
	}),
	customFamily('parallaxStar', 'ParallaxStar', readFurnitureParallaxStar, (c, t, s) => {
		const material = createParallaxStarMaterial(c, t.slots);
		copyMaterialPresentation(material, s);
		material.color.setRGB(1, 1, 1);
		material.opacity = 1;
		material.transparent = true;
		material.depthWrite = false;
		material.alphaTest = 0;
		return material;
	}),
	customFamily('jewel', 'jewel', readFurnitureJewel, (c, t, s) => {
		const material = createJewelMaterial(c, t.slots);
		copyMaterialPresentation(material, s);
		material.color.setRGB(1, 1, 1);
		material.opacity = 1;
		material.transparent = c.blend === 'translucent';
		material.depthWrite = !material.transparent;
		material.alphaTest = c.blend === 'masked' ? c.alphaCutoff : 0;
		return material;
	}),
	customFamily('layered', 'layered material', readFurnitureLayered, (c, t, s) => createLayeredMaterial(c, t.slots, s)),
	customFamily('cloth', 'Cloth', readFurnitureCloth, (c, t, s) => createClothMaterial(c, t.diffuse, t.normal, t.orm, t.tint, s)),
	customFamily('mirror', 'Mirror', readFurnitureMirror, (c, t, s) => {
		const material = createMirrorMaterial(c, t.slots, s);
		copyMaterialPresentation(material, s);
		material.userData.mirror = c;
		material.color.setRGB(1, 1, 1);
		material.opacity = 1;
		material.alphaTest = 0;
		material.transparent = true;
		material.depthWrite = false;
		material.forceSinglePass = true;
		return material;
	}),
	customFamily('longFeather', 'LongFeather', readFurnitureLongFeather, (c, t, s) => {
		if (readTextureInputs(s.userData)?.N?.normalEncoding !== 'native-rg') {
			throw new Error(`[ModelManager] ${s.name}: LongFeather requires preserved native RG transport`);
		}

		return createLongFeatherMaterial(c, t.slots, s);
	}),
	customFamily('translucentLace', 'translucent lace', readFurnitureTranslucentLace, (c, t, s) => {
		if (!t.diffuse || !t.normal || !t.tint) throw new Error(`[ModelManager] ${s.name}: translucent lace requires native D/N/T`);

		const inputs = readTextureInputs(s.userData);
		if (inputs?.N?.normalEncoding !== 'native-rg' || inputs?.T?.normalEncoding !== 'native-rg') {
			throw new Error(`[ModelManager] ${s.name}: translucent lace requires preserved native R/G transport`);
		}

		const signs = translucentLaceNormalSigns(s);
		return createTranslucentLaceMaterial(
			c,
			{
				albedo: t.diffuse,
				normal: t.normal,
				detailNormal: t.tint,
				normalSigns: signs,
				detailNormalSigns: signs,
			},
			s,
		);
	}),
	customFamily('foam', 'Foam', readFurnitureFoam, (c, t, s) => {
		const material = createFoamMaterial(c, t.diffuse, t.normal, t.orm, t.tint);
		copyMaterialPresentation(material, s);
		material.color.setRGB(1, 1, 1);
		material.opacity = 1;
		material.vertexColors = false;
		material.transparent = c.mode === 'surface';
		material.depthWrite = c.mode !== 'surface';
		material.alphaTest = c.mode === 'surface' ? 0 : c.cutoff;
		if (material instanceof MeshStandardMaterial) {
			material.emissive.setRGB(...c.emission);
			material.emissiveIntensity = 1;
			material.emissiveMap = null;
		}

		return material;
	}),
	customFamily('scene', 'Scene', readFurnitureScene, (c, t, s) => {
		if (!t.diffuse || !t.normal || !t.orm) throw new Error(`[ModelManager] ${s.name}: captured scene core requires D/N/O textures`);

		return createSceneMaterial(c, t.diffuse, t.normal, t.orm, s, t.tint, t.slots.N1 ?? null, t.slots);
	}),
	customFamily('effect', 'Effect', readFurnitureEffect, buildEffectMaterial, {
		selfSampling: (s) => Boolean(s.userData.effect?.bubble?.native),
	}),
	customFamily('foliage', 'Foliage', readFurnitureFoliage, (c, t, s) => {
		if (!t.diffuse || !t.orm) throw new Error(`[ModelManager] ${s.name}: Foliage requires D/O inputs`);

		const material = createFoliageMaterial(
			c,
			t.diffuse,
			t.normal,
			t.orm,
			t.tint,
			t.slots.S ?? null,
			{
				glow: t.slots.B ?? null,
				glowMask: t.slots.M ?? null,
				normalEncoding: readTextureInputs(s.userData)?.N?.normalEncoding,
			},
		);
		const opacity = material.opacity;
		const alphaTest = material.alphaTest;
		copyMaterialPresentation(material, s);
		material.color.setRGB(1, 1, 1);
		material.vertexColors = false;
		material.side = DoubleSide;
		material.transparent = false;
		material.opacity = opacity;
		material.alphaTest = alphaTest;
		material.depthWrite = true;
		material.emissiveMap = null;
		return material;
	}),
	customFamily('water', 'Water', readFurnitureWater, (c, t, s) => {
		const glintDetail = readFurnitureWaterGlintDetail(s.userData.waterGlintDetail);
		if (s.userData.waterGlintDetail && (!glintDetail || c.core !== 'glint')) {
			throw new Error(`[ModelManager] ${s.name}: invalid WaterGlintDetail contract`);
		}

		const material = createWaterMaterial(
			c,
			t.diffuse,
			t.normal,
			s,
			glintDetail ? null : t.orm,
			glintDetail ? null : t.tint,
			t.slots.D1 ?? null,
			t.slots.N1 ?? null,
		);
		if (glintDetail) applyWaterGlintDetail(material, glintDetail, t.slots);
		return material;
	}, {
		selfSampling: (s) => Boolean(s.userData.waterGlintDetail),
	}),
	customFamily('glass', 'Glass', readFurnitureGlass, (c, t, s) => {
		const material = createGlassMaterial(c, t.diffuse, t.orm);
		copyMaterialPresentation(material, s, material.premultipliedAlpha || s.premultipliedAlpha);
		material.color.setRGB(...c.color);
		material.opacity = Math.max(0, Math.min(1, c.opacity));
		material.transparent = c.colorMode !== 'stained-home-opaque';
		material.depthWrite = isOpaqueEquivalentGlass(c);
		material.forceSinglePass = c.colorMode === 'stained-home-opaque';
		return material;
	}),
];

function hasCustomProfile(source: Material): boolean {
	return (
		CUSTOM_FAMILIES.some((family) => source.userData[family.key] !== undefined) ||
		EXTRA_PROFILE_KEYS.some((key) => source.userData[key] !== undefined)
	);
}

function usesSelfSampling(source: Material): boolean {
	if (source.userData.waterGlintDetail) return true;
	return CUSTOM_FAMILIES.some((family) => {
		if (!source.userData[family.key]) return false;
		return typeof family.selfSampling === 'function' ? family.selfSampling(source) : Boolean(family.selfSampling);
	});
}

function buildCustomMaterial(textures: ResolvedMaterialTextures, source: Material): Material | null {
	for (const family of CUSTOM_FAMILIES) {
		const raw = source.userData[family.key];
		if (!raw) continue;

		const config = family.read(raw);
		if (!config) throw new Error(`[ModelManager] ${source.name}: invalid ${family.label} contract`);

		const material = family.build(config, textures, source);
		return applyIdentity(material, source, family.key, config, family.identity ?? 'none');
	}

	return null;
}

/** Bind material-owned samplers before selecting the native shader. */
function createModelMaterial(textures: ResolvedMaterialTextures, source: Material): Material {
	if (usesSelfSampling(source)) return createModelMaterialFromInputs(textures, source);

	const inputs = readTextureInputs(source.userData);
	const owned: Texture[] = [];
	const slots = { ...textures.slots };
	const standardMaps: StandardTextures = {};
	try {
		for (const [key, texture] of Object.entries(slots)) {
			const role = key as TextureSlot;
			if (!texture) continue;
			const input = inputs?.[role];
			if (!input) throw new Error(`[Furniture] Undeclared texture role ${role}`);

			const bindings = textures.standardBindings?.filter((binding) => binding.role === role) ?? [];
			const first = bindings[0]?.binding;
			// One native role cannot represent conflicting per-map samplers/UVs.
			// Inherit only a unique/equivalent state; explicit native inputs still win.
			const shared =
				first && bindings.every(({ binding }) => sameTextureBinding(first, binding))
					? first
					: undefined;
			const clone = cloneTextureInput(texture, input, shared);
			slots[role] = clone;
			owned.push(clone);

			const standardClones: Array<{ binding: Texture; texture: Texture }> = shared
				? [{ binding: shared, texture: clone }]
				: [];
			for (const { slot, binding } of bindings) {
				let matched = standardClones.find((entry) => sameTextureBinding(entry.binding, binding));
				if (!matched) {
					matched = { binding, texture: cloneTextureInput(texture, input, binding) };
					standardClones.push(matched);
					owned.push(matched.texture);
				}

				standardMaps[slot] = matched.texture;
			}
		}

		const material = createModelMaterialFromInputs(
			{
				slots,
				standardMaps,
				diffuse: slots.D ?? textures.diffuse,
				mask: slots.M ?? textures.mask,
				normal: slots.N ?? textures.normal,
				orm: slots.O ?? textures.orm,
				tint: slots.T ?? textures.tint,
			},
			source,
		);
		material.addEventListener('dispose', () => owned.forEach((texture) => texture.dispose()));
		return material;
	} catch (error) {
		owned.forEach((texture) => texture.dispose());
		throw error;
	}
}

function createModelMaterialFromInputs(textures: ResolvedMaterialTextures, source: Material): Material {
	const custom = buildCustomMaterial(textures, source);
	if (custom) return custom;

	if (source.userData.waterGlintDetail) throw new Error(`[ModelManager] ${source.name}: invalid WaterGlintDetail contract`);

	const surfaceExtra = readFurnitureSurfaceExtra(source.userData.surfaceExtra);
	if (source.userData.surfaceExtra && !surfaceExtra) throw new Error(`[ModelManager] ${source.name}: invalid SurfaceExtra contract`);

	const surface = surfaceExtra?.core ?? readFurnitureSurface(source.userData.surface);
	if (source.userData.surface && !surface) throw new Error(`[ModelManager] ${source.name}: invalid Surface contract`);

	const render = source.userData.render as
		| { unlit?: boolean; packed?: string; blend?: string }
		| undefined;
	const material = source as MeshStandardMaterial;
	const usePackedPbr = !!textures.orm && (!!surface || render?.packed === 'orm');

	const params: MeshStandardMaterialParameters = {
		roughness: material.isMeshStandardMaterial ? material.roughness : 1,
		metalness: usePackedPbr
			? material.isMeshStandardMaterial
				? material.metalness
				: 1
			: material.isMeshStandardMaterial && material.metalnessMap
				? material.metalness
				: 0,
		normalScale: new Vector2(1, 1),
		aoMapIntensity: material.isMeshStandardMaterial ? material.aoMapIntensity : 1,
	};

	if (textures.diffuse) params.map = textures.diffuse;
	if (textures.normal) params.normalMap = textures.normal;
	if (usePackedPbr) {
		params.roughnessMap = textures.orm;
		params.metalnessMap = textures.orm;
		params.aoMap = textures.orm;
	} else if (material.isMeshStandardMaterial) {
		// Standard glTF maps have declared semantics; O extras without a producer
		// contract do not. Preserve the former without guessing the latter's channels.
		params.roughnessMap = material.roughnessMap;
		params.metalnessMap = material.metalnessMap;
		params.aoMap = material.aoMap;
	}

	const mat =
		(render?.unlit || source instanceof MeshBasicMaterial) && !surface
			? new MeshBasicMaterial({ map: textures.diffuse })
			: new MeshStandardMaterial(params);
	copyMaterialPresentation(mat, source);

	// Native consumers above retain their own UV/sampling contracts. Only the
	// standard glTF pass rebinds images through the original per-map state.
	if (!surface) {
		for (const slot of standardTextureSlots) {
			if (!(slot in mat)) continue;
			const binding = textures.standardMaps?.[slot] ?? (source as Material & StandardTextures)[slot];
			if (binding) (mat as Material & StandardTextures)[slot] = binding;
		}
	}

	if (surface && mat instanceof MeshStandardMaterial) {
		mat.color.setRGB(...surface.color);
		if (surface.translucent)
			applyTranslucentHbcShader(mat, surface, textures.orm, textures.tint, textures.slots.N1 ?? null);
		else if (surface.triplanar) applyTriplanarHbcShader(mat, surface, textures.orm, textures.tint);
		else if (surfaceExtra)
			applySurfaceExtraShader(
				mat,
				surfaceExtra,
				textures.orm,
				textures.tint,
				textures.slots.N1 ?? null,
				textures.slots.T1 ?? null,
				textures.slots.O1 ?? null,
			);
		else {
			applySurfaceShader(mat, surface, textures.orm, textures.tint, textures.slots.D1);
			applyHomeSurfaceFeatures(mat, surface, textures.slots.N1 ?? null, 0);
		}
	} else if (readTextureInputs(source.userData)?.T?.usage === 'palette') {
		mat.dispose();
		throw new Error(`[Furniture] ${source.name}: palette input requires a declared material consumer`);
	}

	switch (render?.blend) {
	case 'additive':
		mat.transparent = true;
		mat.depthWrite = false;
		mat.blending = AdditiveBlending;
		break;
	case 'modulate':
		mat.transparent = true;
		mat.depthWrite = false;
		mat.blending = MultiplyBlending;
		break;
	}

	return applyFoliageNormals(mat);
}

function copyMaterialPresentation(target: Material, source: Material, premultipliedAlpha = source.premultipliedAlpha): void {
	target.name = source.name;
	target.userData = { ...source.userData, ...target.userData };
	target.side = source.side;
	target.transparent = source.transparent;
	target.opacity = source.opacity;
	target.alphaTest = source.alphaTest;
	target.depthWrite = source.depthWrite;
	target.depthTest = source.depthTest;
	target.colorWrite = source.colorWrite;
	target.toneMapped = source.toneMapped;
	target.premultipliedAlpha = premultipliedAlpha;
	target.blending = source.blending;
	target.visible = source.visible;

	const targetColor = (target as Material & { color?: Color }).color;
	const sourceColor = (source as Material & { color?: Color }).color;
	if (targetColor?.isColor && sourceColor?.isColor) targetColor.copy(sourceColor);

	if ((target as any).isMeshStandardMaterial && (source as any).isMeshStandardMaterial) {
		const targetMat = target as MeshStandardMaterial;
		const sourceMat = source as MeshStandardMaterial;
		// GLTFLoader chooses this sign from the geometry's explicit/derivative TBN.
		// Rebuilding a material for plain or dyed variants must not reset that choice.
		targetMat.normalScale.copy(sourceMat.normalScale);
		targetMat.normalMapType = sourceMat.normalMapType;
		targetMat.flatShading = sourceMat.flatShading;
		targetMat.emissive.copy(sourceMat.emissive);
		targetMat.emissiveIntensity = sourceMat.emissiveIntensity;
		targetMat.emissiveMap = sourceMat.emissiveMap;
	}
}

function prepareModelMaterial(material: Material, textures?: ResolvedMaterialTextures): Material {
	// Furniture UV transforms are authored during construction; dye edits rebuild
	// their sampler bindings. Precompute once instead of on every material draw.
	for (const value of Object.values(material)) {
		if (value instanceof Texture && value.matrixAutoUpdate) {
			value.updateMatrix();
			value.matrixAutoUpdate = false;
		}
	}

	const maskRole = material.userData.render?.foliageTransmission?.mask?.role as 'O' | 'O1' | undefined;
	const sourceMask = maskRole ? textures?.slots[maskRole] : undefined;
	const input = maskRole ? readTextureInputs(material.userData)?.[maskRole] : undefined;
	const mask = sourceMask && input ? cloneTextureInput(sourceMask, input) : undefined;
	if (mask) material.addEventListener('dispose', () => mask.dispose());
	const albedoRole = material.userData.render?.foliageTransmission?.albedo?.role as 'D1' | undefined;
	const sourceAlbedo = albedoRole ? textures?.slots[albedoRole] : undefined;
	const albedoInput = albedoRole ? readTextureInputs(material.userData)?.[albedoRole] : undefined;
	const albedo = sourceAlbedo && albedoInput ? cloneTextureInput(sourceAlbedo, albedoInput) : undefined;
	if (albedo) material.addEventListener('dispose', () => albedo.dispose());
	return applyEnvironmentLighting(applyFoliageTransmission(material, mask, albedo));
}

export async function buildDefaultPlainMaterial(sourceMat: Material, baseName: string | null, registry: MaterialRegistry): Promise<Material> {
	if (sourceMat.userData.waterFx) {
		const options = sourceMat.userData.waterFxMaterialOptions as WaterFxMaterialOptions | undefined;
		if (!options) throw new Error('[ModelManager][X6FX] native per-slot geometry/component admission missing');

		return applyEnvironmentLighting(await createWaterFxResourceMaterial(sourceMat, options));
	}

	const hasProfile = hasCustomProfile(sourceMat);
	if (!baseName && !hasProfile) return prepareModelMaterial(sourceMat);

	const resolvedTextures = await resolveMaterialTextures({
		sourceMat,
		registryEntry: baseName ? registry.get(baseName) : undefined,
	});

	if (!hasResolvedTextures(resolvedTextures) && !hasProfile) return prepareModelMaterial(sourceMat);

	const resolvedMat = createModelMaterial(resolvedTextures, sourceMat);
	return prepareModelMaterial(resolvedMat, resolvedTextures);
}

const sourceOrigins = new WeakMap<Material, Material>();

function isReusableStandardSource(source: Material): boolean {
	return (
		source instanceof MeshStandardMaterial &&
		Object.getPrototypeOf(source) === MeshStandardMaterial.prototype &&
		!source.transparent &&
		source.userData.render !== undefined &&
		Object.keys(source.userData).every((key) => key === 'render' || key === 'textureInputs') &&
		source.onBeforeCompile === Material.prototype.onBeforeCompile &&
		source.onBeforeRender === Material.prototype.onBeforeRender &&
		source.customProgramCacheKey === Material.prototype.customProgramCacheKey
	);
}

function sameStandardSource(a: Material, b: Material): boolean {
	const left = a as unknown as Record<string, any>;
	const right = b as unknown as Record<string, any>;
	const keys = Object.keys(left).filter((key) => key !== 'uuid' && key !== '_listeners');
	if (
		keys.length !==
		Object.keys(right).filter((key) => key !== 'uuid' && key !== '_listeners').length
	) return false;

	return keys.every((key) => {
		if (!Object.prototype.hasOwnProperty.call(right, key)) return false;

		const x = left[key];
		const y = right[key];
		if (x === y) return true;
		if (key === 'userData' || key === 'defines') return JSON.stringify(x) === JSON.stringify(y);

		return (
			x && y && x.constructor === y.constructor && typeof x.equals === 'function' && x.equals(y)
		);
	});
}

/** Item-local reuse preserves source identity, all presentation/sampler state and
 * the original slot array. Native consumers and per-slot callbacks stay separate. */
export function createPlainMaterialBuilder(registry: MaterialRegistry) {
	const cache = new WeakMap<
		Material,
		{ source: Material; baseName: string | null; ready: Promise<Material> }[]
	>();
	return (source: Material, baseName: string | null): Promise<Material> => {
		const origin = sourceOrigins.get(source) ?? source;
		if (!isReusableStandardSource(source) || !isReusableStandardSource(origin)) return buildDefaultPlainMaterial(source, baseName, registry);

		const entries = cache.get(origin) ?? [];
		const existing = entries.find((entry) => entry.baseName === baseName && sameStandardSource(entry.source, source));
		if (existing) return existing.ready;

		const ready = buildDefaultPlainMaterial(source, baseName, registry);
		entries.push({ source, baseName, ready });
		cache.set(origin, entries);
		return ready;
	};
}

/** Clone the inline material template while keeping item admission local. */
export function cloneSourceMaterialForItem(source: Material): Material {
	const cloned = source.clone();
	cloned.userData = { ...(source.userData as Record<string, unknown>) };
	sourceOrigins.set(cloned, sourceOrigins.get(source) ?? source);
	return cloned;
}

/** Merge definition-qualified material names while preserving aliases. */
export function mergeMaterialRegistry(target: MaterialRegistry, source: MaterialRegistry): void {
	for (const [baseName, sourceEntry] of source.entries()) {
		const targetEntry = getOrCreateRegistryEntry(target, baseName);
		for (const type of TEXTURE_SLOTS) {
			for (const [variantIdx, ref] of sourceEntry[type].entries()) {
				const existingRef = targetEntry[type].get(variantIdx);
				if (!existingRef) {
					targetEntry[type].set(variantIdx, ref);
				}
			}
		}
	}
}

/** Registry borrows decoder sources; their resource owner releases them after all item materials. */
export function disposeMaterialRegistry(registry: MaterialRegistry): void {
	for (const entry of registry.values()) {
		for (const type of TEXTURE_SLOTS) {
			for (const ref of entry[type].values()) {
				ref._disposed = true;
				delete ref._cache;
				ref._loading = undefined;
			}
		}
	}
}

/** Create lazy image references in the producer's declared layer order. */
export function buildMaterialRegistryFromDefinition(
	definition: FurnitureMaterialDefinition,
	resources: FurnitureResources,
	quality: ModelAssetProfile,
): MaterialRegistry {
	const materialRegistry: MaterialRegistry = new Map();

	const inputs = readTextureInputs(definition.extras ?? {});
	if (!inputs) return materialRegistry;

	const baseName = definition.name;
	if (!baseName?.trim()) throw new Error('Material textureInputs requires a stable source material name');
	// A declared textureless material still needs an entry when its mesh is dyed.
	const entry = getOrCreateRegistryEntry(materialRegistry, baseName);

	const standardInfos = {
		map: definition.pbrMetallicRoughness?.baseColorTexture,
		normalMap: definition.normalTexture,
		roughnessMap: definition.pbrMetallicRoughness?.metallicRoughnessTexture,
		metalnessMap: definition.pbrMetallicRoughness?.metallicRoughnessTexture,
		aoMap: definition.occlusionTexture,
		emissiveMap: definition.emissiveTexture,
	};

	const standardRoles = new Map<StandardTextureSlot, TextureSlot>();
	for (const slot of standardTextureSlots) {
		const info = standardInfos[slot];
		if (!info) continue;
		const matches = Object.entries(inputs).filter(([, input]) => input.images.includes(info.resource));
		// Multiple native roles may alias one image. Without a unique owner keep
		// the standard map unchanged, rather than selecting an arbitrary role.
		if (matches.length === 1) standardRoles.set(slot, matches[0]![0] as TextureSlot);
	}

	for (const [key, input] of Object.entries(inputs)) {
		const type = key as TextureSlot;
		const standardSlots = standardTextureSlots.filter((slot) => standardRoles.get(slot) === type);
		input.images.forEach((resource, variantIdx) => {
			if (!/^t-[a-f0-9]{16}$/.test(resource)) throw new Error(`[Furniture] Invalid image resource ID ${resource}`);

			entry[type].set(variantIdx, { resource, resources, quality, standardSlots });
		});
	}

	return materialRegistry;
}

export function summarizeRegistryTextureSources(materialRegistry: MaterialRegistry): TextureSourceSummary {
	let textureReferences = 0;

	for (const entry of materialRegistry.values()) {
		for (const type of TEXTURE_SLOTS) {
			textureReferences += entry[type].size;
		}
	}

	return { textureReferences };
}
