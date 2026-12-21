import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { SyncConfiguration, SyncConflict, SyncOriginal, SyncSettings, SyncStatus } from '../shared/document-sync.js'
import css from './editor.module.css'
import { SyncComparison } from './document-sync-comparison.js'
import type { SyncReviewSession } from './document-sync-review.js'

const phaseLabel = (phase?: SyncStatus['phase'], completed = false) => phase === 'syncing' ? 'Synchronizing…' : phase === 'error' ? 'Sync needs attention'
  : phase === 'conflicts' ? 'Review sync conflicts' : phase === 'ready' ? completed ? 'Synced' : 'Ready to sync' : 'Sync paused'
const message = (t: Translate, value: unknown) => t(String(value instanceof Error ? value.message : value) as MessageKey, {} as never)

export function SyncIndicator({ editor, t, open }: { editor: EditorController; t: Translate; open(): void }) {
  const status = useSyncExternalStore(editor.subscribeSync, editor.getSyncStatus)
  if (!editor.info.librarySync || !status || status.phase === 'paused') return null
  return <button className={css.syncIndicator} onClick={open} title={status.completedAt ? t('Last synchronized: {time}', { time: new Date(status.completedAt).toLocaleString() }) : undefined}>{t(phaseLabel(status.phase, !!status.completedAt))}</button>
}

export function EditorSyncPanel({ editor, t, close }: { editor: EditorController; t: Translate; close(): void }) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const node = panel.current!, previous = document.activeElement
    const observer = new MutationObserver(() => focus())
    const focus = () => { const controls = node.querySelector<HTMLElement>('section[tabindex="-1"]'); if (controls) { controls.focus(); observer.disconnect() } }
    observer.observe(node, { childList: true, subtree: true }); focus()
    return () => { observer.disconnect(); if (previous instanceof HTMLElement && previous.isConnected && (document.activeElement === document.body || node.contains(document.activeElement))) previous.focus() }
  }, [])
  return <aside ref={panel} className={`${css.drawer} ${css.settingsDrawer}`} aria-label={t('Sync across devices')} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.stopPropagation(); close() }
  }}>
    <header><strong>{t('Sync across devices')}</strong><button className={css.icon} aria-label={t('Close editor panel')} onClick={close}>×</button></header>
    <div className={`${css.preferenceBody} ${css.preferences}`}><SyncControls editor={editor} t={t} /></div>
  </aside>
}

export function EditorSyncSettings({ editor, t }: { editor: EditorController; t: Translate }) {
  const [open, setOpen] = useState(false)
  if (!editor.info.librarySync) return null
  return <details className={css.syncSection} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t('Sync across devices')}</summary>
    {open && <SyncControls editor={editor} t={t} showConnection />}
  </details>
}

