import { statusLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { SavedSession } from '@rove/runtime'
import type { ClientRuntime } from './client-types.js'
import { useConnection } from './ConnectionControl.js'
import { ConversationEvents } from './ConversationEvents.js'
import { errorText } from '../../electron/native-error.js'
import { ActionMenu, Icon } from './WorkbenchControls.js'

interface MessageSearch {
  query: string
  status: 'loading' | 'ready' | 'error'
  items: { sessionId: string; snippet: string }[]
  hasMore: boolean
  error?: string
}

interface ConversationResult extends Pick<SavedSession, 'id' | 'title' | 'cwd' | 'live' | 'phase' | 'activeJobs'> {
  timestamp: number
  parentId?: string
  parentTitle?: string
}

/** Reads saved headers without activating Agents; selection retains the open workspace. */
export function SessionsPane({ client, currentId, onSelected, onClose }: { client: ClientRuntime; currentId: string; onSelected(): void; onClose(): void }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [sessions, setSessions] = useState<SavedSession[]>([])
  const original = useSyncExternalStore(client.sessionList.store.subscribe, client.sessionList.store.getSnapshot)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [searchMode, setSearchMode] = useState<'messages' | 'events'>('messages')
  const [messageSearch, setMessageSearch] = useState<MessageSearch>()
  const [searchRevision, setSearchRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<string>()
  const [title, setTitle] = useState('')
  const { status: connection } = useConnection()
  const deletionSupported = !window.rove.connections.remote || connection?.kind === 'remote' && connection.phase === 'connected' && connection.conversationDeletionSupported
  const generation = useRef(0)
  const query = search.trim()
  useEffect(() => {
    if (!query || searchMode !== 'messages') { setMessageSearch(undefined); return }
    const controller = new AbortController()
    setMessageSearch({ query, status: 'loading', items: [], hasMore: false })
    // Follow Harness's WorkspaceBrowser: superseded queries abort the original
    // Session Remote, and old completions cannot replace the current result.
    const timer = setTimeout(() => {
      void client.ctx.sessions.search(query, controller.signal).then(result => {
        if (controller.signal.aborted) return
        if (!result.ok) throw new Error(result.error.message)
        setMessageSearch({ query, status: 'ready', ...result.value })
      }).catch(error => {
        if (!controller.signal.aborted) setMessageSearch({ query, status: 'error', items: [], hasMore: false,
          error: errorText(error) })
      })
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [client, query, searchRevision, searchMode])
  const refresh = useCallback(async () => {
    const request = ++generation.current
    try {
      const [rows] = await Promise.all([window.rove.sessions.list(), client.sessionList.refresh()])
      if (request !== generation.current) return
      setSessions(rows)
      setLoadError('')
    } catch (error) {
      if (request === generation.current) setLoadError(errorText(error))
    } finally { if (request === generation.current) setLoading(false) }
  }, [client])
  useEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    element.showModal()
    void refresh()
    let timer: ReturnType<typeof setTimeout> | undefined
    const changed = () => { clearTimeout(timer); timer = setTimeout(() => void refresh(), 200) }
    const offEvents = window.rove.onSessionEvent(changed)
    const offSessions = window.rove.sessions.onChanged(changed)
    return () => {
      generation.current++
      clearTimeout(timer)
      offEvents(); offSessions()
      element.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [refresh])
  const select = async (id?: string, parentId?: string) => {
    setBusy(true); setError('')
    try {
      if (id === undefined) await client.sessionList.select()
      else await client.sessionList.openConversation(id, parentId)
      onSelected(); onClose()
    }
    catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  const rename = async (id: string) => {
    setBusy(true); setError('')
    try {
      await window.rove.sessions.rename(id, title.trim())
      setEditing(undefined)
      await refresh()
      onSelected()
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  const remove = async (id: string) => {
    setBusy(true); setError('')
    try { if ((await window.rove.sessions.delete(id)).deleted) onClose() }
    catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  const currentSearch = messageSearch?.query === query ? messageSearch : undefined
  const searching = Boolean(query) && (!currentSearch || currentSearch.status === 'loading')
  const snippets = new Map(currentSearch?.items.map(item => [item.sessionId, item.snippet]))
  const roots: ConversationResult[] = sessions.map(session => ({ ...session, timestamp: session.createdAt }))
  const available: ConversationResult[] = [...roots]
  if (query) for (const id of original.ids) {
    const child = original.byId[id]
    if (child?.origin !== 'subagent' || !child.parentId || !child.cwd) continue
    available.push({ id, title: child.title ?? child.displayTitle, timestamp: child.updatedAt, cwd: child.cwd,
      live: child.running, phase: child.running ? 'running' : undefined,
      parentId: child.parentId, parentTitle: original.byId[child.parentId]?.displayTitle ?? child.parentId })
  }
  const local = available.filter(session => `${session.title ?? ''} ${session.id}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  const matches = new Map(local.map(session => [session.id, session]))
  const byId = new Map(available.map(session => [session.id, session]))
  for (const item of currentSearch?.items ?? []) {
    const session = byId.get(item.sessionId)
    if (session && !matches.has(session.id)) matches.set(session.id, session)
  }
  const limit = client.ctx.sessions.searchResultLimit
  const rows: ConversationResult[] = query ? [...matches.values()].slice(0, limit) : roots
  const hasMore = Boolean(query) && (matches.size > limit || currentSearch?.hasMore)
  return <dialog ref={dialog} className="settings-dialog sessions-dialog" aria-labelledby="sessions-title" onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <header><h2 id="sessions-title">{t("Conversations")}</h2><div className="sessions-header-actions">
      <button disabled={busy} onClick={() => void select()}><Icon name="plus" />{t("New conversation")}</button>
      <button disabled={busy} aria-label={t("Close")} title={t("Close")} onClick={onClose}><Icon name="close" /></button>
    </div></header>
    <div className="sessions-controls">
    <div className="sessions-toolbar">
      <label className="session-search-field"><Icon name="search" /><input autoFocus type="search" aria-label={t("Search conversations")} aria-describedby="conversation-search-help" placeholder={searchMode === 'messages' ? t("Search titles and messages…") : t("Search complete events…")} maxLength={500} value={search} onChange={event => setSearch(event.target.value)} /></label>
      {searchMode === 'messages' && query && <button disabled={searching} onClick={() => { void refresh(); setSearchRevision(value => value + 1) }}>{t("Refresh search")}</button>}
    <label className="conversation-search-mode">{t("Search in ")}<select aria-label={t("Conversation search mode")} value={searchMode} onChange={event => setSearchMode(event.target.value as 'messages' | 'events')}>
      <option value="messages">{t("Titles and messages")}</option><option value="events">{t("Complete events")}</option>
    </select></label>
    </div>
    <details className="session-search-help"><summary>{t("Search help")}</summary>
    <p id="conversation-search-help" className="session-help">{searchMode === 'messages'
      ? t("Search titles, IDs, and user or assistant messages across your projects, including subagent conversations. Message search matches whole words and phrases.")
      : t("Search literal text in every event field, including tool inputs and results, replaced messages, attempts, metadata, and plugin events. Includes subagent conversations. Event reads do not start an Agent.")}</p>
    </details>
    </div>
    <div className="sessions-results">
    {loading && <p role="status">{t("Loading conversations…")}</p>}
    {loadError && <p className="error" role="alert">{t("Could not load conversations: ")}{loadError} <button disabled={busy} onClick={() => { setLoading(true); void refresh() }}>{t("Retry")}</button></p>}
    {error && <p className="error" role="alert">{error}</p>}
    {searchMode === 'events' ? <ConversationEvents key={query} client={client} query={query} busy={busy}
      titleFor={id => original.byId[id as keyof typeof original.byId]?.displayTitle ?? sessions.find(session => session.id === id)?.title ?? id}
      onOpen={(id, parentId) => void select(id, parentId)} /> : <>
    {searching && <p role="status">{t("Searching messages…")}</p>}
    {currentSearch?.status === 'error' && <p className="error" role="alert">{t("Message search is unavailable. Title and ID matches are still shown. ")}{currentSearch.error} <button onClick={() => setSearchRevision(value => value + 1)}>{t("Retry message search")}</button></p>}
    {!loading && !loadError && !searching && !rows.length && <p className="empty-state">{query ? currentSearch?.status === 'error' ? t("No titles or IDs match your search.") : t("No conversations match your search.") : t("No saved conversations yet. Start a new conversation.")}</p>}
    {hasMore && <p role="status">{t("Showing up to ")}{limit} {t(" conversations. Refine your search to find other matches.")}</p>}
    <ul className="session-list" aria-label={t("Conversation results")} aria-busy={loading || searching}>
      {rows.map(session => <li key={session.id} className={`session-row ${session.id === currentId ? 'current' : ''}`} data-session-id={session.id}>
        {editing === session.id ? <form className="session-rename" onSubmit={event => { event.preventDefault(); void rename(session.id) }}>
          <label>{t("Conversation title")}<input autoFocus aria-label={t("Conversation title")} maxLength={500} value={title} onChange={event => setTitle(event.target.value)} required /></label>
          <div><button disabled={busy || !title.trim()} type="submit">{t("Save title")}</button><button disabled={busy} type="button" onClick={() => setEditing(undefined)}>{t("Cancel rename")}</button></div>
        </form> : <>
          <button className="session-select" disabled={busy} aria-current={session.id === currentId ? 'true' : undefined} onClick={() => void select(session.id, session.parentId)}>
            <strong>{session.title ?? t("Untitled conversation")}</strong>
            {session.parentId && <small>{t("Subagent · ")}{session.parentTitle}</small>}
            <small>{session.parentId ? t("Updated ") : ''}<time dateTime={new Date(session.timestamp).toISOString()}>{new Date(session.timestamp).toLocaleString(locale)}</time> · {session.live ? statusLabel(t, session.phase ?? "idle") : t("Saved")}{session.activeJobs ? t(session.activeJobs === 1 ? " · {count} background job" : " · {count} background jobs", { count: session.activeJobs }) : ''}{session.id === currentId ? t(" · Current") : ''}</small>
            <small className="session-id">{session.id}</small>
            {snippets.has(session.id) && <span className="session-snippet">{snippets.get(session.id)}</span>}
          </button>
          {!session.parentId && <ActionMenu label={t("Actions for {value}", { value: session.title ?? 'untitled conversation' })} actions={[
            { id: 'rename', label: t("Rename"), disabled: busy, run: () => { setEditing(session.id); setTitle(session.title ?? ''); setError('') } },
            { id: 'delete', label: t("Delete…"), danger: true, disabled: busy || !deletionSupported, run: () => void remove(session.id) },
            ...(!deletionSupported ? [{ id: 'remote-help', type: 'label' as const, text: t("Remote deletion requires SSH project preparation.") }] : []),
          ]} />}
        </>}
      </li>)}
    </ul>
    </>}
    </div>
    <footer className="sessions-footer">{t("Switching keeps terminals and views open.")}</footer>
  </dialog>
}
