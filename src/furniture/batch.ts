import {
	Box3,
	Color,
	DynamicDrawUsage,
	InstancedBufferAttribute,
	InstancedMesh,
	Matrix4,
	Mesh,
	MeshDepthMaterial,
	MeshDistanceMaterial,
	RGBADepthPacking,
	Sphere,
	Vector2,
	Vector3,
	type Camera,
	type DataTexture,
	type Intersection,
	type Material,
	type MeshStandardMaterial,
} from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import type { LoadedFurniture } from './assetStore.js';
import { CustomDataBuffer, type PaperCustomData } from './customData.js';
import { bindPaperMaterial } from './paperMaterial.js';
import { MAX_RENDER_INSTANCES } from '../helpers/instanceCapacity.js';
import { readFurnitureSurface } from '../materials/surface/surfaceShader.js';
import { readFurnitureSurfaceExtra } from '../materials/surface/surfaceExtraShader.js';

const matrix = new Matrix4();
const invWorldMatrix = new Matrix4();
const bounds = new Box3();
const scratchColor = new Color();
const localCameraPos = new Vector3();
const localInstanceCenter = new Vector3();

interface ShadowRecipe {
	onBeforeCompile: Material['onBeforeCompile'];
	customProgramCacheKey: Material['customProgramCacheKey'];
}

function createOpaqueShadowMaterial<T extends MeshDepthMaterial | MeshDistanceMaterial>(material: T): T {
	// Three's WebGLShadowMap.getDepthMaterial() assigns source.map/alphaMap onto every
	// shadow material even when alphaTest === 0, which compiles USE_MAP and leaks
	// disposed/evicted TextureSources across batches.
	const ignore = { get: () => null, set: () => {}, enumerable: true, configurable: true };
	Object.defineProperty(material, 'map', ignore);
	Object.defineProperty(material, 'alphaMap', ignore);
	return material;
}

const opaqueDepthMaterial = createOpaqueShadowMaterial(
	new MeshDepthMaterial({ depthPacking: RGBADepthPacking }),
);
const opaqueDistanceMaterial = createOpaqueShadowMaterial(new MeshDistanceMaterial());

const NON_SHADOW_USER_DATA_KEYS = [
	'glass',
	'gameplayGlass',
	'stainedGlass',
	'stainedGlassStatic',
	'translucentCrystal',
	'translucentLace',
	'liquidVolumeStatic',
	'mirror',
	'water',
	'waterSmallProp',
	'waterGlintDetail',
	'waterFx',
	'effect',
	'foam',
	'animalSimpleTrans',
	'sphereBillboardCurrent',
	'diamondBillboardCurrent',
	'staticEffectCarrier',
	'characterJewel',
] as const;

const NON_SHADOW_JEWEL_MODES = new Set(['blue-crystal-translucent', 'fake-transparent-glass']);

/** Glass, translucent, water, and effect surfaces should not cast solid opaque shadows. */
export function castsFurnitureShadow(material: Material): boolean {
	if (material.transparent) return false;

	const ud = material.userData as Record<string, unknown> | undefined;
	if (!ud) return true;

	const render = ud.render as { blend?: unknown } | undefined;
	if (typeof render?.blend === 'string' && render.blend !== 'opaque' && render.blend !== 'masked') {
		return false;
	}

	for (const key of NON_SHADOW_USER_DATA_KEYS) {
		if (ud[key]) return false;
	}

	const jewel = ud.jewel as { blend?: unknown; family?: unknown; mode?: unknown } | undefined;
	if (jewel) {
		if (
			jewel.blend === 'translucent' ||
			(typeof jewel.family === 'string' && NON_SHADOW_JEWEL_MODES.has(jewel.family)) ||
			(typeof jewel.mode === 'string' && NON_SHADOW_JEWEL_MODES.has(jewel.mode))
		) {
			return false;
		}
	}

	return true;
}

function hasShadowCutoutOrDisplacement(source: Material): boolean {
	const standard = source as MeshStandardMaterial;
	return (
		source.alphaTest > 0 ||
		source.alphaToCoverage === true ||
		Boolean(standard.displacementMap && standard.displacementScale !== 0)
	);
}

