import { Group, Matrix4, type Box3, type Camera, type InstancedMesh, type Intersection, type Raycaster } from 'three';
import type { RenderContext } from '../runtime/context.js';
import { FurnitureAssetCache, type FurnitureDisplayOptions } from './assetStore.js';
import { type PaperCustomData } from './customData.js';
import type { FurnitureAssetSelection, FurnitureDB, FurnitureLampSpec, FurnitureModelConfig, FurnitureSplinePoint, MaterialAssetProfile, ModelAssetProfile } from './types.js';
import type { ActiveBatchView, LampStateOverrideMode, ProgramRegistry, WorldLocalLight } from '../pipeline/types.js';
export interface FurnitureInstance {
    id: string;
    assetId: number;
    matrix: Matrix4;
    customData?: PaperCustomData;
    state?: number;
    splinePoints?: readonly FurnitureSplinePoint[];
}
export interface FurnitureTask {
    signal?: AbortSignal;
    onProgress?: (progress: {
        phase: 'loading' | 'preparing' | 'ready';
        completed: number;
        total: number;
    }) => void;
}
export interface FurnitureSharedAssets {
    readonly assetCache: FurnitureAssetCache;
    readonly catalog: FurnitureDB;
    readonly configs: readonly FurnitureModelConfig[];
    readonly url: string;
    readonly programRegistry: ProgramRegistry | null;
}
export interface FurnitureLayerOptions extends FurnitureDisplayOptions {
    decoderPath: string;
    tiers?: FurnitureAssetSelection;
    offscreen?: boolean;
    sharedAssets?: FurnitureSharedAssets;
}
export declare function createFurnitureLayer(context: RenderContext, options: FurnitureLayerOptions): {
    root: Group<import("three").Object3DEventMap>;
    setup(resourceRoot: string, task?: FurnitureTask): Promise<void>;
    load(ids: readonly number[], task?: FurnitureTask): Promise<void>;
    replaceAll(items: readonly FurnitureInstance[], task?: FurnitureTask): Promise<void>;
    upsert(items: readonly FurnitureInstance[], task?: FurnitureTask): Promise<void>;
    updateMatrices(items: readonly {
        id: string;
        matrix: Matrix4;
    }[]): void;
    updateSplinePoints(id: string, splinePoints: readonly FurnitureSplinePoint[], matrix?: Matrix4): boolean;
    updateDyes(items: readonly {
        id: string;
        values: PaperCustomData;
    }[]): void;
    getLampSpec(assetId: number): FurnitureLampSpec | null;
    setInstanceState(id: string, nextState: number | undefined): boolean;
    setLampStateOverride(mode: LampStateOverrideMode): void;
    getLampStateOverride(): LampStateOverrideMode;
    setVfxSuspended(suspended: boolean): void;
    setDraggedIds(ids: Iterable<string> | null): void;
    remove(ids: readonly string[]): void;
    setTiers(selection: FurnitureAssetSelection, task?: FurnitureTask): Promise<void>;
    getSharedAssets(): FurnitureSharedAssets | null;
    getModelBounds(id: number, instanceId?: string): Box3 | null;
    getLocalLights(): readonly WorldLocalLight[];
    flush(): void;
    beginRender(camera: Camera): void;
    endRender(): void;
    getResourceStats(): {
        canClearCache: boolean;
        shaders: number;
        models: number;
        materials: number;
    };
    clearUnused(): void;
    readonly batches: Map<number, InstancedMesh<import("three").BufferGeometry<import("three").NormalBufferAttributes, import("three").BufferGeometryEventMap>, import("three").Material | import("three").Material[], import("three").InstancedMeshEventMap>>;
    getSplineMeshes(): ReadonlyMap<string, InstancedMesh>;
    getCompiledPack(): ProgramRegistry | null;
    prepareForWebGl2(stale?: () => boolean, onProgress?: (completed: number, total: number, phase: "network" | "shaders" | "shadows") => void): Promise<boolean>;
    getActiveBatches(): ReadonlyMap<number, ActiveBatchView>;
    onBatchesChanged(listener: (batches: ReadonlyMap<number, ActiveBatchView>) => void): () => void;
    readonly availableTiers: {
        model: ModelAssetProfile[];
        material: MaterialAssetProfile[];
    };
    getConfig(id: number): FurnitureModelConfig | undefined;
    getBatchInstances(id: number): readonly string[];
    getInstance(id: string): {
        mesh: InstancedMesh<import("three").BufferGeometry<import("three").NormalBufferAttributes, import("three").BufferGeometryEventMap>, import("three").Material | import("three").Material[], import("three").InstancedMeshEventMap>;
        index: number;
    } | undefined;
    pick(raycaster: Raycaster): Array<Intersection & {
        id: string;
        instanceMesh?: InstancedMesh;
    }>;
    dispose(): void;
};
export declare function createAssemblyLayer(context: RenderContext, options: FurnitureLayerOptions, adaptCatalog?: (data: unknown) => FurnitureDB): {
    root: Group<import("three").Object3DEventMap>;
    setup(resourceRoot: string, task?: FurnitureTask): Promise<void>;
    load(ids: readonly number[], task?: FurnitureTask): Promise<void>;
    replaceAll(items: readonly FurnitureInstance[], task?: FurnitureTask): Promise<void>;
    upsert(items: readonly FurnitureInstance[], task?: FurnitureTask): Promise<void>;
    updateMatrices(items: readonly {
        id: string;
        matrix: Matrix4;
    }[]): void;
    updateSplinePoints(id: string, splinePoints: readonly FurnitureSplinePoint[], matrix?: Matrix4): boolean;
    updateDyes(items: readonly {
        id: string;
        values: PaperCustomData;
    }[]): void;
    getLampSpec(assetId: number): FurnitureLampSpec | null;
    setInstanceState(id: string, nextState: number | undefined): boolean;
    setLampStateOverride(mode: LampStateOverrideMode): void;
    getLampStateOverride(): LampStateOverrideMode;
    setVfxSuspended(suspended: boolean): void;
    setDraggedIds(ids: Iterable<string> | null): void;
    remove(ids: readonly string[]): void;
    setTiers(selection: FurnitureAssetSelection, task?: FurnitureTask): Promise<void>;
    getSharedAssets(): FurnitureSharedAssets | null;
    getModelBounds(id: number, instanceId?: string): Box3 | null;
    getLocalLights(): readonly WorldLocalLight[];
    flush(): void;
    beginRender(camera: Camera): void;
    endRender(): void;
    getResourceStats(): {
        canClearCache: boolean;
        shaders: number;
        models: number;
        materials: number;
    };
    clearUnused(): void;
    readonly batches: Map<number, InstancedMesh<import("three").BufferGeometry<import("three").NormalBufferAttributes, import("three").BufferGeometryEventMap>, import("three").Material | import("three").Material[], import("three").InstancedMeshEventMap>>;
    getSplineMeshes(): ReadonlyMap<string, InstancedMesh>;
    getCompiledPack(): ProgramRegistry | null;
    prepareForWebGl2(stale?: () => boolean, onProgress?: (completed: number, total: number, phase: "network" | "shaders" | "shadows") => void): Promise<boolean>;
    getActiveBatches(): ReadonlyMap<number, ActiveBatchView>;
    onBatchesChanged(listener: (batches: ReadonlyMap<number, ActiveBatchView>) => void): () => void;
    readonly availableTiers: {
        model: ModelAssetProfile[];
        material: MaterialAssetProfile[];
    };
    getConfig(id: number): FurnitureModelConfig | undefined;
    getBatchInstances(id: number): readonly string[];
    getInstance(id: string): {
        mesh: InstancedMesh<import("three").BufferGeometry<import("three").NormalBufferAttributes, import("three").BufferGeometryEventMap>, import("three").Material | import("three").Material[], import("three").InstancedMeshEventMap>;
        index: number;
    } | undefined;
    pick(raycaster: Raycaster): Array<Intersection & {
        id: string;
        instanceMesh?: InstancedMesh;
    }>;
    dispose(): void;
};
export type FurnitureLayer = ReturnType<typeof createFurnitureLayer>;
