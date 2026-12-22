import type { IUniform, WebGLRenderer } from 'three';
export interface HomeTodSample {
    minute: number;
    sunDirectionWorld: readonly [number, number, number];
    swapLightFactor: number;
}
export interface MaterialLighting {
    primaryDirection: [number, number, number];
    primaryColor: [number, number, number];
    tod: HomeTodSample;
}
export declare function setOutputUniforms(renderer: WebGLRenderer, uniforms: Record<string, IUniform>): void;
export declare function outputUniforms(renderer: WebGLRenderer): Record<string, IUniform>;
export declare function releaseOutputUniforms(renderer: WebGLRenderer): void;
