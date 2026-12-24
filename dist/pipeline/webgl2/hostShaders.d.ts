import { GLSL3 } from 'three';
import { type BlendMode } from '../types.js';
export interface WebGl2ShaderPair {
    readonly vertexShader: string;
    readonly fragmentShader: string;
    readonly glslVersion: typeof GLSL3;
    readonly programKey: string;
}
export interface SurfaceShaderBuildInput {
    readonly cacheKey: string;
    readonly packId?: string;
    readonly surfaceCode: string;
    readonly blendMode: BlendMode;
    readonly hasInlineClip: boolean;
    readonly shadingMode?: number;
    readonly vertexCode?: string | null;
    readonly featureFlags?: number;
}
export type DepthShaderMode = 'opaque' | 'clip-kernel' | 'surface-alpha';
export interface DepthShaderBuildInput {
    readonly cacheKey: string;
    readonly packId?: string;
    readonly mode: DepthShaderMode;
    readonly kernelCode?: string;
    readonly vertexCode?: string | null;
    readonly featureFlags?: number;
}
export declare const GLSL_INSTANCE_MATRIX: string;
export declare function buildWebGl2SurfaceShaders(input: SurfaceShaderBuildInput): WebGl2ShaderPair;
export declare function buildWebGl2DepthShaders(input: DepthShaderBuildInput): WebGl2ShaderPair;
export declare function composeGlsl300Source(source: string, defines?: Record<string, unknown>): string;
export declare function clearWebGl2ShaderCache(): void;