function shadowPaperKey(source: Material): string | null {
	const standard = source as MeshStandardMaterial;
	const mapLayer = standard.map?.userData?.paperLayer as string | undefined;
	const alphaLayer = standard.alphaMap?.userData?.paperLayer as string | undefined;
	if (!mapLayer && !alphaLayer) return null;

	return `paper:${mapLayer ?? ''}:${alphaLayer ?? ''}`;
}

/** Mutable storage belongs to one layer; source geometry/materials belong to its asset store. */
export class FurnitureBatch {
	mesh: InstancedMesh;
	data: CustomDataBuffer;
	readonly ids: string[] = [];
	readonly asset: LoadedFurniture;
	private hasTransparent = false;
	private canonicalMatrix!: InstancedBufferAttribute;
	private canonicalColor!: InstancedBufferAttribute;
	private sortedMatrix: InstancedBufferAttribute | null = null;
	private sortedColor: InstancedBufferAttribute | null = null;
	private sortedData: CustomDataBuffer | null = null;
	private shadowDataUniform: { value: DataTexture } | null = null;
	private usingSortedData = false;
	private sortOrder: number[] = [];
	private sortDistSq = new Float64Array(0);
	private lastSortCamPos = new Vector3(NaN, NaN, NaN);
	private sortedMatrixVersion = -1;
	private sortedColorVersion = -1;
	private sortedDataRevision = -1;
	private dirty = new Set<number>();
	private box = new Box3();
	private boundsDirty = false;
	private shadows: Material[] = [];
	private maxTextureSize: number;

	constructor(asset: LoadedFurniture, capacity: number, maxTextureSize: number) {
		this.asset = asset;
		this.maxTextureSize = maxTextureSize;
		if (!asset.data.geometry.boundsTree)
			asset.data.geometry.boundsTree = new MeshBVH(asset.data.geometry, { indirect: true });

		this.data = new CustomDataBuffer(asset.config.customData, capacity, maxTextureSize);
		this.mesh = this.createMesh(capacity);
	}

