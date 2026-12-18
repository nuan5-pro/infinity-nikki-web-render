import { expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, FrontSide, Matrix4, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three';
import { processGeometryForItem, type GeometryData } from '../src/furniture/geometry.js';
import { createGlassMaterial, type FurnitureGlass } from '../src/materials/glass/glassShader.js';
import type { FurnitureModelConfig, ModelAssetProfile } from '../src/furniture/types.js';
import {
	ROCK_PROJECTION_RAW_NORMAL,
	ROCK_PROJECTION_RAW_TANGENT,
} from '../src/materials/layered/rockProjectionRawBasis.js';

function sourceGeometry() {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
	geometry.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
	geometry.setAttribute(ROCK_PROJECTION_RAW_NORMAL, new Float32BufferAttribute([0, .8, 0, 0, .8, 0, 0, .8, 0], 3));
	geometry.setAttribute(ROCK_PROJECTION_RAW_TANGENT, new Float32BufferAttribute([.4, 0, 0, -1, .4, 0, 0, -1, .4, 0, 0, -1], 4));
	geometry.setIndex([0, 1, 2]);
	geometry.userData.sourceTag = 'immutable-cache-entry';
	return geometry;
}

it.each(['full', 'lite'] as const)('reuses cached source geometry across repeated material switches starting at %s', async (first) => {
	const source = sourceGeometry();
	const metadata = structuredClone(source.userData);
	const normal = source.getAttribute(ROCK_PROJECTION_RAW_NORMAL).array.slice();
	const tangent = source.getAttribute(ROCK_PROJECTION_RAW_TANGENT).array.slice();
	const config: FurnitureModelConfig = {
		id: 1, componentCount: 1, customData: [0], colorings: {},
		root_offset: { x: 30, y: 20, z: 10 },
		meshes: [{
			sourceIndex: 0, slots: ['m'], models: { full: { path: 'shared.glb', bytes: 1 } },
			rotation: { x: 0, y: 0, z: 0, w: 1 },
			scale: { x: 2, y: 3, z: 4 }, trans: { x: 100, y: 200, z: 300 },
		}],
	};
	const results: GeometryData[] = [];
	const other = first === 'full' ? 'lite' : 'full';

	try {
		for (const quality of [first, other, first, other] as ModelAssetProfile[]) {
			const result = await processGeometryForItem(1, config, { model: 'full', material: quality }, async () => {
				const material = new MeshStandardMaterial({ roughness: quality === 'full' ? .5 : 1 });
				return {
					meshEntries: [{ geometry: source, localMatrix: new Matrix4().makeRotationZ(.4), material, baseName: null }],
					materialRegistry: new Map(),
					dispose: () => material.dispose(),
				};
			});
			expect(result).toBeDefined();
			results.push(result!);
		}

		expect(source.userData).toEqual(metadata);
		expect(source.getAttribute(ROCK_PROJECTION_RAW_NORMAL).array).toEqual(normal);
		expect(source.getAttribute(ROCK_PROJECTION_RAW_TANGENT).array).toEqual(tangent);
		for (const result of results) {
			expect(result.geometry.userData).not.toBe(source.userData);
			expect(result.geometry.getAttribute(ROCK_PROJECTION_RAW_NORMAL).array).toEqual(results[0]!.geometry.getAttribute(ROCK_PROJECTION_RAW_NORMAL).array);
			expect(result.geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT).array).toEqual(results[0]!.geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT).array);
			expect(result.geometry.getAttribute('position').array).toEqual(results[0]!.geometry.getAttribute('position').array);
		}
	} finally {
		for (const result of results) {
			result.geometry.dispose();
			for (const material of new Set(result.plainMaterials)) material.dispose();
		}
		source.dispose();
	}
});

it('coalesces compatible identical material-slot sections into one draw group while preserving per-component nuanSourceMesh', async () => {
	const box = new BoxGeometry(1, 1, 1);
	const sharedSlot = 'm-0123456789abcdef';
	const config: FurnitureModelConfig = {
		id: 2,
		componentCount: 3,
		customData: [0, 1, 2],
		colorings: {},
		root_offset: { x: 0, y: 0, z: 0 },
		meshes: [0, 1, 2].map((sourceIndex) => ({
			sourceIndex,
			slots: [sharedSlot],
			models: { full: { path: `models-full/part${sourceIndex}-0123456789abcdef.glb`, bytes: 1 } },
			rotation: { x: 0, y: 0, z: 0, w: 1 },
			scale: { x: 1, y: 1, z: 1 },
			trans: { x: sourceIndex * 100, y: 0, z: 0 },
		})),
	};

	const result = await processGeometryForItem(2, config, { model: 'full', material: 'full' }, async () => {
		const material = new MeshStandardMaterial({ name: 'Wood', roughness: 0.7 });
		return {
			meshEntries: [{
				geometry: box,
				localMatrix: new Matrix4(),
				material,
				baseName: null,
				slotId: sharedSlot,
				admission: {},
			}],
			materialRegistry: new Map(),
			dispose: () => material.dispose(),
		};
	});

	try {
		expect(result).toBeDefined();
		expect(result!.plainMaterials).toHaveLength(1);
		expect(Array.isArray(result!.mergedMaterial)).toBe(false);
		expect(result!.geometry.groups).toHaveLength(0);

		const sourceMesh = result!.geometry.getAttribute('nuanSourceMesh');
		const perBox = box.getAttribute('position').count;
		expect(sourceMesh.count).toBe(perBox * 3);
		expect(new Set(sourceMesh.array)).toEqual(new Set([0, 1, 2]));
		for (let comp = 0; comp < 3; comp++) {
			for (let i = 0; i < perBox; i++) {
				expect(sourceMesh.getX(comp * perBox + i)).toBe(comp);
			}
		}
	} finally {
		result?.geometry.dispose();
		for (const material of new Set(result?.plainMaterials ?? [])) material.dispose();
		box.dispose();
	}
});

