import { useEffect, useId, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { trashRetentionId, type TrashCleanupAccess, type TrashCleanupList, type TrashRetentionPreview, type TrashRetentionResult, type TrashRetentionScope, type RetainedTrashVariant, type TrashRetentionEntry } from '../shared/trash-retention.js'
import css from './history-cleanup.module.css'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const size = (bytes: number) => bytes < 1024 * 1024 ? Math.ceil(bytes / 1024) + ' KiB' : (bytes / 1024 / 1024).toFixed(1) + ' MiB'

export function DocumentTrashCleanup({ access, t, busyChanged, changed }: { access: TrashCleanupAccess; t: Translate; busyChanged(busy: boolean): void; changed(): void }) {
  const [days, setDays] = useState(30), [preview, setPreview] = useState<TrashRetentionPreview>(), [selected, select] = useState(new Set<string>())
  const [scope, setScope] = useState<TrashRetentionScope>('trash')
  const copyId = useId()
  const [pending, setPending] = useState<TrashCleanupList>(), [confirmation, confirm] = useState(''), [busy, setBusy] = useState(false)
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [refresh, setRefresh] = useState(0)
  const live = useRef(false), working = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => {
    let active = true
    void access.pendingTrashCleanup().then(value => { if (active) setPending(value) }).catch(error => { if (active) setError(detail(error)) })
    return () => { active = false }
  }, [access, refresh])
  const run = async (action: () => Promise<void>) => {
    if (working.current) return
    working.current = true; setBusy(true); busyChanged(true); setError(''); setNotice('')
    try { await action() } catch (error) { if (live.current) setError(detail(error)) }
    finally { working.current = false; if (live.current) { setBusy(false); busyChanged(false) } }
  }
  const invalidate = () => { setPreview(undefined); select(new Set()); confirm('') }
  const completed = (result: TrashRetentionResult) => {
    if (!live.current) return
    invalidate(); setRefresh(value => value + 1); changed()
    setNotice(t(scope === 'restored' ? 'Removed {count} retained document entries · {size} of copies.' : 'Removed {count} document Trash entries · {size} of retained copies.', { count: result.deleted.length, size: size(result.bytes) }))
    if (result.error) setError(result.error)
  }
  const cleanup = async () => {
    if (!preview) return
    try { completed(await access.cleanTrash(preview, [...selected])) }
    finally { if (live.current) { invalidate(); setRefresh(value => value + 1) } }
  }
  const chosen = preview?.entries.filter(entry => selected.has(trashRetentionId(entry))) ?? []
  const bytes = chosen.flatMap(entry => entry.files).reduce((sum, file) => sum + file.bytes, 0)
  const download = async (entry: TrashRetentionEntry, variant: RetainedTrashVariant) => {
    const file = entry.files.find(file => file.path.endsWith('/' + variant + '.md'))
    if (!file) return
    const blob = await access.retainedTrashFile(entry.key, variant, file.version)
    if (!live.current) return
    const url = URL.createObjectURL(blob), anchor = document.createElement('a')
    anchor.href = url; anchor.download = variant + '-' + (entry.originalPath.split('/').at(-1) || 'note.md')
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className={css.panel} aria-label={t('Manage document Trash')} aria-busy={busy}>
    <p>{t('Review retained document copies before deleting them permanently. Attachments, version history and current drafts are kept.')}</p>
    <form className={css.filters} onSubmit={event => { event.preventDefault(); void run(async () => {
      invalidate(); const value = await access.previewTrashRetention(days, scope); if (live.current) setPreview(value)
    }) }}>
      <label>{t('Copies to review')}<select aria-label={t('Copies to review')} value={scope} disabled={busy || !!confirmation} onChange={event => { setScope(event.target.value as TrashRetentionScope); setDays(event.target.value === 'restored' ? 0 : 30); invalidate() }}>
        <option value="trash">{t('Document Trash')}</option><option value="restored">{t('Completed restorations')}</option>
      </select></label>
      <label>{t(scope === 'restored' ? 'Review copies older than' : 'Review Trash entries older than')}<select aria-label={t(scope === 'restored' ? 'Review copies older than' : 'Review Trash entries older than')} value={days} disabled={busy || !!confirmation} onChange={event => { setDays(Number(event.target.value)); invalidate() }}>
        <option value={0}>{t('All ages')}</option><option value={7}>{t('7 days')}</option><option value={30}>{t('30 days')}</option><option value={90}>{t('90 days')}</option>
      </select></label>
      <button disabled={busy || !!confirmation}>{t(scope === 'restored' ? 'Review restoration copies' : 'Review document Trash')}</button>
    </form>
    {scope === 'restored' && <p>{t('Copies kept after restoring Markdown notes. Age starts at restoration; choose All ages to include copies without a recorded completion date. Deleting these copies leaves restored notes intact.')}</p>}
    {preview && <>
      {!!preview.protected && <p>{t(scope === 'restored' ? '{count} retained document entries are outside this review.' : '{count} document Trash entries are outside this review.', { count: preview.protected })}</p>}
      {!preview.entries.length && <p>{t(scope === 'restored' ? 'No restoration copies match this review.' : 'No document Trash copies match this review.')}</p>}
      {!!preview.entries.length && <>
        <label className={css.row}><input type="checkbox" disabled={busy || !!confirmation} checked={selected.size === preview.entries.length} onChange={event => select(new Set(event.target.checked ? preview.entries.map(trashRetentionId) : []))} />{t('Select reviewed document copies')}</label>
        <div className={css.versions}>{preview.entries.map(entry => <div key={trashRetentionId(entry)} className={[css.row, entry.restoredPath ? css.restoredRow : ''].join(' ')}>
          <input id={copyId + trashRetentionId(entry)} type="checkbox" aria-label={t('Select Trash copy of {path}', { path: entry.originalPath })} disabled={busy || !!confirmation} checked={selected.has(trashRetentionId(entry))} onChange={event => {
            const next = new Set(selected); if (event.target.checked) next.add(trashRetentionId(entry)); else next.delete(trashRetentionId(entry)); select(next)
          }} />
          <div className={css.copyInfo}><label className={css.copyLabel} htmlFor={copyId + trashRetentionId(entry)}><strong>{entry.title || t('Untitled')}</strong><small>{entry.originalPath}</small>
            {entry.restoredPath && <small>{t('Restored to {path}', { path: entry.restoredPath })}</small>}
            {entry.restoredPath && !entry.restoredAt ? <small>{t('Restoration date unavailable')}</small> : <time dateTime={entry.restoredAt || entry.deletedAt}>{new Date(entry.restoredAt || entry.deletedAt).toLocaleString()}</time>}
            {entry.capturedChanged && !entry.restoredPath && <small>{t('The captured file contains later outside changes.')} {t('Return to document Trash to download these changes before deleting.')}</small>}
            {entry.restoredPath && (entry.restoredChanged || entry.capturedChanged) && <small>{t('Some retained restoration copies changed or are unavailable. Download the remaining copies before deleting.')}</small>}
            </label>
            {entry.restoredPath && <details className={css.copyDownloads}><summary>{t('Download copies')}</summary><div className={css.actions}>{(['original', 'captured', 'restored'] as const).filter(variant => entry.files.some(file => file.path.endsWith('/' + variant + '.md'))).map(variant => <button key={variant} type="button" disabled={busy || !!confirmation} onClick={() => void run(() => download(entry, variant))}>
              {t(variant === 'original' ? 'Download original' : variant === 'captured' ? 'Download captured original' : 'Download restored copy')}
            </button>)}</div></details>}
          </div>
          <small>{size(entry.files.reduce((sum, file) => sum + file.bytes, 0))}</small>
        </div>)}</div>
        <p>{t(scope === 'restored' ? '{count} retained document entries selected · {size} of copies' : '{count} document Trash entries selected · {size} of retained copies', { count: chosen.length, size: size(bytes) })}</p>
        {confirmation === 'selection' ? <div className={css.confirmation}>
          <p>{t(scope === 'restored' ? 'Permanently delete these restoration copies? Current notes stay intact. This cannot be undone.' : 'Permanently delete these document Trash copies? They cannot be restored from Trash afterward. This cannot be undone.')}</p>
          <div className={css.actions}><button disabled={busy} onClick={() => confirm('')}>{t('Cancel')}</button><button disabled={busy || !chosen.length} onClick={() => void run(cleanup)}>{t('Delete document copies permanently')}</button></div>
        </div> : <button disabled={busy || !!confirmation || !chosen.length} onClick={() => confirm('selection')}>{t('Delete selected document copies…')}</button>}
      </>}
      {preview.remaining > 0 && <p>{t(scope === 'restored' ? '{count} more retained document entries remain. Review again after this batch.' : '{count} more document Trash entries remain. Review again after this batch.', { count: preview.remaining })}</p>}
    </>}
    <section className={css.pending} aria-label={t('Interrupted document Trash cleanup')}>
      <details open={!!pending?.entries.length || !!pending?.errors.length}>
        <summary>{t('Interrupted document Trash cleanup')}</summary>
        <p>{t('Deletion never resumes automatically. Review the original selection before continuing.')}</p>
        {pending && !pending.entries.length && <p>{t('No interrupted document Trash cleanup.')}</p>}
        {pending?.entries.map(operation => <div className={css.operation} key={operation.key}>
          <time dateTime={operation.createdAt}>{new Date(operation.createdAt).toLocaleString()}</time>
          <ul>{operation.entries.map(entry => <li key={trashRetentionId(entry)}>{entry.title || t('Untitled')} · {entry.originalPath}
            {entry.capturedChanged && <p>{t('The captured file contains later outside changes.')}</p>}
            {entry.restoredPath && <p>{t('Restored to {path}', { path: entry.restoredPath })}</p>}
            {entry.restoredChanged && <p>{t('Some retained restoration copies changed or are unavailable. Download the remaining copies before deleting.')}</p>}
          </li>)}</ul>
          {confirmation === operation.key ? <>
            <p>{t('Permanently delete the remaining selected document copies? Copies already removed cannot be recovered here.')}</p>
            <div className={css.actions}><button disabled={busy} onClick={() => confirm('')}>{t('Cancel')}</button><button disabled={busy} onClick={() => void run(async () => {
              try { completed(await access.resumeTrashCleanup(operation.key)) }
              finally { if (live.current) { confirm(''); setRefresh(value => value + 1) } }
            })}>{t('Continue deleting document copies')}</button></div>
          </> : <button disabled={busy || !!confirmation} onClick={() => confirm(operation.key)}>{t('Resume document Trash cleanup…')}</button>}
        </div>)}
        {pending?.errors.map((error, index) => <p role="alert" key={index}>{t(error as MessageKey, {} as never)}</p>)}
        <button disabled={busy || !!confirmation} onClick={() => { setError(''); setRefresh(value => value + 1) }}>{t('Refresh')}</button>
      </details>
    </section>
    {busy ? <p role="status">{t('Working…')}</p> : notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </section>
}