	private createMesh(capacity: number): InstancedMesh {
		const mesh = new InstancedMesh(this.asset.data.geometry, this.asset.data.mergedMaterial, capacity);
		mesh.name = `furniture:${this.asset.config.id}`;
		mesh.count = this.ids.length;
		mesh.instanceMatrix.setUsage(DynamicDrawUsage);
		mesh.setColorAt(0, new Color(1, 1, 1));
		mesh.instanceColor!.array.fill(1);
		mesh.instanceColor!.setUsage(DynamicDrawUsage);
		mesh.matrixAutoUpdate = false;
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.boundingBox = this.box;
		mesh.boundingSphere = new Sphere();
		this.canonicalMatrix = mesh.instanceMatrix;
		this.canonicalColor = mesh.instanceColor!;

		const proxy = new Mesh(mesh.geometry, mesh.material);
		const local = new Matrix4();
		const worldSphere = new Sphere();
		const hits: Intersection[] = [];
		mesh.raycast = (raycaster, intersections) => {
			this.flush();
			worldSphere.copy(mesh.boundingSphere!).applyMatrix4(mesh.matrixWorld);
			if (!raycaster.ray.intersectsSphere(worldSphere)) return;

			for (let slot = 0; slot < mesh.count; slot++) {
				mesh.getMatrixAt(slot, local);
				proxy.matrixWorld.multiplyMatrices(mesh.matrixWorld, local);
				acceleratedRaycast.call(proxy, raycaster, hits);
				for (const hit of hits) intersections.push({ ...hit, instanceId: slot, object: mesh });

				hits.length = 0;
			}
		};

		const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
		this.hasTransparent = materials.some((material) => material.transparent);
		this.shadowDataUniform = null;
		for (const material of new Set(materials)) bindPaperMaterial(material, this.data);

		const slotCastsShadow = materials.map(castsFurnitureShadow);
		const anyCastsShadow = slotCastsShadow.some(Boolean);
		const allCastShadow = anyCastsShadow && slotCastsShadow.every(Boolean);
		mesh.castShadow = anyCastsShadow;
		if (!anyCastsShadow) return mesh;

		const slotKeys = materials.map((material, index) => (slotCastsShadow[index] ? shadowPaperKey(material) : null));
		const needsCustomShadow = slotKeys.some((key) => key !== null);
		if (!needsCustomShadow) {
			const cutoutSource = materials.find(
				(material, index) => slotCastsShadow[index] && hasShadowCutoutOrDisplacement(material),
			) as MeshStandardMaterial | undefined;
			if (!cutoutSource && allCastShadow) {
				mesh.customDepthMaterial = opaqueDepthMaterial;
				mesh.customDistanceMaterial = opaqueDistanceMaterial;
				return mesh;
			}

			const depth = new MeshDepthMaterial({
				depthPacking: RGBADepthPacking,
				map: cutoutSource?.map ?? null,
				alphaMap: cutoutSource?.alphaMap ?? null,
				alphaTest: cutoutSource ? (cutoutSource.alphaToCoverage ? 0.5 : cutoutSource.alphaTest) : 0,
			});
			const distance = new MeshDistanceMaterial({
				map: cutoutSource?.map ?? null,
				alphaMap: cutoutSource?.alphaMap ?? null,
				alphaTest: cutoutSource ? (cutoutSource.alphaToCoverage ? 0.5 : cutoutSource.alphaTest) : 0,
			});
			mesh.customDepthMaterial = depth;
			mesh.customDistanceMaterial = distance;
			this.shadows.push(depth, distance);

			if (materials.length > 1) {
				const lastSignature = new WeakMap<Material, string>();
				mesh.onBeforeShadow = (_renderer, _object, _camera, _shadowCamera, _geometry, shadowMaterial, group) => {
					const index = (group as unknown as { materialIndex?: number })?.materialIndex ?? 0;
					const source = materials[index];
					if (!source) return;

					const active = shadowMaterial as MeshDepthMaterial | MeshDistanceMaterial;
					if (!slotCastsShadow[index]) {
						active.map = null;
						active.alphaMap = null;
						active.alphaTest = 2;
						if ('displacementMap' in active) active.displacementMap = null;
					} else if (hasShadowCutoutOrDisplacement(source)) {
						const standard = source as MeshStandardMaterial;
						active.map = standard.map ?? null;
						active.alphaMap = standard.alphaMap ?? null;
						active.alphaTest = source.alphaToCoverage ? 0.5 : source.alphaTest;
					} else {
						active.map = null;
						active.alphaMap = null;
						active.alphaTest = 0;
						if ('displacementMap' in active) active.displacementMap = null;
					}

					const disp = 'displacementMap' in active && Boolean(active.displacementMap && active.displacementScale !== 0);
					const signature = `${Boolean(active.map)}:${Boolean(active.alphaMap)}:${active.alphaTest > 0}:${disp}`;
					const prev = lastSignature.get(active);
					if (prev !== undefined && prev !== signature) active.needsUpdate = true;
					lastSignature.set(active, signature);
				};
			}

			return mesh;
		}

		// Paper batches use array textures on shadow-sampled maps and bind per-slot recipes.
		mesh.customDepthMaterial = new MeshDepthMaterial();
		mesh.customDistanceMaterial = new MeshDistanceMaterial();
		mesh.customDepthMaterial.userData.nuanShadowRecipe = true;
		mesh.customDistanceMaterial.userData.nuanShadowRecipe = true;
		this.shadows.push(mesh.customDepthMaterial, mesh.customDistanceMaterial);

		const shadowTintDye = new Vector2();
		const shadowDataUniform = { value: this.data.texture };
		this.shadowDataUniform = shadowDataUniform;
		const shadowUniforms = {
			nuanCustomData: shadowDataUniform,
			nuanCustomDataStride: { value: this.data.stride },
			nuanTintDyeParams: { value: shadowTintDye },
		};
		const plainRecipe: ShadowRecipe = {
			onBeforeCompile(shader) {
				// Three keeps one uniform dictionary per depth material, not per
				// cached group program. Plain variants must retain Paper bindings
				// for a subsequent group that reuses an already compiled shader.
				Object.assign(shader.uniforms, shadowUniforms);
			},
			customProgramCacheKey: () => '',
		};

		const recipes = new Map<string, ShadowRecipe>();
		const getRecipe = (key: string, distance: boolean, source: Material): ShadowRecipe => {
			if (key === 'plain') return plainRecipe;

			const cacheId = `${distance ? 'd' : 'z'}:${key}`;
			let recipe = recipes.get(cacheId);
			if (!recipe) {
				const target = distance ? new MeshDistanceMaterial() : new MeshDepthMaterial();
				target.userData = source.userData;
				target.map = (source as MeshStandardMaterial).map;
				target.alphaMap = (source as MeshStandardMaterial).alphaMap;
				bindPaperMaterial(target, this.data);
				const compile = target.onBeforeCompile;
				target.onBeforeCompile = function (shader, renderer) {
					compile.call(this, shader, renderer);
					Object.assign(shader.uniforms, shadowUniforms);
				};
				recipe = {
					onBeforeCompile: target.onBeforeCompile,
					customProgramCacheKey: target.customProgramCacheKey,
				};
				recipes.set(cacheId, recipe);
				this.shadows.push(target);
			}

			return recipe;
		};

		const uniqueKeys = new Set(slotKeys.map((key) => key ?? 'plain'));
		const hasHbc = slotKeys.some((key) => key?.includes('hbc-decimal'));
		if (uniqueKeys.size === 1 && allCastShadow) {
			const onlyKey = uniqueKeys.values().next().value!;
			const source = materials[0]!;
			const depthRecipe = getRecipe(onlyKey, false, source);
			const distanceRecipe = getRecipe(onlyKey, true, source);
			mesh.customDepthMaterial.onBeforeCompile = depthRecipe.onBeforeCompile;
			mesh.customDepthMaterial.customProgramCacheKey = depthRecipe.customProgramCacheKey;
			mesh.customDistanceMaterial.onBeforeCompile = distanceRecipe.onBeforeCompile;
			mesh.customDistanceMaterial.customProgramCacheKey = distanceRecipe.customProgramCacheKey;
			if (!hasHbc) return mesh;
		}

		const lastPaperSignature = new WeakMap<Material, string>();
		mesh.onBeforeShadow = (_renderer, _object, _camera, _shadowCamera, _geometry, depth, group) => {
			const index = (group as unknown as { materialIndex?: number })?.materialIndex ?? 0;
			const source = materials[index];
			if (!source) return;

			const active = depth as MeshDepthMaterial | MeshDistanceMaterial;
			const casts = slotCastsShadow[index] ?? true;
			const key = casts ? (slotKeys[index] ?? 'plain') : 'plain';
			if (!casts) {
				active.map = null;
				active.alphaMap = null;
				active.alphaTest = 2;
				if ('displacementMap' in active) active.displacementMap = null;
			} else {
				const standard = source as MeshStandardMaterial;
				const cutout = hasShadowCutoutOrDisplacement(source);
				const keepMaps = cutout || key !== 'plain';
				active.map = keepMaps ? (standard.map ?? null) : null;
				active.alphaMap = keepMaps ? (standard.alphaMap ?? null) : null;
				active.alphaTest = cutout ? (source.alphaToCoverage ? 0.5 : source.alphaTest) : 0;
				if (!cutout && 'displacementMap' in active) active.displacementMap = null;
			}

			if (casts && hasHbc && key.includes('hbc-decimal')) {
				const surface = readFurnitureSurfaceExtra(source.userData.surfaceExtra)?.core ??
					readFurnitureSurface(source.userData.surface);
				if (surface?.tintDyeParams) shadowTintDye.set(surface.tintDyeParams[0], surface.tintDyeParams[1]);
			}

			const distance = depth === mesh.customDistanceMaterial;
			const recipe = getRecipe(key, distance, source);
			const recipeChanged = depth.onBeforeCompile !== recipe.onBeforeCompile;
			if (recipeChanged) {
				depth.onBeforeCompile = recipe.onBeforeCompile;
				depth.customProgramCacheKey = recipe.customProgramCacheKey;
			}

			const disp = 'displacementMap' in active && Boolean(active.displacementMap && active.displacementScale !== 0);
			const signature = `${key}:${Boolean(active.map)}:${Boolean(active.alphaMap)}:${active.alphaTest > 0}:${disp}`;
			const prev = lastPaperSignature.get(active);
			if (recipeChanged || (prev !== undefined && prev !== signature)) active.needsUpdate = true;
			lastPaperSignature.set(active, signature);
		};
		return mesh;
	}

