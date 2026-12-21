import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { RecipientCopyStorage } from '../client/recipient-saved-copy.js'
import { reviewRecipientFiles, removeRecipientFiles, privateFilesUnreviewable, type RecipientFileReview } from '../client/recipient-file-cleanup.js'
import { validRecipientIdentity } from '../client/recipient-offline-editor.js'
import type { RecipientRecoveryRecord } from '../client/recipient-recovery.js'

const size = (bytes: number) => bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KiB' : (bytes / 1048576).toFixed(1) + ' MiB'
type Owner = { id: string; count: number; bytes: number; title: string }
export function RecipientLocalFiles({ t, busy, records }: { t: Translate; busy: boolean; records: RecipientRecoveryRecord[] }) {
  const [owners, setOwners] = useState<Owner[]>(), [review, setReview] = useState<RecipientFileReview>(), [selected, setSelected] = useState(new Set<string>())
  const [working, setWorking] = useState(false), [error, setError] = useState(''), [confirm, setConfirm] = useState(false), [removed, setRemoved] = useState<number>()
  const active = useRef<AbortController | null>(null), alert = useRef<HTMLParagraphElement>(null), heading = useRef<HTMLHeadingElement>(null)
  const locked = busy || working
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => { if (error) { alert.current?.scrollIntoView({ block: 'nearest' }); alert.current?.focus({ preventScroll: true }) } }, [error])
  useEffect(() => { if (review) { heading.current?.scrollIntoView({ block: 'nearest' }); heading.current?.focus({ preventScroll: true }) } }, [review])
  const run = async (work: (signal: AbortSignal) => Promise<void>) => {
    if (busy || active.current) return
    const controller = new AbortController(); active.current = controller; setWorking(true); setError(''); setRemoved(undefined)
    try { await work(controller.signal) }
    catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : privateFilesUnreviewable) }
    finally { if (active.current === controller) active.current = null; setWorking(false) }
  }
  const refresh = async (signal: AbortSignal) => {
    const storage = new RecipientCopyStorage(), [files, copies] = await Promise.all([storage.privateOwners(), storage.list()]); signal.throwIfAborted()
    setOwners(files.filter(row => validRecipientIdentity(row.id, location.origin)).map(row => ({ ...row,
      title: records.find(record => record.key.endsWith(row.id + ':recipient'))?.copies[0]?.title ?? copies.find(copy => copy.id === row.id)?.title ?? '' })))
    setReview(undefined); setSelected(new Set()); setConfirm(false)
  }
  const inspect = async (id: string, signal: AbortSignal) => {
    const value = await reviewRecipientFiles(id, location.origin, signal); signal.throwIfAborted()
    setReview(value); setSelected(new Set()); setConfirm(false)
  }
  return <details className="recipient-file-storage" aria-busy={working} onToggle={event => { if (event.currentTarget.open && !owners) void run(refresh) }}>
    <summary>{t('Local attachment storage')}</summary>
    <p>{t('Review files retained for private writing. Files used by recovery, version bases or offline reading copies are kept. Close the document in other tabs before reviewing it.')}</p>
    <button type="button" disabled={locked} onClick={() => void run(refresh)}>{t('Refresh local files')}</button>
    {working && <p role="status">{t('Checking local files…')}</p>}
    {removed !== undefined && <p role="status">{t('Removed unused local files. Space released: {size}.', { size: size(removed) })}</p>}
    {error && <p ref={alert} tabIndex={-1} role="alert">{t(error as MessageKey, {} as never)}</p>}
    {owners?.length === 0 && <p>{t('No private attachment files are retained in this browser.')}</p>}
    {!review && owners?.map(owner => <article className="recipient-saved-row" key={owner.id}>
      <strong>{owner.title || t('Retained local files')}</strong><small>{t('{count} locally retained files · {size}', { count: owner.count, size: size(owner.bytes) })}</small>
      <button type="button" disabled={locked} onClick={() => void run(signal => inspect(owner.id, signal))}>{t('Review local files')}</button>
    </article>)}
    {review && <section aria-label={t('Review local files')} className="recipient-file-review">
      <h3 ref={heading} tabIndex={-1}>{review.title || t('Retained local files')}</h3>
      {review.blocked && <p>{t(privateFilesUnreviewable)}</p>}
      {!review.blocked && !review.files.some(row => !row.protected) && <p>{t('All retained files are still in use. Nothing can be removed.')}</p>}
      <div className="recipient-file-list">{review.files.map(({ resource, protected: kept }) => <label key={resource.path}>
        <input type="checkbox" aria-label={t('Select local file {name}', { name: resource.name })} disabled={locked || kept || confirm} checked={selected.has(resource.path)} onChange={event => setSelected(previous => { const next = new Set(previous); if (event.target.checked) next.add(resource.path); else next.delete(resource.path); return next })} />
        <span><strong>{resource.name}</strong><small>{resource.path}</small><small>{t(kept ? 'Kept for retained writing or an offline copy' : 'Not used by retained writing or offline copies')}</small></span><small>{size(resource.bytes)}</small>
      </label>)}</div>
      {confirm && <p>{t('Permanently remove {count} selected unused files from this browser? Documents, recovery records, reading copies and the owner files are kept.', { count: selected.size })}</p>}
      <div className="recipient-local-actions">{confirm ? <>
        <button type="button" disabled={locked} onClick={() => void run(async signal => { const bytes = await removeRecipientFiles(review, [...selected], location.origin, signal); setRemoved(bytes); await refresh(signal) })}>{t('Remove')}</button>
        <button type="button" disabled={locked} onClick={() => setConfirm(false)}>{t('Cancel')}</button>
      </> : <>
        <button type="button" disabled={locked || !selected.size} onClick={() => setConfirm(true)}>{t('Remove selected files')}</button>
        <button type="button" disabled={locked} onClick={() => void run(signal => inspect(review.identity, signal))}>{t('Refresh file review')}</button>
        <button type="button" disabled={locked} onClick={() => { setReview(undefined); setSelected(new Set()); setError('') }}>{t('Back')}</button>
      </>}</div>
    </section>}
  </details>
}
