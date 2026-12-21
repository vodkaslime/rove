import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { SessionHeader } from '@deepseek-ai/dsh-session'
import type { SessionPersistence, SessionPersistenceSnapshot } from '@deepseek-ai/dsh-session-persistence'

/** One conversation whose canonical history is included in a deletion review. */
export interface ConversationDeletionEntry {
  id: string
  workspace?: string
  parentId?: string
  kind: 'conversation' | 'subagent'
  eventCount: number
}

/** Exact reviewed history and dependent children; independent branches remain separate. */
export interface ConversationDeletionReview {
  sessionId: string
  revision: string
  entries: ConversationDeletionEntry[]
  retainedBranches: string[]
}

function family(snapshots: readonly SessionPersistenceSnapshot[], id: string) {
  const root = snapshots.find(row => row.header.id === id)
  if (!root) throw new Error(`Saved conversation not found: ${id}`)
  if (root.header.origin === 'subagent') throw new Error('Delete this child together with its parent conversation')
  const children = new Map<string, SessionPersistenceSnapshot[]>()
  for (const row of snapshots) {
    if (row.header.parentSession === undefined) continue
    const siblings = children.get(row.header.parentSession) ?? []
    siblings.push(row)
    children.set(row.header.parentSession, siblings)
  }
  const selected = new Map<string, SessionPersistenceSnapshot>([[id, root]])
  const branches = new Set<string>()
  for (const parent of selected.keys()) {
    for (const row of children.get(parent) ?? []) {
      if (row.header.origin === 'subagent') selected.set(row.header.id, row)
      else if (!selected.has(row.header.id)) branches.add(row.header.id)
    }
  }
  const order = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0
  return { selected: [...selected.values()].sort((a, b) => order(a.header.id, b.header.id)), branches: [...branches].sort(order) }
}

/** Preserve deletions when importing an old home, including later children of deleted parents. */
export function excludedConversationIds(snapshots: readonly SessionPersistenceSnapshot[], deleted: ReadonlySet<string>): Set<string> {
  const excluded = new Set(deleted)
  let changed = true
  while (changed) {
    changed = false
    for (const { header } of snapshots) {
      if (header.origin === 'subagent' && header.parentSession !== undefined && excluded.has(header.parentSession) && !excluded.has(header.id)) {
        excluded.add(header.id)
        changed = true
      }
    }
  }
  return excluded
}

/**
 * Review stored history through the original persistence reader without resuming an Agent.
 * The digest covers full logical logs, headers, fork cuts and dependent-child membership.
 * It can be compared across restarts; persistence revision tokens are used only within
 * this call to reject a moving snapshot. A review grants no write ownership: deletion
 * must drain live owners, obtain the original write leases, and repeat this review.
 * Independent branches and already copied references retain their own history.
 */
export async function reviewConversationDeletion(persistence: SessionPersistence, id: string, signal?: AbortSignal): Promise<ConversationDeletionReview> {
  if (typeof id !== 'string' || !id) throw new Error('A conversation identifier is required')
  signal?.throwIfAborted()
  const original = family(await persistence.list({ signal }), id)
  const hash = createHash('sha256')
  const add = (value: unknown) => { hash.update(JSON.stringify(value)); hash.update('\n') }
  add({ version: 1, sessionId: id, retainedBranches: original.branches })
  const entries: ConversationDeletionEntry[] = []
  for (const { header } of original.selected) {
    signal?.throwIfAborted()
    const reader = await persistence.open(header.id, 'read', { signal })
    try {
      if (!isDeepStrictEqual(header, reader.header)) throw new Error('Conversation history changed during review; refresh the review')
      add({ header: orderedHeader(reader.header), inheritedEventCount: reader.inheritedEventCount })
      let count = 0
      for (;;) {
        const { events } = await reader.read(count, 256, { signal })
        if (!events.length) break
        for (const event of events) add(event)
        count += events.length
      }
      entries.push({ id: header.id, workspace: header.cwd, parentId: header.parentSession,
        kind: header.origin === 'subagent' ? 'subagent' : 'conversation', eventCount: count })
    } finally { await reader.close() }
  }
  signal?.throwIfAborted()
  const current = family(await persistence.list({ signal }), id)
  signal?.throwIfAborted()
  if (!isDeepStrictEqual(current, original)) throw new Error('Conversation history changed during review; refresh the review')
  return { sessionId: id, revision: hash.digest('hex'), entries, retainedBranches: original.branches }
}

/** Header key order must not depend on whether this provider created or reopened the log. */
function orderedHeader(header: SessionHeader) {
  return Object.fromEntries(Object.entries(header).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0))
}

/** Refuse a stale deletion review before the caller changes any durable data. */
export function assertConversationDeletionReview(expected: Pick<ConversationDeletionReview, 'sessionId' | 'revision'>, current: ConversationDeletionReview): void {
  if (expected.sessionId !== current.sessionId || expected.revision !== current.revision) {
    throw new Error('Conversation history changed after review; review the conversation again before deleting it')
  }
}

