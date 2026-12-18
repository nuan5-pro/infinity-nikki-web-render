import { describe, expect, it } from 'vitest';
import { BufferGeometry, DataTexture, Float32BufferAttribute, SRGBColorSpace } from 'three';
import {
	assertWaterFxResource,
	bindWaterFxNativeColor,
	createWaterFxTexture,
	readWaterFxBlob,
	type WaterFxNativeResource,
} from '../../src/materials/water/waterFxResources.js';

function fixture() {
	const pixels = new Uint8Array([128, 64, 32, 255]);
	const blob = {
		resource: 'r-0000000000000001',
		byteOffset: 0,
		byteLength: pixels.length,
	};

	const resource: WaterFxNativeResource = {
		sourcePath: '/Game/Native.Native',
		type: 'Texture2D',
		pixelFormat: 'PF_DXT1',
		sRGB: true,
		compression: 'TC_Default',
		filter: 'TF_Default',
		nearest: false,
		addressX: 'TA_Wrap',
		addressY: 'TA_Wrap',
		width: 1,
		height: 1,
		slices: 1,
		mips: 1,
		firstAvailableMip: 0,
		completeNativeMips: true,
		package: blob,
		mipChain: [
			{
				index: 0,
				available: true,
				width: 1,
				height: 1,
				native: {
					resource: 'r-0000000000000002',
					byteOffset: 0,
					byteLength: 8,
				},
				decoded: blob,
				transport: 'native2d-rgba8',
			},
		],
	};

	return { resource, pixels, fetchBlob: async () => pixels };
}

describe('WaterFX resource texture decoding and vertex color binding', () => {
	it('uploads decoded RGBA8 mips without regeneration', async () => {
		const { resource, fetchBlob } = fixture();
		const texture = await createWaterFxTexture(resource, fetchBlob, 'decoded-rgba8');
		expect(texture).toBeInstanceOf(DataTexture);
		expect(texture.colorSpace).toBe(SRGBColorSpace);
		expect(texture.mipmaps.length).toBe(1);
		expect(texture.generateMipmaps).toBe(false);
		expect(texture.flipY).toBe(false);
		expect(texture.name).toBe(resource.sourcePath);
		texture.dispose();
	});

	it('decodes BC1 (with 1-bit punchthrough alpha) into RGBA8 DataTexture mips for mobile/non-S3TC GPUs', async () => {
		const { resource } = fixture();
		resource.width = 4;
		resource.height = 4;
		resource.mips = 2;
		resource.mipChain = [
			{
				index: 0,
				available: true,
				width: 4,
				height: 4,
				native: { resource: 'r-mip0', byteOffset: 0, byteLength: 8 },
				decoded: { resource: 'r-dec0', byteOffset: 0, byteLength: 64 },
				transport: 'native2d-rgba8',
			},
			{
				index: 1,
				available: true,
				width: 2,
				height: 2,
				native: { resource: 'r-mip1', byteOffset: 0, byteLength: 8 },
				decoded: { resource: 'r-dec1', byteOffset: 0, byteLength: 16 },
				transport: 'native2d-rgba8',
			},
		];

		// Mip 0: c0=0x0000 <= c1=0xFFFF -> 1-bit alpha mode:
		// pixel 0=code 0 (black opaque), pixel 1=code 1 (white opaque),
		// pixel 2=code 2 (mid gray opaque), pixel 3=code 3 (transparent black, alpha=0).
		const mip0 = new Uint8Array([0x00, 0x00, 0xff, 0xff, 0b11_10_01_00, 0x00, 0x00, 0x00]);
		// Mip 1: c0=0xF800 > c1=0x001F -> 4-color opaque mode (pixel 0 = pure red).
		const mip1 = new Uint8Array([0x00, 0xf8, 0x1f, 0x00, 0x00, 0x00, 0x00, 0x00]);
		const blobs: Record<string, Uint8Array> = { 'r-mip0': mip0, 'r-mip1': mip1 };

		const texture = await createWaterFxTexture(resource, async (ref) => blobs[ref.resource]!, 'native-bc1');
		expect(texture).toBeInstanceOf(DataTexture);
		expect(texture.colorSpace).toBe(SRGBColorSpace);
		expect(texture.generateMipmaps).toBe(false);
		expect(texture.mipmaps).toHaveLength(2);

		const m0 = texture.mipmaps[0]!.data as Uint8Array;
		expect(Array.from(m0.subarray(0, 16))).toEqual([
			0, 0, 0, 255,
			255, 255, 255, 255,
			127, 127, 127, 255,
			0, 0, 0, 0,
		]);

		const m1 = texture.mipmaps[1]!.data as Uint8Array;
		expect(m1.byteLength).toBe(2 * 2 * 4);
		expect(Array.from(m1.subarray(0, 4))).toEqual([255, 0, 0, 255]);
		texture.dispose();
	});

	it('rejects byte-length mismatch and structurally invalid resource descriptors', async () => {
		const { resource, fetchBlob } = fixture();
		await expect(readWaterFxBlob({ ...resource.package, byteLength: 3 }, fetchBlob)).rejects.toThrow('range changed');
		expect(() => assertWaterFxResource({ ...resource, width: 0 })).toThrow('invalid resource');
		expect(() => assertWaterFxResource({ ...resource, mipChain: [] })).toThrow('invalid resource');
		expect(() => assertWaterFxResource({ ...resource, type: 'TextureCube' })).toThrow('invalid resource');
	});

	it('binds _layer_color or ueLayerColor to ueWaterFxColor without SHA-256 policing', () => {
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
		expect(() => bindWaterFxNativeColor(geometry)).toThrow('RGBA vertex color');

		const color = new Float32BufferAttribute(new Float32Array([1, 1, 1, 1]), 4);
		geometry.setAttribute('_layer_color', color);
		bindWaterFxNativeColor(geometry);
		expect(geometry.getAttribute('ueWaterFxColor')).toBe(color);
	});
});
