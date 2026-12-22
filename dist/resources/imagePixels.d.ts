export interface ImagePixels {
    data: Uint8Array<ArrayBuffer>;
    width: number;
    height: number;
}
export declare class ImagePixelDecoder {
    private workers;
    decode(rgb: Uint8Array, alpha: Uint8Array | undefined, signal: AbortSignal): Promise<ImagePixels>;
    dispose(): void;
}
