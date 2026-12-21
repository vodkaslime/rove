import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'

export interface AgentPanelPreferences {
  collapsed: boolean
  width: number
}

/** Presentation preferences use the original browser store and survive frame replacement. */
export function createAgentPanelStore() {
  const initial: AgentPanelPreferences = { collapsed: false, width: 360 }
  const store = createSnapshotStore(initial, { persist: { name: 'rove.agent-panel' } })
  const saved: unknown = store.getSnapshot()
  // Browser persistence is a file boundary; a damaged preference must not prevent startup.
  if (!saved || typeof saved !== 'object' || !('collapsed' in saved) || typeof saved.collapsed !== 'boolean'
    || !('width' in saved) || typeof saved.width !== 'number' || !Number.isFinite(saved.width) || saved.width < 320) {
    store.set(initial)
  }
  return store
}
