import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { NoteSummary } from '../shared/document.js'
import type { LibraryQuery, LibraryResult } from '../shared/library.js'
import { documentLibraryFolders } from '../shared/library.js'
import type { PropertyDefinitions } from '../shared/property-definitions.js'
import type { DocumentSession } from './documents.js'
import { EditorIcon } from './editor-icons.js'
import { useEditorMenu } from './editor-menu.js'
import { useLibraryDrop, type LibraryTransfer } from './document-drag.js'
import css from './document.module.css'

export function DocumentLibrary({ notes, definitions = {}, t, onOpen, folder, onFolder, newFolder, onTrash, onTrashSelection, onMoveSelection, onMoveFolder, onTransfer, onDismiss, activePath, disabled = false, hidden = false, focusOnOpen = true }: { notes: DocumentSession; definitions?: PropertyDefinitions; t: Translate; onOpen(path: string): void; folder: string; onFolder(path: string): void; newFolder(): void; onTrash?(): void; onTrashSelection?(paths: string[]): void; onMoveSelection?(paths: string[]): void; onMoveFolder?(path: string): void; onTransfer?(value: LibraryTransfer): void; onDismiss?(): void; activePath?: string; disabled?: boolean; hidden?: boolean; focusOnOpen?: boolean }) {
  const area = useRef<HTMLElement>(null)
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const [query, setQuery] = useState<LibraryQuery>({ text: '' }), [filtering, setFiltering] = useState(false)
  const [group, setGroup] = useState<'all' | 'recent' | 'favorites'>('all'), [result, setResult] = useState<LibraryResult>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [limit, setLimit] = useState(100)
  const [selecting, setSelecting] = useState(false), [selected, setSelected] = useState<string[]>([])
  const anchor = useRef<string | undefined>(undefined)
  const menu = useRef<HTMLDetailsElement>(null), filterButton = useRef<HTMLButtonElement>(null), searchInput = useRef<HTMLInputElement>(null), filterId = useId(), propertyNamesId = useId()
  const floatingMenu = useEditorMenu(menu)
  const closeMenu = () => { if (menu.current) { menu.current.open = false; menu.current.querySelector('summary')?.focus() } }
  useEffect(() => { if (!hidden && onDismiss && focusOnOpen) searchInput.current?.focus() }, [hidden, !!onDismiss, focusOnOpen])
  useEffect(() => { if (hidden && menu.current) menu.current.open = false }, [hidden])
  const searching = !!(query.text || query.tag || folder || query.updatedAfter || query.updatedBefore || query.reuse || query.property)
  useEffect(() => {
    if (hidden) return
    if (!searching) { setResult(undefined); setError(''); setBusy(false); return }
    let live = true; setBusy(true); setError('')
    const timer = setTimeout(() => {
      const selected = { ...query, folder }
      const scoped = group === 'all' ? selected : { ...selected, documentIds: group === 'favorites' ? state.navigation.favorites : state.navigation.recents, order: group === 'recent' ? 'given' as const : 'updated' as const }
      void notes.searchLibrary(scoped).then(value => { if (live) setResult(value) }).catch(error => { if (live) { setResult(undefined); setError(String(error.message || error)) } }).finally(() => { if (live) setBusy(false) })
    }, 180)
    return () => { live = false; clearTimeout(timer) }
  }, [notes, query, searching, state.notes, state.markdown, state.navigation, group, folder, hidden])
  let rows = searching ? result?.notes ?? [] : notes.libraryEntries()
  if (group === 'favorites') rows = rows.filter(note => state.navigation.favorites.includes(note.id))
  if (group === 'recent') rows = state.navigation.recents.map(id => rows.find(note => note.id === id)).filter((note): note is NoteSummary => !!note)
  const folders = documentLibraryFolders(state.folders, state.markdown)
  const visible = rows.slice(0, limit), selectionScope = visible.map(note => note.path).join('\n')
  useLibraryDrop(notes, area, visible, onTransfer, disabled || hidden || busy || selecting)
  useEffect(() => { setSelected(previous => { const retained = previous.filter(path => visible.some(note => note.path === path)); return retained.length === previous.length ? previous : retained }); anchor.current = undefined }, [selectionScope])
  useEffect(() => { setSelected([]); anchor.current = undefined }, [query, group, folder])
  const toggle = (path: string, range = false) => {
    setSelecting(true)
    const start = visible.findIndex(note => note.path === anchor.current), end = visible.findIndex(note => note.path === path)
    const paths = range && start >= 0 ? visible.slice(Math.min(start, end), Math.max(start, end) + 1).map(note => note.path) : [path]
    setSelected(previous => range ? [...new Set([...previous, ...paths])].slice(0, 100) : previous.includes(path) ? previous.filter(value => value !== path) : [...previous, path].slice(0, 100))
    if (!range) anchor.current = path
  }
  const change = (value: Partial<LibraryQuery>) => { setQuery(previous => ({ ...previous, ...value, offset: 0 })); setLimit(100) }
  const clear = () => { setQuery({ text: '' }); setGroup('all'); onFolder(''); setLimit(100) }
  const filters = [folder === '.' ? t('Workspace root') : folder, query.reuse && t(query.reuse === 'template' ? 'Templates' : 'Fragments'), query.tag && '#' + query.tag,
    query.property && query.property + (query.propertyDate ? ': ' + t('Calendar date') + (query.propertyDate.after ? ' ≥ ' + query.propertyDate.after : '') + (query.propertyDate.before ? ' ≤ ' + query.propertyDate.before : '') : query.propertyValue ? ': ' + query.propertyValue : ''), query.updatedAfter && t('Modified after') + ': ' + query.updatedAfter,
    query.updatedBefore && t('Modified before') + ': ' + query.updatedBefore].filter(Boolean)
  return <nav ref={area} className={css.library} hidden={hidden} aria-label={t('Document library')} aria-busy={busy || disabled} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation()
      if (menu.current?.open) closeMenu()
      else if (selecting) { setSelecting(false); setSelected([]); searchInput.current?.focus() }
      else if (filtering) { setFiltering(false); filterButton.current?.focus() }
      else onDismiss?.()
      return
    }
    if (!selecting || (event.target as HTMLElement).matches('input:not([type=checkbox]), select, textarea')) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); setSelected(visible.slice(0, 100).map(note => note.path)) }
  }}>
    <div className={css.libraryHeading}>
      <span>{t('Documents')}</span>
      <details ref={menu} onToggle={floatingMenu.onToggle} onKeyDownCapture={floatingMenu.onKeyDownCapture} className={css.libraryMenu} onKeyDown={event => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
        event.preventDefault(); event.stopPropagation()
        if (menu.current) menu.current.open = true
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], current = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowDown' ? (current + 1) % buttons.length : current < 0 ? buttons.length - 1 : (current - 1 + buttons.length) % buttons.length
        floatingMenu.focus(buttons[index])
      }}>
        <summary aria-label={t('Document library actions')} title={t('Document library actions')}><EditorIcon name="more" /></summary>
        <div {...floatingMenu.panel}>
          <button disabled={disabled || busy} onClick={() => { closeMenu(); newFolder() }}>{t('New document folder')}</button>
          {onTrashSelection && <button disabled={disabled || busy} aria-pressed={selecting} onClick={() => { closeMenu(); setSelecting(value => !value); setSelected([]) }}>{t('Select documents')}</button>}
          {onTrash && <button disabled={disabled || busy} onClick={() => { closeMenu(); onTrash() }}>{t('Document Trash')}</button>}
          {onMoveFolder && folder && folder !== '.' && <button disabled={disabled || busy} onClick={() => { closeMenu(); onMoveFolder(folder) }}>{t('Move folder…')}</button>}
        </div>
      </details>
      {onDismiss && <button className={css.libraryIcon} aria-label={t('Close document library')} onClick={onDismiss}>×</button>}
    </div>
    <div className={css.librarySearch}>
      <EditorIcon name="search" />
      <input ref={searchInput} type="search" aria-label={t('Find a document')} placeholder={t('Search documents')} title={t('Search all document text')} value={query.text} onChange={event => change({ text: event.target.value })} />
      <button ref={filterButton} className={css.libraryIcon} aria-label={t('Search filters')} title={t('Search filters')} aria-expanded={filtering} aria-controls={filterId} data-active={filters.length > 0} onClick={() => setFiltering(value => !value)}><EditorIcon name="settings" /></button>
    </div>
    <div className={css.libraryControls}>
      <select aria-label={t('Show documents')} value={group} onChange={event => { setGroup(event.target.value as typeof group); setQuery(previous => ({ ...previous, offset: 0 })); setLimit(100) }}>
        <option value="all">{t('All documents')}</option><option value="recent">{t('Recent documents')}</option><option value="favorites">{t('Favorites')}</option>
      </select>
    </div>
    {!filtering && filters.length > 0 && <div className={css.activeFilters} aria-label={t('Active document filters')}><span>{filters.join(' · ')}</span><button className={css.libraryIcon} aria-label={t('Clear filters')} title={t('Clear filters')} onClick={clear}>×</button></div>}
    <div id={filterId} className={css.searchFilters} hidden={!filtering}>
      <label>{t('Folder')}<select aria-label={t('Folder')} value={folder} onChange={event => { onFolder(event.target.value); change({ offset: 0 }) }}><option value="">{t('All folders')}</option>{folders.map(path => <option key={path} value={path}>{path === '.' ? t('Workspace root') : path}</option>)}</select></label>
      <small>{t('Property dates include Markdown. Modified dates apply to structured documents.')}</small>
      <label>{t('Content type')}<select value={query.reuse ?? ''} onChange={event => change({ reuse: event.target.value ? event.target.value as 'template' | 'fragment' : undefined })}><option value="">{t('All documents')}</option><option value="template">{t('Templates')}</option><option value="fragment">{t('Fragments')}</option></select></label>
      <label>{t('Tag')}<input value={query.tag ?? ''} onChange={event => change({ tag: event.target.value })} /></label>
      <label>{t('Property name')}<input list={propertyNamesId} value={query.property ?? ''} maxLength={128} onChange={event => {
        const name = event.target.value
        change({ property: name, propertyValue: undefined, propertyDate: Object.hasOwn(definitions, name) && definitions[name]?.type === 'date' ? {} : undefined })
      }} /></label>
      <datalist id={propertyNamesId}>{Object.keys(definitions).map(name => <option key={name} value={name} />)}</datalist>
      {query.property && <>
        <label>{t('Property filter')}<select aria-label={t('Property filter')} value={query.propertyDate ? 'date' : 'text'} onChange={event => change({ propertyValue: undefined, propertyDate: event.target.value === 'date' ? {} : undefined })}>
          <option value="text">{t('Property contains')}</option><option value="date">{t('Calendar date')}</option>
        </select></label>
        {query.propertyDate ? <>
          <label>{t('Property date from')}<input type="date" min="0001-01-01" max="9999-12-31" value={query.propertyDate.after ?? ''} onChange={event => { if (event.target.validity.valid) change({ propertyDate: { ...query.propertyDate, after: event.target.value } }) }} /></label>
          <label>{t('Property date through')}<input type="date" min="0001-01-01" max="9999-12-31" value={query.propertyDate.before ?? ''} onChange={event => { if (event.target.validity.valid) change({ propertyDate: { ...query.propertyDate, before: event.target.value } }) }} /></label>
        </> : <label>{t('Property contains')}<input value={query.propertyValue ?? ''} maxLength={1000} onChange={event => change({ propertyValue: event.target.value })} /></label>}
      </>}
      <label>{t('Modified after')}<input type="date" value={query.updatedAfter ?? ''} onChange={event => change({ updatedAfter: event.target.value })} /></label>
      <label>{t('Modified before')}<input type="date" value={query.updatedBefore ?? ''} onChange={event => change({ updatedBefore: event.target.value })} /></label>
      <button onClick={clear}>{t('Clear filters')}</button>
    </div>
    {searching && <small role="status">{busy ? t('Searching…') : t('{count} matching documents', { count: result?.total ?? 0 })}</small>}
    {selecting && <div className={css.librarySelection}>
      <span role="status">{t('{count} documents selected', { count: selected.length })}</span>
      <button disabled={disabled || busy || !visible.length} onClick={() => setSelected(visible.slice(0, 100).map(note => note.path))}>{t(visible.length > 100 ? 'Select first 100 documents' : 'Select visible documents')}</button>
      {onMoveSelection && <button disabled={disabled || busy || !selected.length} onClick={() => onMoveSelection([...selected])}>{t('Move selected…')}</button>}
      <button disabled={disabled || busy || !selected.length} onClick={() => onTrashSelection?.([...selected])}>{t('Move selected to Trash')}</button>
      <button onClick={() => { setSelecting(false); setSelected([]) }}>{t('Done selecting')}</button>
    </div>}
    {visible.map(note => <div key={note.id} className={css.libraryEntry}>
      {selecting && <input type="checkbox" checked={selected.includes(note.path)} disabled={disabled || busy || selected.length >= 100 && !selected.includes(note.path)} aria-label={t('Select {path}', { path: note.path })} onChange={() => toggle(note.path)} />}
      <button data-document-drop-path={note.path} className={css.noteRow} disabled={disabled || selecting && selected.length >= 100 && !selected.includes(note.path)} aria-current={activePath === note.path ? 'page' : undefined} onClick={event => { if (onTrashSelection && (selecting || event.ctrlKey || event.metaKey || event.shiftKey)) toggle(note.path, event.shiftKey); else onOpen(note.path) }}>
      <strong title={state.current?.document.id === note.id ? state.current.document.title : note.title}>{state.navigation.favorites.includes(note.id) && <span aria-label={t('Favorite')}>☆ </span>}{state.current?.document.id === note.id ? state.current.document.title : note.title}</strong>
      {note.reuse && <small>{t(note.reuse === 'template' ? 'Template' : 'Fragment')}</small>}
      {query.text?.trim() && <small className={css.libraryExcerpt} title={note.excerpt}>{note.excerpt}</small>}
      <small className={css.libraryPath} title={note.path}>{note.path}</small>
    </button></div>)}
    {!busy && !rows.length && <p className={css.help}>{t('No documents match.')}</p>}
    {!searching && rows.length > limit && <button onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}
    {searching && result && result.total > (query.offset ?? 0) + result.notes.length && <button disabled={busy} onClick={() => setQuery(previous => ({ ...previous, offset: (previous.offset ?? 0) + result.notes.length }))}>{t('Next results')}</button>}
    {searching && (query.offset ?? 0) > 0 && <button disabled={busy} onClick={() => setQuery(previous => ({ ...previous, offset: Math.max(0, (previous.offset ?? 0) - 100) }))}>{t('Previous results')}</button>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {[...state.listErrors, ...result?.errors.map(row => row.path + ': ' + row.message) ?? []].filter((value, index, all) => all.indexOf(value) === index).map(message => {
      const colon = message.indexOf(': ')
      return <p key={message} role="alert">{colon < 0 ? t(message as MessageKey, {} as never) : <>{message.slice(0, colon)}: {t(message.slice(colon + 2) as MessageKey, {} as never)}</>}</p>
    })}
  </nav>
}

