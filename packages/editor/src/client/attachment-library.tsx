import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Translate, MessageKey } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import { attachmentStorage, type AttachmentLibrary, type AttachmentUse, type LibraryAttachment } from '../shared/attachment-library.js'
import type { AttachmentInspection, PreservedAttachment } from '../shared/attachment-repair.js'
import { AttachmentCleanupPanel, AttachmentTrashPanel } from './attachment-cleanup-panel.js'
import css from './attachment-library.module.css'
import type { EditorController } from './controller.js'
import type { LibraryMovePreview } from '../shared/library-moves.js'
import { LibraryMoveChanges, LibraryMoveRecoveryDialog } from './library-moves.js'
import documentCss from './document.module.css'

export function AttachmentLibraryPanel({ notes, t, language, close, preview, open, source, currentId, selectedPath }: { notes: DocumentSession; t: Translate; language: string; close(): void; preview(path: string): void; open(use: AttachmentUse): Promise<void>; source?: EditorController; currentId?: string; selectedPath?: string }) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const activeId = currentId ?? state.current?.document.id
  const [result, setResult] = useState<AttachmentLibrary>(), [selected, setSelected] = useState(selectedPath ?? ''), [query, setQuery] = useState('')
  const [scope, setScope] = useState(activeId ? 'current' : 'all'), [missing, setMissing] = useState(false), [limit, setLimit] = useState(100), [useLimit, setUseLimit] = useState(30)
  const [usage, setUsage] = useState('all')
  const [mode, setMode] = useState<'browse' | 'cleanup' | 'trash'>('browse')
  const [renaming, setRenaming] = useState<LibraryAttachment>(), [recovering, setRecovering] = useState(false)
  const [busy, setBusy] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null), live = useRef(true), generation = useRef(0)
  const refresh = async () => {
    const request = ++generation.current; setBusy(true); setError('')
    try { const value = await notes.attachmentLibrary(); if (live.current && generation.current === request) setResult(value) }
    catch (error) { if (live.current && generation.current === request) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (live.current && generation.current === request) setBusy(false) }
  }
  useEffect(() => { live.current = true; dialog.current?.showModal(); void refresh(); return () => { live.current = false; generation.current++ } }, [notes])
  const rows = useMemo(() => (result?.entries ?? []).filter(entry => (scope !== 'current' || entry.uses.some(use => use.documentId === activeId && (use.source === 'document' || use.source === 'draft' || use.source === 'session')))
    && (usage === 'all' || (usage === 'none' ? !entry.uses.length : entry.uses.some(use => use.recovery)))
    && (!missing || entry.status === 'missing') && (entry.name + ' ' + entry.path).toLocaleLowerCase().includes(query.toLocaleLowerCase())), [result, scope, missing, usage, query, activeId])
  const storage = result && attachmentStorage(result)
  const size = (bytes: number) => new Intl.NumberFormat(language, { style: 'unit', unitDisplay: 'narrow', unit: bytes >= 1048576 ? 'megabyte' : bytes >= 1024 ? 'kilobyte' : 'byte', maximumFractionDigits: 1 }).format(bytes / (bytes >= 1048576 ? 1048576 : bytes >= 1024 ? 1024 : 1))
  const entry = rows.find(entry => entry.path === selected) ?? rows[0]
  const uses = useMemo(() => {
    const displayed = new Map<string, AttachmentUse>()
    for (const use of entry?.uses ?? []) {
      const key = JSON.stringify([use.documentId, use.path, use.title, use.source, use.recovery, use.window])
      // A live draft and its recovery copy share one visible location; retain all raw ownership records.
      if (!displayed.has(key) || use.owner === notes.instanceId) displayed.set(key, use)
    }
    return [...displayed.values()]
  }, [entry, notes.instanceId])
  useEffect(() => setUseLimit(30), [entry?.path])
  const action = async (work: () => Promise<void>) => { setError(''); try { await work() } catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) } }
  const repair = async (entry: LibraryAttachment, file: File, inspection?: AttachmentInspection) => {
    setBusy(true); setNotice('')
    await action(async () => { await notes.restoreAttachment(entry, file, inspection); source?.invalidateResource(entry.path); if (live.current) { setNotice('Attachment restored.'); await refresh() } })
    if (live.current) setBusy(false)
  }
  return <><dialog ref={dialog} className={css.dialog} aria-label={t('Document attachments')} onCancel={close}>
    <header><strong>{t('Document attachments')}</strong><button aria-label={t('Close document panel')} onClick={close}>×</button></header>
    {mode === 'browse' && <>{storage && <details className={css.storage}>
      <summary aria-label={t('Attachment storage')}><span>{storage.files === 1 ? t('1 local file · {size}', { size: size(storage.bytes) }) : t('{count} local files · {size}', { count: storage.files, size: size(storage.bytes) })}</span><small>{t('Storage details')}</small></summary>
      <p>{storage.unreferenced === 1 ? t('1 file with no recorded uses · {size}', { size: size(storage.unreferencedBytes) }) : t('{count} files with no recorded uses · {size}', { count: storage.unreferenced, size: size(storage.unreferencedBytes) })}</p>
      <p>{t(result?.windows ? 'This review includes responding editor windows and their saved recovery drafts. Disconnected windows and external apps may hold additional references.' : 'This review includes scanned libraries, editing sessions on this page and saved recovery drafts. Other windows and external apps may hold additional references.')}</p>
      {result?.windows && <p role="status">{t('{responding} of {count} editor windows responded.', { responding: result.windows.responding, count: result.windows.registered })}</p>}
      {!!result?.windows?.recovery && <p>{result.windows.recovery === 1 ? t('1 closed editor window retains recovery drafts.') : t('{count} closed editor windows retain recovery drafts.', { count: result.windows.recovery })}</p>}
      {!!result?.folders?.length && <div>{t('Scanned document folders')}<ul>{result.folders.map(folder => <li key={folder}><code>{folder}</code></li>)}</ul></div>}
      {storage.incomplete && <p role="status">{t('The storage scan is incomplete. Totals cover readable files only.')}</p>}
    </details>}
    <div className={css.filters}>
      <input autoFocus type="search" aria-label={t('Search attachments')} placeholder={t('Search attachments')} value={query} onChange={event => { setQuery(event.target.value); setLimit(100) }} />
      <select aria-label={t('Attachment scope')} value={scope} onChange={event => { setScope(event.target.value); if (event.target.value === 'current') setUsage('all'); setLimit(100) }}><option value="all">{t('All documents')}</option>{activeId && <option value="current">{t('Current document')}</option>}</select>
      <select aria-label={t('Attachment usage')} value={usage} onChange={event => { setUsage(event.target.value); if (event.target.value !== 'all') setScope('all'); setLimit(100) }}><option value="all">{t('All uses')}</option><option value="none">{t('No recorded uses')}</option><option value="recovery">{t('Recovery records')}</option></select>
      <label><input type="checkbox" checked={missing} onChange={event => setMissing(event.target.checked)} />{t('Missing files')}</label>
    </div>
    <div className={css.body} aria-busy={busy}>
      <nav aria-label={t('Attachments')} className={css.list}>
        <small>{rows.length === 1 ? t('1 attachment') : t('{count} attachments', { count: rows.length })}</small>
        {rows.slice(0, limit).map(row => <button key={row.path} aria-pressed={row.path === entry?.path} onClick={() => { setSelected(row.path); setNotice(''); setError('') }}><strong>{row.name}</strong><small>{t(row.status === 'missing' ? 'Missing file' : row.status === 'present' ? 'On disk' : 'Unavailable')}{row.bytes !== undefined && ' · ' + size(row.bytes)}</small></button>)}
        {!busy && !rows.length && <p>{t('No attachments match.')}</p>}
        {rows.length > limit && <button onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}
      </nav>
      {entry && <section className={css.details} aria-label={t('Attachment details')}>
        <strong>{entry.name}</strong><details className={css.location}><summary>{t('File path')}</summary><code>{entry.path}</code></details>
        {entry.status === 'present' && entry.version && <button disabled={busy} onClick={() => setRenaming(entry)}>{t('Rename attachment file')}</button>}
        {entry.status === 'present' ? <AttachmentPreview key={entry.path + ':' + entry.version + ':' + generation.current} entry={entry} notes={notes} t={t} preview={() => { preview(entry.path); close() }} />
          : <p>{t(entry.status === 'missing' ? 'This attachment is missing from local storage.' : 'Attachment unavailable.')}</p>}
        {entry.status === 'missing' && entry.url.startsWith('rove-asset:') && <><p>{t('Choose the original file to restore it for every document and historical version that uses it.')}</p><button disabled={busy} onClick={() => input.current?.click()}>{t('Restore original file')}</button>
          <input ref={input} hidden type="file" aria-label={t('Original attachment file')} onChange={event => { const file = event.target.files?.[0]; if (file) void repair(entry, file); event.target.value = '' }} /></>}
        {entry.status === 'present' && entry.url.startsWith('rove-asset:') && <AttachmentIntegrity key={entry.path + ':' + entry.version} entry={entry} notes={notes} t={t} busy={busy} repair={repair} />}
        {(result?.recoveries ?? []).filter(record => record.originalPath === entry.path).map(record => <PreservedFile key={record.key + ':' + record.preserved?.version + ':' + record.resumable} entry={record} notes={notes} t={t} language={language} busy={busy}
          resume={async () => {
            setBusy(true); setNotice('')
            await action(async () => { await notes.resumeAttachmentRepair(record.key); source?.invalidateResource(record.originalPath); if (live.current) { setNotice('Attachment restored.'); await refresh() } })
            if (live.current) setBusy(false)
          }} />)}
        <h3>{t('Used in')}</h3>
        {!entry.uses.length && <p>{t('No references were found in the scanned library. This does not mean the file is safe to delete.')}</p>}
        <div className={css.uses}>{uses.slice(0, useLimit).map((use, index) => <div key={use.path + ':' + use.source + ':' + index}>
          {!use.window && (use.source === 'document' || use.source === 'draft' && (!use.owner || use.owner === notes.instanceId)) ? <button onClick={() => void action(async () => { await open(use); close() })}>{use.title}</button> : <strong>{use.title}</strong>}
          <small>{t(use.recovery ? 'Recovery record' : use.source === 'document' ? 'Saved document' : use.source === 'history' ? 'Version history' : use.source === 'trash' ? 'Document Trash' : use.source === 'session' ? 'Editing session' : 'Unsaved draft')}</small>
          {use.window && <small>{t(use.windowClosed ? 'Closed editor window' : 'Another editor window')}</small>}
        </div>)}</div>
        {uses.length > useLimit && <button onClick={() => setUseLimit(value => value + 30)}>{t('{count} additional references', { count: uses.length - useLimit })}</button>}
      </section>}
    </div>
    </>}
    {mode === 'cleanup' && <AttachmentCleanupPanel notes={notes} t={t} size={size} refreshed={refresh} />}
    {mode === 'trash' && <AttachmentTrashPanel entries={result?.trash ?? []} notes={notes} t={t} size={size} language={language} refreshed={refresh} restored={async path => { source?.invalidateResource(path); await refresh() }} />}
    {busy && <p role="status">{t('Loading attachments…')}</p>}
    {notice && <p role="status">{t(notice as MessageKey, {} as never)}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {!!result?.errors.length && <details className={css.errors}><summary>{t('Some attachment locations could not be inspected.')}</summary>{result.errors.map((error, index) => <p key={index}><code>{error.path}</code> — {t(error.message as MessageKey, {} as never)}</p>)}</details>}
    <footer><div className={css.actions}>
      {mode !== 'browse' && <button onClick={() => setMode('browse')}>{t('Back to attachments')}</button>}
      {mode === 'browse' && <><button disabled={busy} onClick={() => setMode('cleanup')}>{t('Unused attachments')}</button><button disabled={busy} onClick={() => setMode('trash')}>{t('Attachment Trash')}</button></>}
    </div><button disabled={busy} onClick={() => void refresh()}>{t('Refresh')}</button></footer>
  </dialog>
    {renaming && <AttachmentRenameDialog entry={renaming} notes={notes} source={source} t={t} close={() => setRenaming(undefined)} completed={async path => {
      source?.invalidateResource(renaming.path); source?.invalidateResource(path)
      setRenaming(undefined); setSelected(path); setQuery(''); setNotice('Attachment file renamed.'); await refresh()
    }} recover={() => { setRenaming(undefined); setRecovering(true) }} />}
    {recovering && source && <LibraryMoveRecoveryDialog notes={notes} editor={source} t={t} close={() => { setRecovering(false); void refresh() }} />}
  </>
}

