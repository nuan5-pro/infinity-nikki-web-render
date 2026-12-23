import { type Camera, type IUniform, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { type MaterialLighting } from '../../runtime/lighting.js';
import { type AntiAliasingMode, type FrameEnvSnapshot, type LocalLightingTier, type ShadowDistanceTier, type WebGpuPipeline, type WorldLocalLight } from '../types.js';
import type { HomeGrassPayload, WebGpuHdrPostHook, WebGpuOffscreenRenderRequest, WebGpuOffscreenRenderResult, WebGpuQualityTier, WebGpuRendererStats } from './types.js';
export interface WebGpuBackendController extends WebGpuPipeline {
    readonly active: boolean;
    mountCanvas(canvas: HTMLCanvasElement): Promise<boolean>;
    unmountCanvas(): void;
    setViewportSize(width: number, height: number, dpr: number): void;
    syncSceneObjects(roots: readonly Object3D[]): void;
    setFurnitureRoot(root: Object3D | null): void;
    setQuality(quality: WebGpuQualityTier): void;
    setAntiAliasing(mode: AntiAliasingMode): void;
    setShadowDistance(tier: ShadowDistanceTier): void;
    setLocalLighting(tier: LocalLightingTier): void;
    setLocalLights(lights: readonly WorldLocalLight[]): void;
    setAoEnabled(enabled: boolean): void;
    setHomeGrass(payload: HomeGrassPayload | null): void;
    setHdrPostHook(hook: WebGpuHdrPostHook | null): void;
    setSessionSalt(salt: number): void;
    setInteractiveDrag(active: boolean): void;
    prepareObject(root: Object3D, stale?: () => boolean, onProgress?: (completed: number, total: number) => void): Promise<boolean>;
    renderFrame(camera: Camera, env?: FrameEnvSnapshot): void;
    invalidateShadow(options?: {
        coalesce?: boolean;
    }): void;
    getStats(): WebGpuRendererStats | null;
    setGpuFrameListener(listener: ((milliseconds: number | null, sampledAt: number) => void) | null): void;
    captureCanvas(): Promise<HTMLCanvasElement | null>;
    renderOffscreenFrame(request: WebGpuOffscreenRenderRequest): Promise<WebGpuOffscreenRenderResult | null>;
    releaseOffscreenResources(): void;
}
export interface WebGpuControllerOptions {
    readonly renderer: WebGLRenderer;
    readonly scene: Scene;
    readonly getLighting: () => MaterialLighting;
    readonly getMaterialTime: () => number;
    readonly getOutputUniforms?: () => Record<string, IUniform>;
    readonly onInvalidate: () => void;
    readonly onPipelineAttached?: (pipeline: WebGpuPipeline | null) => void;
    readonly onMountFailed?: () => void;
    readonly initialQuality?: WebGpuQualityTier;
}
export declare function createWebGpuController(options: WebGpuControllerOptions): WebGpuBackendController;
