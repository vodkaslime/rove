export interface AppReady {
    /**
     * Run a listener once successful startup is committed. A failed or
     * externally terminated startup never calls it.
     * @param listener - work that may begin only after successful startup.
     * @returns a disposer that cancels a pending listener.
     */
    onReady(listener: () => void): () => void;
}
/** Launcher readiness, copied from the original profile boot. */
export declare function createAppReady(): {
    service: AppReady;
    commit(): void;
};
