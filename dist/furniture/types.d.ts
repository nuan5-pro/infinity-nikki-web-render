export declare const MODEL_ASSET_PROFILES: readonly ["lite", "full"];
export type ModelAssetProfile = (typeof MODEL_ASSET_PROFILES)[number];
export declare const MATERIAL_ASSET_PROFILES: readonly ["low", "lite", "full"];
export type MaterialAssetProfile = (typeof MATERIAL_ASSET_PROFILES)[number];
export type FurnitureSplinePoint = readonly [number, number, number];
export type { ActiveBatchView, BackendKind, LampStateOverrideMode, LocalLightingTier, ProgramPack, ProgramQuality, ProgramRegistry, TierBinding, } from '../pipeline/types.js';
export interface FurnitureAsset {
    path: string;
    bytes: number;
}
export interface FurniturePackedResource {
    bundle: string;
    byteOffset: number;
    bytes: number;
    sha256: string;
}
export interface FurnitureTextureResource {
    mimeType: 'image/webp' | 'image/png' | 'image/jpeg' | 'image/vnd.radiance' | 'application/x-rgba16f' | 'application/x-rgba16f-cube';
    full?: FurniturePackedResource;
    lite?: FurniturePackedResource;
    low?: FurniturePackedResource;
    slices?: string[];
    encoding?: 'rgb-alpha';
    alpha?: Partial<Record<MaterialAssetProfile, FurniturePackedResource>>;
    ts?: number;
}
export interface FurnitureRawReference {
    resource: string;
    byteOffset: number;
    byteLength: number;
}
export interface FurnitureTextureInfo {
    resource: string;
    texCoord?: number;
    scale?: number;
    strength?: number;
    sampler?: {
        magFilter?: number;
        minFilter?: number;
        wrapS?: number;
        wrapT?: number;
    };
    extensions?: Record<string, unknown>;
}
export interface FurnitureMaterialDefinition {
    name?: string;
    extras?: Record<string, unknown>;
    pbrMetallicRoughness?: {
        baseColorFactor?: number[];
        metallicFactor?: number;
        roughnessFactor?: number;
        baseColorTexture?: FurnitureTextureInfo;
        metallicRoughnessTexture?: FurnitureTextureInfo;
    };
    normalTexture?: FurnitureTextureInfo;
    occlusionTexture?: FurnitureTextureInfo;
    emissiveTexture?: FurnitureTextureInfo;
    emissiveFactor?: number[];
    alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND';
    alphaCutoff?: number;
    doubleSided?: boolean;
    extensions?: Record<string, unknown>;
}
export interface FurnitureAssetSelection {
    model: ModelAssetProfile;
    material: MaterialAssetProfile;
}
export type PaperColorings = Record<string, Record<string, Array<[number, number]>>>;
export interface FurnitureMeshConfig {
    sourceIndex: number;
    scaleRule?: number;
    rotation: {
        x: number;
        y: number;
        z: number;
        w: number;
    };
    trans: {
        x: number;
        y: number;
        z: number;
    };
    scale: {
        x: number;
        y: number;
        z: number;
    };
    models: {
        full: FurnitureAsset;
        lite?: FurnitureAsset;
    };
    slots: string[];
}
export interface FurnitureLampLightSpec {
    type: 'point' | 'spot';
    activeStates: number[];
    pos: [number, number, number];
    dir?: [number, number, number];
    color: [number, number, number];
    intensity: number;
    intensityUnits?: string;
    attRadius: number;
    sourceRadius?: number;
    falloffExp: number;
    invSq?: boolean;
    innerCos?: number;
    outerCos?: number;
    maxDrawDist?: number;
    maskBoxRadius?: [number, number, number, number];
    maskBoxOffset?: [number, number, number];
    readonly maskBoxAxes?: readonly [number, number, number, number, number, number, number, number, number];
    flicker?: boolean;
}
export interface FurnitureLampSpec {
    defaultState: number;
    maxState: number;
    emissiveSlots?: number[];
    emissiveMeshes?: number[];
    emissiveOnly?: boolean;
    emissivePos?: [number, number, number];
    lights?: FurnitureLampLightSpec[];
}
export interface FurnitureModelConfig {
    id: number;
    directScale?: boolean;
    scaleBasis?: number[][];
    componentCount: number;
    customData: number[];
    colorings: PaperColorings;
    meshes: FurnitureMeshConfig[];
    root_offset: {
        x: number;
        y: number;
        z: number;
    };
    assembled?: boolean;
    lightPreview?: 'home-object-light-off';
    lamp?: FurnitureLampSpec;
}
export interface FurnitureDB {
    schemaVersion: 5 | 6;
    defaults: {
        mesh: {
            rotation: number[];
            scale: number[];
            trans: number[];
        };
        furniture: {
            root_offset: number[];
            assembled: boolean;
        };
    };
    materials: Record<string, FurnitureMaterialDefinition>;
    textures: Record<string, FurnitureTextureResource>;
    rawResources: Record<string, FurniturePackedResource>;
    bundles: Record<string, number>;
    programs?: readonly [FurnitureAsset, FurnitureAsset] | readonly [FurnitureAsset, FurnitureAsset, FurnitureAsset, FurnitureAsset];
    furniture: Array<{
        id: number;
        axis?: number;
        basis?: number[][];
        componentCount: number;
        customData: number[];
        colorings: PaperColorings;
        meshes: Array<{
            sourceIndex: number;
            k?: number;
            models: FurnitureMeshConfig['models'];
            slots: string[];
            rotation?: number[];
            scale?: number[];
            trans?: number[];
        }>;
        root_offset?: number[];
        assembled?: boolean;
        lightPreview?: FurnitureModelConfig['lightPreview'];
        lamp?: FurnitureLampSpec;
    }>;
}
