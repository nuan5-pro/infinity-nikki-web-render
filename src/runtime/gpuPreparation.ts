import {
	Texture,
	type Camera,
	type Material,
	type Mesh,
	type Object3D,
	type Scene,
	type WebGLRenderer,
} from 'three';
import {
	finalizeMaterial,
	materialBindingRevision,
	materialDependencies,
	materialNeedsFinalization,
} from './materialPreparation.js';
import { createTextureUploads } from './textureUploads.js';

type Renderable = Object3D & { material?: Material | Material[]; geometry?: Mesh['geometry'] };

type Program = { program: WebGLProgram; getUniforms(): unknown; isReady?: () => boolean };

type Job = {
	material: Material;
	key: string;
	generation: number;
	cancelled: boolean;
	ready: boolean;
	compile: Material['onBeforeCompile'];
	sourceKey: string;
	failed: boolean;
	programs: Program[];
	textures: Texture[];
	uniforms?: Record<string, { value: unknown }>;
	bindingRevision: number;
};

export interface GpuPreparationOptions {
	invalidate: () => void;
	onContextRestored?: () => void | Promise<void>;
	budgetMs?: number;
	maxCompiles?: number;
	maxInFlight?: number;
	maxUploads?: number;
	uploadBytes?: number;
	clock?: () => number;
}

const contexts = new WeakMap<WebGLRenderer, ReturnType<typeof createGpuPreparation>>();

export function getGpuPreparationStats(renderer: WebGLRenderer) {
	return contexts.get(renderer)?.getStats();
}

function definesKey(defines: Material['defines']): string {
	if (!defines) return '';

	let result = '';
	for (const key in defines) result += `,${key}=${defines[key]}`;
	return result;
}

function materialKey(material: Material): string {
	let key = `${material.type}|${material.customProgramCacheKey()}|${material.side}|${material.transparent ? 1 : 0}|${material.forceSinglePass ? 1 : 0}|${material.toneMapped ? 1 : 0}|${material.alphaTest > 0 ? 1 : 0}|${material.alphaHash ? 1 : 0}|${material.vertexColors ? 1 : 0}|${material.premultipliedAlpha ? 1 : 0}|${definesKey(material.defines)}`;
	const record = material as unknown as Record<string, unknown>;
	for (const prop in record) {
		const value = record[prop];
		if (value instanceof Texture) {
			key += `|${prop}:${value.uuid}:${value.channel}:${value.colorSpace}`;
		}
	}

	return key;
}

function collectTextures(material: Material, uniforms: Record<string, { value: unknown }> | undefined) {
	const result = new Set<Texture>();
	const visited = new Set<object>();

	const visit = (value: unknown) => {
		if (!value || typeof value !== 'object' || visited.has(value)) return;

		visited.add(value);
		if (value instanceof Texture) {
			if (!value.isRenderTargetTexture && !('isDepthTexture' in value)) result.add(value);
		} else if (Array.isArray(value)) value.forEach(visit);
		else if (Object.getPrototypeOf(value) === Object.prototype) Object.values(value).forEach(visit);
	};

	for (const value of Object.values(material)) if (value instanceof Texture) visit(value);

	if (uniforms) for (const uniform of Object.values(uniforms)) visit(uniform.value);
	return [...result];
}

function textureBytes(texture: Texture) {
	const images = Array.isArray(texture.image) ? texture.image : [texture.image];
	return images.reduce(
		(bytes, image) =>
			bytes +
			(image?.data?.byteLength ??
				(image?.width ?? 1) * (image?.height ?? 1) * (image?.depth ?? 1) * 4),
		0,
	);
}

