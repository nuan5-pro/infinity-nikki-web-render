import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AxesHelper,
	BoxGeometry,
	DirectionalLight,
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshDepthMaterial,
	PerspectiveCamera,
	Scene,
	WebGLRenderTarget,
	type Material,
	type WebGLRenderer,
} from 'three';
import { createGroupPreparation } from '../../src/runtime/groupPreparation.js';
import { prepareShadowPrograms } from '../../src/runtime/shadowPreparation.js';
import { createRenderContext } from '../../src/runtime/context.js';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function createMockHarness(options?: { shadowEnabled?: boolean }) {
	const frames = new Map<number, FrameRequestCallback>();
	let nextFrameId = 0;
	const time = 0;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		frames.set(++nextFrameId, callback);
		return nextFrameId;
	});
	vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
	vi.spyOn(performance, 'now').mockImplementation(() => time);

	const scene = new Scene();
	const camera = new PerspectiveCamera();
	const sun = new DirectionalLight();
	sun.castShadow = true;
	scene.add(sun);

	const properties = new Map<Material, unknown>();
	const programs: object[] = [];
	const shadowRT = new WebGLRenderTarget();
	let target: unknown = null;
	const depthMat = new MeshDepthMaterial();

	const renderer = {
		toneMapping: 3,
		outputColorSpace: 'srgb',
		info: { programs },
		shadowMap: {
			enabled: options?.shadowEnabled ?? false,
			type: 1,
			needsUpdate: false,
			render: vi.fn((_lights: unknown, root: Scene) => {
				renderer.setRenderTarget(shadowRT);
				root.traverseVisible((object) => {
					const mesh = object as Mesh;
					if (mesh.isMesh && mesh.castShadow) {
						renderer.renderBufferDirect(sun.shadow.camera, null, mesh.geometry, depthMat, mesh, null);
					}
				});
			}),
		},
		domElement: new EventTarget(),
		renderBufferDirect: vi.fn(),
		getRenderTarget: () => target,
		getActiveCubeFace: () => 0,
		getActiveMipmapLevel: () => 0,
		setRenderTarget: (value: unknown) => { target = value; },
		properties: { get: (material: Material) => properties.get(material) },
		getContext: () => ({
			isContextLost: () => false,
			LINK_STATUS: 2,
			getExtension: () => ({ COMPLETION_STATUS_KHR: 1 }),
			getProgramParameter: () => true,
		}),
		compile: vi.fn((object: Mesh) => {
			const material = object.material as Material;
			const prog = { program: { material }, getUniforms: () => ({ seq: [] }) };
			programs.push(prog);
			properties.set(material, {
				programs: new Map([['main', prog]]),
				uniforms: {},
			});
		}),
		initTexture: vi.fn(),
	} as unknown as WebGLRenderer;

	async function drainFrames(limit = 16) {
		for (let i = 0; i < limit && frames.size; i++) {
			const callbacks = [...frames.values()];
			frames.clear();
			for (const callback of callbacks) callback(time);
			await Promise.resolve();
			await Promise.resolve();
		}
	}

	return {
		scene,
		camera,
		sun,
		renderer,
		frames,
		drainFrames,
		dispose() {
			shadowRT.dispose();
			depthMat.dispose();
		},
	};
}

