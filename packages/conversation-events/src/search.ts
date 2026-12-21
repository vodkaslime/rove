import { setImmediate } from 'node:timers/promises'
import { SessionId, type SessionEvent } from '@deepseek-ai/dsh-session'
import type SessionQuery from '@deepseek-ai/dsh-session-query'

import type { ConversationEventCursor, ConversationEventSearchRequest, ConversationEventSearchPage, ConversationEventHit } from './types.js'
export type { ConversationEventCursor, ConversationEventSearchRequest, ConversationEventSearchPage, ConversationEventHit } from './types.js'

function queryPattern(value: string) {
  const query = value.trim()
  if (!query || query.length > 500 || query.includes('\0')) throw new Error('Enter between 1 and 500 characters without NUL for event search.')
  return { query, pattern: new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu') }
}

/** Keep the matching text readable without copying an entire large tool output. */
function excerpt(value: string, index: number, length: number) {
  let start = Math.max(0, index - 80)
  if (start > 0 && /[\uDC00-\uDFFF]/.test(value[start]!)) start--
  const end = Math.min(value.length, Math.max(index + length, start + 238))
  const text = [...value.slice(start, end).toWellFormed()].slice(0, 238).join('')
  return `${start ? '…' : ''}${text}${start + text.length < value.length ? '…' : ''}`
}

/** Visit JSON keys and decoded scalar values, so paths and quotes match their displayed text. */
async function matchEvent(event: SessionEvent, pattern: RegExp, signal: AbortSignal) {
  const pending: { value: unknown; field: string; key?: string }[] = [{ value: event, field: '$' }]
  let visited = 0
  while (pending.length) {
    signal.throwIfAborted()
    if (++visited % 256 === 0) await setImmediate(undefined, { signal })
    const { value, field, key } = pending.pop()!
    if (key !== undefined) {
      const match = pattern.exec(key)
      if (match) return { field, snippet: excerpt(key, match.index, match[0].length) }
    }
    if (value !== null && typeof value === 'object') {
      const entries = Object.entries(value)
      for (let index = entries.length - 1; index >= 0; index--) {
        const [key, child] = entries[index]!
        pending.push({ value: child, field: `${field}[${JSON.stringify(key)}]`, key })
      }
    } else {
      const text = String(value), match = pattern.exec(text)
      if (match) return { field, snippet: excerpt(text, match.index, match[0].length) }
    }
  }
  return undefined
}

/**
 * Search original live/prepared logs without selecting or activating an Agent.
 * Pages visit newest-created Sessions first and each raw log backwards. A
 * continuation retains that Session's observed prefix; Refresh includes later
 * appends and newly created Sessions. No secondary index or saved cursor exists.
 */
export async function searchConversationEvents(provider: SessionQuery, request: ConversationEventSearchRequest, signal: AbortSignal): Promise<ConversationEventSearchPage> {
  const { query, pattern } = queryPattern(request.query)
  const limit = request.limit
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Event search page size must be between 1 and 100.')
  if (request.workspace !== undefined && (typeof request.workspace !== 'string' || !request.workspace || request.workspace.length > 4096)
    || request.sessionId !== undefined && (typeof request.sessionId !== 'string' || !request.sessionId || request.sessionId.length > 300)
    || request.messagesOnly !== undefined && typeof request.messagesOnly !== 'boolean') throw new Error('Invalid conversation search scope.')
  const scope = JSON.stringify([request.workspace ?? null, request.sessionId ?? null, request.messagesOnly ?? false])
  const cursor = request.cursor && { ...request.cursor }
  if (cursor && (cursor.query !== query || (cursor.scope ?? '[null,null,false]') !== scope || !Number.isSafeInteger(cursor.seq) || cursor.seq < 0
    || !Number.isSafeInteger(cursor.throughSeq) || cursor.throughSeq < cursor.seq)) throw new Error('Refresh event search before continuing this query.')
  signal.throwIfAborted()
  // Match the original Session search's visible-corpus policy. Stable creation
  // order keeps a live conversation's new messages from moving page positions.
  const records = (await provider.listSessions(signal)).filter(row => row.header.cwd !== undefined && (!request.workspace || row.header.cwd === request.workspace) && (!request.sessionId || row.header.id === request.sessionId))
    .sort((a, b) => b.header.createdAt - a.header.createdAt || (a.header.id < b.header.id ? -1 : a.header.id > b.header.id ? 1 : 0))
  signal.throwIfAborted()
  const start = cursor ? records.findIndex(row => row.header.id === cursor.sessionId) : 0
  if (start < 0) throw new Error('The preceding search conversation is unavailable. Refresh event search.')
  const items: ConversationEventHit[] = []
  let scanned = 0
  for (let index = start; index < records.length; index++) {
    signal.throwIfAborted()
    const record = records[index]!
    using source = await provider.observeSession(record.header.id, { signal, projectionMode: 'none' })
    signal.throwIfAborted()
    if (source.header.cwd === undefined) throw new Error('A search conversation is no longer available. Refresh event search.')
    const continuation = cursor?.sessionId === source.header.id ? cursor : undefined
    if (continuation && source.cursor < continuation.throughSeq) throw new Error('Conversation history changed before the search continuation. Refresh event search.')
    const throughSeq = continuation?.throughSeq ?? source.cursor
    const events = source.events
    for (let seq = continuation ? continuation.seq - 1 : throughSeq; seq >= 0; seq--) {
      signal.throwIfAborted()
      if (++scanned % 32 === 0) await setImmediate(undefined, { signal })
      const event = events[seq]!
      let match: { field: string; snippet: string } | undefined
      if (request.messagesOnly) {
        if (event.surfaceOp !== 'append' || !['user/message', 'assistant/message'].includes(event.type)) continue
        const blocks = event.type === 'user/message' ? event.data.content : event.type === 'assistant/message' ? event.data.message.content : []
        const text = blocks.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
        const found = pattern.exec(text)
        if (found) match = { field: 'content', snippet: excerpt(text, found.index, found[0].length) }
      } else match = await matchEvent(event, pattern, signal)
      if (!match) continue
      items.push({ sessionId: source.header.id, seq, type: event.type, time: event.time, ...match,
        workspace: source.header.cwd, ...(source.header.origin === 'subagent' && source.header.parentSession
          ? { parentId: source.header.parentSession } : {}) })
      if (items.length === limit) return { items,
        ...(seq > 0 || index < records.length - 1 ? { next: { query, sessionId: source.header.id, seq, throughSeq, ...(scope !== '[null,null,false]' ? { scope } : {}) } } : {}) }
    }
  }
  return { items }
}

/** Read an exact original event for inspection without opening its conversation. */
export async function readConversationEvent(provider: SessionQuery, sessionId: string, seq: number, signal: AbortSignal): Promise<SessionEvent> {
  if (!Number.isSafeInteger(seq) || seq < 0) throw new Error('The event address is invalid.')
  signal.throwIfAborted()
  using source = await provider.observeSession(SessionId(sessionId), { signal, projectionMode: 'none' })
  signal.throwIfAborted()
  if (source.header.cwd === undefined) throw new Error('The search conversation is unavailable.')
  const event = source.events[seq]
  if (!event) throw new Error('The event is no longer available. Refresh event search.')
  return structuredClone(event)
}