/** Budget preparation work while the renderer owns programs and textures. */
export function createGpuPreparation(renderer: WebGLRenderer, options: GpuPreparationOptions) {
	const clock = options.clock ?? (() => performance.now());
	const records = new Map<Material, Map<string, Job>>();
	const releases = new Map<Material, () => void>();
	const uploads = new WeakMap<Texture, { generation: number; version: number }>();
	const textureReleases = new Map<Texture, () => void>();
	const texturePixels = createTextureUploads(renderer, textureReleases, options.invalidate, options.onContextRestored);
	const readyPrograms = new WeakSet<WebGLProgram>();

	const pending = new Set<Job>();
	const compiling = new Map<Material, Job>();

	let generation = 0;
	let disposed = false;
	let lost = false;

	let owner: unknown;
	let sceneState = '';
	let proxyScene: Scene | undefined;
	let proxySource: Scene | undefined;
	let lightsScene: Scene | undefined;
	const activeLights: Object3D[] = [];

	let spent = 0;
	let submissions = 0;
	let uploaded = 0;
	let bytes = 0;

	const stats = {
		submitted: 0,
		completed: 0,
		cancelled: 0,
		uploads: 0,
		uploadBytes: 0,
		compileCpuMs: 0,
		uploadCpuMs: 0,
		maxTaskMs: 0,
		startedAt: clock(),
		lastReadyAt: 0,
		resets: 0,
		errors: 0,
	};

	const budget = () => !disposed && !lost && spent < (options.budgetMs ?? 3);
	const hasSlot = () => compiling.size < (options.maxInFlight ?? 8);
	const canSubmit = () => budget() && submissions < (options.maxCompiles ?? 4) && hasSlot();

	const measured = <T>(kind: 'compileCpuMs' | 'uploadCpuMs', action: () => T) => {
		const start = clock();
		try {
			return action();
		} finally {
			const ms = clock() - start;
			spent += ms;
			stats[kind] += ms;
			stats.maxTaskMs = Math.max(stats.maxTaskMs, ms);
		}
	};

	function cancel(job: Job) {
		if (job.cancelled) return;

		job.cancelled = true;
		if (!job.ready) stats.cancelled++;
		pending.delete(job);
		if (compiling.get(job.material) === job) compiling.delete(job.material);
		job.programs = [];
		job.textures = [];
		job.uniforms = undefined;
		if (!pending.size && !compiling.size) texturePixels.release();
	}

	function reset() {
		generation++;
		stats.resets++;
		for (const variants of records.values()) for (const job of variants.values()) cancel(job);

		records.clear();
		renderer.shadowMap.needsUpdate = true;
		options.invalidate();
	}

	function watch(material: Material) {
		if (releases.has(material)) return;

		const release = () => {
			for (const job of records.get(material)?.values() ?? []) cancel(job);

			records.delete(material);
			releases.delete(material);
			material.removeEventListener('dispose', release);
		};

		material.addEventListener('dispose', release);
		releases.set(material, release);
	}

	function watchTexture(texture: Texture) {
		if (textureReleases.has(texture)) return;

		const release = () => {
			uploads.delete(texture);
			texture.removeEventListener('dispose', release);
			textureReleases.delete(texture);
		};

		texture.addEventListener('dispose', release);
		textureReleases.set(texture, release);
	}

	function refreshTextures(job: Job) {
		const revision = materialBindingRevision(job.material);
		if (job.bindingRevision === revision) return;

		job.textures = collectTextures(job.material, job.uniforms);
		job.bindingRevision = revision;
		job.textures.forEach(watchTexture);
	}

	function texturesReady(job: Job) {
		return job.bindingRevision === materialBindingRevision(job.material) && job.textures.every((texture) => {
			const upload = uploads.get(texture);
			return upload?.generation === generation && upload.version === texture.version;
		});
	}

	function valid(job: Job) {
		return !disposed && !lost && !job.cancelled && job.generation === generation &&
			job.compile === job.material.onBeforeCompile && job.sourceKey === job.material.customProgramCacheKey();
	}

	function completeJob(job: Job) {
		if (compiling.get(job.material) === job) compiling.delete(job.material);
		pending.delete(job);
		job.ready = true;
		job.programs = [];
		stats.completed++;
		stats.lastReadyAt = clock();
		if (!pending.size && !compiling.size) texturePixels.release();
		options.invalidate();
	}

	function collectSceneState(scene: Scene, camera: Camera, outLights?: Object3D[]): string {
		let key = `${scene.uuid}|${renderer.shadowMap.enabled ? 1 : 0}|${renderer.shadowMap.type}|${renderer.toneMapping}|${renderer.outputColorSpace}|${scene.environment?.uuid ?? ''}|${scene.fog?.constructor.name ?? ''}|${camera.layers.mask}`;
		scene.traverseVisible((object) => {
			if ('isLight' in object && object.layers.test(camera.layers)) {
				outLights?.push(object);
				key += `|${object.type}:${object.uuid}:${object.castShadow ? 1 : 0}`;
			}
		});
		return key;
	}

	function getCompilationScene(scene: Scene, camera: Camera): Scene {
		if (lightsScene !== scene) {
			activeLights.length = 0;
			collectSceneState(scene, camera, activeLights);
			lightsScene = scene;
		}
		if (proxySource !== scene || !proxyScene) {
			proxySource = scene;
			proxyScene = Object.create(scene) as Scene;
			proxyScene.traverseVisible = (callback) => {
				for (const light of activeLights) callback(light);
			};
		}

		proxyScene.children = activeLights;
		return proxyScene;
	}

	function objectKey(object: Renderable): string {
		const target = renderer.getRenderTarget();
		let key = `${target ? 1 : 0}:${target ? target.texture.colorSpace : ''}|${renderer.toneMapping}|${renderer.outputColorSpace}|${object.type}|${'isInstancedMesh' in object ? 1 : 0}|${'isBatchedMesh' in object ? 1 : 0}|${'isSkinnedMesh' in object ? 1 : 0}|${'instanceColor' in object && object.instanceColor ? 1 : 0}|${object.receiveShadow ? 1 : 0}`;
		const attributes = object.geometry?.attributes;
		if (attributes) {
			for (const name in attributes) {
				const attribute = attributes[name]!;
				key += `|${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`;
			}
		}

		return key;
	}

	function jobKey(object: Renderable, material: Material, objKey = objectKey(object)): string {
		return `${sceneState}#${materialKey(material)}#${objKey}`;
	}

	/** Readiness checks never submit work or reset the per-frame budget. */
	function areReady(object: Renderable, materials: Material[], scene: Scene, camera: Camera) {
		if (disposed || lost || owner !== scene || sceneState !== collectSceneState(scene, camera)) return false;

		const objKey = objectKey(object);
		const ready = (material: Material): boolean => {
			if (materialNeedsFinalization(material, renderer, scene)) return false;

			const job = records.get(material)?.get(jobKey(object, material, objKey));
			if (
				!job?.ready ||
				job.cancelled ||
				job.generation !== generation ||
				job.compile !== material.onBeforeCompile ||
				job.sourceKey !== material.customProgramCacheKey()
			) return false;

			return texturesReady(job) && materialDependencies(material).every(ready);
		};

		return materials.every(ready);
	}

	function beginFrame(scene: Scene, camera: Camera, sceneOwner: unknown = scene) {
		spent = submissions = uploaded = bytes = 0;

		activeLights.length = 0;
		const state = collectSceneState(scene, camera, activeLights);
		lightsScene = scene;
		if (owner !== sceneOwner) {
			owner = sceneOwner;
			reset();
		}
		if (state !== sceneState) {
			// Programs/textures remain owned by this renderer across lighting and
			// shadow variants. Retire only in-flight work; completed variants stay hot.
			for (const variants of records.values())
				for (const job of variants.values()) if (!job.ready) cancel(job);
			sceneState = state;
		}

		if (disposed || lost) return;

		const gl = renderer.getContext();
		const extension = gl.getExtension('KHR_parallel_shader_compile');
		const count = pending.size;
		for (let i = 0; i < count && pending.size; i++) {
			if (!budget()) break;
			const job = pending.values().next().value!;
			pending.delete(job);
			pending.add(job);
			if (!valid(job)) {
				cancel(job);
				continue;
			}
			// Unlike Three's timer-based poll, these captured handles never outlive
			// disposal/context invalidation or look up a removed material property.
			let complete = true;
			let failed: Program | undefined;
			for (const program of job.programs) {
				if (readyPrograms.has(program.program)) continue;
				if (!budget() || (extension && !measured('compileCpuMs', () =>
					gl.getProgramParameter(program.program, extension.COMPLETION_STATUS_KHR)))) {
					complete = false;
					break;
				}
				if (!measured('compileCpuMs', () => gl.getProgramParameter(program.program, gl.LINK_STATUS))) {
					failed = program;
					break;
				}
				measured('compileCpuMs', () => {
					program.getUniforms();
					program.isReady?.();
				});
				readyPrograms.add(program.program);
			}
			if (failed) {
				job.failed = true;
				stats.errors++;
				console.error('[GPU preparation] Shader link failed:', gl.getProgramInfoLog(failed.program));
				cancel(job);
				continue;
			}
			if (!complete) continue;

			refreshTextures(job);
			for (const texture of job.textures) {
				watchTexture(texture);

				const previous = uploads.get(texture);
				if (previous?.generation === generation && previous.version === texture.version) continue;
				if (!texturePixels.ensure(texture)) {
					complete = false;
					continue;
				}
				const size = textureBytes(texture);
				if (
					!budget() ||
					uploaded >= (options.maxUploads ?? 2) ||
					(uploaded > 0 && bytes + size > (options.uploadBytes ?? 8 * 1024 * 1024))
				) {
					complete = false;
					break;
				}

				measured('uploadCpuMs', () => renderer.initTexture(texture));
				uploads.set(texture, { generation, version: texture.version });
				uploaded++;
				bytes += size;
				stats.uploads++;
				stats.uploadBytes += size;
			}

			if (!complete) continue;
			pending.delete(job);
			completeJob(job);
		}

		if (pending.size || compiling.size) options.invalidate();
	}

	function ensure(object: Renderable, material: Material, scene: Scene, camera: Camera) {
		if (disposed || lost) return false;

		watch(material);
		if (materialNeedsFinalization(material, renderer, scene)) {
			if (!budget()) return false;
			if (object.geometry) {
				const index = Array.isArray(object.material) ? object.material.indexOf(material) : -1;
				const group = object.geometry.groups.find((group) => group.materialIndex === index) ?? null;
				measured('compileCpuMs', () => finalizeMaterial(material, renderer, scene, camera, object.geometry!, object, group));
			}
		}

		if (material.customProgramCacheKey().includes('awaiting-')) return false;

		let dependenciesReady = true;
		for (const dependency of materialDependencies(material))
			if (!ensure(object, dependency, scene, camera)) dependenciesReady = false;

		const key = jobKey(object, material);
		let variants = records.get(material);
		if (!variants) {
			variants = new Map();
			records.set(material, variants);
		}

		const previous = variants.get(key);
		if (previous?.failed) throw new Error(`GPU preparation failed for ${material.name || material.type}`);
		if (previous && (previous.compile !== material.onBeforeCompile || previous.sourceKey !== material.customProgramCacheKey()))
			cancel(previous);

		if (previous && !previous.cancelled) {
			refreshTextures(previous);
			if (!previous.ready) return false;
			if (texturesReady(previous)) return dependenciesReady;
			if (!budget() || compiling.has(material) || !hasSlot()) return false;

			previous.ready = false;
			pending.add(previous);
			compiling.set(material, previous);
			return false;
		}

		if (!canSubmit() || compiling.has(material)) return false;

		// Borrow geometry/instance state without allocating a duplicate instance
		// buffer or changing the object in the user's scene during compilation.
		const carrier = Object.create(object) as Renderable;
		carrier.children = [];
		carrier.material = material;

		const compilationScene = getCompilationScene(scene, camera);
		measured('compileCpuMs', () => renderer.compile(carrier, camera, compilationScene));

		const properties = renderer.properties.get(material) as {
			programs: Map<string, Program>;
			uniforms?: Record<string, { value: unknown }>;
		};

		const job: Job = {
			material,
			key,
			generation,
			cancelled: false,
			ready: false,
			failed: false,
			compile: material.onBeforeCompile,
			sourceKey: material.customProgramCacheKey(),
			programs: [...properties.programs.values()],
			textures: collectTextures(material, properties.uniforms),
			uniforms: properties.uniforms,
			bindingRevision: materialBindingRevision(material),
		};

		job.textures.forEach(watchTexture);
		variants.set(key, job);
		pending.add(job);
		compiling.set(material, job);
		submissions++;
		stats.submitted++;
		options.invalidate();
		return false;
	}

	const contextLost = () => {
		lost = true;
		texturePixels.lost();
		reset();
	};

	const contextRestored = () => {
		lost = false;
		reset();
		void texturePixels.restore().catch(error => {
			stats.errors++;
			console.error('[Texture recovery]', error);
		});
	};

	renderer.domElement.addEventListener('webglcontextlost', contextLost);
	renderer.domElement.addEventListener('webglcontextrestored', contextRestored);

	function dispose() {
		if (disposed) return;

		disposed = true;
		activeLights.length = 0;
		lightsScene = undefined;
		proxyScene = undefined;
		proxySource = undefined;
		texturePixels.dispose();
		reset();
		for (const release of [...releases.values()]) release();

		for (const release of [...textureReleases.values()]) release();

		renderer.domElement.removeEventListener('webglcontextlost', contextLost);
		renderer.domElement.removeEventListener('webglcontextrestored', contextRestored);
		contexts.delete(renderer);
	}

	function cancelMaterial(material: Material) {
		const variants = records.get(material);
		for (const [key, job] of variants ?? []) {
			if (!job.ready) cancel(job);
			// A rejected candidate has reported its failure. A later import may
			// retry it; do not preserve a permanently failed preparation record.
			if (job.failed) variants!.delete(key);
		}

		for (const dependency of materialDependencies(material)) cancelMaterial(dependency);
	}

	const api = {
		beginFrame,
		ensure,
		areReady,
		cancelMaterial,
		reset,
		dispose,

		getStats: () => ({
			...stats,
			pending: compiling.size,
			generation,
			parallelCompile: !!renderer.getContext().getExtension('KHR_parallel_shader_compile'),
		}),
	};

	contexts.set(renderer, api);
	return api;
}

export type GpuPreparation = ReturnType<typeof createGpuPreparation>;
