import { type Camera, type IUniform, type Mesh, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { type MaterialLighting } from './lighting.js';
import type { BackendKind, FrameEnvSnapshot, WebGpuPipeline } from '../pipeline/types.js';
import { type WebGpuBackendController } from '../pipeline/webgpu/controller.js';
export interface RenderContextOptions {
    renderer: WebGLRenderer;
    scene: Scene;
    getCamera(): Camera | undefined;
    invalidate(): void;
    onContextRestored?(): void | Promise<void>;
    lighting(): MaterialLighting;
    clock?: () => number;
    materialAnimation?: boolean;
    outputUniforms?: Record<string, IUniform>;
    isEnvironmentReady?: () => boolean;
    renderBackend?: 'auto' | BackendKind;
    webgpuPipeline?: WebGpuPipeline;
}
export declare function createRenderContext(options: RenderContextOptions): {
    renderer: WebGLRenderer;
    scene: Scene;
    webgpu: WebGpuBackendController;
    createWebGpuController(): WebGpuBackendController;
    readonly disposed: boolean;
    readonly renderBackend: BackendKind;
    prefersWebGpu: () => boolean;
    getLighting(): MaterialLighting;
    getMaterialTime(): number;
    getEnvSnapshot(): FrameEnvSnapshot;
    getWebGpuPipeline(): WebGpuPipeline | null;
    setWebGpuPipeline(pipeline: WebGpuPipeline | null): void;
    setSessionSalt(salt: number): void;
    prepare(object: Mesh, stale?: () => boolean): Promise<boolean>;
    prepareObject(root: Object3D, stale?: () => boolean, prepareOptions?: {
        includeHidden?: boolean;
        shadows?: boolean;
        onProgress?: (completed: number, total: number) => void;
    }): Promise<boolean>;
    prepareWebGl2Scene: (stale?: () => boolean, onProgress?: (completed: number, total: number, phase: "shaders" | "shadows") => void) => Promise<boolean>;
    prepareScene(stale: () => boolean, onProgress?: (completed: number, total: number, phase: "shaders" | "shadows") => void): Promise<boolean>;
    invalidate: () => void;
    getCamera: () => Camera | undefined;
    setMaterialAnimation(enabled: boolean): void;
    invalidateShadows(invalidateOptions?: {
        coalesce?: boolean;
    }): void;
    onBeforeRender(callback: () => void): () => void;
    onDispose(callback: () => void): () => void;
    beforeRender(): void;
    dispose(): void;
};
export type RenderContext = ReturnType<typeof createRenderContext>;