export function DocumentSwitcher({ notes, t, close, open }: { notes: DocumentSession; t: Translate; close(): void; open(path: string): void }) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const [text, setText] = useState(''), [selection, select] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null)
  useEffect(() => { dialog.current?.showModal(); input.current?.focus() }, [])
  const entries = notes.libraryEntries()
  const all = text.trim() ? entries.filter(note => (note.title + '\n' + note.path).toLocaleLowerCase().includes(text.toLocaleLowerCase()))
    : [...state.navigation.recents.map(id => entries.find(note => note.id === id)).filter((note): note is NoteSummary => !!note), ...entries.filter(note => !state.navigation.recents.includes(note.id))]
  const rows = all.slice(0, 50), active = Math.min(selection, Math.max(0, rows.length - 1))
  useEffect(() => { dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [active])
  const choose = (note: NoteSummary) => { open(note.path); close() }
  return <dialog ref={dialog} className={css.switcher} aria-label={t('Switch document')} onCancel={close} onClick={event => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close() } }}>
    <div className={css.switcherHeader}>
      <input ref={input} role="combobox" aria-label={t('Find a document by title')} aria-expanded="true" aria-controls="rove-document-switch-results" aria-activedescendant={rows[active] ? 'rove-document-option-' + rows[active]!.id : undefined} value={text} placeholder={t('Find a document by title')} onChange={event => { setText(event.target.value); select(0) }} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); select(value => Math.max(0, Math.min(rows.length - 1, value + (event.key === 'ArrowDown' ? 1 : -1)))) }
        if (event.key === 'Enter' && rows[active]) { event.preventDefault(); choose(rows[active]!) }
      }} />
      <button onClick={close} aria-label={t('Close document switcher')}>×</button>
    </div>
    <div role="listbox" id="rove-document-switch-results" aria-label={t('Documents')} className={css.switcherResults}>
      {rows.map((note, index) => <button role="option" id={'rove-document-option-' + note.id} aria-selected={index === active} key={note.id} onClick={() => choose(note)}><strong>{note.title}</strong><small>{note.path}</small></button>)}
    </div>
    {!rows.length && <p>{t('No documents match.')}</p>}
  </dialog>
}
