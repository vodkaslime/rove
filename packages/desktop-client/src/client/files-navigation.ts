import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** A request to reveal a workspace file in Rove's first-class Files module. */
export interface RoveFilesNavigationRequest {
  /** Session ids are serialized across module boundaries. */
  sessionId: string
  workspaceRoot: string
  path: string
  line?: number
  sequence: number
}

export interface RoveFilesNavigation {
  readonly store: SnapshotStore<RoveFilesNavigationRequest | undefined>
  open(request: Omit<RoveFilesNavigationRequest, 'sequence'>): void
}

export function createFilesNavigation(): RoveFilesNavigation {
  const store = createSnapshotStore<RoveFilesNavigationRequest | undefined>(undefined)
  let sequence = 0
  return {
    store,
    open(request) {
      store.set({ ...request, sequence: ++sequence })
    },
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context { roveFiles: RoveFilesNavigation }
}