describe('object and environment-gated GPU preparation', () => {
	it('prepares detached subtrees including hidden nodes and Line objects (AxesHelper)', async () => {
		const harness = createMockHarness();
		const preparation = createGroupPreparation(
			harness.renderer,
			() => ({ scene: harness.scene, camera: harness.camera }),
			() => {},
		);

		const detached = new Group();
		const hiddenGroup = new Group();
		hiddenGroup.visible = false;
		const hiddenMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
		hiddenGroup.add(hiddenMesh);
		const axes = new AxesHelper(100);
		detached.add(hiddenGroup, axes);

		try {
			const ready = preparation.prepareObject(detached, () => false, { updateShadows: false });
			await harness.drainFrames();
			expect(await ready).toBe(true);
			const compiledMaterials = vi.mocked(harness.renderer.compile).mock.calls.map(([obj]) => (obj as Mesh).material);
			expect(compiledMaterials).toContain(hiddenMesh.material);
			expect(compiledMaterials).toContain(axes.material);

			// Subsequent non-shadow preparations must not dirty the shadow map.
			harness.renderer.shadowMap.needsUpdate = false;
			const nonShadowHelper = new AxesHelper(25);
			const helperReady = preparation.prepareObject(nonShadowHelper, () => false, { updateShadows: false });
			await harness.drainFrames();
			expect(await helperReady).toBe(true);
			expect(harness.renderer.shadowMap.needsUpdate).toBe(false);
			nonShadowHelper.dispose();

			// prepareScene also covers visible Line helpers in the scene.
			const sceneAxes = new AxesHelper(50);
			harness.scene.add(sceneAxes);
			const sceneReady = preparation.prepareScene(() => false);
			await harness.drainFrames();
			expect(await sceneReady).toBe(true);
			const allCompiled = vi.mocked(harness.renderer.compile).mock.calls.map(([obj]) => (obj as Mesh).material);
			expect(allCompiled).toContain(sceneAxes.material);
			expect(harness.renderer.shadowMap.needsUpdate).toBe(true);
			sceneAxes.dispose();
		} finally {
			preparation.dispose();
			hiddenMesh.geometry.dispose();
			(hiddenMesh.material as MeshBasicMaterial).dispose();
			axes.dispose();
			harness.dispose();
		}
	});

	it('defers compilation while isReady is false, still cancels stale work immediately, and resumes once ready', async () => {
		let envReady = false;
		const harness = createMockHarness();
		const preparation = createGroupPreparation(
			harness.renderer,
			() => ({ scene: harness.scene, camera: harness.camera }),
			() => {},
			undefined,
			() => envReady,
		);

		const kept = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
		const cancelled = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
		let staleCancelled = false;

		try {
			const keptPromise = preparation.prepare(kept, () => false);
			const cancelledPromise = preparation.prepare(cancelled, () => staleCancelled);

			// Run a frame while envReady is false: zero compiles occur.
			const firstBatch = [...harness.frames.values()];
			harness.frames.clear();
			firstBatch[0]!(0);
			await Promise.resolve();
			expect(harness.renderer.compile).not.toHaveBeenCalled();

			// Cancelling settles immediately on the next frame even while envReady is still false.
			staleCancelled = true;
			const secondBatch = [...harness.frames.values()];
			harness.frames.clear();
			secondBatch[0]!(16);
			await Promise.resolve();
			expect(await cancelledPromise).toBe(false);
			expect(harness.renderer.compile).not.toHaveBeenCalled();

			// Flipping envReady compiles only the surviving candidate once.
			envReady = true;
			await harness.drainFrames();
			expect(await keptPromise).toBe(true);
			expect(harness.renderer.compile).toHaveBeenCalledTimes(1);
			expect((vi.mocked(harness.renderer.compile).mock.calls[0]![0] as Mesh).material).toBe(kept.material);
		} finally {
			preparation.dispose();
			kept.geometry.dispose();
			(kept.material as MeshBasicMaterial).dispose();
			cancelled.geometry.dispose();
			(cancelled.material as MeshBasicMaterial).dispose();
			harness.dispose();
		}
	});

	it('prepares shadow depth programs for detached hidden/frustum-culled targets and restores flags', async () => {
		const harness = createMockHarness({ shadowEnabled: true });
		const detached = new Group();
		detached.visible = false;
		const caster = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
		caster.castShadow = true;
		caster.frustumCulled = true;
		detached.add(caster);

		try {
			const task = prepareShadowPrograms(harness.renderer, harness.scene, harness.camera, () => false, detached);
			expect(harness.renderer.shadowMap.render).toHaveBeenCalledWith([harness.sun], detached, harness.camera);
			// Visibility and frustumCulled flags are restored synchronously in finally.
			expect(detached.visible).toBe(false);
			expect(caster.frustumCulled).toBe(true);
			expect(harness.renderer.compile).toHaveBeenCalledTimes(1);
			await harness.drainFrames();
			expect(await task).toBe(true);
		} finally {
			caster.geometry.dispose();
			(caster.material as MeshBasicMaterial).dispose();
			harness.dispose();
		}
	});

	it('exposes prepareObject on RenderContext with optional shadow prewarming and environment gating', async () => {
		let envReady = false;
		const harness = createMockHarness({ shadowEnabled: true });
		const context = createRenderContext({
			renderer: harness.renderer,
			scene: harness.scene,
			getCamera: () => harness.camera,
			invalidate: () => {},
			lighting: () => ({ primaryDirection: [0, 0, 1], primaryColor: [1, 1, 1], tod: { swapLightFactor: 1 } as never }),
			isEnvironmentReady: () => envReady,
		});

		const group = new Group();
		const caster = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
		caster.castShadow = true;
		const hiddenCaster = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
		hiddenCaster.castShadow = true;
		hiddenCaster.visible = false;
		group.add(caster, hiddenCaster);

		const helper = new AxesHelper(100);

		try {
			const groupTask = context.prepareObject(group, () => false, { includeHidden: false, shadows: true });
			const helperTask = context.prepareObject(helper, () => false, { shadows: false });

			// Nothing compiles while environment is not ready.
			const tick = [...harness.frames.values()];
			harness.frames.clear();
			tick[0]!(0);
			await Promise.resolve();
			expect(harness.renderer.compile).not.toHaveBeenCalled();

			envReady = true;
			await harness.drainFrames();
			expect(await Promise.all([groupTask, helperTask])).toEqual([true, true]);
			// Shadow prewarm runs only for the visible shadow-casting group, not for hidden casters or helpers.
			expect(harness.renderer.shadowMap.render).toHaveBeenCalledTimes(1);
			expect(harness.renderer.shadowMap.render).toHaveBeenCalledWith([harness.sun], group, harness.camera);
			expect(hiddenCaster.visible).toBe(false);
			expect(harness.renderer.compile).toHaveBeenCalledTimes(3);
			const compiledMaterials = vi.mocked(harness.renderer.compile).mock.calls.map(([obj]) => (obj as Mesh).material);
			expect(compiledMaterials).not.toContain(hiddenCaster.material);
		} finally {
			context.dispose();
			caster.geometry.dispose();
			(caster.material as MeshBasicMaterial).dispose();
			hiddenCaster.geometry.dispose();
			(hiddenCaster.material as MeshBasicMaterial).dispose();
			helper.dispose();
			harness.dispose();
		}
	});
});
