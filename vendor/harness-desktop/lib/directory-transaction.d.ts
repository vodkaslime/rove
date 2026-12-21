export interface DirectoryTransactionPaths {
    profile: string;
    staging: string;
    rollback: string;
    pending: string;
}
export interface DirectoryTransactionHooks {
    beforeActivate(): Promise<void>;
    afterActivate(): Promise<void>;
}
export declare class DirectoryTransaction {
    readonly paths: DirectoryTransactionPaths;
    constructor(paths: DirectoryTransactionPaths);
    recover(): void;
    activate(stagingProfile: string, hooks: DirectoryTransactionHooks): Promise<void>;
}
export declare class TransactionLock {
    readonly paths: {
        root: string;
        lock: string;
    };
    private lockDescriptor;
    constructor(paths: {
        root: string;
        lock: string;
    });
    writeLockOwner(pid: number): void;
    withLock<T>(operation: () => Promise<T>): Promise<T>;
}
