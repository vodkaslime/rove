import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { EditorController } from './controller.js'
import type { MarkdownMoveRecovery } from '../shared/markdown-relocation.js'
import { libraryFileId } from '../shared/markdown-library.js'
import type { LibraryMovePreview, LibraryMoveRecovery } from '../shared/library-moves.js'
import css from './document.module.css'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
function download(blob: Blob, path: string) {
  const url = URL.createObjectURL(blob), anchor = document.createElement('a')
  anchor.href = url; anchor.download = path.split('/').at(-1)!; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function LibraryMoveChanges({ plan, t }: { plan: LibraryMovePreview; t: Translate }) {
  const [limit, setLimit] = useState(100)
  return <>
    {plan.external && <p>{t('Repair links from the former location')}<br /><code>{plan.external.from} → {plan.external.to}</code></p>}
    {plan.external?.folder && <details><summary>{t('{count} files and folders', { count: plan.external.folder.entries.length })}</summary>
      <ul className={css.selectionPreview}>{plan.external.folder.entries.slice(0, limit).map(row => <li key={row.from}><small>{row.from} → {row.to}</small></li>)}</ul>
      {plan.external.folder.entries.length > limit && <button type="button" onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}
    </details>}
    {plan.attachment && <>
      <p className={css.help}>{plan.attachment.from.split('/').at(-1)} → {plan.attachment.to.split('/').at(-1)}</p>
      <details><summary>{t('File path')}</summary><p className={css.help}>{plan.attachment.from} → {plan.attachment.to}</p></details>
    </>}
    {plan.folder && <>
      <p>{plan.folder.from} → {plan.folder.to}</p>
      <details><summary>{t('{count} files and folders', { count: plan.folder.entries.length })}</summary><ul className={css.selectionPreview}>{plan.folder.entries.slice(0, limit).map(row => <li key={row.path}><small>{row.path} → {row.destination}</small></li>)}</ul>{plan.folder.entries.length > limit && <button type="button" onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}</details>
      <p className={css.help}>{t('Library folders after move: {folders}', { folders: plan.folder.libraryFolders.join(', ') })}</p>
    </>}
    <ul className={css.selectionPreview}>{plan.locations.slice(0, limit).map(row => <li key={row.from}><strong>{row.title}</strong><small>{row.from} → {row.to}</small></li>)}</ul>
    {plan.locations.length > limit && <button type="button" onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}
    <details><summary>{t('{count} affected files', { count: plan.files.length })}</summary><ul className={css.selectionPreview}>{plan.files.slice(0, limit).map(row => <li key={row.path}><small>{row.path}</small><small>{t('{count} link updates', { count: row.links })}</small></li>)}</ul>{plan.files.length > limit && <button type="button" onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}</details>
    {plan.unresolved.length > 0 && <details><summary>{t('{count} unresolved links will stay unchanged', { count: plan.unresolved.length })}</summary><ul className={css.selectionPreview}>{plan.unresolved.map(href => <li key={href}>{href}</li>)}</ul></details>}
  </>
}
export function LibraryMoveDialog({ notes, paths = [], from, editor, t, close, recover, completed }: { notes: DocumentSession; paths?: string[]; from?: string; editor?: EditorController; t: Translate; close(): void; recover(): void; completed?(path: string): void }) {
  const dialog = useRef<HTMLDialogElement>(null), [folder, setFolder] = useState(from ? from + '-moved' : notes.getSnapshot().libraryFolders[0]!)
  const [plan, setPlan] = useState<LibraryMovePreview>(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  const submit = async () => {
    setBusy(true); setError('')
    try {
      if (!plan) setPlan(await (from ? notes.previewFolderMove(from, folder.trim(), editor?.getSnapshot().documents.map(row => row.path) ?? []) : notes.previewLibraryMove(paths, folder.trim())))
      else { const result = await notes.applyLibraryMove(plan); if (result.complete) { if (plan.folder) completed?.(plan.folder.to); close() } else recover() }
    } catch (error) { setError(detail(error)); setPlan(undefined) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t(from ? 'Move folder' : 'Move selected documents')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <header><strong>{t(from ? 'Move folder' : 'Move selected documents')}</strong><button type="button" disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
      {from && <small>{from}</small>}
      <label>{t(from ? 'New folder location' : 'Destination folder')}<input autoFocus required value={folder} disabled={busy} onChange={event => { setFolder(event.target.value); setPlan(undefined); setError('') }} /></label>
      <p className={css.help}>{t(from ? 'Move this folder with its subfolders, attachments and other files. Review link and library location updates before continuing. Existing destinations are never replaced.' : 'Move documents together and update their links. Attachments stay in their current locations. Existing files are never replaced.')}</p>
      {plan ? <LibraryMoveChanges plan={plan} t={t} /> : !from && <p>{t('{count} documents selected', { count: paths.length })}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button disabled={busy || !folder.trim()}>{t(busy ? 'Working…' : plan ? 'Move and update links' : 'Preview move')}</button></footer>
    </form>
  </dialog>
}
type Recovery = LibraryMoveRecovery & { legacy?: MarkdownMoveRecovery }
function FolderOriginals({ entry, notes, t, busy, run }: { entry: LibraryMoveRecovery; notes: DocumentSession; t: Translate; busy: boolean; run(work: () => Promise<void>): Promise<void> }) {
  const [path, setPath] = useState('')
  const files = [...entry.files.map((row, index) => ({ path: row.path, index, document: true, captured: row.path !== row.destination })),
    ...(entry.attachment ? [{ path: entry.attachment.from, index: 0, document: false, captured: true }] : entry.folder!.entries.flatMap((row, index) => row.kind === 'file' && !entry.files.some(file => file.path === row.path) ? [{ path: row.path, index, document: false, captured: true }] : []))].sort((a, b) => a.path.localeCompare(b.path))
  const selected = files.find(row => row.path === path) ?? files[0]
  const save = async (captured: boolean) => {
    if (!selected) return
    const blob = selected.document ? captured ? await notes.capturedLibraryMove(entry.key, selected.index) : new Blob([(await notes.libraryMoveOriginal(entry.key, selected.index)).text], { type: 'text/plain;charset=utf-8' })
      : await notes.folderMoveOriginal(entry.key, selected.index, captured)
    download(blob, selected.path)
  }
  return !!selected && <div>
    <label>{t('Preserved file')}<select aria-label={t('Preserved file')} disabled={busy} value={selected.path} onChange={event => setPath(event.target.value)}>{files.map(row => <option key={row.path} value={row.path}>{row.path}</option>)}</select></label>
    <div className={css.moveOriginalActions}><button disabled={busy} onClick={() => void run(() => save(false))}>{t('Download original')}</button>{selected.captured && <button disabled={busy} onClick={() => void run(() => save(true))}>{t('Download captured original')}</button>}</div>
  </div>
}
export function LibraryMoveRecoveryDialog({ notes, editor, t, close }: { notes: DocumentSession; editor: EditorController; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), [entries, setEntries] = useState<Recovery[]>(), [selected, select] = useState<string>()
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [errors, setErrors] = useState<string[]>([])
  const load = async () => {
    const [library, files] = await Promise.all([notes.libraryMoveRecoveries(), editor.moveRecoveries()])
    const legacy: Recovery[] = files.entries.map(row => ({ key: row.key, createdAt: row.createdAt, state: row.state, error: row.error, unresolved: row.unresolved, legacy: row,
      locations: [{ from: row.from, to: row.to, kind: 'markdown', documentId: libraryFileId(row.from), title: row.from.split('/').at(-1)! }],
      files: row.files.map(file => ({ ...file, destination: file.path === row.from ? row.to : file.path })) }))
    return { entries: [...library.entries, ...legacy].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), errors: [...library.errors, ...files.errors] }
  }
  const refresh = async () => { const result = await load(); setEntries(result.entries); setErrors(result.errors) }
  useEffect(() => { dialog.current?.showModal(); let live = true; void load().then(result => { if (live) { setEntries(result.entries); setErrors(result.errors); select(result.entries.find(row => row.state === 'pending')?.key) } }).catch(error => { if (live) setError(detail(error)) }); return () => { live = false } }, [notes, editor])
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work() } catch (error) { setError(detail(error)) } finally { setBusy(false) } }
  const entry = entries?.find(row => row.key === selected)
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t('File move recovery')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('File move recovery')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Originals remain available after a move. Interrupted moves may have updated some files. Resolve outside edits before continuing, or download the originals to recover manually.')}</p>
    {!entries && !error && <p role="status">{t('Loading…')}</p>}
    {entries?.length === 0 && <p>{t('No file moves to recover.')}</p>}
    <div className={css.trashList}>{entries?.map(row => <button key={row.key} disabled={busy} aria-pressed={selected === row.key} onClick={() => select(row.key)}><strong>{row.external ? row.external.from + ' → ' + row.external.to : row.attachment ? row.attachment.from + ' → ' + row.attachment.to : row.folder ? row.folder.from + ' → ' + row.folder.to : row.legacy ? row.legacy.from + ' → ' + row.legacy.to : t('{count} documents', { count: row.locations.length })}</strong><small>{row.attachment?.to ?? row.folder?.to ?? row.locations[0]?.to}</small><small>{t(row.external ? row.state === 'complete' ? 'Link repair completed' : 'Link repair interrupted' : row.state === 'complete' ? 'Move completed' : 'Move interrupted')}</small></button>)}</div>
    {entry && <section aria-label={t('Preserved originals')}>
      <LibraryMoveChanges plan={entry} t={t} />
      {entry.error && <p role="alert">{t(entry.error as MessageKey, {} as never)}</p>}
      {entry.folder || entry.attachment ? <FolderOriginals key={entry.key} entry={entry} notes={notes} t={t} busy={busy} run={run} /> : <ul className={css.selectionPreview}>{entry.files.map((row, index) => <li key={row.path}><small>{row.path}</small><div className={css.moveOriginalActions}>
        <button disabled={busy} onClick={() => void run(async () => { const original = await (entry.legacy ? editor.moveOriginal(entry.key, index) : notes.libraryMoveOriginal(entry.key, index)); download(new Blob([original.text], { type: 'text/plain;charset=utf-8' }), original.path) })}>{t('Download original')}</button>
        {row.destination !== row.path && <button disabled={busy} onClick={() => void run(async () => download(await (entry.legacy ? editor.capturedMoveFile(entry.key) : notes.capturedLibraryMove(entry.key, index)), row.path))}>{t('Download captured original')}</button>}
      </div></li>)}</ul>}
      {entry.state === 'pending' && <button disabled={busy} onClick={() => void run(async () => { const result = await (entry.legacy ? editor.applyMove(entry.legacy, true) : notes.applyLibraryMove(entry, true)); await refresh(); if (!result.complete) setError(result.error || 'The file move did not finish. Open file move recovery to continue.') })}>{t(entry.external ? 'Continue link repair' : 'Continue file move')}</button>}
    </section>}
    {errors.map(error => <p role="alert" key={error}>{error}</p>)}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    <footer><button disabled={busy} onClick={() => void run(refresh)}>{t('Refresh')}</button><button disabled={busy} onClick={close}>{t('Close')}</button></footer>
  </dialog>
}

function LinkRepairFile({ row, t }: { row: LibraryMovePreview['files'][number]; t: Translate }) {
  const [limit, setLimit] = useState(50), links = row.edits ?? [...row.references ?? [], ...row.assets ?? []]
  return <details><summary>{row.path} · {t('{count} link updates', { count: row.links })}</summary>
    {links.slice(0, limit).map((edit, index) => <p className={css.help} key={index}><code>{edit.before}</code> → <code>{edit.after}</code></p>)}
    {links.length > limit && <button type="button" onClick={() => setLimit(value => value + 50)}>{t('Show more')}</button>}
  </details>
}

export function ExternalFolderRepairDialog({ editor, notes, folder, t, close, recover }: { editor: EditorController; notes: DocumentSession; folder: string; t: Translate; close(): void; recover(): void }) {
  const [initial] = useState(editor.getSnapshot), parent = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  const dialog = useRef<HTMLDialogElement>(null), [from, setFrom] = useState(parent(initial.previousPath ?? '')), [to, setTo] = useState(folder || parent(initial.path))
  const [plan, setPlan] = useState<LibraryMovePreview>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [limit, setLimit] = useState(50)
  useEffect(() => { dialog.current?.showModal() }, [])
  const submit = async () => {
    setBusy(true); setError('')
    try {
      if (!plan) setPlan(await notes.previewExternalFolder(from.trim(), to.trim()))
      else { const result = await notes.applyLibraryMove(plan); if (result.complete) close(); else { close(); recover() } }
    } catch (error) { setError(detail(error)); setPlan(undefined) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t('Repair moved-folder links')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Repair moved-folder links')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Use this after moving a folder outside Rove without renaming its contents. Review references to notes and resources together. The former folder must be absent; no files will be moved.')}</p>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <label>{t('Former folder location')}<input autoFocus required value={from} disabled={busy} onChange={event => { setFrom(event.target.value); setPlan(undefined); setError('') }} /></label>
      <label>{t('Current folder location')}<input required value={to} disabled={busy} onChange={event => { setTo(event.target.value); setPlan(undefined); setError('') }} /></label>
      {plan && <><LibraryMoveChanges plan={plan} t={t} /><section aria-label={t('Proposed link changes')}>
        {plan.files.slice(0, limit).map(row => <LinkRepairFile key={row.path} row={row} t={t} />)}
        {plan.files.length > limit && <button type="button" onClick={() => setLimit(value => value + 50)}>{t('Show more')}</button>}
      </section></>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button disabled={busy || !from.trim() || !to.trim()}>{t(busy ? 'Working…' : plan ? 'Apply link repair' : 'Preview link repair')}</button></footer>
    </form>
  </dialog>
}

export function ExternalLinkRepairDialog({ editor, notes, t, close, recover }: { editor: EditorController; notes: DocumentSession; t: Translate; close(): void; recover(): void }) {
  const current = useSyncExternalStore(editor.subscribe, editor.getSnapshot), [initial] = useState(current)
  const dialog = useRef<HTMLDialogElement>(null), [from, setFrom] = useState(initial.previousPath ?? ''), [rebase, setRebase] = useState(true), [limit, setLimit] = useState(50)
  const [plan, setPlan] = useState<LibraryMovePreview>(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  const stale = current.documentId !== initial.documentId || current.revision !== initial.revision || current.path !== initial.path
  const submit = async () => {
    setBusy(true); setError('')
    try {
      if (stale) throw new Error('The file changed. Refresh the move preview.')
      if (!plan) setPlan(await editor.previewExternalLinks(from.trim(), rebase))
      else { const result = await notes.applyLibraryMove(plan); if (result.complete) close(); else { close(); recover() } }
    } catch (error) { setError(detail(error)); setPlan(undefined) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={css.locationDialog} aria-label={t('Repair moved-file links')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Repair moved-file links')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Update links after moving this Markdown file outside Rove. Its former location must be empty; no files will be moved.')}</p>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <label>{t('Former file location')}<input autoFocus aria-label={t('Former file location')} value={from} disabled={busy} required onChange={event => { setFrom(event.target.value); setPlan(undefined); setError('') }} /></label>
      <p><small>{t('Current file location')}</small><br /><code>{initial.path}</code></p>
      <label className={css.pdfCheck}><input type="checkbox" checked={rebase} disabled={busy} onChange={event => { setRebase(event.target.checked); setPlan(undefined); setError('') }} />{t('Preserve the moved file’s original relative link targets')}</label>
      <p className={css.help}>{t('If you also moved its linked files or folder, turn this off to keep the current relative links. Review the proposed destinations before applying.')}</p>
      {plan && <><LibraryMoveChanges plan={plan} t={t} /><section aria-label={t('Proposed link changes')}>
        {plan.files.slice(0, limit).map(row => <LinkRepairFile key={row.path} row={row} t={t} />)}
        {plan.files.length > limit && <button type="button" onClick={() => setLimit(value => value + 50)}>{t('Show more')}</button>}
      </section></>}
      {(error || stale) && <p role="alert">{t((error || 'The file changed. Refresh the move preview.') as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button disabled={busy || stale || !from.trim()}>{t(busy ? 'Working…' : plan ? 'Apply link repair' : 'Preview link repair')}</button></footer>
    </form>
  </dialog>
}
