import { type BufferGeometry, type Camera, type Material, type Object3D, type Plane, type Scene, type Texture, type WebGLRenderer } from 'three';
import { type SlotFallbackKind } from '../types.js';
import { type CompiledMaterialBinding, type GpuGeometryEntry, type GpuTextureEntry, type SceneDrawLists, type StandardMaterialUniformData, type WaterOpticsParams } from './types.js';
export declare const DEFAULT_WATER_OPTICS: WaterOpticsParams;
export declare const CORE_VERTEX_STRIDE = 48;
export declare const CORE_VERTEX_LAYOUT: GPUVertexBufferLayout;
export declare const AUX_VERTEX_STRIDE = 44;
export declare const AUX_VERTEX_LAYOUT: GPUVertexBufferLayout;
export declare const AUX_CONST_VERTEX_LAYOUT: GPUVertexBufferLayout;
export declare const FULL_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[];
export declare const COMPACT_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[];
export declare const CORE_ONLY_VERTEX_BUFFERS: readonly GPUVertexBufferLayout[];
export declare const MIPMAP_BLIT_WGSL = "\nstruct VsOut {\n\t@builtin(position) pos: vec4f,\n\t@location(0) uv: vec2f,\n}\n\n@vertex\nfn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {\n\tvar out: VsOut;\n\tlet x = f32((vid << 1u) & 2u);\n\tlet y = f32(vid & 2u);\n\tout.pos = vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);\n\tout.uv = vec2f(x, y);\n\treturn out;\n}\n\n@group(0) @binding(0) var srcTex: texture_2d<f32>;\n@group(0) @binding(1) var srcSamp: sampler;\n\n@fragment\nfn fs_main(in: VsOut) -> @location(0) vec4f {\n\treturn textureSample(srcTex, srcSamp, in.uv);\n}\n";
export declare const MIPMAP_ALPHA_COVERAGE_WGSL = "\nstruct VsOut {\n\t@builtin(position) pos: vec4f,\n\t@location(0) uv: vec2f,\n}\n\n@vertex\nfn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {\n\tvar out: VsOut;\n\tlet x = f32((vid << 1u) & 2u);\n\tlet y = f32(vid & 2u);\n\tout.pos = vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);\n\tout.uv = vec2f(x, y);\n\treturn out;\n}\n\n@group(0) @binding(0) var srcTex: texture_2d<f32>;\n@group(0) @binding(1) var srcSamp: sampler;\n\n@fragment\nfn fs_main(in: VsOut) -> @location(0) vec4f {\n\tlet srcDims = vec2i(textureDimensions(srcTex));\n\tlet maxCoord = max(srcDims - vec2i(1), vec2i(0));\n\tlet base = vec2i(in.pos.xy) * 2;\n\tlet c00 = textureLoad(srcTex, clamp(base, vec2i(0), maxCoord), 0);\n\tlet c10 = textureLoad(srcTex, clamp(base + vec2i(1, 0), vec2i(0), maxCoord), 0);\n\tlet c01 = textureLoad(srcTex, clamp(base + vec2i(0, 1), vec2i(0), maxCoord), 0);\n\tlet c11 = textureLoad(srcTex, clamp(base + vec2i(1, 1), vec2i(0), maxCoord), 0);\n\n\tlet avgA = 0.25 * (c00.a + c10.a + c01.a + c11.a);\n\tlet maxA = max(max(c00.a, c10.a), max(c01.a, c11.a));\n\tlet subCutoff = clamp(1.0 - avgA / 0.36, 0.0, 1.0);\n\tlet hasNeedle = smoothstep(0.30, 0.55, maxA);\n\tlet k = 0.26 * subCutoff * hasNeedle;\n\tlet outA = clamp(mix(avgA, maxA, k), 0.0, 1.0);\n\n\tlet w00 = c00.a + 1e-4;\n\tlet w10 = c10.a + 1e-4;\n\tlet w01 = c01.a + 1e-4;\n\tlet w11 = c11.a + 1e-4;\n\tlet outRgb = (c00.rgb * w00 + c10.rgb * w10 + c01.rgb * w01 + c11.rgb * w11) / (w00 + w10 + w01 + w11);\n\treturn vec4f(outRgb, outA);\n}\n";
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
    getOrUploadGeometry(geometry: BufferGeometry): GpuGeometryEntry;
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
