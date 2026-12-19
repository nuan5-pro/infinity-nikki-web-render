import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	BufferGeometry,
	DataTexture,
	Float32BufferAttribute,
	Mesh,
	MeshStandardMaterial,
	PerspectiveCamera,
	Scene,
	ShaderLib,
	SRGBColorSpace,
	type Texture,
	type WebGLRenderer,
} from 'three';
import {
	bindRockProjectionCollection,
	createRockProjectionCollectionTexture,
	disposeRockProjectionCollections,
	type RockProjectionCollectionPayload,
} from '../../src/materials/layered/rockProjectionCollectionTexture.js';
import {
	FurnitureResourceCache,
	FurnitureResources,
	type FurnitureResourceReader,
} from '../../src/resources/resources.js';
import {
	rockProjectionEditorCore,
	validRockProjectionEditor,
	type RockProjectionEditorConfig,
} from '../../src/materials/layered/layeredRockProjectionEditorShader.js';
import { createRockProjectionEditorMaterial } from '../../src/materials/layered/rockProjectionEditorMaterial.js';
import type { FurnitureLayered, LayeredRole } from '../../src/materials/layered/layeredShader.js';
import { bundleFixture } from './bundleFixture';

const root = process.env.ROCK_PROJECTION_EDITOR_TEST_ROOT;
const referenceHash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
let cache = new FurnitureResourceCache();
afterEach(() => {
	cache.dispose();
	cache = new FurnitureResourceCache();
	vi.unstubAllGlobals();
});

function minimalEditorConfig(): RockProjectionEditorConfig {
	return {
		version: 1,
		material: Array.from({ length: 33 }, () => [0, 0, 0, 0]),
		secondaryUV: 'compiled-zero',
		basis: 'native-vm-snorm8-raw-interpolated',
		viewer: {
			worldOriginUECm: [0, 0, 0],
			viewTile: [0, 0],
			mipBias: 0,
			minFilter: 'LINEAR_MIPMAP_LINEAR',
			magFilter: 'LINEAR',
		},
		collection: {
			lands: [0, 0, 604800, 0],
			wetness: 0,
			payload: {
				asset: 'T_Landscape_Variant_Default',
				format: 'PF_DXT1',
				srgb: true,
				filter: 'TF_Default',
				addressX: 'TA_Wrap',
				addressY: 'TA_Wrap',
				mips: [{ level: 0, width: 1, height: 1, native: { resource: 'r-0000000000000001', byteOffset: 0, byteLength: 8 } }],
			},
		},
	};
}

