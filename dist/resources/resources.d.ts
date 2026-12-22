import { CubeTexture, DataTexture, Texture, type WebGLRenderer } from 'three';
import type { FurnitureAsset, FurnitureDB, FurnitureRawReference, FurnitureTextureResource, MaterialAssetProfile } from '../furniture/types.js';
import { AssetLeaseCache } from './leaseCache.js';
import { ImagePixelDecoder, type ImagePixels } from './imagePixels.js';
import type { ImageDecodeResult, ImageDecodeWork } from './imageDecode.worker.js';
import { WorkerPool } from './workerPool.js';
export interface FurnitureResourceReader {
    readonly renderer?: WebGLRenderer;
    read(reference: FurnitureRawReference): Promise<Uint8Array>;
    texture(key: string, load: () => Promise<Texture>): Promise<Texture>;
}
export declare class FurnitureResourceCache {
    readonly binaries: AssetLeaseCache<ArrayBuffer>;
    readonly members: AssetLeaseCache<Uint8Array<ArrayBuffer>>;
    readonly images: AssetLeaseCache<Texture<unknown>>;
    readonly pixels: AssetLeaseCache<ImagePixels>;
    readonly pixelDecoder: ImagePixelDecoder;
    private _imageDecodeWorkers;
    private imageDecodeWorkerFailed;
    getImageDecodeWorkers(): WorkerPool<ImageDecodeWork, ImageDecodeResult> | null;
    get hasUnused(): boolean;
    clearUnused(): void;
    dispose(): void;
}
export declare function disposeSourceTexture(texture: Texture): void;
export declare function fetchFurnitureAsset(asset: FurnitureAsset, signal: AbortSignal, baseUrl: string): Promise<ArrayBuffer>;
export declare function readStraightImageBitmapPixels(image: ImageBitmap, width: number, height: number, out: Uint8Array, byteOffset: number): boolean;
declare function decodeImage(data: Uint8Array<ArrayBuffer>, mimeType: string): Promise<Texture>;
export declare function decodeRgba16fTexture(bytes: Uint8Array): DataTexture;
export declare class FurnitureResources implements FurnitureResourceReader {
    private textures;
    private memberLeases;
    private binaryLeases;
    private textureLeases;
    private staging;
    private disposed;
    private catalog;
    private cache;
    private decode;
    private fetchAsset;
    constructor(catalog: Pick<FurnitureDB, 'textures' | 'rawResources' | 'bundles'>, root: string, cache: FurnitureResourceCache, decode?: typeof decodeImage, fetchAsset?: (asset: FurnitureAsset, signal: AbortSignal) => Promise<ArrayBuffer>);
    renderer?: WebGLRenderer;
    getTextureDefinition(id: string): FurnitureTextureResource | undefined;
    private binary;
    readAsset(asset: FurnitureAsset): Promise<ArrayBuffer>;
    private acquirePacked;
    private packed;
    read(reference: FurnitureRawReference): Promise<Uint8Array>;
    image(id: string, quality: MaterialAssetProfile): Promise<Texture>;
    unshuffledImage(id: string, quality: MaterialAssetProfile, tileSeed: number): Promise<Texture>;
    private decodeTexture;
    private readPackedForSignal;
    arrayImage(ids: string[], quality: MaterialAssetProfile): Promise<Texture>;
    cubeImage(id: string, quality: MaterialAssetProfile): Promise<CubeTexture>;
    private imageKey;
    private acquireImagePixels;
    texture(key: string, load: () => Promise<Texture>): Promise<Texture>;
    private borrowTexture;
    releaseStaging(): void;
    dispose(): void;
}
export {};