function SyncControls({ editor, t, showConnection = false }: { editor: EditorController; t: Translate; showConnection?: boolean }) {
  const active = useSyncExternalStore(editor.subscribe, editor.getSnapshot).active
  const status = useSyncExternalStore(editor.subscribeSync, editor.getSyncStatus)
  const [configuration, setConfiguration] = useState<SyncConfiguration>(), [draft, setDraft] = useState<SyncConfiguration['value']>()
  const [password, setPassword] = useState(''), [clearPassword, setClearPassword] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [connectionOpen, setConnectionOpen] = useState(showConnection)
  const live = useRef(true)
  const adopt = (value: SyncConfiguration) => { setConfiguration(value); setDraft(value.value); setPassword(''); setClearPassword(false) }
  useEffect(() => {
    live.current = true
    void editor.syncConfiguration().then(value => { if (live.current) { adopt(value); if (!value.value.endpoint) setConnectionOpen(true) } }, reason => { if (live.current) setError(message(t, reason)) })
    void editor.refreshSyncStatus().catch(reason => { if (live.current) setError(message(t, reason)) })
    return () => { live.current = false }
  }, [editor])
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await work() } catch (reason) { if (live.current) setError(message(t, reason)) }
    finally { if (live.current) setBusy(false) }
  }
  const disabled = busy || !active || !configuration?.writable
  const connection = <>
    <p className={css.help}>{t('Your notes stay local. Connect a WebDAV folder to exchange documents and attachments with your other devices.')}</p>
    <p className={css.help}>{t('Use the same library folders on each device. Unsaved drafts stay on this device until saved locally.')}</p>
    {configuration && draft && <form onSubmit={event => {
      event.preventDefault()
      const value: Partial<SyncSettings> = { ...draft, ...(password || clearPassword ? { password: clearPassword ? '' : password } : {}) }
      void run(async () => { const result = await editor.configureSync(value, configuration.revision); if (live.current) adopt(result) })
    }}>
      <fieldset disabled={disabled}>
        <label className={css.check}><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />{t('Enable synchronization')}</label>
        <label>{t('WebDAV folder URL')}<input type="url" required={draft.enabled} value={draft.endpoint} autoComplete="off" spellCheck={false} onChange={event => setDraft({ ...draft, endpoint: event.target.value })} /></label>
        <label>{t('WebDAV username')}<input value={draft.username} autoComplete="off" onChange={event => setDraft({ ...draft, username: event.target.value })} /></label>
        <label>{t('WebDAV password')}<input type="password" value={password} autoComplete="new-password" placeholder={configuration.hasPassword ? t('Saved password; enter to replace') : ''} onChange={event => { setPassword(event.target.value); setClearPassword(false) }} /></label>
        {configuration.hasPassword && <label className={css.check}><input type="checkbox" checked={clearPassword} onChange={event => setClearPassword(event.target.checked)} />{t('Remove saved password')}</label>}
        <label>{t('Sync interval (seconds)')}<input type="number" min={15} max={3600} required value={draft.intervalSeconds} onChange={event => setDraft({ ...draft, intervalSeconds: event.target.valueAsNumber })} /></label>
      </fieldset>
      <div className={css.actions}><button disabled={disabled}>{t('Apply sync settings')}</button><button type="button" disabled={busy || !active} onClick={() => void run(async () => { const value = await editor.syncConfiguration(); if (live.current) adopt(value) })}>{t('Reload')}</button></div>
    </form>}
  </>
  return <section className={css.syncControls} aria-label={t('Synchronization settings')} tabIndex={-1}>
    {status && <div className={css.syncState}>
      <p role="status">{t(phaseLabel(status.phase, !!status.completedAt))}</p>
      {status.completedAt && <small>{t('Last synchronized: {time}', { time: new Date(status.completedAt).toLocaleString() })}</small>}
      <button disabled={busy || !active || !configuration?.value.enabled || status.phase === 'syncing'} onClick={() => void run(() => editor.synchronize())}>{t('Sync now')}</button>
    </div>}
    {(error || status?.error) && <p role="alert">{error || message(t, status!.error!)}</p>}
    {!!status?.conflicts.length && <div className={css.syncConflicts}>
      <p>{t('Both devices changed these files. Review each version before choosing; neither is overwritten automatically.')}</p>
      <p className={css.help}>{t('Other changes continue to synchronize. Related notes and attachments wait for these choices.')}</p>
      {!!(status.uploaded || status.downloaded) && <p className={css.help}>{t('Other changes synchronized: {sent} sent, {received} received.', { sent: status.uploaded, received: status.downloaded })}</p>}
      {!!status.waiting?.length && <SyncWaiting paths={status.waiting} t={t} />}
      {status.conflicts.map(conflict => <SyncConflictReview key={conflict.path} editor={editor} conflict={conflict} t={t} disabled={busy || !active || status.phase === 'syncing'} run={run} />)}
    </div>}
    {!!status?.copies?.length && <ul className={css.syncCopies}>{status.copies.map(copy => <li key={copy.path}>{t('Other version saved as {path}', { path: copy.path })}</li>)}</ul>}
    {showConnection ? connection : <details className={css.syncSection} open={connectionOpen} onToggle={event => setConnectionOpen(event.currentTarget.open)}>
      <summary>{t('Connection settings')}</summary>{connection}
    </details>}
    <SyncOriginals editor={editor} t={t} disabled={busy || !active} refreshAt={status?.exchangedAt ?? status?.completedAt} run={run} />
  </section>
}

function SyncWaiting({ paths, t }: { paths: string[]; t: Translate }) {
  const [open, setOpen] = useState(false), [limit, setLimit] = useState(100)
  return <details className={css.syncSection} onToggle={event => { setOpen(event.currentTarget.open); if (!event.currentTarget.open) setLimit(100) }}>
    <summary>{t('{count} related files are waiting', { count: paths.length })}</summary>
    {open && <><ul className={css.syncCopies}>{paths.slice(0, limit).map(path => <li key={path}>{path}</li>)}</ul>
      {paths.length > limit && <button onClick={() => setLimit(value => value + 100)}>{t('Show more')}</button>}</>}
  </details>
}