	private bindActiveDataBuffer(buffer: CustomDataBuffer): void {
		const materials = Array.isArray(this.mesh.material) ? this.mesh.material : [this.mesh.material];
		for (const material of new Set(materials)) bindPaperMaterial(material, buffer);

		if (this.shadowDataUniform) this.shadowDataUniform.value = buffer.texture;
	}

	/** Keep GPU resources warm while another scheme owns the visible instances. */
	clear(): void {
		this.endRender();
		if (this.usingSortedData) {
			this.bindActiveDataBuffer(this.data);
			this.usingSortedData = false;
		}
		this.sortOrder.length = 0;
		this.lastSortCamPos.set(NaN, NaN, NaN);
		this.mesh.removeFromParent();
		this.mesh.count = 0;
		this.ids.length = 0;
		this.dirty.clear();
		this.box.makeEmpty();
		this.boundsDirty = false;
		this.mesh.boundingSphere!.makeEmpty();
		this.canonicalColor.array.fill(1);
		this.canonicalColor.clearUpdateRanges();
		this.canonicalColor.addUpdateRange(0, this.canonicalColor.array.length);
		this.canonicalColor.needsUpdate = true;
	}

	reuse(capacity: number): void {
		this.endRender();
		this.reserve(capacity);
		this.bindActiveDataBuffer(this.usingSortedData && this.sortedData ? this.sortedData : this.data);
	}

