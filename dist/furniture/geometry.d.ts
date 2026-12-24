import { Box3, Matrix4, type BufferGeometry, type Material } from 'three';
import type { FurnitureModelConfig, FurnitureAssetSelection, FurnitureMeshConfig } from './types.js';
import { type MeshAssetData } from './assets.js';
export { getComponentMatsTexture } from '../pipeline/webgl2/programMaterial.js';
import { buildComponentMatrices, computeComponentMatrix, GLTF_FROM_NATIVE_CM, normalizeGeometryAttributes } from './geometryBuffers.js';
import { type GeometryProcessing } from './geometryProcessor.js';
export { buildComponentMatrices, computeComponentMatrix, GLTF_FROM_NATIVE_CM, normalizeGeometryAttributes, };
export declare function reconstructVertexColor(geometry: BufferGeometry): boolean;
export declare function restoreGltfUvs(geometry: BufferGeometry): void;
export declare function restoreNativeUvChannels(geometry: BufferGeometry): boolean;
export interface PreparedBucketTemplate {
    readonly slotId: string;
    readonly baseName: string | null;
    readonly sourceIndex: number;
    readonly admission: Record<string, unknown>;
    readonly hadTangent: boolean;
    readonly hadCommonTangent: boolean;
    readonly isTwinShell: boolean;
    readonly lightOff: boolean;
    readonly lampControlled?: boolean;
}
export interface GeometryData {
    geometry: BufferGeometry;
    plainMaterials: Material[];
    meshBaseNames: (string | null)[];
    slotMeshIndices: number[];
    mergedMaterial: Material | Material[];
    boundingBox: Box3;
    meshMaterialCounts: number[];
    bucketTemplates?: PreparedBucketTemplate[];
    sectionSignature?: string;
}
export declare function applyGeometryTransform(geometry: BufferGeometry, matrix: Matrix4): void;
export declare function isTwinShellGlassSection(geometry: BufferGeometry): boolean;
export declare function processGeometryForItem(itemId: number, config: FurnitureModelConfig, selection: FurnitureAssetSelection, getMeshAsset: (mesh: FurnitureMeshConfig, selection: FurnitureAssetSelection) => Promise<MeshAssetData | null>, processing?: GeometryProcessing): Promise<GeometryData | undefined>;
