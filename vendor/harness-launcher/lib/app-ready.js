/** Launcher readiness, copied from the original profile boot. */
export function createAppReady() {
    let ready = false;
    const listeners = new Set();
    return {
        service: {
            onReady(listener) {
                if (ready) {
                    listener();
                    return () => { };
                }
                listeners.add(listener);
                return () => { listeners.delete(listener); };
            },
        },
        commit() {
            if (ready)
                return;
            ready = true;
            for (const listener of [...listeners])
                listener();
            listeners.clear();
        },
    };
}