function SyncConflictReview({ editor, conflict, t, disabled, run }: {
  editor: EditorController; conflict: SyncConflict; t: Translate; disabled: boolean; run(work: () => Promise<unknown>): Promise<void>;
}) {
  const [review, setReview] = useState<SyncReviewSession>(), opener = useRef<HTMLButtonElement>(null)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => () => { if (review) void review.dispose().catch(() => {}) }, [review])
  return <section className={css.syncConflict} aria-label={conflict.path}>
    <strong>{conflict.path}</strong>
    <button ref={opener} disabled={disabled} onClick={() => void run(async () => {
      const value = await editor.reviewSync(conflict)
      if (live.current) setReview(value); else await value.dispose()
    })}>{t('Compare versions')}</button>
    {review && <SyncComparison opener={opener} session={review} editor={editor} t={t} disabled={disabled} close={() => setReview(undefined)} refresh={async () => {
      const status = await editor.synchronize()
      if (status.error) throw new Error(status.error)
      const current = status.conflicts.find(row => row.path === conflict.path)
      if (!current) { if (live.current) setReview(undefined); return }
      const value = await editor.reviewSync(current)
      if (live.current) setReview(value); else await value.dispose()
    }} choose={async choice => {
      const status = await editor.resolveSync({ ...review.value.conflict, choice, reviewId: review.value.id })
      if (status.error) throw new Error(status.error)
      if (status.conflicts.some(row => row.path === conflict.path)) throw new Error('The synchronization versions changed. Refresh before choosing a version.')
      if (live.current) setReview(undefined)
    }} />}
  </section>
}

function SyncOriginals({ editor, t, disabled, refreshAt, run }: {
  editor: EditorController; t: Translate; disabled: boolean; refreshAt?: string; run(work: () => Promise<unknown>): Promise<void>;
}) {
  const [open, setOpen] = useState(false), [entries, setEntries] = useState<SyncOriginal[]>(), [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    let live = true; setError('')
    void editor.syncOriginals().then(value => { if (live) setEntries(value.filter(entry => entry.preserved)) }, reason => { if (live) setError(message(t, reason)) })
    return () => { live = false }
  }, [editor, open, refreshAt])
  return <details className={css.syncSection} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open) }}>
    <summary>{t('Preserved attachments')}</summary>
    {open && <>
      <p className={css.help}>{t('Earlier attachments stay available after synchronization replaces them. Restore a separate copy or download the original.')}</p>
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <p role="status">{t('Loading attachment…')}</p>}
      {entries?.length === 0 && <p>{t('No preserved attachments.')}</p>}
      {entries?.map(entry => <SyncOriginalItem key={entry.key + entry.preserved?.version} editor={editor} t={t} entry={entry} disabled={disabled} run={run} />)}
    </>}
  </details>
}

function SyncOriginalItem({ editor, t, entry, disabled, run }: {
  editor: EditorController; t: Translate; entry: SyncOriginal; disabled: boolean; run(work: () => Promise<unknown>): Promise<void>;
}) {
  const [open, setOpen] = useState(false), [url, setUrl] = useState(''), [error, setError] = useState(''), [restored, setRestored] = useState('')
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => {
    if (!open) return
    let active = true; setError(''); setUrl('')
    let lease: ReturnType<EditorController['acquireSyncOriginal']>
    try { lease = editor.acquireSyncOriginal(entry) } catch (reason) { setError(message(t, reason)); return }
    void lease.url.then(value => { if (active) setUrl(value) }, reason => { if (active) setError(message(t, reason)) })
    return () => { active = false; lease.release() }
  }, [editor, open, entry.key, entry.preserved?.version])
  return <details className={css.syncOriginal} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{entry.path} · {new Date(entry.createdAt).toLocaleString()}</summary>
    {open && <>
      <p>{t('Attachment: {count} bytes', { count: entry.preserved!.bytes })}</p>
      <div className={css.actions}>
        {url ? <a href={url} download={entry.path.split('/').at(-1)}>{t('Save preserved copy')}</a> : !error && <span>{t('Loading attachment…')}</span>}
        <button disabled={disabled} onClick={() => void run(async () => { const result = await editor.restoreSyncOriginal(entry); if (live.current) setRestored(result.path) })}>{t('Restore a copy')}</button>
      </div>
      {restored && <p role="status">{t('Restored copy: {path}', { path: restored })}</p>}
      {restored && window.rove?.files?.reveal && <button disabled={disabled} onClick={() => void run(() => window.rove.files.reveal(restored))}>{t('Show in file manager')}</button>}
      {error && <p role="alert">{error}</p>}
    </>}
  </details>
}
