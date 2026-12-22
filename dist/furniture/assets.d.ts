import { Matrix4, type BufferGeometry, type Material, type WebGLRenderer } from 'three';
import { type GLTF, type GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { FurnitureAsset, FurnitureMaterialDefinition, FurnitureMeshConfig, MaterialAssetProfile } from './types.js';
import { type FurnitureResources } from '../resources/resources.js';
import { type ProgramRegistry, type TierBinding } from '../pipeline/types.js';
interface ModelMeshEntry {
    geometry: BufferGeometry;
    localMatrix: Matrix4;
    slot: number;
    name: string;
    admission: Record<string, unknown>;
}
export interface ModelAssetData {
    meshEntries: ModelMeshEntry[];
    dispose(): void;
}
export interface MaterialAssetData {
    material: Material;
    dispose(): void;
}
export interface MeshAssetEntry {
    geometry: BufferGeometry;
    material: Material;
    localMatrix: Matrix4;
    baseName: string | null;
    slotId?: string;
    slotIndex?: number;
    admission?: Record<string, unknown>;
}
export interface MeshAssetData {
    meshEntries: MeshAssetEntry[];
    retainMaterial?(material: Material): boolean;
    dispose(): void;
}
export declare function buildModelAssetCacheKey(asset: FurnitureAsset): string;
export declare function cloneSourceMaterialForItem(source: Material): Material;
export declare function createModelAssetData(result: GLTF): ModelAssetData;
export declare function createMaterialAssetData(definition: FurnitureMaterialDefinition): Promise<MaterialAssetData>;
export declare function createCompiledMaterialAssetData(definition: FurnitureMaterialDefinition, binding: TierBinding, registry: ProgramRegistry, resources: FurnitureResources, quality: MaterialAssetProfile, renderer?: WebGLRenderer, allowedTextureIds?: ReadonlySet<string> | null, lazyGl3?: boolean): Promise<MaterialAssetData | null>;
export declare function finalizeMaterialForGeometry(material: Material, geometry: BufferGeometry): void;
export declare function assembleMeshAsset(model: ModelAssetData, config: FurnitureMeshConfig, materials: Map<string, MaterialAssetData>): MeshAssetData;
export declare function loadGLBAsset(loader: GLTFLoader, asset: FurnitureAsset, signal: AbortSignal, root: string): Promise<GLTF>;
export {};
