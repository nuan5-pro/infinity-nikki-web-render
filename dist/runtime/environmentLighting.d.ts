import { Color, Vector2, Vector4, type Material, type Vector3, type WebGLRenderer } from 'three';
type RGB = readonly [number, number, number];
export interface EnvironmentReflectionState {
    general: {
        value: Color;
    };
    probeTint: {
        value: Color;
    };
    skyTint: {
        value: Color;
    };
    specularTint: {
        value: Color;
    };
    water: {
        value: Color;
    };
    ground: {
        value: Color;
    };
    diffuseWeight: {
        value: number;
    };
    distanceMidColor: {
        value: Vector4;
    };
    distanceMidParams: {
        value: Vector2;
    };
    distanceFarColor: {
        value: Vector4;
    };
    distanceFarParams: {
        value: Vector2;
    };
}
export declare function getEnvironmentReflection(renderer: WebGLRenderer): EnvironmentReflectionState | null;
export declare function sampleEnvironmentTint(renderer: WebGLRenderer, scene: {
    environmentIntensity?: number;
} | null | undefined, target: Vector3): Vector3;
export declare function setEnvironmentReflection(renderer: WebGLRenderer, general: RGB, water: RGB, sky?: RGB, ground?: RGB): void;
export declare function setEnvironmentDiffuseWeight(renderer: WebGLRenderer, weight: number): void;
export declare function applyEnvironmentLighting<T extends Material>(material: T): T;
export {};
