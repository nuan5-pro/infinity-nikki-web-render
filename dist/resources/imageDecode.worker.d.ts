export type ImageDecodeWork = {
    kind: 'decodeArraySlices';
    slices: Array<{
        bytes: Uint8Array;
        mimeType: string;
    }>;
} | {
    kind: 'decodeUnshuffled2D';
    bytes: Uint8Array;
    mimeType: string;
    tileSeed: number;
} | {
    kind: 'projectEquirectHalfFloat';
    src: Float32Array;
    width: number;
    height: number;
} | {
    kind: 'projectEquirectUint8';
    bytes?: Uint8Array;
    mimeType?: string;
    src?: Uint8Array;
    width?: number;
    height?: number;
};
export type ImageDecodeResult = {
    kind: 'arrayPixels';
    data: Uint8Array;
    width: number;
    height: number;
    depth: number;
} | {
    kind: 'pixels2D';
    data: Uint8Array;
    width: number;
    height: number;
} | {
    kind: 'cubeHalfFloat';
    size: number;
    faces: Uint16Array[];
} | {
    kind: 'cubeUint8';
    size: number;
    faces: Uint8Array[];
};
