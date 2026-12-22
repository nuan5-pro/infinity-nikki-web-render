import { Scene, InstancedMesh, type WebGLRenderer, type Camera } from 'three';
export declare function createSelectionOutline(): {
    initMaskMesh: (meshKey: string, originalMesh: InstancedMesh, requiredCount?: number) => InstancedMesh;
    reconcileMaskMeshes: (meshMap: Map<string, InstancedMesh>, fallbackMesh: InstancedMesh | null) => void;
    updateMasks: (selectedIds: Set<string>, hoveredIds: Set<string> | null, meshMap: Map<string, InstancedMesh>, internalIdToMeshInfo: Map<string, {
        meshKey: string;
        localIndex: number;
    }>, fallbackMesh: InstancedMesh | null) => void;
    updateHover: (hoveredIds: Set<string> | null, meshMap: Map<string, InstancedMesh>, internalIdToMeshInfo: Map<string, {
        meshKey: string;
        localIndex: number;
    }>, fallbackMesh: InstancedMesh | null) => void;
    updateMatrices: (meshMap: Map<string, InstancedMesh>, fallbackMesh: InstancedMesh | null) => void;
    renderMaskPass: (renderer: WebGLRenderer, camera: Camera, canvasWidth: number, canvasHeight: number) => boolean;
    renderOverlay: (renderer: WebGLRenderer) => void;
    prewarm: (renderer: WebGLRenderer, camera?: Camera) => void;
    syncSceneTransform: (scaleY: number) => void;
    disposeMaskMesh: (meshKey: string) => void;
    dispose: () => void;
    maskScene: Scene;
    selMaskScene: Scene;
    hovMaskScene: Scene;
    overlayScene: Scene;
};
export type SelectionOutline = ReturnType<typeof createSelectionOutline>;
