import { useEffect, useRef, useState } from 'react'
import type { DocumentSession } from './documents.js'
import type { AttachmentCleanupPreview, AttachmentTrashEntry, AttachmentTrashPreview } from '../shared/attachment-cleanup.js'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import css from './attachment-library.module.css'

export function AttachmentCleanupPanel({ notes, t, size, refreshed }: { notes: DocumentSession; t: Translate; size(bytes: number): string; refreshed(): Promise<void> }) {
  const [preview, setPreview] = useState<AttachmentCleanupPreview>(), [selected, setSelected] = useState(new Set<string>())
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const lifetime = useRef<AbortController | undefined>(undefined)
  useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => controller.abort() }, [])
  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    const signal = lifetime.current!.signal
    setBusy(true); setError(''); setNotice('')
    try { await work(signal) } catch (error) { if (!signal.aborted) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (!signal.aborted) setBusy(false) }
  }
  const review = () => run(async signal => {
    setPreview(undefined); setSelected(new Set())
    const value = await notes.previewAttachmentCleanup(signal)
    if (!signal.aborted) { setPreview(value); setSelected(new Set()) }
  })
  const files = preview?.files.filter(file => selected.has(file.path)) ?? []
  const selectionSize = size(files.reduce((sum, file) => sum + file.bytes, 0))
  return <section className={css.cleanup} aria-label={t('Unused attachments')} aria-busy={busy}>
    <p>{t('Review managed files with no recorded uses. Documents, history, Trash, drafts and undo in connected editor windows are included. External apps may still use these files.')}</p>
    <p>{t('Files stay recoverable in attachment Trash. Moving them does not free disk space.')}</p>
    <button disabled={busy} onClick={() => void review()}>{t('Review unused files')}</button>
    {preview && <>
      {!preview.files.length && <p role="status">{t('No unused managed attachments were found.')}</p>}
      {!!preview.files.length && <>
        <label className={css.cleanupSelect}><input type="checkbox" checked={selected.size === preview.files.length} disabled={busy} onChange={event => setSelected(new Set(event.target.checked ? preview.files.map(file => file.path) : []))} />{t('Select reviewed files')}</label>
        <div className={css.cleanupFiles}>{preview.files.map(file => <label key={file.path} className={css.cleanupSelect}>
          <input type="checkbox" checked={selected.has(file.path)} disabled={busy} onChange={event => { const next = new Set(selected); if (event.target.checked) next.add(file.path); else next.delete(file.path); setSelected(next) }} />
          <span><strong>{file.name}</strong><small>{file.path}</small></span><small>{size(file.bytes)}</small>
        </label>)}</div>
        <p>{files.length === 1 ? t('1 file selected · {size}', { size: selectionSize }) : t('{count} files selected · {size}', { count: files.length, size: selectionSize })}</p>
        <button disabled={busy || !files.length} onClick={() => void run(async signal => {
          const result = await notes.cleanAttachments(files, signal)
          if (signal.aborted) return
          setPreview(undefined); setSelected(new Set())
          if (result.error) setError(result.error)
          if (result.moved.length) setNotice('Files moved to attachment Trash. They can be restored from Document attachments.')
          await refreshed()
        })}>{t('Move selected files to attachment Trash')}</button>
      </>}
      {preview.remaining > 0 && <p>{t('{count} more unused files remain. Review again after moving this batch.', { count: preview.remaining })}</p>}
    </>}
    {(busy || notice) && <p role="status">{t((busy ? 'Checking editor windows and files…' : notice) as MessageKey, {} as never)}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </section>
}

