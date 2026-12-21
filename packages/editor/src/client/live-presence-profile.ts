import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'

let store: ReturnType<typeof createSnapshotStore<string>> | undefined
export function liveNameStore() {
  return store ??= createSnapshotStore('', { persist: { name: 'rove.editor.live-name.v1' } })
}
export function liveDisplayName() {
  const value = liveNameStore().getSnapshot()
  return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 80) : ''
}
