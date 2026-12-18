import {
	DataTexture,
	LinearFilter,
	LinearMipmapLinearFilter,
	NoColorSpace,
	RepeatWrapping,
	RGBAFormat,
	SRGBColorSpace,
	UnsignedByteType,
} from 'three';
import type { FurnitureRawReference } from '../../furniture/types.js';
import type { FurnitureResourceReader } from '../../resources/resources.js';

export interface RockProjectionCollectionPayload {
	asset: string;
	format: 'PF_DXT1';
	srgb: boolean;
	filter: string;
	addressX: string;
	addressY: string;
	mips: { level: number; width: number; height: number; native: FurnitureRawReference }[];
}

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
				palette[15] = 255;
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

interface CollectionContext {
	payload: RockProjectionCollectionPayload;
	expired: boolean;
	texture?: DataTexture;
}

const contexts = new WeakMap<RockProjectionCollectionPayload, CollectionContext>();
const owners = new WeakMap<FurnitureResourceReader, Set<CollectionContext>>();

export async function bindRockProjectionCollection(
	payload: RockProjectionCollectionPayload,
	resources: FurnitureResourceReader,
): Promise<void> {
	if (!payload?.mips?.length) throw new Error('[RockProjectionEditor] collection payload missing');

	const context: CollectionContext = { payload, expired: false };
	contexts.set(payload, context);

	let owned = owners.get(resources);
	if (!owned) {
		owned = new Set();
		owners.set(resources, owned);
	}

	owned.add(context);

	const base = payload.mips[0]!;
	const key = `rock-collection:${payload.asset}:${base.native.resource}:${base.native.byteOffset}:${base.native.byteLength}`;
	const texture = await resources.texture(key, async () => {
		const mips = await Promise.all(
			payload.mips.map(async (mip) => {
				const data = await resources.read(mip.native);
				return {
					data: decodeBC1(data, mip.width, mip.height),
					width: mip.width,
					height: mip.height,
				};
			}),
		);

		const first = mips[0]!;
		const result = new DataTexture(first.data, first.width, first.height, RGBAFormat, UnsignedByteType);
		result.mipmaps = mips;
		result.colorSpace = payload.srgb ? SRGBColorSpace : NoColorSpace;
		result.wrapS = result.wrapT = RepeatWrapping;
		result.magFilter = LinearFilter;
		result.minFilter = mips.length > 1 ? LinearMipmapLinearFilter : LinearFilter;
		result.generateMipmaps = false;
		result.flipY = false;
		result.unpackAlignment = 1;
		result.needsUpdate = true;
		return result;
	});

	if (context.expired) throw new Error('[RockProjectionEditor] collection context expired during loading');

	context.texture = texture as DataTexture;
}

export function createRockProjectionCollectionTexture(payload: RockProjectionCollectionPayload): DataTexture {
	const context = contexts.get(payload);
	if (!context?.texture || context.expired) throw new Error('[RockProjectionEditor] collection texture unavailable');

	return context.texture.clone();
}

export function disposeRockProjectionCollections(resources: FurnitureResourceReader): void {
	for (const context of owners.get(resources) ?? []) {
		context.expired = true;
		context.texture = undefined;
		if (contexts.get(context.payload) === context) contexts.delete(context.payload);
	}

	owners.delete(resources);
}
