import { type Material } from 'three';
export type ShadingQuality = 'original' | 'performance' | 'economy';
export type ShadingFamily = 'standard' | 'foliage' | 'surface' | 'layered';
export declare function applyShadingQuality<T extends Material>(material: T, quality: ShadingQuality, family: ShadingFamily): T;