function AttachmentRenameDialog({ entry, notes, source, t, close, completed, recover }: { entry: LibraryAttachment; notes: DocumentSession; source?: EditorController; t: Translate; close(): void; completed(path: string): Promise<void>; recover(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), [name, setName] = useState(entry.path.split('/').at(-1)!)
  const [plan, setPlan] = useState<LibraryMovePreview>(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])
  const submit = async () => {
    setBusy(true); setError('')
    try {
      if (!plan) setPlan(await notes.previewAttachmentRename(entry.path, entry.version!, name, source?.getSnapshot().documents.map(row => row.path) ?? []))
      else {
        const result = await notes.applyLibraryMove(plan)
        if (result.complete) await completed(plan.attachment!.to)
        else if (source) recover()
        else throw new Error(result.error || 'The file move did not finish. Open file move recovery to continue.')
      }
    } catch (error) { setError(error instanceof Error ? error.message : String(error)); setPlan(undefined) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={documentCss.locationDialog} aria-label={t('Rename attachment file')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      <header><strong>{t('Rename attachment file')}</strong><button type="button" disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
      <label>{t('File name')}<input autoFocus required maxLength={150} value={name} disabled={busy} onChange={event => { setName(event.target.value); setPlan(undefined); setError('') }} /></label>
      <p className={documentCss.help}>{t('Rename the local file and update saved document links. Retained versions keep access to the original content.')}</p>
      {plan && <LibraryMoveChanges plan={plan} t={t} />}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button disabled={busy || !name || name === entry.path.split('/').at(-1)}>{t(busy ? 'Working…' : plan ? 'Rename and update links' : 'Preview rename')}</button></footer>
    </form>
  </dialog>
}

function AttachmentIntegrity({ entry, notes, t, busy, repair }: { entry: LibraryAttachment; notes: DocumentSession; t: Translate; busy: boolean; repair(entry: LibraryAttachment, file: File, inspection: AttachmentInspection): Promise<void> }) {
  const [inspection, setInspection] = useState<AttachmentInspection>(), [checking, setChecking] = useState(false), [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null), live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const inspect = async () => {
    setChecking(true); setError(''); setInspection(undefined)
    try { const result = await notes.inspectAttachment(entry.path); if (live.current) setInspection(result) }
    catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (live.current) setChecking(false) }
  }
  return <div className={css.integrity}>
    <button disabled={busy || checking} onClick={() => void inspect()}>{t(checking ? 'Checking file…' : 'Check file integrity')}</button>
    {inspection?.status === 'verified' && <p role="status">{t('This file matches the original attachment.')}</p>}
    {inspection?.status === 'missing' && <p role="alert">{t('This attachment is missing from local storage.')}</p>}
    {inspection?.status === 'corrupt' && <>
      <p role="alert">{t('This file no longer matches the original attachment.')}</p>
      <p>{t('Choose the original file to repair it. The current file will be preserved and remain available to download.')}</p>
      <button disabled={busy || checking} onClick={() => input.current?.click()}>{t('Repair attachment')}</button>
      <input ref={input} hidden type="file" aria-label={t('Original attachment file')} onChange={event => { const file = event.target.files?.[0]; if (file) void repair(entry, file, inspection); event.target.value = '' }} />
    </>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </div>
}

function PreservedFile({ entry, notes, t, language, busy, resume }: { entry: PreservedAttachment; notes: DocumentSession; t: Translate; language: string; busy: boolean; resume(): Promise<void> }) {
  const [opened, setOpened] = useState(false), [url, setUrl] = useState(''), [error, setError] = useState('')
  useEffect(() => {
    setUrl(''); setError('')
    if (!opened || !entry.preserved) return
    let live = true
    const lease = notes.acquirePreservedFile(entry)
    void lease.url.then(url => { if (live) setUrl(url) }).catch(() => { if (live) setError('Attachment unavailable.') })
    return () => { live = false; lease.release() }
  }, [notes, opened, entry.key, entry.preserved?.version])
  return <details className={css.preserved} onToggle={event => setOpened(event.currentTarget.open)}>
    <summary>{t(entry.preserved ? 'Preserved file' : 'Interrupted attachment repair')} · {new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.createdAt))}</summary>
    <p>{t('Preserved files are kept separately from your documents and are not deleted when repair finishes.')}</p>
    {entry.preserved && !url && !error && <p role="status">{t('Loading attachment…')}</p>}
    {url && <a href={url} download={entry.name}>{t('Save preserved copy')}</a>}
    {entry.resumable && <button disabled={busy} onClick={() => void resume()}>{t('Continue attachment repair')}</button>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </details>
}

function AttachmentPreview({ entry, notes, t, preview }: { entry: LibraryAttachment; notes: DocumentSession; t: Translate; preview(): void }) {
  const [url, setUrl] = useState(''), [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const lease = notes.acquireFileUrl(entry.url, true)
    void lease.url.then(url => { if (live) setUrl(url) }).catch(() => { if (live) setError('Attachment unavailable.') })
    return () => { live = false; lease.release() }
  }, [notes, entry.url])
  return <>
    {url && (entry.mediaType.startsWith('image/') ? <img src={url} alt={entry.name} onError={() => setError('Attachment unavailable.')} /> : entry.mediaType.startsWith('audio/') ? <audio src={url} controls aria-label={entry.name} /> : entry.mediaType.startsWith('video/') ? <video src={url} controls aria-label={entry.name} /> : null)}
    <div className={css.actions}>
      {url && <a href={url} download={entry.name}>{t('Save attachment copy')}</a>}
      <button onClick={() => { try { preview() } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } }}>{t('Preview attachment')}</button>
      {window.rove?.files?.open && <button onClick={() => void window.rove.files.open(entry.path).catch(reason => setError(reason instanceof Error ? reason.message : String(reason)))}>{t('Open with default app')}</button>}
      {window.rove?.files?.reveal && <button onClick={() => void window.rove.files.reveal(entry.path).catch(reason => setError(reason instanceof Error ? reason.message : String(reason)))}>{t('Show in file manager')}</button>}
    </div>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </>
}