	reserve(count: number): void {
		if (count <= this.data.capacity) return;
		if (count > MAX_RENDER_INSTANCES) throw new RangeError('Furniture instance budget exceeded');

		this.endRender();
		this.sortedData?.dispose();
		this.sortedData = null;
		this.sortedMatrix = null;
		this.sortedColor = null;
		this.usingSortedData = false;
		this.sortOrder.length = 0;
		this.lastSortCamPos.set(NaN, NaN, NaN);

		const capacity = Math.min(MAX_RENDER_INSTANCES, Math.max(count + 16, Math.ceil(this.data.capacity * 1.5)));
		const oldMesh = this.mesh;
		const oldData = this.data;
		for (const material of this.shadows) material.dispose();

		this.shadows.length = 0;
		this.data = new CustomDataBuffer(this.asset.config.customData, capacity, this.maxTextureSize);
		oldData.copyTo(this.data, this.ids.length);
		this.mesh = this.createMesh(capacity);
		this.mesh.instanceMatrix.array.set(oldMesh.instanceMatrix.array);
		this.mesh.instanceColor!.array.set(oldMesh.instanceColor!.array);
		this.mesh.instanceColor!.needsUpdate = true;
		this.mesh.instanceMatrix.needsUpdate = true;
		this.mesh.boundingSphere!.copy(oldMesh.boundingSphere!);
		oldMesh.parent?.add(this.mesh);
		oldMesh.removeFromParent();
		oldMesh.dispose();
		oldData.dispose();
	}

	setMatrix(slot: number, value: Matrix4): void {
		this.mesh.setMatrixAt(slot, value);
		this.dirty.add(slot);
		this.boundsDirty = true;
	}

	add(id: string, value: Matrix4, dyes?: PaperCustomData): number {
		this.reserve(this.ids.length + 1);

		const slot = this.ids.length;
		this.ids.push(id);
		this.mesh.count = this.ids.length;
		this.mesh.setMatrixAt(slot, value);
		this.dirty.add(slot);
		if (!this.boundsDirty) {
			bounds.copy(this.asset.data.boundingBox).applyMatrix4(value);
			this.box.union(bounds);
		}
		this.data.set(slot, dyes);
		return slot;
	}

