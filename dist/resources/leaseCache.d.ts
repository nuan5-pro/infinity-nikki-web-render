export interface AssetLease<T> {
    ready: Promise<T>;
    release(): void;
}
export declare class AssetLeaseCache<T> {
    private entries;
    private disposeValue;
    private retainIdle;
    constructor(disposeValue: (value: T) => void, retainIdle?: boolean);
    acquire(key: string, load: (signal: AbortSignal) => Promise<T>): AssetLease<T>;
    private retire;
    tryAcquire(key: string): AssetLease<T> | null;
    seed(key: string, value: T): AssetLease<T>;
    peek(key: string): T | undefined;
    values(): IterableIterator<T>;
    get hasUnused(): boolean;
    clear(): void;
    clearUnused(): void;
}
