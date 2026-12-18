import {
	ClampToEdgeWrapping,
	CubeTexture,
	DataTexture,
	FloatType,
	LinearFilter,
	LinearMipmapLinearFilter,
	MirroredRepeatWrapping,
	NoColorSpace,
	RepeatWrapping,
	RGBAFormat,
	SRGBColorSpace,
	UnsignedByteType,
	type BufferGeometry,
	type Texture,
} from 'three';
import { waterFxTextureKeys, type WaterFX } from './waterFx.js';
import type { FurnitureRawReference } from '../../furniture/types.js';

export type WaterFxBlob = FurnitureRawReference;

export interface WaterFxNativeMip {
	index: number;
	available: boolean;
	width: number;
	height: number;
	native: WaterFxBlob;
	transport: 'native2d-rgba8' | 'native-linear-panorama-f32';
	decoded: WaterFxBlob;
	cubeFaces?: WaterFxBlob & {
		width: number;
		height: number;
		slices: number;
		laneOrder: string;
		faceOrder: string[];
	};
}

export interface WaterFxNativeResource {
	sourcePath: string;
	type: 'Texture2D' | 'TextureCube';
	pixelFormat: string;
	sRGB: boolean;
	compression: string;
	filter: string;
	nearest: boolean;
	addressX: string;
	addressY: string;
	width: number;
	height: number;
	slices: number;
	mips: number;
	firstAvailableMip: number;
	completeNativeMips: boolean;
	package: WaterFxBlob;
	mipChain: WaterFxNativeMip[];
	error?: string;
}

const wrapping = (address: string) => {
	switch (address) {
	case 'TA_Clamp':
		return ClampToEdgeWrapping;
	case 'TA_Mirror':
		return MirroredRepeatWrapping;
	default:
		return RepeatWrapping;
	}
};

function decodeBC1(blocks: Uint8Array, width: number, height: number): Uint8Array {
	const out = new Uint8Array(width * height * 4);
	const blocksX = Math.max(1, Math.ceil(width / 4));
	const blocksY = Math.max(1, Math.ceil(height / 4));
	const palette = new Uint8Array(16);

	for (let by = 0; by < blocksY; by++) {
		for (let bx = 0; bx < blocksX; bx++) {
			const offset = (by * blocksX + bx) * 8;
			const c0 = blocks[offset]! | (blocks[offset + 1]! << 8);
			const c1 = blocks[offset + 2]! | (blocks[offset + 3]! << 8);
			const r0 = (c0 >> 11) & 31;
			const g0 = (c0 >> 5) & 63;
			const b0 = c0 & 31;
			const r1 = (c1 >> 11) & 31;
			const g1 = (c1 >> 5) & 63;
			const b1 = c1 & 31;

			palette[0] = (r0 << 3) | (r0 >> 2);
			palette[1] = (g0 << 2) | (g0 >> 4);
			palette[2] = (b0 << 3) | (b0 >> 2);
			palette[3] = 255;

			palette[4] = (r1 << 3) | (r1 >> 2);
			palette[5] = (g1 << 2) | (g1 >> 4);
			palette[6] = (b1 << 3) | (b1 >> 2);
			palette[7] = 255;

			if (c0 > c1) {
				palette[8] = ((2 * palette[0]! + palette[4]! + 1) / 3) | 0;
				palette[9] = ((2 * palette[1]! + palette[5]! + 1) / 3) | 0;
				palette[10] = ((2 * palette[2]! + palette[6]! + 1) / 3) | 0;
				palette[11] = 255;
				palette[12] = ((palette[0]! + 2 * palette[4]! + 1) / 3) | 0;
				palette[13] = ((palette[1]! + 2 * palette[5]! + 1) / 3) | 0;
				palette[14] = ((palette[2]! + 2 * palette[6]! + 1) / 3) | 0;
				palette[15] = 255;
			} else {
				palette[8] = (palette[0]! + palette[4]!) >> 1;
				palette[9] = (palette[1]! + palette[5]!) >> 1;
				palette[10] = (palette[2]! + palette[6]!) >> 1;
				palette[11] = 255;
				palette[12] = 0;
				palette[13] = 0;
				palette[14] = 0;
				palette[15] = 0;
			}

			const bits =
				(blocks[offset + 4]! |
				(blocks[offset + 5]! << 8) |
				(blocks[offset + 6]! << 16) |
				(blocks[offset + 7]! << 24)) >>> 0;

			for (let py = 0; py < 4; py++) {
				const y = by * 4 + py;
				if (y >= height) break;

				for (let px = 0; px < 4; px++) {
					const x = bx * 4 + px;
					if (x >= width) break;

					const p = ((bits >>> ((py * 4 + px) * 2)) & 3) * 4;
					const dst = (y * width + x) * 4;
					out[dst] = palette[p]!;
					out[dst + 1] = palette[p + 1]!;
					out[dst + 2] = palette[p + 2]!;
					out[dst + 3] = palette[p + 3]!;
				}
			}
		}
	}

	return out;
}

