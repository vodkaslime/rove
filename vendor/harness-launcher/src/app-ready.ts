export interface AppReady {
  /**
   * Run a listener once successful startup is committed. A failed or
   * externally terminated startup never calls it.
   * @param listener - work that may begin only after successful startup.
   * @returns a disposer that cancels a pending listener.
   */
  onReady(listener: () => void): () => void
}

/** Launcher readiness, copied from the original profile boot. */
export function createAppReady(): { service: AppReady; commit(): void } {
  let ready = false
  const listeners = new Set<() => void>()
  return {
    service: {
      onReady(listener) {
        if (ready) {
          listener()
          return () => {}
        }
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    },
    commit() {
      if (ready) return
      ready = true
      for (const listener of [...listeners]) listener()
      listeners.clear()
    },
  }
}
