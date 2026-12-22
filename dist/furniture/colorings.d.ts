import type { FurnitureModelConfig } from './types.js';
export declare function resolveCustomData(config: Pick<FurnitureModelConfig, 'customData' | 'colorings'>, selections: ReadonlyMap<number, number> | Readonly<Record<string, number>>): Uint32Array;
