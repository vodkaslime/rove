import { searchMatches, searchWithAbort } from '@rove/runtime/search'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ApplicationSearch as SearchService, SearchGroup, SearchOpening, SearchRun, SearchScope } from '@rove/runtime/search'
import { useI18n } from './i18n.js'
import type { MessageKey } from '@rove/runtime/i18n'
import './application-search.css'
import { friendlyErrorText } from './friendly-error.js'

const empty: readonly SearchGroup[] = [], subscribeEmpty = () => () => {}, getEmpty = () => empty

export function ApplicationSearch({ search, workspaceRoot, modules = [] }: { search: SearchService; workspaceRoot: string; modules?: { id: string; label: string }[] }) {
  useSyncExternalStore(search.registry.subscribe, search.registry.getSnapshot)
  const unsearched = modules.filter(module => !search.registry.list().some(provider => provider.moduleId === module.id && (!provider.workspaceRoot || provider.workspaceRoot === workspaceRoot))).map(module => module.label)
  const opening = useSyncExternalStore(search.openings.subscribe, search.openings.getSnapshot)
  const [closed, setClosed] = useState(0), [query, setQuery] = useState('')
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.key.toLowerCase() !== 'f') return
      const modifier = navigator.platform.includes('Mac') ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
      if (!modifier) return
      const target = event.target instanceof Element ? event.target : null
      if (!event.shiftKey && search.viewAt(target)?.nativeKeys?.()) return
      if (!event.shiftKey && target?.closest('dialog:not([data-application-search]), [role=dialog]:not([data-application-search])')) return
      event.preventDefault(); event.stopImmediatePropagation()
      search.open(event.shiftKey ? 'all' : 'current', target)
    }
    const focus = (event: FocusEvent) => { if (event.target instanceof Element && !event.target.closest('[data-application-search]')) search.viewAt(event.target) }
    window.addEventListener('keydown', key, true); document.addEventListener('focusin', focus)
    const dismiss = () => { setClosed(search.openings.getSnapshot()?.sequence ?? 0) }
    const offWorkspace = window.rove.workspaces.onChanging(busy => { if (busy) dismiss() })
    const offRuntime = window.rove.onRuntimeChange(busy => { if (busy) dismiss() })
    return () => { window.removeEventListener('keydown', key, true); document.removeEventListener('focusin', focus); offWorkspace(); offRuntime() }
  }, [search])
  return opening && opening.sequence > closed ? <SearchDialog search={search} workspaceRoot={workspaceRoot} opening={opening} initialQuery={query} remember={setQuery} unsearched={unsearched} close={() => setClosed(search.openings.getSnapshot()?.sequence ?? 0)} /> : null
}

