import { type Box3, type BufferGeometry, type WebGLRenderer } from 'three';
import { AssetLeaseCache, type AssetLease } from '../resources/leaseCache.js';
import { FurnitureResourceCache } from '../resources/resources.js';
import { loadGLBAsset, type ModelAssetData } from './assets.js';
import { type GeometryData, type PreparedBucketTemplate } from './geometry.js';
import { GeometryProcessor } from './geometryProcessor.js';
import type { FurnitureAssetSelection, FurnitureDB, FurnitureModelConfig, MaterialAssetProfile } from './types.js';
import { type ShadingQuality } from '../runtime/shadingQuality.js';
import { type ProgramQuality, type ProgramRegistry } from '../pipeline/types.js';
export declare function resolveProgramQuality(shadingQuality: ShadingQuality | undefined, materialProfile: MaterialAssetProfile): ProgramQuality;
export declare function collectCompiledTextureFilter(materialIds: readonly string[], registry: ProgramRegistry | null, quality: ProgramQuality): Set<string> | null;
export interface FurnitureDisplayOptions {
    shadingQuality?: ShadingQuality;
}
export interface LoadedFurniture {
    config: FurnitureModelConfig;
    data: GeometryData;
    releaseStaging(): void;
    dispose(): void;
}
export interface PreparedItemGeometry {
    readonly geometry: BufferGeometry;
    readonly boundingBox: Box3;
    readonly meshBaseNames: (string | null)[];
    readonly slotMeshIndices: number[];
    readonly meshMaterialCounts: number[];
    readonly bucketTemplates: readonly PreparedBucketTemplate[];
}
export declare class FurnitureAssetCache {
    readonly resources: FurnitureResourceCache;
    readonly models: AssetLeaseCache<ModelAssetData>;
    readonly preparedGeometries: AssetLeaseCache<PreparedItemGeometry>;
    readonly geometry: GeometryProcessor;
    private decoders;
    private disposed;
    get hasUnused(): boolean;
    clearUnused(): void;
    load(root: string, decoderPath: string, asset: Parameters<typeof loadGLBAsset>[1], signal: AbortSignal): Promise<ModelAssetData>;
    dispose(): void;
}
export declare class FurnitureAssetStore {
    private furniture;
    private loadModel;
    private build;
    private disposed;
    private catalog;
    private configs;
    private root;
    readonly tiers: FurnitureAssetSelection;
    private renderer;
    private cache;
    private decoderPath;
    private display;
    private programRegistry;
    private preferWebGpu;
    constructor(catalog: FurnitureDB, configs: Map<number, FurnitureModelConfig>, root: string, tiers: FurnitureAssetSelection, renderer: WebGLRenderer, cache: FurnitureAssetCache, decoderPath: string, display?: FurnitureDisplayOptions, programRegistry?: ProgramRegistry | null, preferWebGpu?: () => boolean);
    acquire(id: number): AssetLease<LoadedFurniture>;
    getResourceStats(): {
        models: number;
        materials: number;
        canClearCache: boolean;
    };
    clearUnused(): void;
    dispose(): void;
}
