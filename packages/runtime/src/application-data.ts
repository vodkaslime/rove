import { isDeepStrictEqual } from 'node:util'
import type { SessionPersistence, SessionHandle, SessionPersistenceSnapshot } from '@deepseek-ai/dsh-session-persistence'
import { excludedConversationIds } from './conversation-deletion.js'
export { openApplicationData, importWorkspaceStorage, rebuildApplicationDataTitles, removeConversationStorage } from './application-data-storage.js'
export { reviewConversationDeletion, assertConversationDeletionReview, excludedConversationIds } from './conversation-deletion.js'
export type { ConversationDeletionReview } from './conversation-deletion.js'

export interface SessionImportResult {
  created: number
  extended: number
  unchanged: number
  excluded?: number
}

/**
 * Merge canonical history into a private staging provider before application data activation.
 * The original providers own format upgrades, validation, write leases and durable publication.
 * Source handles take write ownership to refuse active writers; no source events are appended.
 * A failed import leaves the staging provider unpublished for its caller to discard or inspect.
 * @param source - Original provider over one previous history directory.
 * @param staging - Original provider over the caller's unpublished candidate history.
 * @param observed - Receives the source revision while its writer lease is still held, for the caller's pre-activation recheck.
 * @param deleted - Previously deleted IDs; their dependent children are also excluded. Excluded snapshots are observed without opening their logs.
 * @returns Counts of new, extended and already retained Sessions.
 */
export async function importSessionHistory(source: SessionPersistence, staging: SessionPersistence, observed?: (snapshot: SessionPersistenceSnapshot) => void, deleted: ReadonlySet<string> = new Set()): Promise<SessionImportResult> {
  const result = { created: 0, extended: 0, unchanged: 0 }
  const snapshots = await source.list()
  const excluded = excludedConversationIds(snapshots, deleted)
  let excludedCount = 0
  for (const snapshot of snapshots) {
    if (excluded.has(snapshot.header.id)) { excludedCount++; observed?.(snapshot); continue }
    const input = await source.open(snapshot.header.id, 'write')
    let output: SessionHandle | undefined
    try {
      const incoming = await input.read()
      const exists = await staging.stat(input.id)
      output = exists
        ? await staging.open(input.id, 'write')
        : await staging.create(input.header, { inheritedEventCount: input.inheritedEventCount })
      if (!isDeepStrictEqual(output.header, input.header) || output.inheritedEventCount !== input.inheritedEventCount) {
        throw new Error(`Cannot merge conversation ${input.id}: stored headers or fork ancestry differ`)
      }
      const retained = await output.read()
      const common = Math.min(incoming.events.length, retained.events.length)
      for (let index = 0; index < common; index++) {
        if (!isDeepStrictEqual(incoming.events[index], retained.events[index])) {
          throw new Error(`Cannot merge conversation ${input.id}: history diverges at event ${index}`)
        }
      }
      if (incoming.events.length > retained.events.length) await output.append(incoming.events.slice(retained.events.length))
      await output.flush()
      if (observed) {
        const current = await source.stat(input.id)
        if (!current) throw new Error(`Conversation ${input.id} disappeared during import`)
        observed(current)
      }
      if (!exists) result.created++
      else if (incoming.events.length > retained.events.length) result.extended++
      else result.unchanged++
    } finally {
      try { await output?.close() } finally { await input.close() }
    }
  }
  return excludedCount ? { ...result, excluded: excludedCount } : result
}
