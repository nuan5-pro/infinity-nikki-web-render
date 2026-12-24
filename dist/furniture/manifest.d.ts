import type { FurnitureAsset, FurnitureAssetSelection, FurnitureDB, FurnitureMeshConfig, FurnitureModelConfig, FurniturePackedResource } from './types.js';
export declare function loadFurnitureModels(root: string, signal?: AbortSignal): Promise<FurnitureModelConfig[]>;
export declare function furnitureAssetDigest(asset: FurnitureAsset): string;
export declare function furnitureAssetKey(asset: FurnitureAsset): string;
export declare function furnitureAssetUrl(baseUrl: string, asset: FurnitureAsset): string;
export declare function furnitureBundleAsset(id: string, bytes: number): FurnitureAsset;
export declare function validatePackedResource(resource: FurniturePackedResource, bundles: FurnitureDB['bundles']): FurnitureAsset;
export declare function decodeFurnitureCatalog(data: FurnitureDB, idOffset?: number): FurnitureModelConfig[];
export declare function resolveFurnitureModel(mesh: FurnitureMeshConfig, selection: FurnitureAssetSelection): FurnitureAsset;