describe('Rock projection editor shader and structural validation', () => {
	it('keeps compiled secondary UV zero and actual draw camera in the full consumer', () => {
		const core = rockProjectionEditorCore((role, uv, bias) => `texture2D(role${role}, ${uv}${bias ? `, ${bias}` : ''})`);
		expect(core).toContain('vec2 projectionSecondaryUV = vec2(0.0)');
		expect(core).toContain('vec3 projectionCamera = furnitureNativeWorld(cameraPosition) + rockProjectionWorldOrigin;');
		expect(core).toContain('rockProjectionMipBias).rg');
		expect(core).toContain('cross(projectionN, projectionT) * vProjectionRawHandedness');
		expect(core).toContain('projectionRNMT * dot(projectionRNMT, projectionRNMU)');
	});

	it('rejects sparse material rows and sparse lanes, never filling omitted source fields with zero', () => {
		const valid = minimalEditorConfig();
		expect(validRockProjectionEditor(valid)).toBe(true);

		const sparse = minimalEditorConfig();
		delete sparse.material[28];
		expect(validRockProjectionEditor(sparse)).toBe(false);

		const lanes = minimalEditorConfig();
		delete (lanes.material[18] as number[])[1];
		expect(validRockProjectionEditor(lanes)).toBe(false);

		const zeroLands = minimalEditorConfig();
		zeroLands.collection.lands[2] = 0;
		expect(validRockProjectionEditor(zeroLands)).toBe(false);
	});

	it('uses cofactor basis in vertex shader and renders non-uniformly scaled rocks without throwing', async () => {
		const editor = minimalEditorConfig();
		const reader: FurnitureResourceReader = {
			read: async () => new Uint8Array(8),
			texture: async (_key, load) => load(),
		};
		await bindRockProjectionCollection(editor.collection.payload, reader);

		const roles: LayeredRole[] = ['D', 'N', 'O', 'T', 'D1', 'N1', 'O1', 'B', 'C', 'M', 'D2', 'N2', 'O2'];
		const textures = Object.fromEntries(
			roles.map((role) => [role, { key: role, slice: -1, srgb: false, mipmaps: true }]),
		);
		const tex = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
		const inputs: Partial<Record<LayeredRole, Texture>> = Object.fromEntries(roles.map((role) => [role, tex]));
		const source = new MeshStandardMaterial();
		const config = { textures, projection: { editor } } as unknown as FurnitureLayered;

		const material = createRockProjectionEditorMaterial(config, inputs, source);
		try {
			const shader = {
				uniforms: {} as Record<string, { value: unknown }>,
				vertexShader: ShaderLib.standard.vertexShader,
				fragmentShader: ShaderLib.standard.fragmentShader,
			};
			material.onBeforeCompile(shader as never, {} as never);
			expect(shader.vertexShader).toContain('mat3 projectionCofactor = mat3(');
			expect(shader.vertexShader).toContain('projectionCofactor * _projection_raw_n * vLayerWorldParity');
			expect(shader.vertexShader).toContain('varying vec4 vLayerWorldPosColor;');
			expect(shader.vertexShader).toContain('varying vec4 vProjectionSampleN01;');
			expect(shader.vertexShader).toContain('varying vec4 vProjectionUvOb;');
			expect(shader.vertexShader).not.toMatch(/uniform\s+sampler2D\s+layered(?:D|D1|N|N1|O|O1)\b/);
			expect(shader.vertexShader).toContain('uniform vec4 layeredConstD;');
			expect(shader.fragmentShader).toContain('uniform sampler2D rockTopD2;');
			const customSamplers = [
				...(shader.vertexShader.match(/uniform\s+sampler2D\s+\w+/g) ?? []),
				...(shader.fragmentShader.match(/uniform\s+sampler2D\s+(?:layered\w+|rockTop\w+|rockProjectionCollectionTexture)\b/g) ?? []),
			];
			expect(customSamplers.length).toBeLessThanOrEqual(8);
			expect(shader.fragmentShader).toContain('mapN.y = -mapN.y;');
			expect(shader.fragmentShader).not.toContain('mapN.y *= -vLayerWorldParity');

			const geometry = new BufferGeometry();
			geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
			geometry.setAttribute('uv', new Float32BufferAttribute([0, 0], 2));
			geometry.setAttribute('ueLayerColor', new Float32BufferAttribute([1, 1, 1, 1], 4));
			geometry.setAttribute('_projection_raw_n', new Float32BufferAttribute([0, 0, 1], 3));
			geometry.setAttribute('_projection_raw_t', new Float32BufferAttribute([1, 0, 0, 1], 4));

			const mesh = new Mesh(geometry, material);
			mesh.scale.set(2.5, 0.5, 1.3);
			mesh.rotation.set(0.4, 0.2, 0.7);
			mesh.updateMatrixWorld(true);
			mesh.matrixWorld.elements[4] = 0.3;

			expect(() =>
				material.onBeforeRender({} as WebGLRenderer, new Scene(), new PerspectiveCamera(), geometry, mesh, null as never),
			).not.toThrow();
			geometry.dispose();
		} finally {
			material.dispose();
			source.dispose();
			tex.dispose();
			disposeRockProjectionCollections(reader);
		}
	});

	it('pre-samples constant-UV vertex roles on CPU with RepeatWrapping bilinear and sRGB decode', async () => {
		const editor = minimalEditorConfig();
		// Produces uv01 = (0.5, 0.5) -> midpoint of all 4 texels in a 2x2 texture.
		editor.material[4] = [1, 1, 0, 0];
		editor.material[5] = [0, 0, 0.75, 0];
		// Produces uv03 = (0.25, 0.25) -> exact center of texel (0, 0) in a 2x2 texture.
		editor.material[6] = [8, 8, 0.5, 0];
		editor.material[7] = [0.5, 0, 0.6, 2];

		const reader: FurnitureResourceReader = {
			read: async () => new Uint8Array(8),
			texture: async (_key, load) => load(),
		};
		await bindRockProjectionCollection(editor.collection.payload, reader);

		const roles: LayeredRole[] = ['D', 'N', 'O', 'T', 'D1', 'N1', 'O1', 'B', 'C', 'M', 'D2', 'N2', 'O2'];
		const textures = Object.fromEntries(
			roles.map((role) => [role, { key: role, slice: -1, srgb: role === 'D' || role === 'D1', mipmaps: true }]),
		);
		// 2x2 RGBA: (0,0)=[128,0,0,255], (1,0)=[255,0,0,255], (0,1)=[0,255,0,255], (1,1)=[0,0,255,255]
		const tex = new DataTexture(new Uint8Array([
			128, 0, 0, 255, 255, 0, 0, 255,
			0, 255, 0, 255, 0, 0, 255, 255,
		]), 2, 2);
		const inputs: Partial<Record<LayeredRole, Texture>> = Object.fromEntries(roles.map((role) => [role, tex]));
		const source = new MeshStandardMaterial();
		const config = { textures, projection: { editor } } as unknown as FurnitureLayered;

		const material = createRockProjectionEditorMaterial(config, inputs, source);
		try {
			const shader = {
				uniforms: {} as Record<string, { value: unknown }>,
				vertexShader: ShaderLib.standard.vertexShader,
				fragmentShader: ShaderLib.standard.fragmentShader,
			};
			material.onBeforeCompile(shader as never, {} as never);

			const linearHalf = Math.pow(((128 / 255) + 0.055) / 1.055, 2.4);
			const constD = (shader.uniforms.layeredConstD!.value as { toArray(): number[] }).toArray();
			const constO = (shader.uniforms.layeredConstO!.value as { toArray(): number[] }).toArray();
			const constD1 = (shader.uniforms.layeredConstD1!.value as { toArray(): number[] }).toArray();

			// D is sRGB at (0.5, 0.5): average of 4 linear texels
			expect(constD[0]).toBeCloseTo((linearHalf + 1) / 4, 5);
			expect(constD[1]).toBeCloseTo(0.25, 5);
			expect(constD[2]).toBeCloseTo(0.25, 5);
			// O is linear at (0.5, 0.5): average of 4 raw texels
			expect(constO[0]).toBeCloseTo((128 / 255 + 1) / 4, 5);
			// D1 is sRGB at (0.25, 0.25): exact texel (0, 0)
			expect(constD1[0]).toBeCloseTo(linearHalf, 5);
			expect(constD1[1]).toBeCloseTo(0, 5);
		} finally {
			material.dispose();
			source.dispose();
			tex.dispose();
			disposeRockProjectionCollections(reader);
		}
	});
});

