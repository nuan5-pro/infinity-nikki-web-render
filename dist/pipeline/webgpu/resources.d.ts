import { type BufferGeometry, type Camera, type Material, type Object3D, type Plane, type Scene, type Texture, type WebGLRenderer } from 'three';
import { type SlotFallbackKind } from '../types.js';
import { type CompiledMaterialBinding, type CompiledKernelSpec, type GpuGeometryEntry, type GpuTextureEntry, type SceneDrawLists, type StandardMaterialUniformData, type WaterOpticsParams } from './types.js';
export declare const DEFAULT_WATER_OPTICS: WaterOpticsParams;
export declare const CORE_VERTEX_STRIDE = 48;
export declare const CORE_VERTEX_LAYOUT: GPUVertexBufferLayout;
export declare const AUX_VERTEX_STRIDE = 44;
export declare const AUX_VERTEX_LAYOUT: GPUVertexBufferLayout;
export declare const AUX_CONST_VERTEX_LAYOUT: GPUVertexBufferLayout;
export declare const FULL_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[];
export declare const COMPACT_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[];
export declare const CORE_ONLY_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[];
export declare function compiledVertexBuffers(base: readonly GPUVertexBufferLayout[], kernel: CompiledKernelSpec): readonly GPUVertexBufferLayout[] | (GPUVertexBufferLayout | null)[];
export declare function bindExtraUvs(pass: GPURenderPassEncoder | GPURenderBundleEncoder, geom: GpuGeometryEntry): void;
export declare const MIPMAP_BLIT_WGSL: string;
export declare const MIPMAP_ALPHA_COVERAGE_WGSL: string;
export declare function computeCoveragePreservingMipAlpha(a00: number, a10: number, a01: number, a11: number): number;
export interface SharedSamplers {
    wrapLinear: GPUSampler;
    clampLinear: GPUSampler;
    wrapNearest: GPUSampler;
    clampNearest: GPUSampler;
    shadowCompare: GPUSampler;
}
export interface FallbackTextures {
    white2d: GpuTextureEntry;
    black2d: GpuTextureEntry;
    blackAlpha02d: GpuTextureEntry;
    flatNormal2d: GpuTextureEntry;
    neutralOrm2d: GpuTextureEntry;
    whiteArray: GpuTextureEntry;
    blackArray: GpuTextureEntry;
    blackAlpha0Array: GpuTextureEntry;
    flatNormalArray: GpuTextureEntry;
    neutralOrmArray: GpuTextureEntry;
    whiteCube: GpuTextureEntry;
    blackCube: GpuTextureEntry;
    blackAlpha0Cube: GpuTextureEntry;
    flatNormalCube: GpuTextureEntry;
    neutralOrmCube: GpuTextureEntry;
}
export declare function extractStandardMaterialData(object: Object3D, material: Material, hostRenderer?: WebGLRenderer): StandardMaterialUniformData;
export interface TextureUploadOptions {
    srgb?: boolean;
    fallback?: 'white' | 'black' | 'blackAlpha0' | 'normal' | 'orm' | 'array' | 'cube';
    fallbackKind?: SlotFallbackKind;
    texKind?: 0 | 1 | 2;
    isEnvironment?: boolean;
    preserveAlphaCoverage?: boolean;
}
export interface GpuResourceManager {
    readonly device: GPUDevice;
    readonly samplers: SharedSamplers;
    readonly fallbacks: FallbackTextures;
    readonly frameBindGroupLayout: GPUBindGroupLayout;
    readonly instanceBindGroupLayout: GPUBindGroupLayout;
    readonly defaultAuxBuffer: GPUBuffer;
    readonly defaultCompMatsBuffer: GPUBuffer;
    getOrUploadGeometry(geometry: BufferGeometry, kernel?: CompiledKernelSpec): GpuGeometryEntry;
    isGeometryResident(geometry: BufferGeometry): boolean;
    getOrUploadTexture(texture: Texture | null | undefined, options?: TextureUploadOptions): GpuTextureEntry;
    isTextureResidentInGpuCache(texture: Texture | null | undefined, options?: TextureUploadOptions): boolean;
    getTextureRevision(): number;
    flushPendingMipmaps(encoder?: GPUCommandEncoder): number;
    getPendingMipCount(): number;
    getMipgenSubmitCount(): number;
    consumeUploadedPixels(): number;
    retainTextureStaging(texture: Texture | null | undefined): void;
    getStudioEnvCube(): GpuTextureEntry;
    uploadInstanceBuffer(object: Object3D): {
        buffer: GPUBuffer;
        bindGroup: GPUBindGroup;
        instanceCount: number;
        negativeDeterminant: boolean;
        mixedDeterminant: boolean;
    };
    beginFrame(isOffscreen?: boolean): void;
    sweepPlainMeshes(force?: boolean): void;
    deferDestroyBuffer(buffer: GPUBuffer): void;
    deferDestroyTexture(texture: GPUTexture): void;
    flushPendingDestroys(): void;
    collectSceneDrawLists(scene: Scene, camera: Camera, resolveMaterial?: (material: Material) => CompiledMaterialBinding | null, roots?: readonly Object3D[], hostRenderer?: WebGLRenderer, collectShadowCasters?: boolean, trackShadowCasters?: boolean, resolveRevision?: number, options?: {
        updateShadowTracker?: boolean;
    }): SceneDrawLists;
    getLastFrustumPlanes(): readonly Plane[];
    releaseMaturedStaging(): void;
    dispose(): void;
}
export declare function createGpuResourceManager(device: GPUDevice, supportsBcCompression: boolean, onAsyncResourceReady?: () => void): GpuResourceManager;
