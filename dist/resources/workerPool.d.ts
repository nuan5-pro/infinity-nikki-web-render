interface Task<Input, Output> {
    create(): {
        input: Input;
        transfer: Transferable[];
    };
    resolve(value: Output): void;
    reject(reason: unknown): void;
    signal?: AbortSignal;
    abort(): void;
}
export declare function resolveWorkerPoolSize(min?: number, max?: number): number;
export declare class WorkerPool<Input, Output> {
    private slots;
    private waiting;
    private disposed;
    private createWorker;
    private size;
    constructor(createWorker: () => Worker, size?: number);
    run(create: Task<Input, Output>['create'], signal?: AbortSignal): Promise<Output>;
    private createSlot;
    private dispatch;
    dispose(): void;
}
export {};
