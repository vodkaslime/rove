import { HistoryCleanupPanel } from './history-cleanup.js'
import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { documentText, type Json, type NoteDocument } from '../shared/document.js'
import { compareDocuments, type BlockDifference, type HistoryEntry, type HistoryRevision } from '../shared/library.js'
import type { DocumentSession } from './documents.js'
import type { DocumentEditor } from './document-blocks.js'
import { createPreviewEditor, DocumentPreview } from './document-preview.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation } from './document-context.js'
import { historyDiffPlugin } from './document-history-diff.js'
import shared from './document.module.css'
import css from './document-history.module.css'

interface Selection { revision: HistoryRevision; document: NoteDocument; expected: { documentId: string; version: string; revision: number } }
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const kindLabel = (row: BlockDifference) => row.kind === 'added' ? 'Added block' : row.kind === 'removed' ? 'Removed block' : row.kind === 'moved' ? 'Moved block' : 'Changed block'
const valueText = (value: Json): string => value === null ? 'null' : typeof value === 'string' ? value : Array.isArray(value) ? value.map(valueText).join(', ') : typeof value === 'object' ? Object.entries(value).map(([name, child]) => name + ': ' + valueText(child)).join('\n') : String(value)

export class PreviewBoundary extends Component<{ children: ReactNode; t: Translate }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <p role="alert">{this.props.t('This version could not be rendered. Its saved data is available below.')}</p> : this.props.children }
}

