/// <reference path="./webgpu.d.ts" />
import type { BufferGeometry, Camera, DataArrayTexture, IUniform, Material, Matrix3, Object3D, Scene, Texture, WebGLRenderer } from 'three';
import type { AntiAliasingMode, LocalLightingTier, ResolvedAntiAliasingMode, ShadowDistanceTier, SlotFallbackKind, WorldLocalLight } from '../types.js';
import type { ShadingQuality } from '../../runtime/shadingQuality.js';
import type { RenderTargetSet } from './device.js';
import type { GpuResourceManager } from './resources.js';
export { ANTI_ALIASING_MODES, LOCAL_LIGHTING_TIERS, SHADOW_DISTANCE_TIERS, resolveEffectiveAntiAliasing, type AntiAliasingMode, type LocalLightingTier, type ResolvedAntiAliasingMode, type ShadowDistanceTier, type WorldLocalLight, } from '../types.js';
export type WebGpuQualityTier = 'original' | 'performance' | 'economy';
export type RGBTuple = readonly [number, number, number];
export type RGBATuple = readonly [number, number, number, number];
export declare const BUFFER_USAGE: {
    readonly MAP_READ: 1;
    readonly MAP_WRITE: 2;
    readonly COPY_SRC: 4;
    readonly COPY_DST: 8;
    readonly INDEX: 16;
    readonly VERTEX: 32;
    readonly UNIFORM: 64;
    readonly STORAGE: 128;
    readonly INDIRECT: 256;
    readonly QUERY_RESOLVE: 512;
};
export declare const TEXTURE_USAGE: {
    readonly COPY_SRC: 1;
    readonly COPY_DST: 2;
    readonly TEXTURE_BINDING: 4;
    readonly STORAGE_BINDING: 8;
    readonly RENDER_ATTACHMENT: 16;
};
export declare const SHADER_STAGE: {
    readonly VERTEX: 1;
    readonly FRAGMENT: 2;
    readonly COMPUTE: 4;
};
export declare const MAP_MODE: {
    readonly READ: 1;
    readonly WRITE: 2;
};
export declare const COLOR_WRITE: {
    readonly RED: 1;
    readonly GREEN: 2;
    readonly BLUE: 4;
    readonly ALPHA: 8;
    readonly ALL: 15;
};
export declare const SHADING_MODE: {
    readonly UNLIT: 0;
    readonly STANDARD: 1;
    readonly SUBSURFACE: 2;
    readonly PREINTEGRATED_SKIN: 3;
    readonly CLEAR_COAT: 4;
    readonly SUBSURFACE_PROFILE: 5;
    readonly FOLIAGE: 6;
    readonly TRANSLUCENT_LIT: 7;
    readonly CLOTH: 8;
    readonly EYE: 9;
    readonly WATER: 10;
    readonly THIN_TRANSLUCENT: 11;
    readonly UNLIT_NO_TONEMAP: 15;
};
export declare const MRT_FORMATS: {
    readonly rt0: GPUTextureFormat;
    readonly rt1: GPUTextureFormat;
    readonly rt2: GPUTextureFormat;
    readonly rt3: GPUTextureFormat;
    readonly depth: GPUTextureFormat;
    readonly hdr: GPUTextureFormat;
    readonly ldr: GPUTextureFormat;
    readonly aoContact: GPUTextureFormat;
};
export declare const MRT_BYTES_PER_SAMPLE: number;
export declare const FRAME_UNIFORM_FLOATS = 236;
export declare const FRAME_UNIFORM_BYTES: number;
export declare const INSTANCE_DATA_FLOATS = 20;
export declare const INSTANCE_DATA_BYTES: number;
export interface CompiledSlotDesc {
    texKind: 0 | 1 | 2;
    samplerFlags: number;
    fallbackKind?: SlotFallbackKind;
}
export interface CompiledKernelSpec {
    key: string;
    kind: 0 | 1 | 2;
    shadingMode: number;
    uVec4Count: number;
    slots: readonly CompiledSlotDesc[];
    featureFlags: number;
    wgsl: string;
    clipWgsl?: string;
    vsWgsl?: string;
}
export interface WaterOpticsParams {
    extinctionPerCm: RGBTuple;
    scatterAlbedo: RGBTuple;
    anisotropy: number;
    refractionStrength: number;
    f0: number;
    roughness: number;
    waveAmplitude: number;
    waveScale: number;
    waveSpeed: number;
    shorelineFadeCm: number;
}
export interface CompiledMaterialBinding {
    kernel: CompiledKernelSpec;
    blendMode: 0 | 1 | 2 | 3;
    twoSided: boolean;
    castsShadow: boolean;
    depthPrepass?: boolean;
    alphaCutoff: number;
    slotFixupMask: number;
    permMaskLo?: number;
    permMaskHi?: number;
    shadingModeOverride?: number;
    emissiveSuppressed?: boolean;
    lampControlled?: boolean;
    sourceMaterial?: Material;
    params: Float32Array;
    textures: readonly (Texture | null | undefined)[];
    water?: Partial<WaterOpticsParams>;
}
export interface ColorGradingBand {
    saturation: RGBTuple;
    contrast: RGBTuple;
    gamma: RGBTuple;
    gain: RGBTuple;
    offset: RGBTuple;
}
export interface PostProcessSettings {
    exposure: number;
    preExposure: number;
    toneMode?: number;
    fxaaEnabled: boolean;
    antiAliasing?: AntiAliasingMode;
    temperature: number;
    tint: number;
    filmSlope: number;
    filmToe: number;
    filmShoulder: number;
    filmBlackClip: number;
    filmWhiteClip: number;
    shadowsMax: number;
    highlightsMin: number;
    homeGrading?: RGBTuple;
    homeShadowOffset?: RGBTuple;
    homeGamma?: RGBTuple;
    homeColorToAp1?: readonly [number, number, number, number, number, number, number, number, number];
    global: ColorGradingBand;
    shadows: ColorGradingBand;
    midtones: ColorGradingBand;
    highlights: ColorGradingBand;
}
export interface EnvironmentState {
    sunDirection: RGBTuple;
    sunColor: RGBTuple;
    sunIntensity: number;
    skyColor: RGBTuple;
    skyIntensity: number;
    groundColor: RGBTuple;
    specularTint: RGBTuple;
    waterTint: RGBTuple;
    diffuseWeight: number;
    envIntensity: number;
    dayWeight: number;
    todHour: number;
    timeSec: number;
    shadowsEnabled: boolean;
    aoEnabled?: boolean;
    shadowDistance?: ShadowDistanceTier;
    localLighting?: LocalLightingTier;
    distanceMidColor: RGBATuple;
    distanceMidParams: RGBATuple;
    distanceFarColor: RGBATuple;
    distanceFarParams: RGBATuple;
    shCoefficients?: Float32Array;
    environmentMap?: Texture | null;
    environmentRotation?: Matrix3 | Float32Array | readonly number[];
    backgroundColor?: RGBTuple | null;
    globalEnvSlots?: Float32Array;
}
export interface WebGpuRendererOptions {
    canvas: HTMLCanvasElement | OffscreenCanvas;
    quality?: WebGpuQualityTier;
    shadowMapSize?: number;
    shadowDistance?: ShadowDistanceTier;
    localLighting?: LocalLightingTier;
    pixelRatio?: number;
    powerPreference?: GPUPowerPreference;
    device?: GPUDevice;
    context?: GPUCanvasContext;
    canvasFormat?: GPUTextureFormat;
    hostRenderer?: WebGLRenderer;
    resolveMaterial?: (material: Material) => CompiledMaterialBinding | null;
    getResolveRevision?: () => number;
    onDeviceLost?: (info: GPUDeviceLostInfo) => void;
    onGpuFrameMs?: (milliseconds: number | null, sampledAt: number) => void;
}
export interface CaptureFrameOptions {
    format?: 'canvas' | 'bitmap';
}
export interface GpuGeometryEntry {
    id?: number;
    coreBuffer: GPUBuffer;
    auxBuffer: GPUBuffer;
    uv45Buffer?: GPUBuffer;
    uv67Buffer?: GPUBuffer;
    hasAux: boolean;
    compMatsBuffer: GPUBuffer;
    hasCompMats: boolean;
    compMatsSourceRef?: Float32Array | null;
    compMatsBoxValid?: boolean;
    compMatsBoxMinX?: number;
    compMatsBoxMinY?: number;
    compMatsBoxMinZ?: number;
    compMatsBoxMaxX?: number;
    compMatsBoxMaxY?: number;
    compMatsBoxMaxZ?: number;
    compMatsWarpSeed0?: number;
    compMatsWarpSeed1?: number;
    hasVertexWarp?: boolean;
    hasComponentScale?: boolean;
    vertexCount: number;
    indexBuffer: GPUBuffer | null;
    indexFormat: GPUIndexFormat | null;
    indexCount: number;
    hasTangent: boolean;
    hasVertexColor: boolean;
    version: number;
}
export interface GpuTextureEntry {
    texture: GPUTexture;
    view: GPUTextureView;
    dimension: '2d' | '2d-array' | 'cube';
    format: GPUTextureFormat;
    width: number;
    height: number;
    depth: number;
    mipLevelCount: number;
    version: number;
}
export interface HomeSkyDomeData {
    atmosphereMap: Texture | null;
    sunDirection: RGBTuple;
    sunColor: RGBTuple;
    sunVisible: number;
}
export interface HomeCloudLayerData {
    cloudAtlas: Texture | null;
    todCurveMap: Texture | null;
    todTime: number;
    todReady: boolean;
    cloudShade: RGBTuple;
    cloudMid: RGBTuple;
    cloudLight: RGBTuple;
    maskThreshold: number;
}
export interface HomeMountainFogData {
    fogLayer1: RGBTuple;
    fogLayer2: RGBTuple;
    fogColor1: RGBTuple;
    fogColor2: RGBTuple;
    fogStart: number;
}
export interface StandardMaterialUniformData {
    baseColor: RGBATuple;
    emissive: RGBTuple;
    roughness: number;
    metallic: number;
    specular: number;
    aoIntensity: number;
    normalScale: readonly [number, number];
    alphaCutoff: number;
    shadingMode: number;
    twoSided: boolean;
    authoredFoliageNormals?: boolean;
    ignoreVertexColor?: boolean;
    polygonOffset?: {
        readonly factor: number;
        readonly units: number;
    };
    blendMode: 0 | 1 | 2 | 3;
    castsShadow: boolean;
    depthWrite?: boolean;
    toneMapped?: boolean;
    skipDraw?: boolean;
    sourceMaterial?: Material;
    subsurfaceColor: RGBTuple;
    subsurfaceColorB?: RGBTuple;
    subsurfaceOpacity: number;
    subsurfaceBaseColorInfluence?: number;
    subsurfaceMaskMode?: 0 | 1 | 2 | 3;
    subsurfaceStepMask?: number;
    subsurfaceThreshold?: number;
    subsurfaceMaskUvScale?: number;
    subsurfaceMaskMap?: Texture | null;
    subsurfaceMaskSrgb?: boolean;
    baseColorMap: Texture | null;
    normalMap: Texture | null;
    metallicRoughnessMap: Texture | null;
    aoMap: Texture | null;
    emissiveMap: Texture | null;
    alphaMap: Texture | null;
    alphaMapFallback?: 'white' | 'blackAlpha0';
    previewAlpha?: {
        dChannel: number;
        mChannel: number;
        mUvChannel: number;
        mTransform: readonly [number, number, number, number];
        vertexColorMode: 0 | 1 | 2 | 3;
        albedoMode: 0 | 1 | 2 | 3;
    } | null;
    isSky: boolean;
    homeSkyDome?: HomeSkyDomeData | null;
    homeClouds?: HomeCloudLayerData | null;
    homeMountainFog?: HomeMountainFogData | null;
    water: WaterOpticsParams | null;
}
export interface DrawBatch {
    id: string;
    object: Object3D;
    geometry: BufferGeometry;
    material: Material;
    compiled: CompiledMaterialBinding | null;
    standard: StandardMaterialUniformData | null;
    indexStart: number;
    indexCount: number;
    instanceCount: number;
    instanceBuffer: GPUBuffer;
    instanceBindGroup: GPUBindGroup;
    negativeDeterminant: boolean;
    mixedDeterminant?: boolean;
    sortDepth: number;
    worldBoundsMin: readonly [number, number, number];
    worldBoundsMax: readonly [number, number, number];
}
export interface SceneDrawLists {
    shadowCasters: DrawBatch[];
    opaque: DrawBatch[];
    sky: DrawBatch[];
    water: DrawBatch[];
    translucent: DrawBatch[];
    casterBoundsMin: [number, number, number];
    casterBoundsMax: [number, number, number];
    hasCasterBounds: boolean;
    casterStateChanged?: boolean;
    visualStateChanged?: boolean;
    culledObjects?: number;
    totalInstances?: number;
}
export interface FrameTaaContext {
    readonly effectiveAa: ResolvedAntiAliasingMode;
    readonly historyValid: boolean;
    readonly converged?: boolean;
    readonly convergedFrames: number;
    readonly preserveResources?: boolean;
    readonly currUnjitteredViewProj: Float32Array;
    readonly prevUnjitteredViewProj: Float32Array;
}
export interface FramePassContext {
    device: GPUDevice;
    encoder: GPUCommandEncoder;
    camera: Camera;
    scene: Scene;
    width: number;
    height: number;
    quality: WebGpuQualityTier;
    frameUniformBuffer: GPUBuffer;
    frameBindGroup: GPUBindGroup;
    frameBindGroupLayout: GPUBindGroupLayout;
    instanceBindGroupLayout: GPUBindGroupLayout;
    frameData: Float32Array;
    taa?: FrameTaaContext;
}
export type ShadowRebuildReason = 'none' | 'dirty' | 'sun' | 'cameraShift' | 'cameraScale' | 'casterState' | 'distanceTier' | 'disabled';
export interface StateSwitchStats {
    pipeline: number;
    bindGroup1: number;
    bindGroup2: number;
    geometry: number;
}
export interface GpuPassTimingsMs {
    shadow: number;
    gbuffer: number;
    gtao: number;
    lighting: number;
    translucent: number;
    postProcess: number;
}
export interface WebGpuRendererStats {
    drawCalls: number;
    shadowDrawCalls: number;
    opaqueDrawCalls: number;
    maskedDrawCalls: number;
    waterDrawCalls: number;
    translucentDrawCalls: number;
    culledObjects: number;
    totalInstances: number;
    shadowMapRebuilt: boolean;
    gtaoActive: boolean;
    width: number;
    height: number;
    gpuFrameMs: number | null;
    gpuFrameSampledAt: number;
    gpuPassesMs?: GpuPassTimingsMs;
    cpuCollectCullMs: number;
    cpuShadowPrepMs: number;
    cpuEncodeMs: number;
    cpuTotalMs: number;
    warmPrepareMs: number;
    asyncTextureUploads: number;
    mipgenSubmits?: number;
    bindGroupFastHits?: number;
    stateSwitches?: StateSwitchStats;
    shadowRebuildReason?: ShadowRebuildReason;
    homeGrassGpuMs?: number;
    localLightCount?: number;
}
export interface HomeGrassKernelSlotInput {
    readonly texture: Texture | DataArrayTexture | null | undefined;
    readonly srgb: boolean;
    readonly wrapU: boolean;
    readonly wrapV: boolean;
    readonly texKind: 0 | 1 | 2;
    readonly fixup: 0 | 1 | 2 | 3;
    readonly fallbackKind?: SlotFallbackKind;
}
export interface HomeGrassKernelInput {
    readonly kernel: CompiledKernelSpec;
    readonly paramFloats: Float32Array;
    readonly slots: readonly HomeGrassKernelSlotInput[];
    readonly fixupMask: number;
    readonly alphaCutoff: number;
    readonly twoSided: boolean;
    readonly blendMode?: 0 | 1 | 2 | 3;
    readonly castsShadow?: boolean;
    readonly shadingModeOverride?: number;
    readonly arrayLayer?: number;
}
export interface HomeGrassLodMeshInput {
    readonly geometry: BufferGeometry;
    readonly kernelKey: string;
    readonly minDistCm: number;
    readonly maxDistCm: number;
}
export interface HomeGrassTerrainFieldInput {
    readonly data: Uint8Array;
    readonly version?: number;
    readonly width: number;
    readonly height: number;
    readonly origin: readonly [number, number, number];
    readonly extent: readonly [number, number, number];
    readonly heightOffset?: number;
    readonly cachedPosZ?: number;
    readonly cellStepCm: number;
    readonly placementJitter?: number;
    readonly startCullCm: number;
    readonly endCullCm: number;
    readonly scaleMin: number;
    readonly scaleMax: number;
    readonly scaleZMin?: number;
    readonly scaleZMax?: number;
    readonly alignToSurface?: boolean;
    readonly randomRotation?: boolean;
    readonly flipY?: boolean;
}
export interface HomeGrassMoundBatchInput {
    readonly id?: string;
    readonly geometry: BufferGeometry;
    readonly kernelKey: string;
    readonly instances: Float32Array;
    readonly instanceCount?: number;
    readonly version?: number;
    readonly minDistCm?: number;
    readonly fadeStartCm: number;
    readonly fadeEndCm: number;
    readonly boundingRadiusCm?: number;
    readonly customDataByte?: number;
    readonly visible: boolean;
}
export interface HomeGrassPayload {
    readonly terrainEnabled: boolean;
    readonly terrainField?: HomeGrassTerrainFieldInput | null;
    readonly grassLods: readonly HomeGrassLodMeshInput[];
    readonly moundBatches?: readonly HomeGrassMoundBatchInput[];
    readonly kernels: Readonly<Record<string, HomeGrassKernelInput>>;
    readonly excludeBoxes?: Float32Array | null;
}
export interface WebGpuHdrPostHookContext {
    readonly device: GPUDevice;
    readonly encoder: GPUCommandEncoder;
    readonly resources: GpuResourceManager;
    readonly targets: RenderTargetSet;
    readonly frameBindGroup: GPUBindGroup;
    readonly frameBindGroupLayout: GPUBindGroupLayout;
    readonly instanceBindGroupLayout: GPUBindGroupLayout;
    readonly camera: Camera;
    readonly pixelRatio: number;
    readonly exposure: number;
    readonly timeSec: number;
}
export interface WebGpuHdrPostHook {
    execute(ctx: WebGpuHdrPostHookContext): void;
    dispose?(): void;
}
export type WebGpuEnvironmentOptions = EnvironmentState;
export type HomeGrassWebGpuPayload = HomeGrassPayload;
export interface WebGpuOffscreenRenderRequest {
    readonly roots: readonly Object3D[];
    readonly camera: Camera;
    readonly width: number;
    readonly height: number;
    readonly quality?: ShadingQuality;
    readonly antiAliasing?: 'fxaa' | 'off';
    readonly env?: Partial<WebGpuEnvironmentOptions>;
    readonly postProcess?: Partial<PostProcessSettings>;
    readonly outputUniforms?: Record<string, IUniform> | null;
    readonly lights?: boolean;
    readonly localLights?: readonly WorldLocalLight[];
    readonly localLightingTier?: LocalLightingTier;
    readonly shadows?: boolean;
    readonly shadowDistance?: ShadowDistanceTier;
    readonly ao?: boolean;
    readonly grassPayload?: HomeGrassWebGpuPayload | null;
    readonly signal?: AbortSignal;
}
export interface WebGpuOffscreenRenderResult {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8ClampedArray;
}
export interface WebGpuRenderer {
    readonly device: GPUDevice;
    readonly format: GPUTextureFormat;
    readonly quality: WebGpuQualityTier;
    readonly stats: WebGpuRendererStats;
    readonly needsTaaConvergence: boolean;
    setQuality(quality: WebGpuQualityTier): void;
    setAntiAliasing(mode: AntiAliasingMode): void;
    setShadowDistance(tier: ShadowDistanceTier): void;
    setLocalLighting(tier: LocalLightingTier): void;
    setLocalLights(lights: readonly WorldLocalLight[]): void;
    setHomeGrass(payload: HomeGrassPayload | null): void;
    setHdrPostHook(hook: WebGpuHdrPostHook | null): void;
    setSessionSalt(salt: number): void;
    setInteractiveDrag(active: boolean): void;
    setSize(width: number, height: number, pixelRatio?: number): void;
    setEnvironment(partial: Partial<EnvironmentState>): void;
    setPostProcess(partial: Partial<PostProcessSettings>): void;
    applyOutputUniforms(uniforms: Record<string, IUniform>): void;
    invalidateShadow(options?: {
        coalesce?: boolean;
    }): void;
    prepareObject(root: Object3D, stale?: () => boolean, onProgress?: (completed: number, total: number) => void): Promise<boolean>;
    render(scene: Scene, camera: Camera, roots?: readonly Object3D[]): void;
    waitSubmittedWorkDone(): Promise<void>;
    captureFrame(options?: CaptureFrameOptions): Promise<HTMLCanvasElement | ImageBitmap>;
    renderOffscreenFrame(request: WebGpuOffscreenRenderRequest): Promise<WebGpuOffscreenRenderResult | null>;
    releaseOffscreenResources(): void;
    dispose(options?: {
        skipCanvasUnconfigure?: boolean;
    }): void;
}
