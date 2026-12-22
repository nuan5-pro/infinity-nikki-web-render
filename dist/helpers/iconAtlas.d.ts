import { DataArrayTexture } from 'three';
export declare function createIconAtlas(loadIcon: (id: number) => Promise<HTMLImageElement | null>, maxLayers?: number): {
    initTextureArray: (capacity?: number) => DataArrayTexture;
    addIconToArray: (itemId: number) => Promise<boolean>;
    getUnloadedIcons: (itemIds: number[]) => number[];
    preloadIcons: (itemIds: number[], onProgress?: (current: number, total: number, failed: number) => void) => Promise<void>;
    getTextureIndex: (itemId: number) => number;
    getTextureArray: () => DataArrayTexture | null;
    getCurrentCapacity: () => number;
    getStats: () => {
        currentCapacity: number;
        maxCapacity: number;
        usedTextures: number;
        loadedIcons: number;
        iconSize: number;
        memoryMB: string;
    };
    dispose: () => void;
};
