import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { DiagnosticsSnapshot } from '@rove/runtime'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { friendlyErrorText } from '../../../../apps/desktop/renderer/src/friendly-error.js'

interface DiagnosticsState {
  snapshot?: DiagnosticsSnapshot
  error?: string
  clearing: boolean
}

/** Project the existing native Host transport into a Client-owned display store. */
export function installDiagnostics(ctx: Context) {
  const store = createSnapshotStore<DiagnosticsState>({ clearing: false })
  let revision = 0
  let active = true
  const refresh = async () => {
    const current = ++revision
    try {
      const snapshot = await window.rove.diagnostics.read()
      if (active && revision === current) store.set({ ...store.getSnapshot(), snapshot, error: undefined })
    } catch (error) {
      if (active && revision === current) store.set({ ...store.getSnapshot(), error: error instanceof Error ? error.message : String(error) })
    }
  }
  const controller = { store, refresh, async clear() {
    if (store.getSnapshot().clearing) return
    store.set({ ...store.getSnapshot(), clearing: true, error: undefined })
    try { await window.rove.diagnostics.clear(); await refresh() }
    catch (error) { if (active) store.set({ ...store.getSnapshot(), error: error instanceof Error ? error.message : String(error) }) }
    finally { if (active) store.set({ ...store.getSnapshot(), clearing: false }) }
  } }
  ctx.effect(() => {
    const off = window.rove.diagnostics.onChanged(() => { void refresh() })
    void refresh()
    return () => { active = false; revision++; off() }
  })
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'diagnostics', order: 30, locale: 'rove', label: () => ctx.locale.bind('rove')('Diagnostics'),
  }, withLocale(ctx, () => <DiagnosticsPanel controller={controller} />)))
  ctx.slots.inject('rove.header.actions', () => ctx.slots.register({
    name: 'rove.header.actions', id: 'diagnostics',
  }, withLocale(ctx, () => <DiagnosticsIndicator controller={controller} />)))
  return controller
}

type DiagnosticsController = ReturnType<typeof installDiagnostics>

/** A quiet workspace notice directs users to the original Settings navigation. */
export function DiagnosticsIndicator({ controller }: { controller: DiagnosticsController }) {
  const { t, locale } = useI18n()
  const { snapshot, error } = useSyncExternalStore(controller.store.subscribe, controller.store.getSnapshot)
  const count = snapshot?.entries.length ?? 0
  if (!count && !error) return null
  const errors = snapshot?.entries.filter(entry => entry.severity === 'error').length ?? 0
  return <span className="diagnostics-indicator" role="status" aria-label={t("Rove diagnostics")}
    data-severity={errors || error ? 'error' : 'warn'}>
    {error ? t("Diagnostics unavailable") : t(count === 1 ? "{count} diagnostic" : "{count} diagnostics", { count })} {t(" · Settings → Diagnostics")}</span>
}

function DiagnosticsPanel({ controller }: { controller: DiagnosticsController }) {
  const { t, locale } = useI18n()
  const { snapshot, error, clearing } = useSyncExternalStore(controller.store.subscribe, controller.store.getSnapshot)
  const [query, setQuery] = useState('')
  const [severity, setSeverity] = useState('all')
  const [copyStatus, setCopyStatus] = useState('')
  const entries = (snapshot?.entries ?? []).filter(entry =>
    (severity === 'all' || severity === entry.severity)
    && `${entry.source}\n${entry.entryId ?? ''}\n${entry.message}`.toLowerCase().includes(query.toLowerCase()),
  ).reverse()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(entries.map(entry =>
        `${new Date(entry.timestamp).toISOString()} ${entry.severity.toUpperCase()} ${entry.source}${entry.entryId ? ` (${entry.entryId})` : ''}\n${entry.message}${entry.truncated ? t("\n[Truncated]") : ''}`,
      ).join('\n\n'))
      setCopyStatus(t("Copied visible entries."))
    } catch (error) { setCopyStatus(friendlyErrorText(error, t)) }
  }
  return <section className="diagnostics-panel" aria-label={t("Rove diagnostics history")}>
    <h2>{t("Diagnostics")}</h2>
    <p>{t("Rove warnings and errors captured since this workspace started. Entries remain after an extension recovers; clearing this list does not change extension behavior.")}</p>
    <div className="diagnostics-controls">
      <input type="search" aria-label={t("Search diagnostics")} placeholder={t("Search message, extension or entry…")} value={query} onChange={event => setQuery(event.target.value)} />
      <select aria-label={t("Diagnostic severity")} value={severity} onChange={event => setSeverity(event.target.value)}>
        <option value="all">{t("All severities")}</option><option value="warn">{t("Warnings")}</option><option value="error">{t("Errors")}</option>
      </select>
      <div className="diagnostics-actions">
        <button onClick={() => void copy()} disabled={!entries.length}>{t("Copy visible entries")}</button>
        <button onClick={() => { setCopyStatus(''); void controller.clear() }} disabled={clearing || !snapshot || (!snapshot.entries.length && !snapshot.dropped)}>{clearing ? t("Clearing…") : t("Clear history")}</button>
      </div>
    </div>
    {error && <p className="error" role="alert">{friendlyErrorText(error, t)} <button onClick={() => void controller.refresh()}>{t("Retry")}</button></p>}
    {copyStatus && <p role="status">{copyStatus}</p>}
    {!snapshot && !error && <p role="status">{t("Loading diagnostics…")}</p>}
    {snapshot && <p className="diagnostics-summary">{t("Showing {visible} of {total} captured entries · newest first", { visible: entries.length, total: snapshot.entries.length })}{snapshot.dropped ? t(" · {dropped} older entries discarded (limit {limit})", { dropped: snapshot.dropped, limit: snapshot.limit }) : ''}</p>}
    {snapshot && !entries.length && <p role="status">{snapshot.entries.length ? t("No entries match these filters.") : t("No Rove warnings or errors captured.")}</p>}
    <ol className="diagnostics-list">
      {entries.map(entry => <li key={entry.id} data-diagnostic-id={entry.id} data-severity={entry.severity}>
        <div className="diagnostic-heading"><strong>{entry.severity === 'error' ? t("Error") : t("Warning")} · {entry.source}</strong><time dateTime={new Date(entry.timestamp).toISOString()}>{new Date(entry.timestamp).toLocaleTimeString(locale)}</time></div>
        {entry.entryId && <code className="diagnostic-entry">{entry.entryId}</code>}
        <pre>{entry.message}</pre>
        {entry.truncated && <small>{t("Message truncated to 2,000 characters.")}</small>}
      </li>)}
    </ol>
  </section>
}
