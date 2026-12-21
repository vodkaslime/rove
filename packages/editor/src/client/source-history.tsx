import { HistoryCleanupPanel } from './history-cleanup.js'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { EditorState, Text } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { syntaxHighlighting } from '@codemirror/language'
import { MergeView, unifiedMergeView } from '@codemirror/merge'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { editorAppearance, editorHighlights, type EditorController, type Preferences } from './controller.js'
import { languageSupport } from './languages.js'
import { normalizedSource } from './source-text.js'
import type { SourceHistoryEntry, SourceHistoryList } from '../shared/source-history.js'
import css from './source-history.module.css'
import code from './code-surface.module.css'

type Selection = Awaited<ReturnType<EditorController['historyRevision']>>
function Comparison({ selected, prefs, t }: { selected: Selection; prefs: Preferences; t: Translate }) {
  const area = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 720px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 720px)'), changed = () => setNarrow(query.matches)
    query.addEventListener('change', changed); changed()
    return () => query.removeEventListener('change', changed)
  }, [])
  useEffect(() => {
    const config = (text: string, label: string) => ({ doc: Text.of(normalizedSource(text).split('\n')), extensions: [
      EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0' }),
      editorAppearance({ ...prefs, lineNumbers: false, highlightLine: false, foldGutter: false, lineWrapping: true }), lineNumbers(),
      languageSupport('history.md', 'markdown'), syntaxHighlighting(editorHighlights),
    ] })
    if (narrow) {
      const heading = document.createElement('h4'); heading.textContent = t('Changes from saved version'); area.current!.append(heading)
      const current = config(selected.expected.text, t('Current document'))
      const view = new EditorView({ parent: area.current!, ...current, extensions: [...current.extensions, unifiedMergeView({ original: Text.of(normalizedSource(selected.revision.text).split('\n')), mergeControls: false, highlightChanges: true, syntaxHighlightDeletions: false })] })
      return () => { view.destroy(); area.current?.replaceChildren() }
    }
    const merge = new MergeView({ parent: area.current!, a: config(selected.revision.text, t('Saved version')), b: config(selected.expected.text, t('Current document')), highlightChanges: true, gutter: true })
    for (const [view, title] of [[merge.a, t('Saved version')], [merge.b, t('Current document')]] as const) {
      const heading = document.createElement('h4'); heading.textContent = title; view.dom.before(heading)
    }
    return () => { merge.destroy(); area.current?.replaceChildren() }
  }, [selected, prefs, t, narrow])
  return <div ref={area} className={`${css.comparison} ${code.surface}`} aria-label={t('Version comparison')} />
}

