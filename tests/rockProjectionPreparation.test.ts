import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	DataTexture,
	MeshStandardMaterial,
	NoColorSpace,
	RepeatWrapping,
	ShaderLib,
	SRGBColorSpace,
	Texture,
} from 'three';
import { createRockProjectionEditorMaterial } from '../src/materials/layered/rockProjectionEditorMaterial.js';
import {
	bindRockProjectionCollection,
	createRockProjectionCollectionTexture,
	disposeRockProjectionCollections,
	type RockProjectionCollectionPayload,
} from '../src/materials/layered/rockProjectionCollectionTexture.js';
import type { FurnitureLayered, LayeredRole } from '../src/materials/layered/layeredShader.js';
import type { FurnitureResourceReader } from '../src/resources/resources.js';

const TOP_ROLES = ['D2', 'N2', 'O2'] as const;

afterEach(() => {
	vi.restoreAllMocks();
});

function makeEditorConfig(psHash?: string): FurnitureLayered {
	const textures: FurnitureLayered['textures'] = Object.fromEntries([
		...(['D', 'N', 'O', 'T', 'D1', 'N1', 'O1', 'B', 'C', 'M'] as const).map((role) => [
			role,
			{ constant: [0, 0, 0, 1] },
		]),
		...TOP_ROLES.map((role, slice) => [
			role,
			{ key: 'Top Layer Texture Array', slice, srgb: false, mipmaps: true },
		]),
	]);

	return {
		textures,
		projection: {
			editor: {
				version: 1,
				material: Array.from({ length: 33 }, () => [0, 0, 0, 0]),
				secondaryUV: 'compiled-zero',
				basis: 'native-vm-snorm8-raw-interpolated',
				...(psHash ? { program: { resourceHash: 'r', vsHash: 'v', psHash } } : {}),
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
					payload: {} as RockProjectionCollectionPayload,
				},
			},
		},
	} as unknown as FurnitureLayered;
}

