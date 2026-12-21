import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { DocumentTrash, TrashSelectionFile, TrashSelectionResult } from '../shared/files.js'
import css from './document.module.css'
import { DocumentTrashCleanup } from './trash-cleanup.js'
import type { EditorController } from './controller.js'
import { RetainedHistories } from './retained-histories.js'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)

export function DocumentLocation({ notes, t, folder, createFolder, close, created }: {
  notes: DocumentSession; t: Translate; folder: string; createFolder: boolean; close(): void; created(path: string): void;
}) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot), current = state.current
  const [parent, setParent] = useState(createFolder ? folder : current?.path.slice(0, current.path.lastIndexOf('/')) ?? folder)
  const [name, setName] = useState(createFolder ? '' : current?.path.split('/').at(-1)?.replace(/\.rove\.json$/, '') ?? '')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null)
  useEffect(() => { dialog.current?.showModal(); input.current?.focus(); input.current?.select() }, [])
  const submit = async () => {
    setBusy(true); setError('')
    try {
      const path = parent + '/' + name.trim() + (createFolder ? '' : '.rove.json')
      if (!name.trim() || name.includes('/')) throw new Error('Enter a single file or folder name.')
      if (createFolder) { await notes.createFolder(path); created(path) }
      else { await notes.relocate(path); created(parent) }
      close()
    } catch (error) { setError(detail(error)) } finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t(createFolder ? 'New document folder' : 'Move or rename document')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <header><strong>{t(createFolder ? 'New document folder' : 'Move or rename document')}</strong><button type="button" disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
      <label>{t(createFolder ? 'Folder name' : 'File name')}<input ref={input} value={name} required maxLength={160} disabled={busy} onChange={event => setName(event.target.value)} /></label>
      <label>{t('Location')}<select aria-label={t('Location')} disabled={busy} value={parent} onChange={event => setParent(event.target.value)}>{[...new Set([parent, ...state.folders])].map(path => <option key={path} value={path}>{path}</option>)}</select></label>
      {!createFolder && <p className={css.help}>{t('The .rove.json extension is added automatically. Attachments and history stay with the document.')}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button type="submit" disabled={busy || !name.trim()}>{busy ? t('Working…') : t(createFolder ? 'Create folder' : 'Apply location')}</button></footer>
    </form>
  </dialog>
}

export function DocumentTrashPanel({ notes, editor, t, close, opened }: { notes: DocumentSession; editor?: EditorController; t: Translate; close(): void; opened?(path: string | undefined, kind: 'document' | 'markdown'): Promise<void> | void }) {
  const [managing, setManaging] = useState(false)
  const [result, setResult] = useState<DocumentTrash>({ entries: [], errors: [] }), [selected, select] = useState(''), [destination, setDestination] = useState('')
  const [busy, setBusy] = useState(true), [error, setError] = useState(''), [restored, setRestored] = useState(false)
  const refresh = async () => { setBusy(true); setError(''); try { setResult(await notes.trash()) } catch (error) { setError(detail(error)) } finally { setBusy(false) } }
  useEffect(() => { let live = true; void notes.trash().then(value => { if (live) setResult(value) }).catch(error => { if (live) setError(detail(error)) }).finally(() => { if (live) setBusy(false) }); return () => { live = false } }, [notes])
  const restore = async () => {
    const entry = result.entries.find(entry => entry.key === selected)
    if (!entry) return
    setBusy(true); setError('')
    try { const path = await notes.restoreTrash(entry, destination); select(''); setRestored(true); setResult(await notes.trash()); await opened?.(path, entry.kind ?? 'document') }
    catch (error) { setError(detail(error)) } finally { setBusy(false) }
  }
  const captured = async () => {
    const entry = result.entries.find(entry => entry.key === selected)
    if (!entry) return
    setBusy(true); setError('')
    try {
      const blob = await notes.capturedTrashFile(entry.key), url = URL.createObjectURL(blob), anchor = document.createElement('a')
      anchor.href = url; anchor.download = entry.originalPath.split('/').at(-1)!; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) { setError(detail(error)) } finally { setBusy(false) }
  }
  return <aside className={css.settings} aria-label={t('Document Trash')}>
    <header><strong>{t('Document Trash')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    {managing ? <DocumentTrashCleanup access={notes} t={t} busyChanged={setBusy} changed={() => { select(''); setRestored(false) }} /> : <>
    <p className={css.help}>{t('Documents in Trash keep their attachments and history. Restore them whenever you need them.')}</p>
    <div className={css.trashList}>{result.entries.map(entry => <button key={entry.key} disabled={busy} aria-pressed={selected === entry.key} onClick={() => { select(entry.key); setDestination(entry.completedPath ?? entry.originalPath); setError(''); setRestored(false) }}>
      <strong>{entry.title}</strong><small>{entry.originalPath}</small><time dateTime={entry.deletedAt}>{new Date(entry.deletedAt).toLocaleString()}</time>
      {entry.interrupted && <small>{t('Recovered from an interrupted file operation')}</small>}
      {entry.capturedChanged && <small>{t('The captured file contains later outside changes.')}</small>}
    </button>)}</div>
    {!busy && !result.entries.length && <p className={css.help}>{t('Trash is empty.')}</p>}
    {selected && <form className={css.restoreForm} onSubmit={event => { event.preventDefault(); void restore() }}>
      <label>{t('Restore location')}<input required value={destination} disabled={busy} onChange={event => setDestination(event.target.value)} /></label>
      <p className={css.help}>{t('Choose another location if the original name is already in use.')}</p>
      {result.entries.find(entry => entry.key === selected)?.kind === 'markdown' && <p className={css.help}>{t('Restoring Markdown elsewhere updates its relative references. Links from other documents keep their original destination.')}</p>}
      {result.entries.find(entry => entry.key === selected)?.kind === 'markdown' && <button type="button" disabled={busy} onClick={() => void captured()}>{t('Download captured original')}</button>}
      {result.entries.find(entry => entry.key === selected)?.capturedChanged && <p className={css.help}>{t('Restoration uses the reviewed version. Download the captured file to keep later outside changes.')}</p>}
      <button disabled={busy} type="submit">{busy ? t('Working…') : t('Restore document')}</button>
    </form>}
    {restored && <p role="status">{t('Document restored.')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {result.errors.map(error => <p key={error} role="alert">{error}</p>)}
    <button disabled={busy} onClick={() => void refresh()}>{t('Refresh Trash')}</button>
    </>}
    <button disabled={busy} onClick={() => { setManaging(value => !value); if (managing) void refresh() }}>{t(managing ? 'Back to document Trash' : 'Manage document Trash')}</button>
    {editor && <RetainedHistories editor={editor} t={t} disabled={!editor.getSnapshot().active} busyChanged={setBusy} />}
  </aside>
}

export function DocumentTrashSelection({ notes, paths, t, close, completed }: { notes: DocumentSession; paths: string[]; t: Translate; close(): void; completed(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [files, setFiles] = useState<TrashSelectionFile[]>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<TrashSelectionResult>()
  const preview = async () => {
    setBusy(true); setError(''); setFiles(undefined); setResult(undefined)
    try { setFiles(await notes.previewTrashSelection(paths)) } catch (error) { setError(detail(error)) } finally { setBusy(false) }
  }
  useEffect(() => { dialog.current?.showModal(); void preview() }, [])
  const remove = async () => {
    if (!files) return
    setBusy(true); setError('')
    try { const result = await notes.trashSelection(files); setResult(result); setFiles(undefined); if (!result.errors.length) completed() }
    catch (error) { setError(detail(error)); setFiles(undefined) } finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t('Move selected documents to Trash')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Move selected documents to Trash')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Documents and their attachments remain recoverable. Each file is removed separately; failures keep the remaining documents.')}</p>
    <ul className={css.selectionPreview}>{(files ?? paths.map(path => ({ path, title: path }))).map(file => <li key={file.path}><strong>{file.title}</strong><small>{file.path}</small></li>)}</ul>
    {result && <p role="status">{t('{count} documents moved to Trash', { count: result.removed.length })}</p>}
    {result?.errors.map(row => <p key={row.path} role="alert">{row.path}: {t(row.message as MessageKey, {} as never)}</p>)}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    <footer><button disabled={busy} onClick={close}>{t('Cancel')}</button>{result ? <button disabled={busy} onClick={completed}>{t('Open Trash')}</button> : <button disabled={busy} onClick={() => void (files ? remove() : preview())}>{busy ? t('Working…') : files ? t('Move selected to Trash') : t('Refresh selection')}</button>}</footer>
  </dialog>
}
