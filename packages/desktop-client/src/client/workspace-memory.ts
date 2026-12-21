import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SavedLayout } from '../../../../apps/desktop/electron/workspace-model.js'

export interface WorkspaceMemory { value: SavedLayout; revision: number | null; saved: string | null }
/** Pane memory belongs to the desktop, independently of any module provider. */
export function createWorkspaceMemory() {
  const projects = new Map<string, ReturnType<typeof createSnapshotStore<WorkspaceMemory | undefined>>>()
  return {
    forWorkspace(directory: string) {
      let store = projects.get(directory)
      if (!store) projects.set(directory, store = createSnapshotStore<WorkspaceMemory | undefined>(undefined))
      return store
    },
  }
}