	remove(slot: number): string | undefined {
		const last = this.ids.length - 1;
		const moved = slot === last ? undefined : this.ids[last];
		if (moved !== undefined) {
			this.ids[slot] = moved;
			this.mesh.getMatrixAt(last, matrix);
			this.mesh.setMatrixAt(slot, matrix);
			this.dirty.add(slot);
			this.data.copySlot(last, slot);

			this.mesh.getColorAt(last, scratchColor);
			this.mesh.setColorAt(slot, scratchColor);
			this.mesh.instanceColor!.addUpdateRange(slot * 3, 3);
			this.mesh.instanceColor!.needsUpdate = true;
		}
		this.dirty.delete(last);

		this.ids.pop();
		this.mesh.count = this.ids.length;
		if (!this.mesh.count) {
			this.box.makeEmpty();
			this.mesh.boundingSphere!.makeEmpty();
			this.boundsDirty = false;
		} else {
			this.boundsDirty = true;
		}

		return moved;
	}

	flush(): void {
		if (this.dirty.size) {
			const slots = [...this.dirty].sort((a, b) => a - b);
			let first = slots[0]!;
			let last = first;
			for (let i = 1; i <= slots.length; i++) {
				if (slots[i] === last + 1) {
					last = slots[i]!;
					continue;
				}

				this.mesh.instanceMatrix.addUpdateRange(first * 16, (last - first + 1) * 16);
				first = last = slots[i]!;
			}

			this.mesh.instanceMatrix.needsUpdate = true;
			if (!this.boundsDirty) this.box.getBoundingSphere(this.mesh.boundingSphere!);
			this.dirty.clear();
		}

		if (this.boundsDirty) {
			this.box.makeEmpty();
			const localBox = this.asset.data.boundingBox;
			for (let slot = 0; slot < this.mesh.count; slot++) {
				this.mesh.getMatrixAt(slot, matrix);
				bounds.copy(localBox).applyMatrix4(matrix);
				this.box.union(bounds);
			}
			if (this.box.isEmpty()) this.mesh.boundingSphere!.makeEmpty();
			else this.box.getBoundingSphere(this.mesh.boundingSphere!);
			this.boundsDirty = false;
		}

		this.data.flush();
	}

