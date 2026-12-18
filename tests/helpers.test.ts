import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	Box3,
	BoxGeometry,
	Color,
	DataArrayTexture,
	InstancedMesh,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	PerspectiveCamera,
	ShaderMaterial,
	Vector3,
	WebGLRenderTarget,
	type Scene,
	type WebGLRenderer,
} from 'three';
import { createIconAtlas } from '../src/helpers/iconAtlas.js';
import { createIconMaterial } from '../src/helpers/iconMaterial.js';
import { createSelectionOutline } from '../src/helpers/selectionOutline.js';
import { FurnitureBatch } from '../src/furniture/batch.js';
import type { LoadedFurniture } from '../src/furniture/assetStore.js';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function stubCanvas2D() {
	let lastIconId = 0;
	const ctx = {
		canvas: { width: 256, height: 256 },
		fillStyle: '',
		strokeStyle: '',
		lineWidth: 0,
		font: '',
		textAlign: '',
		textBaseline: '',
		createLinearGradient: () => ({ addColorStop: () => {} }),
		clearRect: vi.fn(),
		fillRect: vi.fn(),
		strokeRect: vi.fn(),
		fillText: vi.fn(),
		drawImage: vi.fn((img: { iconId?: number }) => {
			lastIconId = img.iconId ?? 0;
		}),
		getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
			const data = new Uint8ClampedArray(w * h * 4);
			for (let i = 0; i < data.length; i += 4) {
				data[i] = lastIconId & 255;
				data[i + 1] = 100;
				data[i + 2] = 200;
				data[i + 3] = 255;
			}
			return { data };
		}),
	};

	class MockOffscreenCanvas {
		width: number;
		height: number;

		constructor(width: number, height: number) {
			this.width = width;
			this.height = height;
		}

		getContext() {
			return ctx;
		}
	}

	vi.stubGlobal('OffscreenCanvas', MockOffscreenCanvas);
	return ctx;
}

describe('createIconAtlas & createIconMaterial', () => {
	it('backs the atlas with DataArrayTexture, reserves layer 0 for placeholder, accounts for it in preloadIcons, and uses incremental layerUpdates', async () => {
		const ctx = stubCanvas2D();
		const atlas = createIconAtlas(async (id) => ({ complete: true, iconId: id }) as unknown as HTMLImageElement);
		try {
			const texture = atlas.initTextureArray(32);
			expect(texture).toBeInstanceOf(DataArrayTexture);
			expect(atlas.getStats().usedTextures).toBe(1);
			expect(atlas.getTextureIndex(999)).toBe(0);

			const material = createIconMaterial(texture, atlas.getCurrentCapacity());
			expect(material.fragmentShader).toContain('sampler2DArray');
			expect(material.fragmentShader).not.toContain('sampler3D');
			material.dispose();

			const layerSize = 256 * 256 * 4;
			const placeholderSnapshot = new Uint8Array(texture.image.data!.subarray(0, layerSize));

			// Before initial GPU upload, loading an icon leaves layerUpdates empty for full initial upload.
			expect(await atlas.addIconToArray(10)).toBe(true);
			expect(atlas.getTextureIndex(10)).toBe(1);
			expect(texture.layerUpdates.size).toBe(0);
			expect(texture.image.data!.subarray(0, layerSize)).toEqual(placeholderSnapshot);
			expect(texture.image.data![layerSize]).toBe(10);

			// Simulate first GPU upload via Three's onUpdate callback.
			texture.onUpdate?.(texture);
			expect(await atlas.addIconToArray(20)).toBe(true);
			expect(atlas.getTextureIndex(20)).toBe(2);
			expect([...texture.layerUpdates]).toEqual([2]);
			expect(ctx.clearRect).toHaveBeenCalled();

			// Preloading 30 more icons needs 1 (placeholder) + 2 (loaded) + 30 = 33 layers -> expands to 64 in one step.
			const batchIds = Array.from({ length: 30 }, (_, i) => 100 + i);
			await atlas.preloadIcons(batchIds);
			const resized = atlas.getTextureArray()!;
			expect(resized).toBeInstanceOf(DataArrayTexture);
			expect(atlas.getCurrentCapacity()).toBe(64);
			expect(atlas.getTextureIndex(129)).toBe(32);
			expect(resized.image.data!.subarray(0, layerSize)).toEqual(placeholderSnapshot);

			// Post-upload incremental update after resize uploads only the newly added slice.
			resized.onUpdate?.(resized);
			expect(await atlas.addIconToArray(200)).toBe(true);
			expect([...resized.layerUpdates]).toEqual([33]);
		} finally {
			atlas.dispose();
		}
	});

	it('allows failed icon fetches to retry without leaking layers and enforces maxLayers cap', async () => {
		stubCanvas2D();
		let failOnce = true;
		const atlas = createIconAtlas(async (id) => {
			if (id === 42 && failOnce) {
				failOnce = false;
				return null;
			}
			return { complete: true, iconId: id } as unknown as HTMLImageElement;
		}, 4);
		try {
			atlas.initTextureArray(2);
			expect(await atlas.addIconToArray(42)).toBe(false);
			expect(atlas.getTextureIndex(42)).toBe(0);
			expect(atlas.getStats().usedTextures).toBe(1);

			expect(await atlas.addIconToArray(42)).toBe(true);
			expect(atlas.getTextureIndex(42)).toBe(1);
			expect(atlas.getStats().usedTextures).toBe(2);

			expect(await atlas.addIconToArray(43)).toBe(true);
			expect(await atlas.addIconToArray(44)).toBe(true);
			expect(atlas.getCurrentCapacity()).toBe(4);
			expect(await atlas.addIconToArray(45)).toBe(false);
			expect(atlas.getTextureIndex(45)).toBe(0);
		} finally {
			atlas.dispose();
		}
	});
});

