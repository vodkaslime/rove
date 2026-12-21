import type { Translate } from '@rove/runtime/i18n'
import { useI18n } from './i18n.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import type {} from '@rove/conversation-events/remote'
import type {
  ConversationEventCursor, ConversationEventHit, ConversationEventSearchPage,
} from '@rove/conversation-events/types'
import type { ClientRuntime } from './client-types.js'

type ReadStatus = 'loading' | 'ready' | 'error' | 'cancelled'
interface SearchState extends ConversationEventSearchPage {
  status: ReadStatus
  attempted?: ConversationEventCursor
  error?: string
}
const message = (error: unknown) => error instanceof Error ? error.message : String(error)

/** The original generated Remote owns validation, transport and cancellation. */
function remote(client: ClientRuntime, t: Translate) {
  const service = client.ctx.get('remote.roveConversationEvents')
  if (!service) throw new Error(t('Complete event search is unavailable on this Host. Restore the conversation events plugin and retry.'))
  return service
}

export function ConversationEvents({ client, query, busy, titleFor, onOpen }: {
  client: ClientRuntime; query: string; busy: boolean
  titleFor(id: string): string
  onOpen(id: string, parentId?: string): void
}) {
  const { t, locale } = useI18n()
  const [state, setState] = useState<SearchState>({ status: 'loading', items: [] })
  const [selected, setSelected] = useState<ConversationEventHit>()
  const pending = useRef<AbortController | undefined>(undefined)
  const scheduled = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const load = useCallback(async (cursor?: ConversationEventCursor) => {
    clearTimeout(scheduled.current)
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setState(previous => ({ status: 'loading', items: cursor ? previous.items : [], next: cursor, attempted: cursor }))
    try {
      const result = await remote(client, t).search({ query, limit: 30, ...(cursor ? { cursor } : {}) }, controller.signal)
      if (controller.signal.aborted) return
      if (!result.ok) throw new Error(result.error.message)
      setState(previous => ({ status: 'ready', items: [...(cursor ? previous.items : []), ...result.value.items], next: result.value.next }))
    } catch (error) {
      if (!controller.signal.aborted) setState(previous => ({ ...previous, status: 'error', error: message(error) }))
    }
  }, [client, query])
  useEffect(() => {
    if (!query) return
    scheduled.current = setTimeout(() => { void load() }, 250)
    return () => { clearTimeout(scheduled.current); pending.current?.abort() }
  }, [load, query])
  if (!query) return <p className="empty-state">{t("Enter text to search complete conversation events.")}</p>
  return <section aria-label={t("Complete event search")}>
    <div className="event-search-actions">
      <button disabled={state.status === 'loading'} onClick={() => void load()}>{t("Refresh event search")}</button>
      {state.status === 'loading' && <button onClick={() => {
        clearTimeout(scheduled.current)
        pending.current?.abort()
        setState(previous => ({ ...previous, status: 'cancelled' }))
      }}>{t("Cancel event search")}</button>}
    </div>
    {state.status === 'loading' && <p role="status">{t("Searching complete events…")}</p>}
    {state.status === 'cancelled' && <p role="status">{t("Event search cancelled. ")}<button onClick={() => void load(state.attempted)}>{t("Resume event search")}</button></p>}
    {state.status === 'error' && <p className="error" role="alert">{t("Could not search events: ")}{state.error} <button onClick={() => void load(state.attempted)}>{t("Retry event search")}</button></p>}
    {state.status === 'ready' && !state.items.length && <p className="empty-state">{t("No events match your search.")}</p>}
    {state.items.length > 0 && <p className="session-help" role="status">{state.items.length} {t(" matching events shown. Each result is one event; a conversation can appear more than once.")}</p>}
    {selected && <EventDetails key={`${selected.sessionId}:${selected.seq}`} client={client} hit={selected} onClose={() => setSelected(undefined)} />}
    <ul className="session-list" aria-label={t("Event results")} aria-busy={state.status === 'loading'}>
      {state.items.map(hit => <li key={`${hit.sessionId}:${hit.seq}`} className="session-row event-row" data-session-id={hit.sessionId} data-event-seq={hit.seq}>
        <div className="event-result">
          <strong>{titleFor(hit.sessionId)}</strong>
          {hit.parentId && <small>{t("Subagent · ")}{titleFor(hit.parentId)}</small>}
          <small>{hit.type} {t(" · Event ")}{hit.seq} · <time dateTime={new Date(hit.time).toISOString()}>{new Date(hit.time).toLocaleString(locale)}</time></small>
          <small className="session-id">{hit.sessionId} · {hit.workspace}</small>
          <small className="session-id">{hit.field}</small>
          <span className="session-snippet">{hit.snippet}</span>
          <div className="event-search-actions">
            <button onClick={() => setSelected(hit)}>{t("View event")}</button>
            <button disabled={busy} onClick={() => onOpen(hit.sessionId, hit.parentId)}>{t("Open conversation")}</button>
          </div>
        </div>
      </li>)}
    </ul>
    {state.next && state.status === 'ready' && <button onClick={() => void load(state.next)}>{t("Load more events")}</button>}
  </section>
}

function EventDetails({ client, hit, onClose }: { client: ClientRuntime; hit: ConversationEventHit; onClose(): void }) {
  const { t, locale } = useI18n()
  const [state, setState] = useState<{ status: ReadStatus; text?: string; error?: string }>({ status: 'loading' })
  const [revision, setRevision] = useState(0)
  const pending = useRef<AbortController | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const previous = document.activeElement
    heading.current?.focus()
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus() }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    pending.current = controller
    setState({ status: 'loading' })
    void (async () => {
      try {
        const result = await remote(client, t).read(hit.sessionId, hit.seq, controller.signal)
        if (controller.signal.aborted) return
        if (!result.ok) throw new Error(result.error.message)
        setState({ status: 'ready', text: result.value })
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: 'error', error: message(error) })
      }
    })()
    return () => controller.abort()
  }, [client, hit.sessionId, hit.seq, revision])
  return <section className="event-details" aria-labelledby="conversation-event-title">
    <header><h3 id="conversation-event-title" ref={heading} tabIndex={-1}>{hit.type} {t(" · Event ")}{hit.seq}</h3><button onClick={onClose}>{t("Close event")}</button></header>
    {state.status === 'loading' && <p role="status">{t("Reading complete event… ")}<button onClick={() => { pending.current?.abort(); setState({ status: 'cancelled' }) }}>{t("Cancel event read")}</button></p>}
    {state.status === 'cancelled' && <p role="status">{t("Event read cancelled. ")}<button onClick={() => setRevision(value => value + 1)}>{t("Retry event read")}</button></p>}
    {state.status === 'error' && <p className="error" role="alert">{t("Could not read this event: ")}{state.error} <button onClick={() => setRevision(value => value + 1)}>{t("Retry event read")}</button></p>}
    {state.status === 'ready' && <pre tabIndex={0} aria-label={t("Complete event")}>{state.text}</pre>}
  </section>
}
