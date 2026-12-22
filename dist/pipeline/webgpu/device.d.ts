import { type WebGpuQualityTier } from './types.js';
export interface WebGpuProbeOptions {
    powerPreference?: GPUPowerPreference;
}
export declare function probeWebGpuSupport(options?: WebGpuProbeOptions): Promise<boolean>;
export interface RenderTargetSet {
    width: number;
    height: number;
    aoWidth: number;
    aoHeight: number;
    quality: WebGpuQualityTier;
    generation: number;
    rt0: GPUTexture;
    rt0View: GPUTextureView;
    rt1: GPUTexture;
    rt1View: GPUTextureView;
    rt2: GPUTexture;
    rt2View: GPUTextureView;
    rt3: GPUTexture;
    rt3View: GPUTextureView;
    depth: GPUTexture;
    depthView: GPUTextureView;
    depthCopy: GPUTexture;
    depthCopyView: GPUTextureView;
    hdrColor: GPUTexture;
    hdrColorView: GPUTextureView;
    hdrSceneCopy: GPUTexture;
    hdrSceneCopyView: GPUTextureView;
    ldrColor: GPUTexture;
    ldrColorView: GPUTextureView;
    aoRaw: GPUTexture | null;
    aoRawView: GPUTextureView | null;
    aoFiltered: GPUTexture | null;
    aoFilteredView: GPUTextureView | null;
}
export interface WebGpuDeviceOptions {
    canvas: HTMLCanvasElement | OffscreenCanvas;
    powerPreference?: GPUPowerPreference;
    pixelRatio?: number;
    quality?: WebGpuQualityTier;
    device?: GPUDevice;
    context?: GPUCanvasContext;
    canvasFormat?: GPUTextureFormat;
    onDeviceLost?: (info: GPUDeviceLostInfo) => void;
}
export interface WebGpuDeviceHandle {
    readonly adapter: GPUAdapter | null;
    readonly device: GPUDevice;
    readonly context: GPUCanvasContext;
    readonly format: GPUTextureFormat;
    readonly ownsDevice: boolean;
    readonly supportsBcCompression: boolean;
    readonly supportsTimestampQuery: boolean;
    readonly maxSampledTexturesPerStage: number;
    readonly lost: boolean;
    readonly width: number;
    readonly height: number;
    readonly pixelRatio: number;
    readonly targets: RenderTargetSet;
    resolveSurfaceSize(cssWidth: number, cssHeight: number, pixelRatio?: number): {
        width: number;
        height: number;
        pixelRatio: number;
    };
    configureSurface(cssWidth: number, cssHeight: number, pixelRatio?: number, quality?: WebGpuQualityTier): RenderTargetSet;
    ensureTargets(width: number, height: number, quality: WebGpuQualityTier): RenderTargetSet;
    getCurrentSwapchainView(): {
        texture: GPUTexture;
        view: GPUTextureView;
    };
    dispose(options?: {
        skipCanvasUnconfigure?: boolean;
    }): void;
}
export declare function destroyTargets(targets: RenderTargetSet | null): void;
export declare function allocateTargets(device: GPUDevice, width: number, height: number, quality: WebGpuQualityTier, generation: number, options?: {
    aoEnabled?: boolean;
}): RenderTargetSet;
export declare function createWebGpuDevice(options: WebGpuDeviceOptions): Promise<WebGpuDeviceHandle>;