describe('createSelectionOutline', () => {
	it('runs a 2-pass separable horizontal + vertical pipeline with depthless offscreen RTs and disposes cleanly', () => {
		const outline = createSelectionOutline();
		const boxGeo = new BoxGeometry();
		const sourceMesh = new InstancedMesh(boxGeo, new MeshBasicMaterial(), 2);
		sourceMesh.count = 1;
		sourceMesh.setMatrixAt(0, new Matrix4());

		const renderedTargets: Array<WebGLRenderTarget | null> = [];
		const renderedScenes: Scene[] = [];
		let activeTarget: WebGLRenderTarget | null = null;
		const clearColor = new Color(0x112233);
		const renderer = {
			autoClear: true,
			getPixelRatio: () => 2,
			getRenderTarget: () => activeTarget,
			setRenderTarget: (rt: WebGLRenderTarget | null) => { activeTarget = rt; },
			getClearColor: (target: Color) => target.copy(clearColor),
			getClearAlpha: () => 1,
			setClearColor: vi.fn(),
			clear: vi.fn(),
			render: vi.fn((scene: Scene) => {
				renderedTargets.push(activeTarget);
				renderedScenes.push(scene);
			}),
		} as unknown as WebGLRenderer;

		try {
			outline.updateMasks(
				new Set(['a']),
				null,
				new Map([['k', sourceMesh]]),
				new Map([['a', { meshKey: 'k', localIndex: 0 }]]),
				null,
			);

			const camera = new PerspectiveCamera();
			expect(outline.renderMaskPass(renderer, camera, 0, 50)).toBe(false);
			expect(outline.renderMaskPass(renderer, camera, 100, 0)).toBe(false);
			expect(renderedTargets).toHaveLength(0);
			expect(outline.renderMaskPass(renderer, camera, 100, 50)).toBe(true);
			expect(renderedTargets).toHaveLength(2);
			const [maskRT, horizRT] = renderedTargets;
			expect(maskRT).toBeInstanceOf(WebGLRenderTarget);
			expect(horizRT).toBeInstanceOf(WebGLRenderTarget);
			expect(horizRT).not.toBe(maskRT);
			expect(maskRT!.width).toBe(200);
			expect(maskRT!.height).toBe(100);
			expect(horizRT!.width).toBe(200);
			expect(horizRT!.height).toBe(100);
			expect(maskRT!.depthBuffer).toBe(false);
			expect(maskRT!.stencilBuffer).toBe(false);
			expect(horizRT!.depthBuffer).toBe(false);
			expect(horizRT!.stencilBuffer).toBe(false);
			expect(renderedScenes[0]).toBe(outline.maskScene);

			const horizMesh = renderedScenes[1]!.children[0] as Mesh;
			const horizMat = horizMesh.material as ShaderMaterial;
			expect(horizMat.uniforms.uMask!.value).toBe(maskRT!.texture);

			const overlayMesh = outline.overlayScene.children[0] as Mesh;
			const overlayMat = overlayMesh.material as ShaderMaterial;
			expect(overlayMat.uniforms.uHoriz!.value).toBe(horizRT!.texture);

			outline.renderOverlay(renderer);
			expect(renderedScenes[2]).toBe(outline.overlayScene);
			expect(renderedTargets[2]).toBeNull();

			const maskDispose = vi.spyOn(maskRT!, 'dispose');
			const horizDispose = vi.spyOn(horizRT!, 'dispose');
			const horizShaderDispose = vi.spyOn(horizMat, 'dispose');
			const overlayShaderDispose = vi.spyOn(overlayMat, 'dispose');
			const quadGeoDispose = vi.spyOn(overlayMesh.geometry, 'dispose');

			outline.dispose();
			expect(maskDispose).toHaveBeenCalledOnce();
			expect(horizDispose).toHaveBeenCalledOnce();
			expect(horizShaderDispose).toHaveBeenCalledOnce();
			expect(overlayShaderDispose).toHaveBeenCalledOnce();
			expect(quadGeoDispose).toHaveBeenCalledOnce();
		} finally {
			sourceMesh.dispose();
			(sourceMesh.material as MeshBasicMaterial).dispose();
			boxGeo.dispose();
		}
	});
});