	/** Sort transparent multi-instance batches back-to-front during rendering without mutating canonical slot indices. */
	beginRender(camera?: Camera): void {
		this.flush();
		if (!camera || !this.hasTransparent || this.mesh.count <= 1) {
			if (this.usingSortedData) {
				this.bindActiveDataBuffer(this.data);
				this.usingSortedData = false;
			}
			return;
		}

		const count = this.mesh.count;
		const capacity = this.canonicalMatrix.count;
		if (!this.sortedMatrix || this.sortedMatrix.count !== capacity) {
			this.sortedMatrix = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
			this.sortedMatrix.setUsage(DynamicDrawUsage);
			this.sortedColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
			this.sortedColor.setUsage(DynamicDrawUsage);
			this.sortedData?.dispose();
			this.sortedData = new CustomDataBuffer(this.asset.config.customData, capacity, this.maxTextureSize);
			this.sortedMatrixVersion = -1;
			this.sortedColorVersion = -1;
			this.sortedDataRevision = -1;
			this.sortOrder.length = 0;
			if (this.usingSortedData) this.bindActiveDataBuffer(this.sortedData);
		}

		if (!this.usingSortedData) {
			this.bindActiveDataBuffer(this.sortedData!);
			this.usingSortedData = true;
		}

		this.mesh.updateWorldMatrix(true, false);
		invWorldMatrix.copy(this.mesh.matrixWorld).invert();
		localCameraPos.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(invWorldMatrix);

		const matrixChanged = this.canonicalMatrix.version !== this.sortedMatrixVersion || this.sortOrder.length !== count;
		const colorChanged = this.canonicalColor.version !== this.sortedColorVersion;
		const dataChanged = this.data.version !== this.sortedDataRevision;
		const cameraMoved =
			!Number.isFinite(this.lastSortCamPos.x) ||
			localCameraPos.distanceToSquared(this.lastSortCamPos) > 100;

		let orderChanged = this.sortOrder.length !== count;
		if (matrixChanged || cameraMoved || orderChanged) {
			this.lastSortCamPos.copy(localCameraPos);
			if (this.sortDistSq.length < count) {
				this.sortDistSq = new Float64Array(capacity);
			}

			this.asset.data.boundingBox.getCenter(localInstanceCenter);
			const cx = localInstanceCenter.x;
			const cy = localInstanceCenter.y;
			const cz = localInstanceCenter.z;
			const elements = this.canonicalMatrix.array;
			for (let slot = 0; slot < count; slot++) {
				const base = slot * 16;
				const ix = elements[base]! * cx + elements[base + 4]! * cy + elements[base + 8]! * cz + elements[base + 12]!;
				const iy = elements[base + 1]! * cx + elements[base + 5]! * cy + elements[base + 9]! * cz + elements[base + 13]!;
				const iz = elements[base + 2]! * cx + elements[base + 6]! * cy + elements[base + 10]! * cz + elements[base + 14]!;
				const dx = ix - localCameraPos.x;
				const dy = iy - localCameraPos.y;
				const dz = iz - localCameraPos.z;
				this.sortDistSq[slot] = dx * dx + dy * dy + dz * dz;
			}

			if (!orderChanged) {
				for (let i = 1; i < count; i++) {
					if (this.sortDistSq[this.sortOrder[i - 1]!]! + 1e-2 < this.sortDistSq[this.sortOrder[i]!]!) {
						orderChanged = true;
						break;
					}
				}
			}

			if (orderChanged) {
				if (this.sortOrder.length !== count) {
					this.sortOrder.length = count;
					for (let i = 0; i < count; i++) this.sortOrder[i] = i;
				}
				const dists = this.sortDistSq;
				this.sortOrder.sort((a, b) => dists[b]! - dists[a]!);
			}
		}

		if (orderChanged || matrixChanged) {
			const src = this.canonicalMatrix.array;
			const dst = this.sortedMatrix.array as Float32Array;
			for (let i = 0; i < count; i++) {
				const from = this.sortOrder[i]! * 16;
				dst.set(src.subarray(from, from + 16), i * 16);
			}
			this.sortedMatrix.clearUpdateRanges();
			this.sortedMatrix.addUpdateRange(0, count * 16);
			this.sortedMatrix.needsUpdate = true;
			this.sortedMatrixVersion = this.canonicalMatrix.version;
		}

		if (orderChanged || colorChanged) {
			const src = this.canonicalColor.array;
			const dst = this.sortedColor!.array as Float32Array;
			for (let i = 0; i < count; i++) {
				const from = this.sortOrder[i]! * 3;
				const to = i * 3;
				dst[to] = src[from]!;
				dst[to + 1] = src[from + 1]!;
				dst[to + 2] = src[from + 2]!;
			}
			this.sortedColor!.clearUpdateRanges();
			this.sortedColor!.addUpdateRange(0, count * 3);
			this.sortedColor!.needsUpdate = true;
			this.sortedColorVersion = this.canonicalColor.version;
		}

		if (orderChanged || dataChanged) {
			for (let i = 0; i < count; i++) {
				this.data.copySlotTo(this.sortOrder[i]!, this.sortedData!, i);
			}
			this.sortedData!.flush();
			this.sortedDataRevision = this.data.version;
		}

		this.mesh.instanceMatrix = this.sortedMatrix;
		this.mesh.instanceColor = this.sortedColor;
	}

	endRender(): void {
		this.mesh.instanceMatrix = this.canonicalMatrix;
		this.mesh.instanceColor = this.canonicalColor;
	}

	dispose(): void {
		this.endRender();
		this.sortedData?.dispose();
		this.sortedData = null;
		this.sortedMatrix = null;
		this.sortedColor = null;
		this.usingSortedData = false;
		this.sortOrder.length = 0;
		this.mesh.removeFromParent();
		this.mesh.dispose();
		this.data.dispose();
		for (const material of this.shadows) material.dispose();

		this.shadows.length = 0;
		this.ids.length = 0;
		this.dirty.clear();
		this.boundsDirty = false;
	}
}