it('switches twin-shell DoubleSide glass sections to FrontSide while keeping single-sheet DoubleSide glass separate', async () => {
	// 8x1 grid = 16 triangles per face -> 32 paired opposite-normal triangles separated by 2 cm (0.02 m)
	const frontPlane = new PlaneGeometry(1, 1, 8, 1);
	const backPlane = new PlaneGeometry(1, 1, 8, 1).rotateY(Math.PI).translate(0, 0, -0.02);
	const twinShell = new BufferGeometry();
	const fp = frontPlane.getAttribute('position').array as Float32Array;
	const bp = backPlane.getAttribute('position').array as Float32Array;
	const fn = frontPlane.getAttribute('normal').array as Float32Array;
	const bn = backPlane.getAttribute('normal').array as Float32Array;
	const fu = frontPlane.getAttribute('uv').array as Float32Array;
	const bu = backPlane.getAttribute('uv').array as Float32Array;

	const positions = new Float32Array(fp.length + bp.length);
	positions.set(fp, 0);
	positions.set(bp, fp.length);
	const normals = new Float32Array(fn.length + bn.length);
	normals.set(fn, 0);
	normals.set(bn, fn.length);
	const uvs = new Float32Array(fu.length + bu.length);
	uvs.set(fu, 0);
	uvs.set(bu, fu.length);

	const fi = Array.from(frontPlane.getIndex()!.array);
	const vOffset = fp.length / 3;
	const bi = Array.from(backPlane.getIndex()!.array, (v) => v + vOffset);
	twinShell.setAttribute('position', new Float32BufferAttribute(positions, 3));
	twinShell.setAttribute('normal', new Float32BufferAttribute(normals, 3));
	twinShell.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
	twinShell.setIndex([...fi, ...bi]);

	const singleSheet = new PlaneGeometry(1, 1, 2, 1);
	const glassSlot = 'm-4dbac3ca83aba6af';
	const glassSpec: FurnitureGlass = {
		family: 'glass-lowcost',
		colorMode: 'scene',
		color: [0.27, 0.3, 0.29],
		opacity: 0.1,
		roughnessScale: 0.8,
		roughnessOpacity: -1,
		reflectionOpacity: 0.751405,
		fresnelPower: 0.2,
		baseBlend: 0.3,
		aoIntensity: -1,
		emissive: [0, 0, 0],
		roughnessFresnelIntensity: 0.25,
		roughnessDarken: 0,
		brightness: 1,
		opacityRange: [0, 0],
		opacityFresnel: [0, 0],
		roughnessRange: [0, 0],
		dirtColor: [0, 0, 0],
		dirtIntensity: 0,
	};

	const config: FurnitureModelConfig = {
		id: 432,
		componentCount: 2,
		customData: [0, 0],
		colorings: {},
		root_offset: { x: 0, y: 0, z: 0 },
		meshes: [
			{
				sourceIndex: 0,
				slots: [glassSlot],
				models: { full: { path: 'models-full/door-0123456789abcdef.glb', bytes: 1 } },
				rotation: { x: 0, y: 0, z: 0, w: 1 },
				scale: { x: 1, y: 1, z: 1 },
				trans: { x: 0, y: -470, z: 0 },
			},
			{
				sourceIndex: 1,
				slots: [glassSlot],
				models: { full: { path: 'models-full/pavilion-fedcba9876543210.glb', bytes: 1 } },
				rotation: { x: 0, y: 0, z: 0, w: 1 },
				scale: { x: 1, y: 1, z: 1 },
				trans: { x: 0, y: 0, z: 0 },
			},
		],
	};

	const result = await processGeometryForItem(432, config, { model: 'full', material: 'full' }, async (mesh) => {
		const material = new MeshBasicMaterial({
			name: 'Glass',
			transparent: true,
			side: DoubleSide,
		});
		material.userData.glass = glassSpec;
		return {
			meshEntries: [{
				geometry: mesh.sourceIndex === 0 ? singleSheet : twinShell,
				localMatrix: new Matrix4(),
				material,
				baseName: null,
				slotId: glassSlot,
				admission: {},
			}],
			materialRegistry: new Map(),
			dispose: () => material.dispose(),
		};
	});

	try {
		expect(result).toBeDefined();
		expect(result!.plainMaterials).toHaveLength(2);
		const doorMat = result!.plainMaterials[0]!;
		const pavilionMat = result!.plainMaterials[1]!;
		expect(doorMat.side).toBe(DoubleSide);
		expect(doorMat.forceSinglePass).toBe(false);
		expect(pavilionMat.side).toBe(FrontSide);
		expect(pavilionMat.forceSinglePass).toBe(false);

		const shader = { vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <alphamap_fragment>\n#include <premultiplied_alpha_fragment>', uniforms: {} as Record<string, unknown> };
		pavilionMat.onBeforeCompile(shader as never, {} as never);
		expect(shader.fragmentShader).toContain('max(glassReflectionOpacity + glassRoughness * glassRoughnessOpacity, 0.0)');

		const stainedWall = createGlassMaterial({ ...glassSpec, opacity: 0.6, baseBlend: 1, roughnessOpacity: 1 }, null, null);
		expect(stainedWall.depthWrite).toBe(true);
		expect(stainedWall.transparent).toBe(true);
		stainedWall.dispose();
	} finally {
		result?.geometry.dispose();
		for (const material of new Set(result?.plainMaterials ?? [])) material.dispose();
		frontPlane.dispose();
		backPlane.dispose();
		twinShell.dispose();
		singleSheet.dispose();
	}
});