describe('FurnitureBatch tight bounding box', () => {
	it('shrinks mesh.boundingBox back tightly when an outlier instance moves inward or is removed', () => {
		const geometry = new BoxGeometry(2, 2, 2);
		geometry.computeBoundingBox();
		const material = new MeshBasicMaterial();
		const asset = {
			config: { id: 1, componentCount: 1, customData: [0], colorings: {}, meshes: [] },
			data: {
				geometry,
				mergedMaterial: material,
				plainMaterials: [material],
				boundingBox: new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)),
			},
			releaseStaging() {},
			dispose() {},
		} as unknown as LoadedFurniture;

		const batch = new FurnitureBatch(asset, 8, 4096);
		try {
			const nearSlot = batch.add('near', new Matrix4().makeTranslation(0, 0, 0));
			const farSlot = batch.add('far', new Matrix4().makeTranslation(100, 0, 0));
			batch.flush();
			expect(batch.mesh.boundingBox!.max.x).toBeCloseTo(101);
			expect(batch.mesh.boundingBox!.min.x).toBeCloseTo(-1);

			// Move the outlier inward -> box shrinks tightly on flush().
			batch.setMatrix(farSlot, new Matrix4().makeTranslation(10, 0, 0));
			batch.flush();
			expect(batch.mesh.boundingBox!.max.x).toBeCloseTo(11);
			expect(batch.mesh.boundingBox!.min.x).toBeCloseTo(-1);

			// Move it back out, then remove it -> box shrinks back to the remaining instance.
			batch.setMatrix(farSlot, new Matrix4().makeTranslation(500, 0, 0));
			batch.flush();
			expect(batch.mesh.boundingBox!.max.x).toBeCloseTo(501);

			batch.remove(farSlot);
			batch.flush();
			expect(batch.mesh.boundingBox!.max.x).toBeCloseTo(1);
			expect(batch.mesh.boundingBox!.min.x).toBeCloseTo(-1);
			expect(batch.mesh.boundingSphere!.radius).toBeCloseTo(Math.sqrt(3));

			// Removing the last instance empties the bounding box and sphere.
			batch.remove(nearSlot);
			batch.flush();
			expect(batch.mesh.boundingBox!.isEmpty()).toBe(true);
			expect(batch.mesh.boundingSphere!.isEmpty()).toBe(true);
		} finally {
			batch.dispose();
			geometry.dispose();
			material.dispose();
		}
	});
});
