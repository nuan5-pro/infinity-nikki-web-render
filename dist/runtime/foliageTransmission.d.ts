import { type Material, type Texture } from 'three';
interface TransmissionBase {
    colorA: [number, number, number];
    colorB: [number, number, number];
    baseColorInfluence: number;
    albedo?: {
        role: 'D1';
        uvScale: number;
    };
}
export interface FoliageMaskStepTransmission extends TransmissionBase {
    model: 'mask-step';
    stepMask: number;
    threshold: number;
    singleSided: number;
    mask?: {
        role: 'O' | 'O1';
        uvScale: number;
    };
}
export interface FoliageFaceMaskTransmission extends TransmissionBase {
    model: 'face-mask';
    mask: {
        role: 'O' | 'O1';
        uvScale: number;
        channel?: 'g' | 'b';
    };
    vertex?: {
        base: [number, number, number];
        min: number;
        max: number;
        power: number;
    };
    cycle?: true;
}
export type FoliageTransmission = FoliageMaskStepTransmission | FoliageFaceMaskTransmission;
export declare function applyFoliageTransmission<T extends Material>(material: T, mask?: Texture, albedo?: Texture): T;
export {};
