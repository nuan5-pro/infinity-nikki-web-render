import { BufferGeometry, type Matrix4 } from 'three';
export declare class GeometryProcessor {
    private workers;
    prepare(geometries: BufferGeometry[], matrices: (Matrix4 | null)[], boundsTree: boolean, signal: AbortSignal): Promise<void>;
    prepareFused(geometries: BufferGeometry[], matrices: Matrix4[], buckets: number[][], rootMatrix: Matrix4, componentSourceMatrices: ReadonlyMap<number, Matrix4>, options: {
        boundsTree: boolean;
        packWebGpu: boolean;
    }, signal: AbortSignal): Promise<BufferGeometry>;
    dispose(): void;
}
export interface GeometryProcessing {
    processor: GeometryProcessor;
    signal: AbortSignal;
    packWebGpu?: boolean;
}
export declare function prepareGeometryBuffers(geometries: BufferGeometry[], matrices: Matrix4[], processing?: GeometryProcessing, boundsTree?: boolean): Promise<void>;
export declare function prepareFusedGeometry(geometries: BufferGeometry[], matrices: Matrix4[], buckets: number[][], rootMatrix: Matrix4, componentSourceMatrices: ReadonlyMap<number, Matrix4>, processing?: GeometryProcessing): Promise<BufferGeometry>;
