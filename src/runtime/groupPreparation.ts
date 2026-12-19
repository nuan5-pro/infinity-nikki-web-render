import type { Camera, Material, Mesh, Object3D, Scene, WebGLRenderer } from 'three';
import { createGpuPreparation } from './gpuPreparation.js';

type RenderableObject = Object3D & {
	isMesh?: boolean;
	isLine?: boolean;
	material?: Material | Material[];
	geometry?: Mesh['geometry'];
};

export interface PrepareObjectOptions {
	includeHidden?: boolean;
	updateShadows?: boolean;
	onProgress?: (completed: number, total: number) => void;
}

type Prepare = (mesh: Mesh, stale: () => boolean) => Promise<boolean>;

function isRenderable(object: Object3D): object is RenderableObject {
	const candidate = object as RenderableObject;
	return Boolean((candidate.isMesh || candidate.isLine) && candidate.material);
}

function materialsOf(object: RenderableObject): Material[] {
	const material = object.material;
	if (!material) return [];
	return Array.isArray(material) ? material : [material];
}

export function createGroupPreparation(
	renderer: WebGLRenderer,
	context: () => { scene: Scene; camera: Camera | undefined },
	invalidate: () => void,
	onContextRestored?: () => void | Promise<void>,
	isReady?: () => boolean,
) {
	const budgetMs = 6;
	const windowSize = 32;
	// Shared-source texture clones can initialize without uploading. Bound work
	// by CPU time and bytes instead of spending a whole frame per texture wrapper.
	const queue = createGpuPreparation(renderer, {
		invalidate,
		onContextRestored,
		maxCompiles: windowSize,
		maxInFlight: windowSize,
		maxUploads: Infinity,
		uploadBytes: 64 * 1024 * 1024,
		budgetMs,
	});

	type Candidate = {
		mesh: RenderableObject;
		materials: Material[];
		updateShadows: boolean;
		next: number;
		active: Set<Material>;
		frame: number;
		checks: number;
		stale: () => boolean;
		resolve: (ready: boolean) => void;
		reject: (error: unknown) => void;
	};

	const pending = new Set<Candidate>();
	const users = new Map<Material, number>();
	let disposed = false;
	let frame: number | undefined;
	let frameId = 0;

	function finish(candidate: Candidate, ready: boolean, error?: unknown) {
		if (!pending.delete(candidate)) return;
		for (const material of candidate.materials) {
			const count = users.get(material)! - 1;
			if (count) users.set(material, count);
			else {
				users.delete(material);
				if (!ready) queue.cancelMaterial(material);
			}
		}

		if (error !== undefined) candidate.reject(error);
		else candidate.resolve(ready);
	}

	function schedule() {
		if (!disposed && pending.size && frame === undefined) frame = requestAnimationFrame(tick);
	}

	function enqueue(candidate: Omit<Candidate, 'next' | 'active' | 'frame' | 'checks'>) {
		const entry = { ...candidate, next: 0, active: new Set<Material>(), frame: -1, checks: 0 };
		pending.add(entry);
		for (const material of candidate.materials) users.set(material, (users.get(material) ?? 0) + 1);
	}

	function tick() {
		frame = undefined;
		if (disposed || !pending.size) return;

		// Cancellation must not wait behind the frame's GPU upload budget.
		for (const candidate of pending) {
			try {
				if (candidate.stale()) finish(candidate, false);
			} catch (error) {
				finish(candidate, false, error);
			}
		}
		if (!pending.size) return;

		if (isReady && !isReady()) {
			schedule();
			return;
		}

		const target = renderer.getRenderTarget();
		try {
			if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost during model preparation');

			const { scene, camera } = context();
			if (!camera) {
				for (const candidate of [...pending]) finish(candidate, false);

				return;
			}

			renderer.setRenderTarget(null);
			// One budget reset, completion/upload drain and light scan per canvas frame.
			const start = performance.now();
			queue.beginFrame(scene, camera);
			frameId++;
			let idle = 0;
			while (pending.size && idle < pending.size && performance.now() - start < budgetMs) {
				const candidate = pending.values().next().value!;
				pending.delete(candidate);
				pending.add(candidate);
				if (candidate.stale()) {
					finish(candidate, false);
					idle = 0;
					continue;
				}

				try {
					let advanced = false;
					// Poll only the unresolved window, once per frame. Completed prefixes
					// stay out of the hot path while other materials compile in parallel.
					if (candidate.frame !== frameId) {
						candidate.frame = frameId;
						candidate.checks = candidate.active.size;
					}

					// One material per turn keeps admission and polling fair. Cached
					// materials can still advance when compilation slots are occupied.
					let material: Material | undefined;
					if (candidate.checks) {
						material = candidate.active.values().next().value!;
						candidate.active.delete(material);
						candidate.checks--;
					} else if (candidate.next < candidate.materials.length && candidate.active.size < windowSize)
						material = candidate.materials[candidate.next++]!;

					if (material) {
						if (!queue.ensure(candidate.mesh, material, scene, camera)) candidate.active.add(material);
						advanced = true;
					}

					if (candidate.next === candidate.materials.length && !candidate.active.size) {
						// Recheck once at handoff in case an earlier dependency changed
						// while this candidate's remaining materials were being prepared.
						if (candidate.materials.every((material) => queue.ensure(candidate.mesh, material, scene, camera))) {
							if (candidate.updateShadows) renderer.shadowMap.needsUpdate = true;
							finish(candidate, true);
							invalidate();
						} else candidate.next = 0;
						advanced = true;
					}

					idle = advanced ? 0 : idle + 1;
				} catch (error) {
					finish(candidate, false, error);
					idle = 0;
				}
			}
		} catch (error) {
			for (const candidate of [...pending]) finish(candidate, false, error);
		} finally {
			renderer.setRenderTarget(target);
			schedule();
		}
	}

	const prepare: Prepare = (mesh, stale) =>
		new Promise<boolean>((resolve, reject) => {
			if (disposed || stale()) {
				resolve(false);
				return;
			}

			const materials = materialsOf(mesh);
			const { scene, camera } = context();
			// A dye rebuild must not wait a frame for every unchanged, already-ready group.
			if (
				(!isReady || isReady()) &&
				camera &&
				renderer.getRenderTarget() === null &&
				queue.areReady(mesh, materials, scene, camera)
			) {
				renderer.shadowMap.needsUpdate = true;
				resolve(true);
				invalidate();
				return;
			}

			enqueue({ mesh, materials, updateShadows: true, stale, resolve, reject });
			schedule();
		});

	async function prepareRenderables(
		objects: RenderableObject[],
		stale: () => boolean,
		options?: { updateShadows?: boolean; onProgress?: (completed: number, total: number) => void },
	) {
		const items = objects.filter((object) => materialsOf(object).length > 0);
		let completed = 0;
		options?.onProgress?.(completed, items.length);
		if (!items.length) return !disposed && !stale();

		const updateShadows = options?.updateShadows ?? true;
		// Enqueue in one pass. Calling prepare() per object would rescan the whole
		// scene for every cached-readiness check before yielding to the browser.
		const results = await Promise.all(items.map((mesh) => new Promise<boolean>((resolve, reject) => {
			if (disposed || stale()) { resolve(false); return; }
			enqueue({
				mesh,
				materials: materialsOf(mesh),
				updateShadows,
				stale,
				resolve: (ready) => {
					if (ready && !stale()) options?.onProgress?.(++completed, items.length);
					resolve(ready);
				},
				reject,
			});
			schedule();
		})));
		return !stale() && results.every(Boolean);
	}

	return {
		prepare,

		async prepareObject(root: Object3D, stale: () => boolean, options?: PrepareObjectOptions) {
			const { camera } = context();
			if (disposed || !camera || stale()) return false;

			const objects: RenderableObject[] = [];
			const collect = (object: Object3D) => {
				if (isRenderable(object) && camera.layers.test(object.layers)) objects.push(object);
			};
			if (options?.includeHidden === false) root.traverseVisible(collect);
			else root.traverse(collect);

			return prepareRenderables(objects, stale, {
				updateShadows: options?.updateShadows ?? true,
				onProgress: options?.onProgress,
			});
		},

		async prepareScene(stale: () => boolean, onProgress?: (completed: number, total: number) => void) {
			const { scene, camera } = context();
			if (disposed || !camera || stale()) return false;

			const objects: RenderableObject[] = [];
			scene.traverseVisible((object) => {
				if (isRenderable(object) && camera.layers.test(object.layers)) objects.push(object);
			});
			return prepareRenderables(objects, stale, { updateShadows: true, onProgress });
		},

		dispose() {
			disposed = true;
			if (frame !== undefined) cancelAnimationFrame(frame);
			frame = undefined;
			for (const candidate of [...pending]) finish(candidate, false);

			queue.dispose();
		},
	};
}