function SearchDialog({ search, workspaceRoot, opening, initialQuery, remember, unsearched, close }: {
  search: SearchService; workspaceRoot: string; opening: SearchOpening; initialQuery: string; remember(query: string): void; unsearched: string[]; close(): void;
}) {
  const { t } = useI18n(), id = useId()
  const [query, setQuery] = useState(opening.query ?? initialQuery), [scope, setScope] = useState<SearchScope>(opening.scope)
  const [filter, setFilter] = useState(''), [selected, setSelected] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [refresh, setRefresh] = useState(0)
  const [run, setRun] = useState<SearchRun>()
  const groups = useSyncExternalStore(run?.subscribe ?? subscribeEmpty, run?.getSnapshot ?? getEmpty)
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null), lifetime = useRef<AbortController>(undefined)
  const returnFocus = useRef(true), opener = useRef(opening.opener)
  const view = opening.view?.workspaceRoot === workspaceRoot ? opening.view : undefined
  useEffect(() => {
    lifetime.current = new AbortController(); dialog.current?.showModal(); input.current?.focus(); input.current?.select()
    return () => {
      lifetime.current?.abort()
      if (returnFocus.current && opener.current?.isConnected) opener.current.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => { setScope(opening.scope); if (opening.query !== undefined) setQuery(opening.query); input.current?.focus(); input.current?.select() }, [opening.sequence])
  useEffect(() => {
    remember(query); setError(''); setSelected(''); setRun(undefined)
    if (!query.trim()) return
    let current: SearchRun | undefined
    const timer = setTimeout(() => {
      try { current = search.registry.run({ query, scope, workspaceRoot, viewId: view?.id, providerIds: view?.providerIds }); setRun(current) }
      catch (error) { setError(friendlyErrorText(error, t)) }
    }, 120)
    return () => { clearTimeout(timer); current?.dispose() }
  }, [search, query, scope, workspaceRoot, view?.id, refresh])
  useEffect(() => { if (filter && run && !groups.some(group => group.provider.id === filter)) setFilter('') }, [groups, filter, run])
  const visible = groups.filter(group => !filter || group.provider.id === filter)
  const rows = visible.flatMap(group => group.items.map(item => ({ key: group.provider.id + ':' + item.id, item, group })))
  const active = Math.max(0, rows.findIndex(row => row.key === selected)), activeRow = rows[active]
  const loading = !!query.trim() && (!run || groups.some(group => group.status === 'loading'))
  const message = (value: string) => t(value as MessageKey, {} as never)
  const activate = async (row = activeRow) => {
    if (!row || busy) return
    setError(''); setBusy(true)
    const withdrawn = new AbortController(), timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(new Error('The search destination did not respond. Try again.')), 10000)
    const release = search.registry.subscribe(() => { if (!search.registry.owns(row.group.provider)) withdrawn.abort(new Error('This search source is no longer available.')) })
    try {
      if (!search.registry.owns(row.group.provider)) throw new Error('This search source is no longer available.')
      dialog.current?.close()
      const signal = AbortSignal.any([lifetime.current!.signal, withdrawn.signal, timeout.signal])
      await searchWithAbort(() => row.item.reveal(signal), signal)
      lifetime.current!.signal.throwIfAborted()
      returnFocus.current = false; close()
    } catch (error) {
      if (!lifetime.current?.signal.aborted) { dialog.current?.showModal(); setError(friendlyErrorText(error, t)); input.current?.focus() }
    } finally { clearTimeout(timer); release(); setBusy(false) }
  }
  return <dialog ref={dialog} className="application-search" data-application-search aria-label={t('Search Rove')} onCancel={event => { event.preventDefault(); close() }}>
    <header><strong>{t('Search Rove')}</strong><button aria-label={t('Close search')} onClick={close}>×</button></header>
    <input ref={input} role="combobox" aria-label={t('Search query')} aria-controls={id + '-results'} aria-expanded={!!rows.length} aria-autocomplete="list" aria-activedescendant={activeRow ? id + '-result-' + active : undefined}
      placeholder={t(scope === 'current' ? 'Find in this view…' : 'Search across modules…')} maxLength={500} value={query} disabled={busy} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (['ArrowDown', 'ArrowUp'].includes(event.key) && rows.length) {
          event.preventDefault(); const index = (active + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
          setSelected(rows[index]!.key); dialog.current?.querySelector('#' + CSS.escape(id + '-result-' + index))?.scrollIntoView({ block: 'nearest' })
        } else if (event.key === 'Enter') { event.preventDefault(); void activate() }
      }} />
    <div className="application-search-scope">
      <button disabled={busy} aria-pressed={scope === 'current'} onClick={() => { setScope('current'); setFilter('') }}>{t('Current view')}</button>
      <button disabled={busy} aria-pressed={scope === 'all'} onClick={() => { setScope('all'); setFilter('') }}>{t('All modules')}</button>
      {scope === 'current' && <span>{view?.label() ?? t('No active searchable view')}</span>}
      {scope === 'all' && groups.length > 1 && <select aria-label={t('Search source')} value={filter} disabled={busy} onChange={event => setFilter(event.target.value)}><option value="">{t('All sources')}</option>{groups.map(group => <option key={group.provider.id} value={group.provider.id}>{group.provider.label()}</option>)}</select>}
    </div>
    <div className="application-search-body">
      {!query.trim() && <p className="application-search-hint">{t(scope === 'current' ? 'Search the content of the focused view.' : 'Find content, modules and settings in this workspace.')}</p>}
      {scope === 'current' && (!view || run && !groups.length) && <p role="status">{t('This view has not provided search. Switch to All modules.')}</p>}
      <div id={id + '-results'} role="listbox" aria-label={t('Search results')} aria-busy={loading}>
        {visible.filter(group => group.items.length || group.status !== 'ready').map(group => <section key={group.provider.id} role="group" aria-label={group.provider.label()}>
          <h3>{group.provider.label()}{group.status === 'loading' && <span>{t('Searching…')}</span>}</h3>
          {group.items.map(item => {
            const index = rows.findIndex(row => row.group === group && row.item === item)
            return <button key={item.id} id={id + '-result-' + index} role="option" aria-selected={index === active} tabIndex={-1} disabled={busy} onMouseEnter={() => setSelected(rows[index]!.key)} onClick={() => void activate(rows[index])}>
              <strong>{item.title}</strong>{item.location && <small>{item.location}</small>}{item.excerpt && <span><MatchText text={item.excerpt} query={query} /></span>}
            </button>
          })}
        </section>)}
      </div>
      {!!query.trim() && !loading && !rows.length && groups.length > 0 && !groups.some(group => group.status === 'error') && <p role="status">{t(groups.some(group => group.cursor) ? 'No matches in loaded results. Load more to continue.' : 'No matches')}</p>}
      {loading && !rows.length && <p role="status">{t('Searching…')}</p>}
      {visible.filter(group => group.status === 'error' || group.cursor).map(group => <div className="application-search-more" key={group.provider.id}>
        {group.error && <p role="alert">{group.provider.label()}: {message(group.error)}</p>}
        <button disabled={busy || group.status === 'loading'} onClick={() => void run?.more(group.provider.id)}>{group.provider.label()} · {t(group.status === 'error' ? 'Retry' : 'Load more results')}</button>
      </div>)}
      {error && <p role="alert">{message(error)}</p>}
    </div>
    <footer>
      {!!rows.length && <span role="status">{t('Results: {count}', { count: rows.length })}</span>}
      <details><summary>{t('Search coverage')}</summary><p>{t('Current workspace and connection only.')}</p>
        {groups.map(group => <p key={group.provider.id}><strong>{group.provider.label()}</strong>{group.coverage && <> · {group.coverage}</>}{group.warnings?.map((warning, index) => <span key={index}>{warning}</span>)}</p>)}
        {scope === 'all' && unsearched.length > 0 && <p>{t('Modules without content search: {names}', { names: unsearched.join(', ') })}</p>}
      </details>
      {view?.advanced && scope === 'current' && <button disabled={busy} onClick={() => { returnFocus.current = false; dialog.current?.close(); view.advanced!(); close() }}>{t('Advanced find')}</button>}
      <button disabled={busy || !query.trim()} onClick={() => setRefresh(value => value + 1)}>{t('Refresh')}</button>
    </footer>
  </dialog>
}

function MatchText({ text, query }: { text: string; query: string }) {
  const matches = searchMatches(text, query, 100), parts = []; let from = 0
  for (const match of matches) { parts.push(text.slice(from, match.from), <mark key={match.from}>{text.slice(match.from, match.to)}</mark>); from = match.to }
  parts.push(text.slice(from)); return <>{parts}</>
}