export function AttachmentTrashPanel({ entries, notes, t, size, language, restored, refreshed }: { entries: AttachmentTrashEntry[]; notes: DocumentSession; t: Translate; size(bytes: number): string; language: string; restored(path: string): Promise<void>; refreshed(): Promise<void> }) {
  const [retention, setRetention] = useState(false)
  return <section className={css.cleanup} aria-label={t('Attachment Trash')}>
    <p>{t('Reviewed copies preserve the contents you checked. Captured files also retain later writes from other applications. Restoring never replaces an occupied file.')}</p>
    {retention ? <AttachmentRetention {...{ notes, t, size, language, refreshed }} close={() => setRetention(false)} />
      : !!entries.length && <button onClick={() => setRetention(true)}>{t('Manage retained copies')}</button>}
    {!entries.length && <p>{t('Attachment Trash is empty.')}</p>}
    {!retention && entries.map(entry => <TrashFile key={entry.key + ':' + entry.reviewed?.version + ':' + entry.captured?.version + ':' + entry.restored + ':' + entry.deleting} {...{ entry, notes, t, size, language, restored }} />)}
  </section>
}
function AttachmentRetention({ notes, t, size, language, refreshed, close }: { notes: DocumentSession; t: Translate; size(bytes: number): string; language: string; refreshed(): Promise<void>; close(): void }) {
  const [days, setDays] = useState(30), [preview, setPreview] = useState<AttachmentTrashPreview>(), [selected, setSelected] = useState(new Set<string>())
  const [busy, setBusy] = useState(false), [confirming, setConfirming] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [stopped, setStopped] = useState(false)
  const lifetime = useRef<AbortController | undefined>(undefined)
  useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => controller.abort() }, [])
  const run = async (work: (signal: AbortSignal) => Promise<void>, deleting = false) => {
    const signal = lifetime.current!.signal
    setBusy(true); setError(''); setNotice(''); setStopped(false)
    try { await work(signal) } catch (error) { if (!signal.aborted) { setError(error instanceof Error ? error.message : String(error)); setStopped(deleting) } }
    finally { if (!signal.aborted) setBusy(false) }
  }
  const selection = preview?.entries.filter(entry => selected.has(entry.key)) ?? [], bytes = selection.reduce((sum, entry) => sum + entry.copies.reduce((sum, copy) => sum + copy.bytes, 0), 0)
  return <section className={css.retention} aria-label={t('Attachment retention')} aria-busy={busy}>
    <p>{t('Copies stay in Trash until you explicitly delete them. Referenced content remains protected.')}</p>
    <div className={css.filters}><label>{t('Review copies older than')} <select aria-label={t('Review copies older than')} value={days} disabled={busy || confirming} onChange={event => { setDays(Number(event.target.value)); setPreview(undefined); setSelected(new Set()) }}>
      <option value={0}>{t('All ages')}</option><option value={7}>{t('7 days')}</option><option value={30}>{t('30 days')}</option><option value={90}>{t('90 days')}</option>
    </select></label><button disabled={busy || confirming} onClick={() => void run(async signal => {
      setPreview(undefined); setSelected(new Set())
      const result = await notes.previewAttachmentTrashDeletion(days, signal)
      if (!signal.aborted) setPreview(result)
    })}>{t('Review retained copies')}</button></div>
    {preview && <>
      {preview.protected > 0 && <p>{t('{count} Trash entries are protected by document or recovery references.', { count: preview.protected })}</p>}
      {!busy && !notice && !preview.entries.length && <p role="status">{t('No retained copies match this review.')}</p>}
      {!!preview.entries.length && <>
        <label className={css.cleanupSelect}><input type="checkbox" disabled={busy || confirming} checked={selected.size === preview.entries.length} onChange={event => setSelected(new Set(event.target.checked ? preview.entries.map(entry => entry.key) : []))} />{t('Select reviewed Trash entries')}</label>
        <div className={css.cleanupFiles}>{preview.entries.map(entry => <label className={css.cleanupSelect} key={entry.key}>
          <input type="checkbox" disabled={busy || confirming} checked={selected.has(entry.key)} onChange={event => { const next = new Set(selected); if (event.target.checked) next.add(entry.key); else next.delete(entry.key); setSelected(next) }} />
          <span><strong>{entry.name}</strong><small>{new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(entry.createdAt))}</small></span>
          <small>{size(entry.copies.reduce((sum, copy) => sum + copy.bytes, 0))}</small>
        </label>)}</div>
        <p>{t('{count} Trash entries selected · {size} of retained copies', { count: selection.length, size: size(bytes) })}</p>
        {confirming ? <>
          <p>{t('Permanently delete the selected retained copies? This cannot be undone. Restored files and shared attachment storage stay intact.')}</p>
          <div className={css.actions}><button disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel')}</button><button disabled={busy || !selection.length} onClick={() => void run(async signal => {
            try {
              const result = await notes.deleteAttachmentTrash(selection, signal)
              if (signal.aborted) return
              if (result.error) { setError(result.error); setStopped(true) }
              if (result.deleted.length) setNotice(t('Removed {size} of retained copies from Trash.', { size: size(result.bytes) }))
            } finally {
              if (!signal.aborted) { setPreview(undefined); setSelected(new Set()); setConfirming(false); await refreshed() }
            }
          }, true)}>{t('Delete copies permanently')}</button></div>
        </> : <button disabled={busy || !selection.length} onClick={() => setConfirming(true)}>{t('Delete selected copies…')}</button>}
      </>}
      {preview.remaining > 0 && <p>{t('{count} more Trash entries remain. Review again after this batch.', { count: preview.remaining })}</p>}
    </>}
    <p>{t('Open files and other hard links may keep disk space allocated until they are released.')}</p>
    {(busy || notice) && <p role="status">{busy ? t('Checking editor windows and files…') : notice}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)} {stopped && t('Deletion stopped. Review Trash again to inspect the remaining copies.')}</p>}
    <button onClick={close}>{t('Back to retained copies')}</button>
  </section>
}
function TrashFile({ entry, notes, t, size, language, restored }: { entry: AttachmentTrashEntry; notes: DocumentSession; t: Translate; size(bytes: number): string; language: string; restored(path: string): Promise<void> }) {
  const [expanded, setExpanded] = useState(false), [urls, setUrls] = useState<Record<string, string>>({}), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => {
    if (!expanded) return
    let active = true
    const variants: ('reviewed' | 'captured')[] = [...(entry.reviewed ? ['reviewed' as const] : []), ...(entry.captured ? ['captured' as const] : [])]
    const leases = variants.map(variant => {
      const lease = notes.acquireTrashAttachment(entry, variant)
      void lease.url.then(url => { if (active) setUrls(previous => ({ ...previous, [variant]: url })) }).catch(error => { if (active) setError(error instanceof Error ? error.message : String(error)) })
      return lease
    })
    return () => { active = false; for (const lease of leases) lease.release() }
  }, [expanded, notes, entry])
  const restore = async (variant: 'reviewed' | 'captured') => {
    setBusy(true); setError('')
    try { const path = await notes.restoreAttachmentTrash(entry.key, variant); if (live.current) await restored(path) }
    catch (error) { if (live.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (live.current) setBusy(false) }
  }
  return <details className={css.preserved} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{entry.name} · {size(entry.captured?.bytes ?? entry.reviewed?.bytes ?? 0)}{entry.restored && ' · ' + t('Restored')}{entry.deleting && ' · ' + t('Deletion interrupted')}</summary>
    <small>{new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.createdAt))}</small>
    <p><code>{entry.path}</code></p>
    <div className={css.actions}>
      {urls.reviewed && <a href={urls.reviewed} download={entry.name}>{t('Download reviewed copy')}</a>}
      {urls.captured && <a href={urls.captured} download={entry.name}>{t('Download captured file')}</a>}
      {!entry.restored && entry.reviewed && <button disabled={busy} onClick={() => void restore('reviewed')}>{t('Restore reviewed copy')}</button>}
      {!entry.restored && entry.captured && <button disabled={busy} onClick={() => void restore('captured')}>{t('Restore captured file')}</button>}
    </div>
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </details>
}