describe.skipIf(!root)('original physical collection mip source', () => {
	function fixture() {
		const original = JSON.parse(readFileSync(`${root}/stone08-collection/go-domain-source.json`, 'utf8')).texture;
		const chunks: Uint8Array[] = [];
		const offsets = new Map<string, number>();
		let length = 0;
		const mips = original.mips.map(
			(mip: { level: number; width: number; height: number; data: string; sha256: string }) => {
				const data = Uint8Array.from(Buffer.from(mip.data, 'base64'));
				const digest = referenceHash(data);
				if (!offsets.has(digest)) {
					offsets.set(digest, length);
					chunks.push(data);
					length += data.length;
				}

				return {
					level: mip.level,
					width: mip.width,
					height: mip.height,
					offset: offsets.get(digest)!,
					bytes: data.length,
				};
			},
		);
		const bytes = new Uint8Array(length);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk, offset);
			offset += chunk.length;
		}

		const hash = referenceHash(bytes).slice(0, 16);
		const id = `r-${hash}`;

		const payload: RockProjectionCollectionPayload = {
			asset: original.asset,
			format: original.format,
			srgb: original.srgb,
			filter: original.filter,
			addressX: original.addressX,
			addressY: original.addressY,
			mips: mips.map((mip) => ({
				level: mip.level,
				width: mip.width,
				height: mip.height,
				native: { resource: id, byteOffset: mip.offset, byteLength: mip.bytes },
			})),
		};

		const packet = bundleFixture([bytes]);
		const fetch = vi.fn(async () => new Response(packet.data));
		vi.stubGlobal('fetch', fetch);

		const resources = new FurnitureResources({
			textures: {},
			rawResources: { [id]: packet.resource },
			bundles: packet.bundles,
		}, '/', cache);
		return { payload, resources, fetch, bytes };
	}

	it('decodes the physical mip chain from one grouped resource into an RGBA8 DataTexture', async () => {
		const { payload: source, resources, fetch } = fixture();
		await bindRockProjectionCollection(source, resources);

		const texture = createRockProjectionCollectionTexture(source);
		expect(texture).toBeInstanceOf(DataTexture);
		expect(texture.mipmaps.length).toBe(10);
		expect(texture.colorSpace).toBe(SRGBColorSpace);
		expect(texture.generateMipmaps).toBe(false);

		const alias = structuredClone(source);
		await bindRockProjectionCollection(alias, resources);

		const second = createRockProjectionCollectionTexture(alias);
		expect(second.source).toBe(texture.source);
		expect(fetch).toHaveBeenCalledTimes(1);

		disposeRockProjectionCollections(resources);
		resources.dispose();
		expect(() => createRockProjectionCollectionTexture(alias)).toThrow('unavailable');
		texture.dispose();
		second.dispose();
	});

	it('discards late owner completions', async () => {
		const pending = fixture();
		let complete!: (value: Response) => void;
		vi.stubGlobal(
			'fetch',
			vi.fn(
				() =>
					new Promise<Response>((resolve) => {
						complete = resolve;
					}),
			),
		);

		const loading = bindRockProjectionCollection(pending.payload, pending.resources);
		const rejected = expect(loading).rejects.toThrow(/lease|expired/i);
		await vi.waitFor(() => expect(complete).toBeTypeOf('function'));
		disposeRockProjectionCollections(pending.resources);
		pending.resources.dispose();
		complete(new Response(bundleFixture([pending.bytes]).data));
		await rejected;
		expect(() => createRockProjectionCollectionTexture(pending.payload)).toThrow('unavailable');
	});
});