function RichComparison({ selected, difference, change, notes, t, language, theme }: {
  selected: Selection; difference: ReturnType<typeof compareDocuments>; change?: BlockDifference;
  notes: DocumentSession; t: Translate; language: string; theme: 'dark' | 'light';
}) {
  const area = useRef<HTMLDivElement>(null), [side, setSide] = useState<'before' | 'after'>('after')
  const editors = useMemo(() => {
    let before: DocumentEditor | undefined, after: DocumentEditor | undefined
    try {
      before = createPreviewEditor(selected.revision.document, notes, language, [historyDiffPlugin(() => after?.prosemirrorState.doc, difference, 'before')])
      after = createPreviewEditor(selected.document, notes, language, [historyDiffPlugin(() => before?.prosemirrorState.doc, difference, 'after')])
      return { before, after }
    } catch (error) { before?.unmount(); after?.unmount(); throw error }
  }, [selected, notes, language, difference])
  useEffect(() => () => { editors.before.unmount(); editors.after.unmount() }, [editors])
  useEffect(() => {
    if (!change) return
    const frame = requestAnimationFrame(() => {
      for (const panel of area.current?.querySelectorAll<HTMLElement>('[data-version]') ?? []) {
        panel.querySelector(`[data-id="${CSS.escape(change.id)}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest' })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [change, editors, side])
  return <>
    <div className={css.sideSwitch} role="group" aria-label={t('Version comparison')}>
      <button aria-pressed={side === 'before'} onClick={() => setSide('before')}>{t('Saved version')}</button>
      <button aria-pressed={side === 'after'} onClick={() => setSide('after')}>{t('Current document')}</button>
    </div>
    <div ref={area} className={`${shared.reviewColumns} ${css.columns}`} data-visible-side={side}>
      <section data-version="before" aria-label={t('Saved version')}><h3>{t('Saved version')}</h3><DocumentPreview document={selected.revision.document} editor={editors.before} notes={notes} t={t} language={language} theme={theme} /></section>
      <section data-version="after" aria-label={t('Current document')}><h3>{t('Current document')}</h3><DocumentPreview document={selected.document} editor={editors.after} notes={notes} t={t} language={language} theme={theme} /></section>
    </div>
  </>
}

export function DocumentHistory({ notes, t, language, theme, previewAttachment, close }: {
  notes: DocumentSession; t: Translate; language: string; theme: 'dark' | 'light'; previewAttachment(path: string): void; close(): void;
}) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot), [initial] = useState(state.current!)
  const [entries, setEntries] = useState<HistoryEntry[]>([]), [errors, setErrors] = useState<string[]>([])
  const [selected, setSelected] = useState<Selection>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [changeIndex, setChangeIndex] = useState(0), [refresh, setRefresh] = useState(0), [showData, setShowData] = useState(false)
  const [cleanup, setCleanup] = useState(false), [cleaning, setCleaning] = useState(false)
  const cleanupTrigger = useRef<HTMLButtonElement>(null)
  const mounted = useRef(false), dialog = useRef<HTMLDialogElement>(null), versions = useRef<HTMLElement>(null)
  const current = state.documents[initial.document.id]
  const changedContext = !current || current.current.path !== initial.path || state.current?.document.id !== initial.document.id
  const difference = useMemo(() => selected ? compareDocuments(selected.revision.document, selected.document) : undefined, [selected])
  const stale = changedContext || !!selected && (current!.dirty || current!.revision !== selected.expected.revision || current!.current.version !== selected.expected.version)
  const undo = current?.historyUndo?.revision === current?.revision && !!current?.historyUndo
  const media = useMemo(() => ({ notes, preview: previewAttachment }), [notes, previewAttachment])
  useEffect(() => { mounted.current = true; dialog.current?.showModal(); return () => { mounted.current = false } }, [])
  useEffect(() => { let live = true
    void notes.history(initial.path).then(value => { if (live) { setEntries(value.entries); setErrors(value.errors) } }).catch(error => { if (live) setError(detail(error)) })
    return () => { live = false }
  }, [notes, initial.path, refresh])
  useEffect(() => {
    const nav = versions.current
    if (!nav) return
    const reveal = () => nav.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const observer = new ResizeObserver(reveal); observer.observe(nav); reveal()
    return () => observer.disconnect()
  }, [selected?.revision.key, entries])
  const run = async (work: () => Promise<void>) => {
    if (busy || changedContext) return
    setBusy(true); setError(''); setNotice('')
    try { await work() } catch (error) { if (mounted.current) setError(detail(error)) }
    finally { if (mounted.current) setBusy(false) }
  }
  const preview = (entry: HistoryEntry) => run(async () => {
    setSelected(undefined); setShowData(false)
    await notes.flush(initial.document.id)
    if (!mounted.current) return
    const snapshot = notes.getSnapshot(), record = snapshot.current
    if (!record || record.document.id !== initial.document.id || record.path !== initial.path || snapshot.dirty || snapshot.saving) throw new Error('Save the current document before previewing a restoration.')
    const document = structuredClone(record.document), expected = { documentId: record.document.id, version: record.version, revision: snapshot.revision }
    const revision = await notes.historyRevision(initial.path, entry.key)
    if (mounted.current) { setSelected({ revision, document, expected }); setChangeIndex(0) }
  })
  const restore = () => run(async () => {
    if (!selected || stale) return
    await notes.restoreRevision(selected.revision, selected.expected)
    if (mounted.current) { setSelected(undefined); setNotice('Document version restored.'); setRefresh(value => value + 1) }
  })
  const undoRestore = () => run(async () => {
    await notes.undoHistory(initial.document.id, current!.revision)
    if (mounted.current) { setSelected(undefined); setNotice('Restoration undone.'); setRefresh(value => value + 1) }
    await notes.flush(initial.document.id)
    const saved = notes.document(initial.document.id)
    if (saved?.dirty) throw new Error(saved.error || 'Changes pending')
  })
  const change = difference?.blocks[changeIndex]
  const count = difference?.blocks.length ?? 0
  return <dialog ref={dialog} className={`${shared.locationDialog} ${css.dialog}`} aria-label={t('Version history')} onCancel={event => { if (busy || cleaning) event.preventDefault(); else close() }}>
    <header><strong>{t('Version history')}</strong><button aria-label={t('Close document panel')} disabled={busy || cleaning} onClick={close}>×</button></header>
    {!cleanup && <p className={css.help}>{t('Compare saved content without changing your document. A restoration can be undone until the next edit.')}</p>}
    {cleanup ? <HistoryCleanupPanel access={notes} path={initial.path} t={t} disabled={changedContext} busyChanged={setCleaning} changed={() => { setSelected(undefined); setRefresh(value => value + 1) }} /> : <div className={css.body}>
      <nav ref={versions} aria-label={t('Saved versions')}>
        {entries.map(entry => <button disabled={busy || changedContext} key={entry.key} aria-current={selected?.revision.key === entry.key ? 'true' : undefined} onClick={() => void preview(entry)}>
          <time dateTime={entry.updatedAt}>{new Date(entry.updatedAt).toLocaleString(language)}</time><strong>{entry.title}</strong><small>{entry.excerpt}</small>
        </button>)}
        {!entries.length && <p>{t('No earlier versions yet.')}</p>}
      </nav>
      <div className={css.preview}>
        {difference && selected ? <>
          {count > 0 && <div className={css.changes}>
            <button aria-label={t('Previous change')} onClick={() => setChangeIndex((changeIndex + count - 1) % count)}>↑</button>
            <select aria-label={t('Changed blocks')} value={changeIndex} onChange={event => setChangeIndex(Number(event.target.value))}>
              {difference.blocks.map((row, index) => <option key={row.id} value={index}>{index + 1}/{count} · {t(kindLabel(row))} · {documentText([row.after ?? row.before!]).slice(0, 65) || (row.after ?? row.before!).type}</option>)}
            </select>
            <button aria-label={t('Next change')} onClick={() => setChangeIndex((changeIndex + 1) % count)}>↓</button>
          </div>}
          {change?.moved && <p className={css.help}>{t('Moved block')}: {change.beforeLocation?.path.join('.')} → {change.afterLocation?.path.join('.')}</p>}
          {!!difference.metadata.length && <details className={css.metadata} open={!count}><summary>{t('Document details changed')}</summary>
            <table><thead><tr><th scope="col">{t('Properties')}</th><th scope="col">{t('Saved version')}</th><th scope="col">{t('Current document')}</th></tr></thead><tbody>
              {difference.metadata.map(row => <tr key={row.name}><th scope="row">{row.name === 'title' ? t('Document title') : row.name === 'tags' ? t('Tags') : row.name === 'properties' ? t('Properties') : row.name === 'reuse' ? t('Reusable content') : row.name}</th><td>{!row.beforePresent ? t('None') : row.name === 'reuse' && row.before ? t(row.before === 'template' ? 'Template' : 'Fragment') : valueText(row.before)}</td><td>{!row.afterPresent ? t('None') : row.name === 'reuse' && row.after ? t(row.after === 'template' ? 'Template' : 'Fragment') : valueText(row.after)}</td></tr>)}
            </tbody></table>
          </details>}
          <DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentMedia.Provider value={media}><DocumentTranslation.Provider value={t}>
            <PreviewBoundary key={selected.revision.key + ':' + selected.expected.revision} t={t}><RichComparison selected={selected} difference={difference} change={change} notes={notes} t={t} language={language} theme={theme} /></PreviewBoundary>
          </DocumentTranslation.Provider></DocumentMedia.Provider></DocumentAppearance.Provider>
          {!count && !difference.metadata.length && <p>{t('This version matches the current document.')}</p>}
          <details className={css.data} open={showData} onToggle={event => setShowData(event.currentTarget.open)}><summary>{t('View saved document data')}</summary>{showData && <pre>{JSON.stringify(selected.revision.document, null, 2)}</pre>}</details>
        </> : <p className={css.help}>{t(busy ? 'Working…' : 'Select a version to compare.')}</p>}
      </div>
    </div>}
    <footer>
      <div>{stale && selected && <p role="status">{t('The document changed. Select a version again to refresh the comparison.')}</p>}
        {notice && <p role="status">{t(notice as MessageKey, {} as never)}</p>}
        {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}{errors.map(error => <p key={error} role="alert">{error}</p>)}
      </div>
      <button ref={cleanupTrigger} disabled={busy || cleaning} onClick={() => { setCleanup(value => !value); requestAnimationFrame(() => cleanupTrigger.current?.focus()) }}>{t(cleanup ? 'Back to version history' : 'Manage version history')}</button>
      {!cleanup && undo && <button disabled={busy || changedContext || current?.saving || current?.loading || current?.conflict} onClick={() => void undoRestore()}>{t('Undo restoration')}</button>}
      {!cleanup && selected && <button disabled={busy || stale || current?.loading || !count && !difference?.metadata.length} onClick={() => void restore()}>{t('Restore this version')}</button>}
    </footer>
  </dialog>
}
