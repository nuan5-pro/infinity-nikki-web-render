import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import { type SerializedBVH } from 'three-mesh-bvh';
export interface PrepackedWebGpuGeometry {
    coreFloats: Float32Array;
    auxFloats: Float32Array | null;
    hasAux: boolean;
    indexData: Uint16Array | Uint32Array | null;
    indexFormat: 'uint16' | 'uint32' | null;
    vertexCount: number;
    indexCount: number;
    hasTangent: boolean;
    hasVertexColor: boolean;
}
interface AttributeData {
    array: BufferAttribute['array'];
    itemSize: number;
    normalized: boolean;
    gpuType: BufferAttribute['gpuType'];
    float16: boolean;
}
export interface GeometryBuffers {
    attributes: Record<string, AttributeData>;
    index?: AttributeData;
    groups: BufferGeometry['groups'];
    drawRange: BufferGeometry['drawRange'];
    box?: number[];
    sphere?: number[];
    tree?: SerializedBVH & {
        indirectBuffer?: Uint16Array | Uint32Array | null;
    };
}
export interface GeometryWork {
    kind?: 'simple';
    geometries: GeometryBuffers[];
    matrices: (number[] | null)[];
    boundsTree: boolean;
}
export interface FusedGeometryWork {
    kind: 'fused';
    geometries: GeometryBuffers[];
    matrices: number[][];
    buckets: number[][];
    rootMatrix: number[];
    componentMatrices: Array<{
        index: number;
        matrix: number[];
    }>;
    boundsTree: boolean;
    packWebGpu: boolean;
}
export interface FusedGeometryOutput {
    geometry: GeometryBuffers;
    compMats: Float32Array;
    prepackedWebGpu?: PrepackedWebGpuGeometry;
}
export declare const GLTF_FROM_NATIVE_CM: Matrix4;
export declare function computeComponentMatrix(rootMatrix: Matrix4, sourceMatrix: Matrix4): {
    forward: Matrix4;
    inverse: Matrix4;
};
export declare function buildComponentMatrices(rootMatrix: Matrix4, sourceMatrices: ReadonlyMap<number, Matrix4>, geometry?: BufferGeometry): Float32Array;
export declare function normalizeGeometryAttributes(geometries: BufferGeometry[]): void;
export declare function reverseGeometryWinding(geometry: BufferGeometry): void;
export declare function reflectGeometry(geometry: BufferGeometry): void;
export declare function packWebGpuVertexBuffers(geometry: BufferGeometry): PrepackedWebGpuGeometry;
export declare function packGeometryBuffers(geometry: BufferGeometry): GeometryBuffers;
export declare function restoreGeometryBuffers(geometry: BufferGeometry, data: GeometryBuffers): void;
export declare function geometryTransfers(geometries: GeometryBuffers[]): ArrayBuffer[];
export declare function fusedGeometryTransfers(output: FusedGeometryOutput): ArrayBuffer[];
export declare function processGeometryBuffers(work: GeometryWork): GeometryBuffers[];
export declare function processFusedGeometryWork(work: FusedGeometryWork): FusedGeometryOutput;
export {};
