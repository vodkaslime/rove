import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import { recipientLocalCopies, recipientLocalDownload, recipientRecoveryUnavailable, type RecipientRecoveryRecord } from '../client/recipient-recovery.js'
import type { RecipientOfflineState } from './offline.js'
import { decodeRecipientRecovery, exportRecipientRecovery, importRecipientRecovery, recoveryPackageLimit, type RecipientRecoveryPackage } from '../client/recipient-recovery-package.js'
import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { RecipientLocalFiles } from './local-files.js'
import { removeRecipientRecovery } from '../client/recipient-recovery-removal.js'

export function LocalRecipientCopies({ t, offline, edit, busy }: { t: Translate; offline: RecipientOfflineState; edit(record: RecipientRecoveryRecord, index: number): Promise<void>; busy: boolean }) {
  const read = () => {
    try { return recipientLocalCopies(location.origin, localStorage) }
    catch { return { records: [], error: recipientRecoveryUnavailable } }
  }
  const [snapshot, setSnapshot] = useState(read), [error, setError] = useState('')
  const [review, setReview] = useState<RecipientRecoveryPackage>(), [working, setWorking] = useState(false), [restored, setRestored] = useState(false)
  const [removal, setRemoval] = useState<RecipientRecoveryRecord>(), [removed, setRemoved] = useState(false), [activity, setActivity] = useState<'package' | 'remove'>('package')
  const operation = useRef<AbortController | null>(null), input = useRef<HTMLInputElement>(null), importButton = useRef<HTMLButtonElement>(null), reviewHeading = useRef<HTMLHeadingElement>(null), copiesHeading = useRef<HTMLHeadingElement>(null), errorMessage = useRef<HTMLParagraphElement>(null)
  const locked = busy || working
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => { if (review || removal) { reviewHeading.current?.scrollIntoView({ block: 'start' }); reviewHeading.current?.focus({ preventScroll: true }) } }, [review, removal])
  useEffect(() => { if (removed) copiesHeading.current?.focus() }, [removed])
  useEffect(() => { if (error || snapshot.error) { errorMessage.current?.scrollIntoView({ block: 'nearest' }); errorMessage.current?.focus({ preventScroll: true }) } }, [error, snapshot.error])
  const run = async (work: (signal: AbortSignal) => Promise<void>, activity: 'package' | 'remove' = 'package') => {
    if (busy || operation.current) return
    const controller = new AbortController(); operation.current = controller; setWorking(true); setError(''); setRestored(false); setRemoved(false); setActivity(activity)
    try { await work(controller.signal) }
    catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : recipientRecoveryUnavailable) }
    finally { if (operation.current === controller) operation.current = null; setWorking(false) }
  }
  const save = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const refresh = () => { setSnapshot(read()); setError('') }
  useEffect(() => {
    const changed = () => refresh()
    window.addEventListener('storage', changed)
    window.addEventListener('focus', changed)
    return () => { window.removeEventListener('storage', changed); window.removeEventListener('focus', changed) }
  }, [])
  const download = (record: RecipientRecoveryRecord, index?: number) => {
    setError('')
    try {
      const value = recipientLocalDownload(localStorage, record, index)
      save(new Blob([value.text], { type: value.type }), value.name)
    } catch (error) { setError(error instanceof Error ? error.message : recipientRecoveryUnavailable) }
  }
  return <section className="recipient-local" aria-label={t('Copies on this device')} aria-busy={working}>
    <header><h2 ref={copiesHeading} tabIndex={-1}>{t('Copies on this device')}</h2><button type="button" disabled={locked} onClick={refresh}>{t('Refresh')}</button></header>
    <p>{t('Continue private writing, download it, or restore a recovery package. Your changes stay on this device until you reopen an invitation and review them.')}</p>
    <button ref={importButton} type="button" disabled={locked} onClick={() => input.current?.click()}>{t('Import recovery package')}</button>
    <input ref={input} hidden type="file" accept=".zip,.json" aria-label={t('Recovery package file')} onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ''
      if (file) void run(async signal => {
        setReview(undefined); setRemoval(undefined)
        if (file.size > MAX_TRANSFER_BYTES + 1024 * 1024) throw new Error(recoveryPackageLimit)
        const next = await decodeRecipientRecovery(new Uint8Array(await file.arrayBuffer()), location.origin, signal)
        signal.throwIfAborted(); setReview(next)
      })
    }} />
    {working && <p role="status">{t(activity === 'remove' ? 'Removing local recovery…' : 'Preparing recovery package…')} <button type="button" onClick={() => operation.current?.abort()}>{t('Cancel')}</button></p>}
    {restored && <p role="status">{t('Recovery restored on this device. Expand the local copy below to continue private writing.')}</p>}
    {removed && <p role="status">{t('Local recovery removed. Reading copies, attachments and the owner’s document are kept.')}</p>}
    {removal && <section className="recipient-recovery-review" aria-label={t('Remove local recovery')}>
      <h3 ref={reviewHeading} tabIndex={-1}>{t('Remove local recovery')}</h3>
      <p>{t('Permanently remove this local writing and its retained drafts from this browser? This affects every document in this recovery record. Reading copies, attachments, other recovery records and the owner’s document are kept.')}</p>
      {removal.copies.map((copy, index) => <div key={index}><strong>{copy.title}</strong><small>{copy.path}</small></div>)}
      {removal.incomplete && <p>{t('Some retained content cannot be previewed. Download the recovery record to preserve all of its data.')}</p>}
      <p>{t('Download a recovery package or the original record first if you may need this writing again.')}</p>
      {error && <p ref={errorMessage} tabIndex={-1} role="alert">{t(error as MessageKey, {} as never)}</p>}
      <div className="recipient-local-actions"><button type="button" disabled={locked} onClick={() => void run(async signal => {
        await removeRecipientRecovery(removal, location.origin, signal); setRemoval(undefined); setSnapshot(read()); setRemoved(true)
      }, 'remove')}>{t('Remove')}</button><button type="button" disabled={locked} onClick={() => { setRemoval(undefined); setError(''); copiesHeading.current?.focus() }}>{t('Cancel')}</button><button type="button" disabled={locked} onClick={() => download(removal)}>{t('Download recovery record')}</button></div>
    </section>}
    {review && <section className="recipient-recovery-review" aria-label={t('Review recovery package')}>
      <h3 ref={reviewHeading} tabIndex={-1}>{t('Review recovery package')}</h3>
      <p>{t('This restores the exact retained draft and locally available files. Existing different writing is never replaced. The package grants no access to the owner.')}</p>
      {review.record.copies.map((copy, index) => <div key={index}><strong>{copy.title}</strong><small>{copy.path}</small><pre tabIndex={0} aria-label={t('Local copy preview')}>{copy.preview}</pre></div>)}
      {review.record.incomplete && <p>{t('Unapplied source and discussion drafts are retained in the recovery record.')}</p>}
      <details><summary>{t('Included attachment files ({count})', { count: review.attachments.length })}</summary><ul>{review.attachments.map(row => <li key={row.resource.path}>{row.resource.name} <small>{row.resource.bytes.toLocaleString()} B</small></li>)}</ul></details>
      <p>{t('Only files already available in the exporting browser are included. Uncached references and files still awaiting upload may remain unavailable.')}</p>
      {error && <p ref={errorMessage} tabIndex={-1} role="alert">{t(error as MessageKey, {} as never)}</p>}
      <div className="recipient-local-actions"><button type="button" disabled={locked} onClick={() => void run(async signal => {
        await importRecipientRecovery(review, location.origin, signal); setSnapshot(read()); setReview(undefined); setRestored(true)
      })}>{t('Restore private writing')}</button><button type="button" disabled={locked} onClick={() => { setReview(undefined); setError(''); importButton.current?.focus() }}>{t('Cancel')}</button></div>
    </section>}
    <p role="status" data-recipient-offline={offline}>{t(offline === 'ready'
      ? 'Ready to reopen offline in this browser. Keep this address and browser data to access your local copies.'
      : offline === 'preparing' ? 'Preparing this page for offline reopening…'
      : offline === 'unsupported' ? 'Offline reopening requires HTTPS or a localhost address and a supported browser. You can download local copies while this page is open.'
      : 'Offline reopening is unavailable. Keep this page open or download your local copies. Reconnect and reopen to try again.')}</p>
    {(snapshot.error || !review && !removal && error) && <p ref={review || removal ? undefined : errorMessage} tabIndex={-1} role="alert">{t((!review && !removal && error || snapshot.error) as MessageKey, {} as never)}</p>}
    {!snapshot.records.length && !snapshot.error && <p>{t('No local copies were found in this browser.')}</p>}
    {snapshot.records.map(record => <details key={record.key}>
      <summary>{record.copies[0]?.title || t('Retained recovery record')}</summary>
      {record.key.startsWith('rove.documents.pending.v1.') && <p>{t('Earlier local recovery')}</p>}
      {record.copies.map((copy, index) => <div className="recipient-local-copy" key={index}>
        <span>{copy.path || copy.name}</span><pre tabIndex={0} aria-label={t('Local copy preview')}>{copy.preview}</pre>
        <button type="button" onClick={() => download(record, index)}>{t('Download document copy')}</button>
        <button type="button" disabled={locked} onClick={() => { setError(''); void edit(record, index).catch(error => setError(error instanceof Error ? error.message : recipientRecoveryUnavailable)) }}>{t('Continue private writing')}</button>
      </div>)}
      {record.incomplete && <p>{t('Some retained content cannot be previewed. Download the recovery record to preserve all of its data.')}</p>}
      <div className="recipient-local-actions"><button type="button" disabled={locked} onClick={() => void run(async signal => {
        const bytes = await exportRecipientRecovery(record, location.origin, signal)
        signal.throwIfAborted(); save(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), 'document.recovery.zip')
      })}>{t('Download recovery package')}</button><button type="button" onClick={() => download(record)}>{t('Download recovery record')}</button><button type="button" disabled={locked} onClick={() => { setReview(undefined); setRemoval(record); setError(''); setRemoved(false) }}>{t('Remove local recovery')}</button></div>
      <p>{t('Recovery packages include locally available files and private drafts, up to 64 MiB. Document copies and original recovery records contain text and references only.')}</p>
    </details>)}
    <RecipientLocalFiles t={t} busy={locked} records={snapshot.records} />
  </section>
}
