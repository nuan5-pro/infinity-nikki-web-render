import { expect, it, vi } from 'vitest';
import {
	Box3,
	BoxGeometry,
	DataArrayTexture,
	MeshBasicMaterial,
	MeshDepthMaterial,
	MeshDistanceMaterial,
	PerspectiveCamera,
	RGBADepthPacking,
	ShaderLib,
	Texture,
	UniformsUtils,
} from 'three';
import { FurnitureBatch } from '../src/furniture/batch.js';
import type { LoadedFurniture } from '../src/furniture/assetStore.js';

it.each(['depth', 'distance'])('keeps Paper uniforms available when %s shadow programs are reused across groups', (kind) => {
	const geometry = new BoxGeometry();
	geometry.computeBoundingBox();
	const plain = new MeshBasicMaterial({ map: new Texture() });
	const dyed = new MeshBasicMaterial({ map: new DataArrayTexture() });
	dyed.map!.userData.paperLayer = 'raw';
	dyed.userData.textureInputs = { map: { paperLayer: 'raw' } };
	const asset = {
		config: { id: 1, componentCount: 1, customData: [0], colorings: {}, meshes: [] },
		data: { geometry, mergedMaterial: [dyed, plain], plainMaterials: [dyed, plain], boundingBox: geometry.boundingBox as Box3 },
		dispose() {},
	} as unknown as LoadedFurniture;
	const batch = new FurnitureBatch(asset, 32, 4096);
	const camera = new PerspectiveCamera();

	function compileGroup(index: number) {
		const mesh = batch.mesh;
		const depth = (kind === 'depth' ? mesh.customDepthMaterial : mesh.customDistanceMaterial)!;
		Reflect.apply(mesh.onBeforeShadow, mesh, [{}, mesh, camera, camera, geometry, depth, { materialIndex: index }]);
		const source = kind === 'depth' ? ShaderLib.depth : ShaderLib.distance;
		const shader = {
			uniforms: UniformsUtils.clone(source.uniforms),
			vertexShader: source.vertexShader,
			fragmentShader: source.fragmentShader,
		};
		Reflect.apply(depth.onBeforeCompile, depth, [shader, {}]);
		return shader;
	}

	try {
		const paper = compileGroup(0);
		expect(paper.vertexShader).toContain('uniform highp usampler2D nuanCustomData');
		expect(paper.uniforms.nuanCustomData!.value).toBe(batch.data.texture);
		const plainShader = compileGroup(1);
		// Three retains the most recently compiled uniform dictionary per material,
		// even when the next group reuses an older Paper shader program.
		expect(plainShader.uniforms.nuanCustomData?.value).toBe(batch.data.texture);
		expect(plainShader.uniforms.nuanCustomDataStride?.value).toBe(batch.data.stride);

		const previous = batch.data.texture;
		batch.reserve(64);
		expect(batch.data.texture).not.toBe(previous);
		expect(compileGroup(1).uniforms.nuanCustomData?.value).toBe(batch.data.texture);
	} finally {
		batch.dispose();
		geometry.dispose();
		for (const material of [plain, dyed]) material.dispose();
		plain.map!.dispose();
		dyed.map!.dispose();
	}
});

it('uses shared opaque shadow materials for non-cutout plain batches without retaining source maps', () => {
	const geometry = new BoxGeometry();
	geometry.computeBoundingBox();
	const mapA = new Texture();
	const matA = new MeshBasicMaterial({ map: mapA });
	const matB = new MeshBasicMaterial();
	const makeAsset = (mat: MeshBasicMaterial, id: number) => ({
		config: { id, componentCount: 1, customData: [0], colorings: {}, meshes: [] },
		data: { geometry, mergedMaterial: mat, plainMaterials: [mat], boundingBox: geometry.boundingBox as Box3 },
		dispose() {},
	}) as unknown as LoadedFurniture;

	const batchA = new FurnitureBatch(makeAsset(matA, 1), 8, 4096);
	const batchB = new FurnitureBatch(makeAsset(matB, 2), 8, 4096);
	try {
		const depth = batchA.mesh.customDepthMaterial as MeshDepthMaterial;
		const dist = batchA.mesh.customDistanceMaterial as MeshDistanceMaterial;
		expect(depth).toBeInstanceOf(MeshDepthMaterial);
		expect(depth.depthPacking).toBe(RGBADepthPacking);
		expect(dist).toBeInstanceOf(MeshDistanceMaterial);
		expect(batchB.mesh.customDepthMaterial).toBe(depth);
		expect(batchB.mesh.customDistanceMaterial).toBe(dist);

		// Simulate Three.js WebGLShadowMap.getDepthMaterial() writing source map onto customDepthMaterial.
		depth.map = mapA;
		depth.alphaMap = mapA;
		expect(depth.map).toBeNull();
		expect(depth.alphaMap).toBeNull();

		const disposed = vi.fn();
		depth.addEventListener('dispose', disposed);
		batchA.dispose();
		batchB.dispose();
		expect(disposed).not.toHaveBeenCalled();
	} finally {
		geometry.dispose();
		matA.dispose();
		matB.dispose();
		mapA.dispose();
	}
});

it('uses owned shadow materials for cutout plain batches and resets map/alphaTest across mixed slots', () => {
	const geometry = new BoxGeometry();
	geometry.computeBoundingBox();
	const cutoutMap = new Texture();
	const opaqueMap = new Texture();
	const cutout = new MeshBasicMaterial({ map: cutoutMap, alphaTest: 0.33 });
	const opaque = new MeshBasicMaterial({ map: opaqueMap });
	const asset = {
		config: { id: 3, componentCount: 1, customData: [0], colorings: {}, meshes: [] },
		data: {
			geometry,
			mergedMaterial: [cutout, opaque],
			plainMaterials: [cutout, opaque],
			boundingBox: geometry.boundingBox as Box3,
		},
		dispose() {},
	} as unknown as LoadedFurniture;

	const batch = new FurnitureBatch(asset, 8, 4096);
	const camera = new PerspectiveCamera();
	try {
		const depth = batch.mesh.customDepthMaterial as MeshDepthMaterial;
		expect(depth).toBeInstanceOf(MeshDepthMaterial);
		expect(depth.map).toBe(cutoutMap);
		expect(depth.alphaTest).toBe(0.33);

		// Switching to the opaque slot clears map/alphaTest so the shadow pass never samples stale textures.
		Reflect.apply(batch.mesh.onBeforeShadow, batch.mesh, [{}, batch.mesh, camera, camera, geometry, depth, { materialIndex: 1 }]);
		expect(depth.map).toBeNull();
		expect(depth.alphaMap).toBeNull();
		expect(depth.alphaTest).toBe(0);

		// Switching back to the cutout slot restores cutout map and alphaTest.
		Reflect.apply(batch.mesh.onBeforeShadow, batch.mesh, [{}, batch.mesh, camera, camera, geometry, depth, { materialIndex: 0 }]);
		expect(depth.map).toBe(cutoutMap);
		expect(depth.alphaTest).toBe(0.33);

		const disposed = vi.fn();
		depth.addEventListener('dispose', disposed);
		batch.dispose();
		expect(disposed).toHaveBeenCalledOnce();
	} finally {
		geometry.dispose();
		cutout.dispose();
		opaque.dispose();
		cutoutMap.dispose();
		opaqueMap.dispose();
	}
});