export function assertWaterFxResource(resource: WaterFxNativeResource): void {
	const cube = resource.type === 'TextureCube';
	if (
		resource.error ||
		!['Texture2D', 'TextureCube'].includes(resource.type) ||
		resource.width <= 0 ||
		resource.height <= 0 ||
		!Array.isArray(resource.mipChain) ||
		resource.mipChain.length === 0 ||
		resource.mipChain.some((mip) => (cube ? !mip.cubeFaces?.byteLength : !mip.native?.byteLength))
	) throw new Error(`X6FX invalid resource: ${resource.sourcePath}`);
}

export async function readWaterFxBlob(
	blob: WaterFxBlob,
	read: (reference: FurnitureRawReference) => Promise<Uint8Array>,
): Promise<ArrayBuffer> {
	const data = await read(blob);
	if (data.byteLength !== blob.byteLength) throw new Error(`X6FX resource range changed: ${blob.resource}`);

	return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

export async function createWaterFxTexture(
	resource: WaterFxNativeResource,
	fetchBlob: (reference: FurnitureRawReference) => Promise<Uint8Array>,
	transport: 'native-bc1' | 'decoded-rgba8' = 'native-bc1',
): Promise<Texture> {
	assertWaterFxResource(resource);

	const cube = resource.type === 'TextureCube';
	const blobs = await Promise.all(
		resource.mipChain.map((mip) =>
			readWaterFxBlob(cube ? mip.cubeFaces! : transport === 'native-bc1' ? mip.native : mip.decoded, fetchBlob),
		),
	);

	let texture: Texture;
	if (cube) {
		const levels = blobs.map((blob, i) => {
			const width = Math.max(1, resource.width >> i);
			const height = Math.max(1, resource.height >> i);
			const floats = new Float32Array(blob);
			const stride = width * height * 4;
			const faces = Array.from(
				{ length: 6 },
				(_, face) => new DataTexture(floats.subarray(face * stride, (face + 1) * stride), width, height, RGBAFormat, FloatType),
			);
			return new CubeTexture(faces);
		});
		const result = levels[0]!;
		result.mipmaps = levels.slice(1);
		result.type = FloatType;
		texture = result;
	} else {
		const levels = blobs.map((blob, i) => {
			const width = Math.max(1, resource.width >> i);
			const height = Math.max(1, resource.height >> i);
			const raw = new Uint8Array(blob);
			const data = transport === 'native-bc1' ? decodeBC1(raw, width, height) : raw;
			return { data, width, height };
		});
		const first = levels[0]!;
		const result = new DataTexture(first.data, first.width, first.height, RGBAFormat, UnsignedByteType);
		result.mipmaps = levels;
		texture = result;
	}

	texture.name = resource.sourcePath;
	texture.colorSpace = resource.sRGB ? SRGBColorSpace : NoColorSpace;
	texture.wrapS = wrapping(resource.addressX);
	texture.wrapT = wrapping(resource.addressY);
	texture.magFilter = LinearFilter;
	texture.minFilter = resource.mipChain.length > 1 ? LinearMipmapLinearFilter : LinearFilter;
	texture.generateMipmaps = false;
	texture.flipY = false;
	texture.premultiplyAlpha = false;
	texture.unpackAlignment = 1;
	texture.needsUpdate = true;
	return texture;
}

export async function loadWaterFxTextures(
	config: WaterFX,
	resources: WaterFxNativeResource[],
	fetchBlob: (reference: FurnitureRawReference) => Promise<Uint8Array>,
	active = new Set<string>(waterFxTextureKeys),
	acquire?: (resource: WaterFxNativeResource) => Promise<Texture>,
) {
	const owned = new Map<string, Texture>();
	try {
		const bindings: Record<string, Texture> = {};
		for (const key of waterFxTextureKeys) {
			if (!active.has(key)) continue;

			const path = config.textures[key]!;
			const resource = resources.find((row) => row.sourcePath === path);
			if (!resource) throw new Error(`X6FX missing native header: ${path}`);

			let texture = owned.get(path);
			if (!texture) {
				texture = acquire
					? (await acquire(resource)).clone()
					: await createWaterFxTexture(resource, fetchBlob);
				texture.name = resource.sourcePath;
				owned.set(path, texture);
			}

			bindings[key] = texture;
		}

		return {
			bindings,
			dispose: () => owned.forEach((texture) => texture.dispose()),
		};
	} catch (error) {
		owned.forEach((texture) => texture.dispose());
		throw error;
	}
}

export function bindWaterFxNativeColor(geometry: BufferGeometry): void {
	const source = geometry.getAttribute('_layer_color') ?? geometry.getAttribute('ueLayerColor');
	if (!source || source.itemSize !== 4) throw new Error('X6FX requires RGBA vertex color attribute');

	geometry.setAttribute('ueWaterFxColor', source);
}