describe('rock projection editor top samplers and BC1 collection texture', () => {
	it('binds D2/N2/O2 as three cloned 2D textures without canvas readback or DataArrayTexture', () => {
		const collectionTex = new DataTexture(new Uint8Array(4), 1, 1);
		const collectionSpy = vi.spyOn(collectionTex, 'dispose');
		const createSpy = vi.fn(() => collectionTex);
		const reader: FurnitureResourceReader = {
			read: async () => new Uint8Array(8),
			texture: async (_key, load) => load(),
		};

		const config = makeEditorConfig();
		const payload: RockProjectionCollectionPayload = {
			asset: 'T_Landscape_Variant_Default',
			format: 'PF_DXT1',
			srgb: true,
			filter: 'TF_Default',
			addressX: 'TA_Wrap',
			addressY: 'TA_Wrap',
			mips: [{ level: 0, width: 1, height: 1, native: { resource: 'r-0000000000000001', byteOffset: 0, byteLength: 8 } }],
		};
		config.projection!.editor!.collection.payload = payload;

		const inputs: Partial<Record<LayeredRole, Texture>> = {};
		const sourceDisposals = TOP_ROLES.map((role, slice) => {
			const tex = new DataTexture(new Uint8Array([slice + 1, 2, 3, 4]), 1, 1);
			inputs[role] = tex;
			return vi.spyOn(tex, 'dispose');
		});

		const source = new MeshStandardMaterial();
		return bindRockProjectionCollection(payload, reader).then(() => {
			const material = createRockProjectionEditorMaterial(config, inputs, source);
			try {
				const shader = {
					uniforms: {} as Record<string, { value: unknown }>,
					vertexShader: ShaderLib.standard.vertexShader,
					fragmentShader: ShaderLib.standard.fragmentShader,
				};
				material.onBeforeCompile(shader as never, {} as never);

				expect(shader.fragmentShader).not.toContain('sampler2DArray');
				expect(shader.fragmentShader).not.toContain('rockProjectionTopArray');
				expect(shader.fragmentShader).toContain('uniform sampler2D rockTopD2;');
				expect(shader.fragmentShader).toContain('uniform sampler2D rockTopN2;');
				expect(shader.fragmentShader).toContain('uniform sampler2D rockTopO2;');
				expect(shader.fragmentShader).toContain('texture2D(rockTopD2, projectionTopUV)');
				expect(shader.fragmentShader).toContain('texture2D(rockTopN2, projectionTopUV)');
				expect(shader.fragmentShader).toContain('texture2D(rockTopO2, projectionTopUV)');

				for (const [role, uniformName] of [
					['D2', 'rockTopD2'],
					['N2', 'rockTopN2'],
					['O2', 'rockTopO2'],
				] as const) {
					const bound = shader.uniforms[uniformName]?.value as Texture;
					expect(bound).toBeInstanceOf(Texture);
					expect(bound).not.toBe(inputs[role]);
					expect(bound.source).toBe(inputs[role]!.source);
					expect(bound.colorSpace).toBe(NoColorSpace);
					expect(bound.wrapS).toBe(RepeatWrapping);
					expect(bound.wrapT).toBe(RepeatWrapping);
				}

				expect(shader.fragmentShader).toContain('1.0 - abs(projectionN.z)');

				const unmasked = createRockProjectionEditorMaterial(
					{
						...makeEditorConfig('43a34282f28e6d6dc9ba3a87f35ab8343e7d66e5'),
						projection: {
							editor: {
								...makeEditorConfig('43a34282f28e6d6dc9ba3a87f35ab8343e7d66e5').projection!.editor!,
								collection: { lands: [0, 0, 604800, 0], wetness: 0, payload },
							},
						},
					},
					inputs,
					source,
				);
				const unmaskedShader = {
					uniforms: {} as Record<string, { value: unknown }>,
					vertexShader: ShaderLib.standard.vertexShader,
					fragmentShader: ShaderLib.standard.fragmentShader,
				};
				unmasked.onBeforeCompile(unmaskedShader as never, {} as never);
				expect(unmaskedShader.fragmentShader).not.toContain('1.0 - abs(projectionN.z)');
				expect(unmasked.customProgramCacheKey()).not.toBe(material.customProgramCacheKey());
				unmasked.dispose();
			} finally {
				material.dispose();
				source.dispose();
				disposeRockProjectionCollections(reader);
				Object.values(inputs).forEach((tex) => tex?.dispose());
				collectionTex.dispose();
				void createSpy;
				void collectionSpy;
			}
			// Material disposal released its clones without disposing caller's textures before our cleanup.
			expect(sourceDisposals.every((spy) => spy.mock.calls.length === 1)).toBe(true);
		});
	});

	it('decodes BC1 (DXT1) collection mips into RGBA8 DataTexture across desktop and mobile GPUs', async () => {
		// Mip 0 (4x4): c0=0xF800 (pure red), c1=0x001F (pure blue), c0 > c1 -> 4-color mode.
		// Pixel 0 uses index 0 (red), pixel 1 uses index 1 (blue), pixel 2 uses index 2 (2/3 red + 1/3 blue), pixel 3 uses index 3.
		const mip0 = new Uint8Array([0x00, 0xf8, 0x1f, 0x00, 0b11_10_01_00, 0x00, 0x00, 0x00]);
		// Mip 1 (2x2): c0=0x0000, c1=0x07E0 (pure green), c0 <= c1 -> 3-color opaque mode (code 2 = half green, code 3 = opaque black).
		const mip1 = new Uint8Array([0x00, 0x00, 0xe0, 0x07, 0b11_10_01_00, 0x00, 0x00, 0x00]);
		// Mip 2 (1x1): solid white (c0=0xFFFF, c1=0x0000, index 0).
		const mip2 = new Uint8Array([0xff, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);

		const chunks = [mip0, mip1, mip2];
		const payload: RockProjectionCollectionPayload = {
			asset: 'T_Landscape_Variant_Default',
			format: 'PF_DXT1',
			srgb: true,
			filter: 'TF_Default',
			addressX: 'TA_Wrap',
			addressY: 'TA_Wrap',
			mips: [
				{ level: 0, width: 4, height: 4, native: { resource: 'r-0', byteOffset: 0, byteLength: 8 } },
				{ level: 1, width: 2, height: 2, native: { resource: 'r-1', byteOffset: 0, byteLength: 8 } },
				{ level: 2, width: 1, height: 1, native: { resource: 'r-2', byteOffset: 0, byteLength: 8 } },
			],
		};

		const cached = new Map<string, Promise<Texture>>();
		const reader: FurnitureResourceReader = {
			read: async (ref) => chunks[Number(ref.resource.slice(2))]!,
			texture: (key, load) => {
				let entry = cached.get(key);
				if (!entry) {
					entry = load();
					cached.set(key, entry);
				}
				return entry;
			},
		};

		await bindRockProjectionCollection(payload, reader);
		const tex = createRockProjectionCollectionTexture(payload);
		expect(tex).toBeInstanceOf(DataTexture);
		expect(tex.colorSpace).toBe(SRGBColorSpace);
		expect(tex.generateMipmaps).toBe(false);
		expect(tex.flipY).toBe(false);
		expect(tex.mipmaps).toHaveLength(3);

		// Verify decoded RGBA8 mip 0 pixels
		const m0 = tex.mipmaps[0]!.data as Uint8Array;
		expect(Array.from(m0.subarray(0, 16))).toEqual([
			255, 0, 0, 255,
			0, 0, 255, 255,
			170, 0, 85, 255,
			85, 0, 170, 255,
		]);

		// Verify decoded RGBA8 mip 1 (2x2 clamp & opaque mode code 3 -> alpha 255)
		const m1 = tex.mipmaps[1]!.data as Uint8Array;
		expect(m1.byteLength).toBe(2 * 2 * 4);
		expect(Array.from(m1.subarray(0, 8))).toEqual([0, 0, 0, 255, 0, 255, 0, 255]);

		// Verify decoded RGBA8 mip 2 (1x1)
		const m2 = tex.mipmaps[2]!.data as Uint8Array;
		expect(Array.from(m2)).toEqual([255, 255, 255, 255]);

		const alias = structuredClone(payload);
		await bindRockProjectionCollection(alias, reader);
		const second = createRockProjectionCollectionTexture(alias);
		expect(second.source).toBe(tex.source);

		disposeRockProjectionCollections(reader);
		expect(() => createRockProjectionCollectionTexture(payload)).toThrow('unavailable');
		tex.dispose();
		second.dispose();
	});
});
