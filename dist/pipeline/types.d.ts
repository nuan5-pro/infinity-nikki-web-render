import type { Box3, BufferGeometry, Camera, InstancedBufferAttribute, InstancedMesh, IUniform, Material, Matrix3, Matrix4, Object3D, Texture, Vector2, Vector3, Vector4, WebGLRenderer } from 'three';
import type { CustomDataBuffer } from '../furniture/customData.js';
import type { HomeGrassPayload } from './webgpu/types.js';
export type { HomeGrassKernelInput, HomeGrassKernelSlotInput, HomeGrassLodMeshInput, HomeGrassMoundBatchInput, HomeGrassPayload, HomeGrassTerrainFieldInput, } from './webgpu/types.js';
export type BackendKind = 'webgl2' | 'webgpu';
export type ShaderLang = 'gl3' | 'wgsl';
export type ProgramQuality = 'original' | 'performance' | 'economy';
export declare const ANTI_ALIASING_MODES: readonly ["auto", "taa", "fxaa", "off"];
export type AntiAliasingMode = (typeof ANTI_ALIASING_MODES)[number];
export type ResolvedAntiAliasingMode = 'taa' | 'fxaa' | 'off';
export declare const SHADOW_DISTANCE_TIERS: readonly ["standard", "far", "ultra"];
export type ShadowDistanceTier = (typeof SHADOW_DISTANCE_TIERS)[number];
export declare const LOCAL_LIGHTING_TIERS: readonly ["off", "standard", "high"];
export type LocalLightingTier = (typeof LOCAL_LIGHTING_TIERS)[number];
export type LampStateOverrideMode = 'saved' | 'all-on' | 'all-off';
export interface WorldLocalLight {
    readonly type: 0 | 1;
    readonly posX: number;
    readonly posY: number;
    readonly posZ: number;
    readonly attRadius: number;
    readonly dirX: number;
    readonly dirY: number;
    readonly dirZ: number;
    readonly colorR: number;
    readonly colorG: number;
    readonly colorB: number;
    readonly sourceRadius: number;
    readonly falloffExp: number;
    readonly outerCos: number;
    readonly invCosDiff: number;
    readonly maxDrawDist: number;
    readonly flags: number;
    readonly phase: number;
    readonly maskBoxRx: number;
    readonly maskBoxRy: number;
    readonly maskBoxRz: number;
    readonly maskBoxFade: number;
    readonly worldToBox0?: readonly [number, number, number, number];
    readonly worldToBox1?: readonly [number, number, number, number];
    readonly worldToBox2?: readonly [number, number, number, number];
}
export declare function resolveEffectiveAntiAliasing(pp: {
    readonly antiAliasing?: AntiAliasingMode;
    readonly fxaaEnabled: boolean;
}, quality: ProgramQuality): ResolvedAntiAliasingMode;
export type KernelKind = 0 | 1 | 2;
export type BlendMode = 0 | 1 | 2 | 3;
export type SlotTexKind = 0 | 1 | 2;
export type SlotFixupCode = 0 | 1 | 2 | 3;
export type SlotFallbackKind = 0 | 1 | 2 | 3 | 4 | 5;
export declare const NRB1_MAGIC = 826430030;
export declare const NRB1_VERSION = 1;
export declare const NRB1_OUTER_HEADER_BYTES = 20;
export declare const NRB1_INNER_HEADER_BYTES = 32;
export declare const NRB1_KERNEL_RECORD_BYTES = 24;
export declare const NRB1_SLOT_DESC_BYTES = 2;
export declare const NRB1_TEX_HASH_BYTES = 8;
export declare const NRB1_MATERIAL_RECORD_BYTES = 40;
export declare const NRB1_SLOT_BIND_BYTES = 4;
export declare const NRB1_VS_RECORD_BYTES = 16;
export declare const INVALID_KERNEL_INDEX = 65535;
export declare const ULTRA_LITE_KERNEL_INDEX = 65534;
export declare const INVALID_TEX_INDEX = 65535;
export declare const PACK_FLAG_DEFLATE_RAW: number;
export declare const PACK_FLAG_HAS_WGSL: number;
export declare const PACK_FLAG_HAS_GL3: number;
export declare const PACK_FLAG_HAS_VS: number;
export declare const KERNEL_FEATURE_UV1: number;
export declare const KERNEL_FEATURE_UV2: number;
export declare const KERNEL_FEATURE_UV3: number;
export declare const KERNEL_FEATURE_VERTEX_COLOR: number;
export declare const KERNEL_FEATURE_CUSTOM_DATA: number;
export declare const KERNEL_FEATURE_GLOBAL_ENV: number;
export declare const KERNEL_FEATURE_TWO_SIDED: number;
export declare const KERNEL_FEATURE_INLINE_CLIP: number;
export declare const KERNEL_FEATURE_HAS_VS: number;
export declare const KERNEL_FEATURE_VS_WPO: number;
export declare const KERNEL_FEATURE_VS_TEX: number;
export declare const KERNEL_FEATURE_INTERP_C0: number;
export declare const KERNEL_FEATURE_INTERP_C1: number;
export declare const KERNEL_FEATURE_VS_COMP_MAT: number;
export declare const KERNEL_FEATURE_LOCAL_BOUNDS: number;
export declare const KERNEL_FEATURE_SCENE_DEPTH: number;
export declare const BLEND_MODE_MASK = 3;
export declare const BLEND_FLAG_TWO_SIDED: number;
export declare const BLEND_FLAG_CASTS_SHADOW: number;
export declare const BLEND_FLAG_DEPTH_PREPASS: number;
export declare const SLOT_SAMPLER_WRAP_U: number;
export declare const SLOT_SAMPLER_WRAP_V: number;
export declare const SLOT_SAMPLER_SRGB: number;
export declare const SLOT_META_SRGB: number;
export declare const SLOT_META_IS_ARRAY: number;
export declare const SLOT_META_IS_CUBE: number;
export declare const SLOT_META_FALLBACK_SHIFT = 3;
export declare const SLOT_META_FALLBACK_MASK: number;
export declare const SLOT_META_FILTER_NEAREST: number;
export declare const SLOT_META_NO_MIPMAPS: number;
export declare const SLOT_FALLBACK_WHITE = 0;
export declare const SLOT_FALLBACK_BLACK = 1;
export declare const SLOT_FALLBACK_BLACK_ALPHA0 = 2;
export declare const SLOT_FALLBACK_FLAT_NORMAL = 3;
export declare const SLOT_FALLBACK_NEUTRAL_ORM = 4;
export declare const SLOT_FALLBACK_FOLIAGE_CYCLE_ATLAS = 5;
export declare const GLOBAL_ENV_VEC4_COUNT = 16;
export declare const GLOBAL_ENV_FLOAT_COUNT: number;
export interface SlotDescriptor {
    readonly texKind: SlotTexKind;
    readonly samplerFlags: number;
    readonly wrapU: boolean;
    readonly wrapV: boolean;
    readonly srgb: boolean;
}
export interface KernelRecord {
    readonly index: number;
    readonly kind: KernelKind;
    readonly shadingMode: number;
    readonly uVec4Count: number;
    readonly slotCount: number;
    readonly featureFlags: number;
    readonly slotDescStart: number;
    readonly gl3Offset: number;
    readonly gl3Len: number;
    readonly wgslOffset: number;
    readonly wgslLen: number;
    readonly vsGl3Offset?: number;
    readonly vsGl3Len?: number;
    readonly vsWgslOffset?: number;
    readonly vsWgslLen?: number;
}
export interface MaterialRecord {
    readonly index: number;
    readonly matIdLo: number;
    readonly matIdHi: number;
    readonly origKernel: number;
    readonly perfKernel: number;
    readonly econKernel: number;
    readonly clipKernel: number;
    readonly blendFlags: number;
    readonly alphaCutoffU8: number;
    readonly origSlotCount: number;
    readonly perfSlotCount: number;
    readonly econSlotCount: number;
    readonly econRoughnessU8: number;
    readonly origParamFloatOffset: number;
    readonly perfParamFloatOffset: number;
    readonly econParamFloatOffset: number;
    readonly slotBindStart: number;
}
export interface ResolvedSlotBinding {
    readonly slotIndex: number;
    readonly texId: string | null;
    readonly fixup: SlotFixupCode;
    readonly rgbPerm?: number;
    readonly srgb: boolean;
    readonly isArray: boolean;
    readonly isCube: boolean;
    readonly wrapU: boolean;
    readonly wrapV: boolean;
    readonly texKind: SlotTexKind;
    readonly fallbackKind?: SlotFallbackKind;
    readonly nearest?: boolean;
    readonly noMipmaps?: boolean;
}
export interface TierBinding {
    readonly materialId: string;
    readonly requestedTier: ProgramQuality;
    readonly effectiveTier: ProgramQuality;
    readonly kernelIdx: number;
    readonly clipKernelIdx: number;
    readonly kernel: KernelRecord;
    readonly clipKernel: KernelRecord | null;
    readonly blendMode: BlendMode;
    readonly blendFlags: number;
    readonly twoSided: boolean;
    readonly castsShadow: boolean;
    readonly depthPrepass?: boolean;
    readonly alphaCutoff: number;
    readonly paramSlice: Float32Array;
    readonly slots: readonly ResolvedSlotBinding[];
    readonly fixupMask: number;
    readonly permMaskLo?: number;
    readonly permMaskHi?: number;
    readonly sourcePack: 'p0' | 'p2';
    readonly packId?: string;
    readonly clipSourcePack?: 'p0' | 'p2';
    readonly clipPackId?: string;
}
export interface ProgramPack {
    readonly packId?: string;
    readonly version: number;
    readonly flags: number;
    readonly hasWgsl: boolean;
    readonly hasGl3: boolean;
    readonly hasVs?: boolean;
    readonly dictCount: number;
    readonly kernelCount: number;
    readonly texCount: number;
    readonly matCount: number;
    readonly slotDescCount: number;
    readonly texBindCount: number;
    readonly paramFloatCount: number;
    readonly codeBlobBytes: number;
    getKernel(index: number): KernelRecord | null;
    getSlotDescriptor(index: number): SlotDescriptor;
    getTextureId(texIdx: number): string | null;
    expandKernelCode(kernelIdx: number, lang: ShaderLang): string | null;
    expandVsCode?(kernelIdx: number, lang: ShaderLang): string | null;
    lookupMaterial(materialId: string): MaterialRecord | null;
    getMaterialRecord(index: number): MaterialRecord;
    resolveTierBinding(record: MaterialRecord, quality: ProgramQuality, materialId?: string, secondaryPack?: ProgramPack | null): TierBinding | null;
    collectRequiredTextureIds(record: MaterialRecord, quality: ProgramQuality): Set<string>;
    dispose(): void;
}
export interface ProgramRegistry {
    readonly ready: boolean;
    readonly core: ProgramPack | null;
    readonly economy: ProgramPack | null;
    lookupMaterial(materialId: string): MaterialRecord | null;
    resolveMaterial(materialId: string, quality: ProgramQuality): TierBinding | null;
    collectRequiredTextureIds(materialId: string, quality: ProgramQuality): Set<string> | null;
    expandCode(binding: TierBinding, lang: ShaderLang, kind?: 'surface' | 'clip' | 'vertex'): string | null;
    needsEconomyPack(record: MaterialRecord): boolean;
    ensureEconomyPack(): Promise<ProgramPack | null>;
    ensureLanguage(lang: ShaderLang): Promise<boolean>;
    onEconomyPackLoaded(listener: (pack: ProgramPack) => void): () => void;
    dispose(): void;
}
export interface FrameEnvSnapshot {
    readonly globalVec4: Float32Array;
    readonly ambient: readonly [number, number, number];
    readonly hemiSky: readonly [number, number, number];
    readonly hemiGround: readonly [number, number, number];
    readonly hemiDir: readonly [number, number, number];
    readonly specTint: readonly [number, number, number];
    readonly groundBounce: readonly [number, number, number];
    readonly envDiffuseWeight: number;
    readonly envIntensity: number;
    readonly exposure: number;
    readonly toneMode: number;
    readonly outputSrgb: boolean;
    readonly filmStrength: number;
    readonly shadowEnabled: boolean;
    readonly shadowMatrix: Matrix4 | null;
    readonly shadowMap: Texture | null;
    readonly shadowBias: number;
    readonly shadowNormalBias: number;
    readonly shadowRadius: number;
    readonly shadowIntensity: number;
    readonly shadowMapSize: readonly [number, number];
    readonly shadowDistance?: ShadowDistanceTier;
    readonly localLighting?: LocalLightingTier;
    readonly envMap: Texture | null;
    readonly envMapRotation: Matrix3;
    readonly lightProbeSh: readonly Vector3[] | null;
    readonly waterTint?: readonly [number, number, number];
    readonly filmCurve?: readonly [number, number, number, number];
    readonly filmGamma?: readonly [number, number, number];
    readonly filmGrading?: readonly [number, number, number];
    readonly filmShadowOffset?: readonly [number, number, number];
    readonly filmColorMatrix?: Matrix3;
    readonly paperCharSunScale?: number;
    readonly paperCharIndirectScale?: number;
    readonly paperCharFillScale?: number;
    readonly hostSun?: readonly [number, number, number];
}
export interface WebGl2EnvUniforms {
    readonly _g: IUniform<Float32Array>;
    readonly _envAmbient: IUniform<Vector3>;
    readonly _envHemiSky: IUniform<Vector3>;
    readonly _envHemiGround: IUniform<Vector3>;
    readonly _envHemiDir: IUniform<Vector3>;
    readonly _envSpecTint: IUniform<Vector3>;
    readonly _envWater: IUniform<Vector3>;
    readonly _envGround: IUniform<Vector3>;
    readonly _envDiffWeight: IUniform<number>;
    readonly _envSh: IUniform<Vector3[]>;
    readonly _envHasSh: IUniform<number>;
    readonly _envMap: IUniform<Texture>;
    readonly _envMapParams: IUniform<Vector4>;
    readonly _envMapRot: IUniform<Matrix3>;
    readonly _shMat: IUniform<Matrix4>;
    readonly _shMap: IUniform<Texture>;
    readonly _shParams: IUniform<Vector4>;
    readonly _shSize: IUniform<Vector2>;
    readonly _outParams: IUniform<Vector4>;
    readonly _outFilm: IUniform<Vector4>;
    readonly _outGamma: IUniform<Vector3>;
    readonly _outGrading: IUniform<Vector3>;
    readonly _outShadow: IUniform<Vector3>;
    readonly _outColorMat: IUniform<Matrix3>;
    readonly _paperCharScale: IUniform<Vector3>;
    readonly _hostSun: IUniform<Vector3>;
}
export interface CompiledMaterialMeta {
    readonly materialId: string;
    readonly binding: TierBinding;
    readonly surfaceCode: string;
    readonly clipCode: string | null;
    readonly vertexCode?: string | null;
    readonly slotTextures: readonly Texture[];
    readonly customDataBound: boolean;
    readonly registry?: ProgramRegistry;
}
export interface WebGl2MaterialOptions {
    readonly name?: string;
    readonly renderer?: WebGLRenderer;
    readonly slotTextures: readonly Texture[];
    readonly surfaceCode?: string;
    readonly clipCode?: string | null;
    readonly vertexCode?: string | null;
    readonly shadingModeOverride?: number;
    readonly programRegistry?: ProgramRegistry;
    readonly lazyGl3Registry?: ProgramRegistry;
}
export interface WebGl2DepthMaterialOptions {
    readonly slotTextures: readonly Texture[];
    readonly clipCode: string | null;
    readonly surfaceCode?: string;
    readonly vertexCode?: string | null;
    readonly hasCustomData?: boolean;
}
export interface ActiveBatchView {
    readonly assetId: number;
    readonly mesh: InstancedMesh;
    readonly geometry: BufferGeometry;
    readonly materials: readonly Material[];
    readonly compiledMaterials: readonly (CompiledMaterialMeta | null)[];
    readonly ids: readonly string[];
    readonly instanceCount: number;
    readonly instanceMatrix: InstancedBufferAttribute;
    readonly instanceColor: InstancedBufferAttribute | null;
    readonly customData: CustomDataBuffer;
    readonly boundingBox: Box3;
}
export interface RenderPipelineBase {
    readonly backend: BackendKind;
    readonly disposed: boolean;
    syncEnv?(env: FrameEnvSnapshot): void;
    dispose(): void;
}
export interface WebGl2Pipeline extends RenderPipelineBase {
    readonly backend: 'webgl2';
    readonly envUniforms: WebGl2EnvUniforms;
    createMaterial(binding: TierBinding, options: WebGl2MaterialOptions): Material;
    createDepthMaterial(binding: TierBinding, options: WebGl2DepthMaterialOptions): Material | null;
}
export interface WebGpuPipeline extends RenderPipelineBase {
    readonly backend: 'webgpu';
    readonly canvas?: HTMLCanvasElement | OffscreenCanvas;
    attachPack(registry: ProgramRegistry | null): void;
    syncBatches(batches: ReadonlyMap<number, ActiveBatchView>): void;
    prepareObject?(root: Object3D, stale?: () => boolean, onProgress?: (completed: number, total: number) => void): Promise<boolean>;
    renderFrame(camera: Camera, env: FrameEnvSnapshot): void;
    resize(width: number, height: number, dpr?: number): void;
    setHomeGrass?(payload: HomeGrassPayload | null): void;
    setLocalLighting?(tier: LocalLightingTier): void;
    setLocalLights?(lights: readonly WorldLocalLight[]): void;
}
