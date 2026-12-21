import { useEffect, useRef, useState } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { HistoryCleanupAccess, HistoryRetentionList, HistoryRetentionPreview, HistoryRetentionResult } from '../shared/history-retention.js'
import css from './history-cleanup.module.css'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const size = (bytes: number) => bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KiB' : (bytes / 1048576).toFixed(1) + ' MiB'

export function HistoryCleanupPanel({ access, path, t, disabled, busyChanged, changed }: {
  access: HistoryCleanupAccess; path: string; t: Translate; disabled: boolean; busyChanged(busy: boolean): void; changed(): void;
}) {
  const [days, setDays] = useState(30), [keep, setKeep] = useState(10)
  const [preview, setPreview] = useState<HistoryRetentionPreview>(), [selected, setSelected] = useState(new Set<string>())
  const [busy, setBusy] = useState(false), [pendingBusy, setPendingBusy] = useState(false), [confirming, setConfirming] = useState(false)
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [refresh, setRefresh] = useState(0)
  const live = useRef(false), working = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const blocked = busy || pendingBusy || disabled
  const invalidate = () => { setPreview(undefined); setSelected(new Set()); setConfirming(false); setNotice(''); setError('') }
  const run = async (work: () => Promise<void>) => {
    if (working.current || disabled || pendingBusy) return
    working.current = true; setBusy(true); busyChanged(true); setError(''); setNotice('')
    try { await work() } catch (error) { if (live.current) setError(detail(error)) }
    finally { working.current = false; if (live.current) { setBusy(false); busyChanged(false) } }
  }
  const selection = preview?.entries.filter(row => selected.has(row.key)) ?? []
  const bytes = selection.reduce((sum, entry) => sum + entry.files.reduce((sum, file) => sum + file.bytes, 0), 0)
  return <section className={css.panel} aria-label={t('Manage version history')} aria-busy={busy || pendingBusy}>
    <p>{t('Versions are kept until you choose to remove them. Recent versions stay protected. Document files, attachments, drafts and undo are not deleted.')}</p>
    <form className={css.filters} onSubmit={event => { event.preventDefault(); void run(async () => {
      invalidate()
      const value = await access.previewHistoryRetention(path, { olderThanDays: days, keepLatest: keep })
      if (live.current) setPreview(value)
    }) }}>
      <label>{t('Review versions older than')}<select aria-label={t('Review versions older than')} value={days} disabled={blocked || confirming} onChange={event => { setDays(Number(event.target.value)); invalidate() }}>
        <option value={0}>{t('All ages')}</option><option value={7}>{t('7 days')}</option><option value={30}>{t('30 days')}</option><option value={90}>{t('90 days')}</option>
      </select></label>
      <label>{t('Keep latest versions')}<input required type="number" min={1} max={1000} value={Number.isNaN(keep) ? '' : keep} disabled={blocked || confirming} onChange={event => { setKeep(event.target.valueAsNumber); invalidate() }} /></label>
      <button disabled={blocked || confirming}>{t('Review old versions')}</button>
    </form>
    {preview && <>
      <p>{preview.protected === 1 ? t('1 version is protected by this review.') : t('{count} versions are protected by this review.', { count: preview.protected })}</p>
      {!preview.entries.length && <p role="status">{t('No old versions match this review.')}</p>}
      {!!preview.entries.length && <>
        <label className={css.row}><input type="checkbox" disabled={blocked || confirming} checked={selected.size === preview.entries.length} onChange={event => setSelected(new Set(event.target.checked ? preview.entries.map(row => row.key) : []))} />{t('Select reviewed versions')}</label>
        <div className={css.versions}>{preview.entries.map(entry => <label key={entry.key} className={css.row}>
          <input type="checkbox" disabled={blocked || confirming} checked={selected.has(entry.key)} onChange={event => { const next = new Set(selected); if (event.target.checked) next.add(entry.key); else next.delete(entry.key); setSelected(next) }} />
          <span><strong>{entry.title || t('Untitled')}</strong><time dateTime={entry.capturedAt}>{new Date(entry.capturedAt).toLocaleString()}</time></span>
          <small>{size(entry.files.reduce((sum, file) => sum + file.bytes, 0))}</small>
        </label>)}</div>
        <p>{selection.length === 1 ? t('1 version selected · {size} of history files', { size: size(bytes) }) : t('{count} versions selected · {size} of history files', { count: selection.length, size: size(bytes) })}</p>
        {confirming ? <div className={css.confirmation}>
          <p>{t('Permanently delete the selected versions? They will no longer be available to restore. This cannot be undone.')}</p>
          <div className={css.actions}><button disabled={blocked} onClick={() => setConfirming(false)}>{t('Cancel')}</button><button disabled={blocked || !selection.length} onClick={() => void run(async () => {
            try {
              const result = await access.cleanHistory(preview, [...selected])
              if (!live.current) return
              setNotice(result.deleted.length === 1 ? t('Removed 1 history version · {size} of history files.', { size: size(result.bytes) }) : t('Removed {count} history versions · {size} of history files.', { count: result.deleted.length, size: size(result.bytes) }))
              if (result.error) setError(result.error)
            } finally {
              if (live.current) { setPreview(undefined); setSelected(new Set()); setConfirming(false); setRefresh(value => value + 1); changed() }
            }
          })}>{t('Delete versions permanently')}</button></div>
        </div> : <button disabled={blocked || !selection.length} onClick={() => setConfirming(true)}>{t('Delete selected versions…')}</button>}
      </>}
      {preview.remaining > 0 && <p>{t('{count} more old versions remain. Review again after this batch.', { count: preview.remaining })}</p>}
    </>}
    {busy && <p role="status">{t('Working…')}</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {disabled && <p role="status">{t('The document changed. Reopen version history before cleaning up.')}</p>}
    <PendingHistoryCleanup access={access} t={t} refresh={refresh} disabled={busy} busyChanged={value => { setPendingBusy(value); busyChanged(value) }} changed={changed} />
  </section>
}

export function PendingHistoryCleanup({ access, t, refresh = 0, disabled = false, hideEmpty = false, busyChanged, changed }: {
  access: HistoryCleanupAccess; t: Translate; refresh?: number; disabled?: boolean; hideEmpty?: boolean; busyChanged?(busy: boolean): void; changed?(): void;
}) {
  const [pending, setPending] = useState<HistoryRetentionList>(), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false), [confirming, setConfirming] = useState(''), [reload, setReload] = useState(0)
  const live = useRef(false), working = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => {
    let active = true
    void access.pendingHistoryCleanup().then(value => { if (active) { setPending(value); setConfirming('') } }).catch(error => { if (active) setError(detail(error)) })
    return () => { active = false }
  }, [access, refresh, reload])
  const resume = async (key: string) => {
    if (working.current || disabled) return
    working.current = true; setBusy(true); busyChanged?.(true); setError(''); setNotice('')
    try {
      const result: HistoryRetentionResult = await access.resumeHistoryCleanup(key)
      if (!live.current) return
      if (result.error) setError(result.error)
      if (!result.pending) setNotice('History cleanup finished.')
      setReload(value => value + 1); changed?.()
    } catch (error) { if (live.current) setError(detail(error)) }
    finally { working.current = false; if (live.current) { setBusy(false); busyChanged?.(false); setConfirming('') } }
  }
  if (hideEmpty && !pending?.entries.length && !pending?.errors.length && !error && !notice) return null
  return <section className={css.pending} aria-label={t('Interrupted history cleanup')} aria-busy={busy}>
    <details open={!!pending?.entries.length || !!pending?.errors.length || !!error}>
      <summary>{t('Interrupted history cleanup')}</summary>
      <p>{t('Cleanup never resumes automatically. Review the original selection below before continuing, even if the document has moved or is no longer available.')}</p>
      {!pending && !error && <p role="status">{t('Loading…')}</p>}
      {pending && !pending.entries.length && <p>{t('No interrupted history cleanup.')}</p>}
      {pending?.entries.map(operation => <div key={operation.key} className={css.operation}>
        <strong>{operation.path}</strong><time dateTime={operation.createdAt}>{new Date(operation.createdAt).toLocaleString()}</time>
        <details><summary>{t('Original cleanup selection · {count} versions', { count: operation.entries.length })}</summary>
          <ul>{operation.entries.map(entry => <li key={entry.key}>{entry.title} · {new Date(entry.capturedAt).toLocaleString()}</li>)}</ul>
        </details>
        {confirming === operation.key ? <>
          <p>{t('Permanently delete the remaining selected history files? Already removed versions cannot be recovered here.')}</p>
          <div className={css.actions}><button disabled={busy} onClick={() => setConfirming('')}>{t('Cancel')}</button><button disabled={busy || disabled} onClick={() => void resume(operation.key)}>{t('Continue deleting versions')}</button></div>
        </> : <button disabled={busy || disabled} onClick={() => setConfirming(operation.key)}>{t('Resume history cleanup…')}</button>}
      </div>)}
      <button disabled={busy || disabled} onClick={() => { setError(''); setReload(value => value + 1) }}>{t('Refresh')}</button>
    </details>
    {notice && <p role="status">{t(notice as MessageKey, {} as never)}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
    {pending?.errors.map((message, index) => <p role="alert" key={index}>{t(message as MessageKey, {} as never)}</p>)}
  </section>
}