const reason = { save: 'Saved locally', 'before-save': 'Before file change', draft: 'Unsaved draft', move: 'Before file move' } as const
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
export function SourceHistoryDialog({ editor, t, close }: { editor: EditorController; t: Translate; close(): void }) {
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot), [initial] = useState(state)
  const dialog = useRef<HTMLDialogElement>(null), nav = useRef<HTMLElement>(null), mounted = useRef(false)
  const [history, setHistory] = useState<SourceHistoryList & { nextOffset: number }>(), [selected, setSelected] = useState<Selection>()
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [cleanup, setCleanup] = useState(false), [cleaning, setCleaning] = useState(false)
  const cleanupTrigger = useRef<HTMLButtonElement>(null)
  const contextChanged = !state.active || state.documentId !== initial.documentId || state.path !== initial.path
  const stale = contextChanged || !!selected && !editor.matchesHistory(selected.expected)
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('')
    try { await work() } catch (error) { if (mounted.current) setError(detail(error)) }
    finally { if (mounted.current) setBusy(false) }
  }
  const load = async (append = false) => {
    const offset = append ? history?.nextOffset ?? 0 : 0, next = await editor.sourceHistory(initial.path, offset)
    // A new outside checkpoint can shift offset pages. Retain unique rows while
    // advancing by the actual page size; Refresh discovers new leading entries.
    if (mounted.current) setHistory(previous => ({ ...next, nextOffset: offset + next.entries.length,
      entries: append && previous ? [...new Map([...previous.entries, ...next.entries].map(entry => [entry.key, entry])).values()] : next.entries }))
  }
  useEffect(() => {
    mounted.current = true; dialog.current?.showModal(); void run(() => load())
    return () => { mounted.current = false }
  }, [editor])
  useEffect(() => {
    const element = nav.current
    if (!element) return
    const reveal = () => {
      const button = element.querySelector<HTMLElement>('button[aria-current=true]')
      if (!button) return
      const a = element.getBoundingClientRect(), b = button.getBoundingClientRect()
      element.scrollBy({ left: b.left < a.left ? b.left - a.left : b.right > a.right ? b.right - a.right : 0, top: b.top < a.top ? b.top - a.top : b.bottom > a.bottom ? b.bottom - a.bottom : 0 })
    }
    reveal(); const observer = new ResizeObserver(reveal); observer.observe(element)
    return () => observer.disconnect()
  }, [selected, t])
  const choose = (entry: SourceHistoryEntry) => run(async () => {
    setSelected(undefined)
    const next = await editor.historyRevision(entry.key)
    if (mounted.current) setSelected(next)
  })
  const keep = () => run(async () => {
    await editor.keepHistory()
    if (!mounted.current) return
    setSelected(undefined); setNotice('Current content kept in version history.'); await load()
  })
  const restore = () => run(async () => {
    if (!selected) return
    await editor.restoreHistory(selected.revision, selected.expected)
    if (!mounted.current) return
    setSelected(undefined); setNotice(state.autoSave ? 'Document version restored.' : 'Version restored as an unsaved draft.'); await load()
  })
  const different = selected && selected.revision.text !== selected.expected.text
  const sourceOnly = selected && different && normalizedSource(selected.revision.text) === normalizedSource(selected.expected.text)
  const download = () => {
    if (!selected) return
    const url = URL.createObjectURL(new Blob([selected.revision.originalText], { type: 'text/markdown;charset=utf-8' })), link = document.createElement('a')
    link.href = url; link.download = selected.revision.path.split('/').at(-1) || 'history.md'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <dialog ref={dialog} className={css.dialog} aria-label={t('Version history')} onCancel={event => { if (busy || cleaning) event.preventDefault(); else close() }}>
    <header><div><strong>{t('Version history')}</strong><small title={initial.path}>{initial.path}</small></div><button disabled={busy || cleaning} aria-label={t('Close version history')} onClick={close}>×</button></header>
    {cleanup ? <HistoryCleanupPanel access={editor} path={initial.path} t={t} disabled={contextChanged} busyChanged={setCleaning} changed={() => { setSelected(undefined); void load().catch(error => { if (mounted.current) setError(detail(error)) }) }} /> : <div className={css.body}>
      <nav ref={nav} aria-label={t('Saved versions')}>
        {history?.entries.map(entry => <button key={entry.key} disabled={busy || contextChanged} aria-current={selected?.revision.key === entry.key ? 'true' : undefined} onClick={() => void choose(entry)}>
          <time dateTime={entry.capturedAt}>{new Date(entry.capturedAt).toLocaleString()}</time><small>{t(reason[entry.reason])}</small><span>{entry.excerpt || t('This document is empty.')}</span>
        </button>)}
        {!history && !error && <p role="status">{t('Loading…')}</p>}
        {history && !history.entries.length && <p>{t('No earlier versions yet.')}</p>}
        {history && history.nextOffset < history.total && <button disabled={busy} onClick={() => void run(() => load(true))}>{t('Load more versions')}</button>}
      </nav>
      <section className={css.preview}>
        {selected ? <>
          {selected.revision.path !== initial.path && <p>{t(selected.revision.text === selected.revision.originalText
            ? 'This version predates a file move. Its links are unchanged.'
            : 'This version predates a file move. Relative links are adjusted for the current location.')}</p>}
          {sourceOnly && <p role="status">{t('Only line endings differ. Restoring preserves the saved file bytes.')}</p>}
          {!different && <p role="status">{t('This version matches the current document.')}</p>}
          <Comparison selected={selected} prefs={state.settings.value} t={t} />
        </> : <p className={css.empty}>{t('Select a version to compare.')}</p>}
      </section>
    </div>}
    {!cleanup && <div className={css.messages} aria-live="polite">
      <p>{t(state.autoSave ? 'Restoring keeps your current content in history and saves the restored file. You can undo the change.' : 'Automatic saving is off. Restoring keeps your current content in history and leaves the restored version as an unsaved draft.')}</p>
      {stale && !error && <p role="alert">{t('The file history comparison changed. Select the version again.')}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      {notice && <p role="status">{t(notice as MessageKey, {} as never)}</p>}
      {!!selected?.revision.unresolved.length && <details><summary>{t('{count} unresolved links will stay unchanged', { count: selected.revision.unresolved.length })}</summary>{selected.revision.unresolved.map((link, index) => <p key={index}>{link}</p>)}</details>}
      {!!history?.errors.length && <details><summary>{t('Some history snapshots could not be read.')}</summary>{history.errors.map((error, index) => <p key={index}>{t(error as MessageKey, {} as never)}</p>)}</details>}
    </div>}
    <footer><button ref={cleanupTrigger} disabled={busy || cleaning} onClick={() => { setCleanup(value => !value); requestAnimationFrame(() => cleanupTrigger.current?.focus()) }}>{t(cleanup ? 'Back to version history' : 'Manage version history')}</button>{!cleanup && <><button disabled={busy || contextChanged} onClick={() => void keep()}>{t('Keep current content')}</button><button disabled={busy} onClick={() => void run(async () => { setSelected(undefined); await load() })}>{t('Refresh')}</button>{selected && <button disabled={busy} onClick={download}>{t('Download saved source')}</button>}<button className={css.restore} disabled={state.reading || busy || stale || !different} onClick={() => void restore()}>{t('Restore this version')}</button></>}</footer>
  </dialog>
}
