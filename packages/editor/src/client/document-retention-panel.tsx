import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { RetentionConfiguration, RetentionSettings, RetentionStatus } from '../shared/document-retention.js'
import { PendingHistoryCleanup } from './history-cleanup.js'
import { DocumentTrashCleanup } from './trash-cleanup.js'
import { RetainedHistories } from './retained-histories.js'
import css from './editor.module.css'

export function EditorRetentionSettings({ editor, t }: { editor: EditorController; t: Translate }) {
  const [open, setOpen] = useState(false)
  return <details className={css.syncSection} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open) }}>
    <summary>{t('Automatic cleanup')}</summary>
    {open && <RetentionControls editor={editor} t={t} />}
  </details>
}
function RetentionControls({ editor, t }: { editor: EditorController; t: Translate }) {
  const active = useSyncExternalStore(editor.subscribe, editor.getSnapshot).active
  const [configuration, setConfiguration] = useState<RetentionConfiguration>(), [draft, setDraft] = useState<RetentionSettings>()
  const [observedRevision, setObservedRevision] = useState<number>()
  const [status, setStatus] = useState<RetentionStatus>(), [busy, setBusy] = useState(false), [error, setError] = useState(''), [review, setReview] = useState(false)
  const live = useRef(true)
  const detail = (error: unknown) => t((error instanceof Error ? error.message : String(error)) as MessageKey, {} as never)
  const reload = async () => { const value = await editor.retentionConfiguration(); if (live.current) { setConfiguration(value); setDraft(value.value); setObservedRevision(value.revision) } }
  useEffect(() => {
    live.current = true
    let reading = false
    const refresh = async () => {
      if (reading || !active) return
      reading = true
      try {
        const [value, current] = await Promise.all([editor.retentionStatus(), editor.retentionConfiguration()])
        if (live.current) { setStatus(value); setObservedRevision(current.revision) }
      }
      catch (reason) { if (live.current) setError(detail(reason)) }
      finally { reading = false }
    }
    void reload().catch(reason => { if (live.current) setError(detail(reason)) }); void refresh()
    const timer = setInterval(() => { void refresh() }, 2000)
    return () => { live.current = false; clearInterval(timer) }
  }, [editor, active])
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); setError('')
    try { await work(); const value = await editor.retentionStatus(); if (live.current) setStatus(value) }
    catch (reason) { if (live.current) setError(detail(reason)) }
    finally { if (live.current) setBusy(false) }
  }
  const disabled = busy || !active || !configuration?.writable
  return <section className={css.syncControls} aria-label={t('Automatic cleanup settings')}>
    <p className={css.help}>{t('Keep everything by default. Enable a policy to remove old local copies automatically while this editor is enabled.')}</p>
    <p className={css.help}>{t('Deleted copies cannot be restored. Current notes, attachments, drafts and undo stay intact. Changed or interrupted Trash copies wait for manual review.')}</p>
    {configuration && observedRevision !== undefined && configuration.revision !== observedRevision && <p role="status">{t('Editor settings changed elsewhere. Reload to use the latest values.')}</p>}
    {configuration && draft && <form onSubmit={event => { event.preventDefault(); void run(async () => {
      const value = await editor.configureRetention(draft, configuration.revision)
      if (live.current) { setConfiguration(value); setDraft(value.value); setObservedRevision(value.revision) }
    }) }}>
      <fieldset disabled={disabled}>
        <label className={css.check}><input type="checkbox" checked={draft.historyEnabled} onChange={event => setDraft({ ...draft, historyEnabled: event.target.checked })} />{t('Automatically remove old history versions')}</label>
        <div className={css.preferenceNumbers}>
          <label>{t('History age (days)')}<input required type="number" min={1} max={36500} disabled={!draft.historyEnabled} value={Number.isNaN(draft.historyDays) ? '' : draft.historyDays} onChange={event => setDraft({ ...draft, historyDays: event.target.valueAsNumber })} /></label>
          <label>{t('Keep latest versions')}<input required type="number" min={1} max={1000} disabled={!draft.historyEnabled} value={Number.isNaN(draft.keepLatest) ? '' : draft.keepLatest} onChange={event => setDraft({ ...draft, keepLatest: event.target.valueAsNumber })} /></label>
        </div>
        <label className={css.check}><input type="checkbox" disabled={!draft.historyEnabled} checked={draft.historyAllLocations} onChange={event => setDraft({ ...draft, historyAllLocations: event.target.checked })} />{t('Include history at all saved locations')}</label>
        <p className={css.help}>{t('Also check histories of moved, deleted or unlisted notes. The same age and latest-version limits apply. This is off by default.')}</p>
        <label className={css.check}><input type="checkbox" checked={draft.trashEnabled} onChange={event => setDraft({ ...draft, trashEnabled: event.target.checked })} />{t('Automatically remove old document Trash')}</label>
        <label>{t('Trash age (days)')}<input required type="number" min={1} max={36500} disabled={!draft.trashEnabled} value={Number.isNaN(draft.trashDays) ? '' : draft.trashDays} onChange={event => setDraft({ ...draft, trashDays: event.target.valueAsNumber })} /></label>
        <label className={css.check}><input type="checkbox" checked={draft.restoredEnabled} onChange={event => setDraft({ ...draft, restoredEnabled: event.target.checked })} />{t('Automatically remove completed restoration copies')}</label>
        <label>{t('Days after restoration')}<input required type="number" min={1} max={36500} disabled={!draft.restoredEnabled} value={Number.isNaN(draft.restoredDays) ? '' : draft.restoredDays} onChange={event => setDraft({ ...draft, restoredDays: event.target.valueAsNumber })} /></label>
        <p className={css.help}>{t('Only unchanged copies with a recorded restoration date are removed automatically. Current restored notes are kept.')}</p>
      </fieldset>
      <div className={css.actions}><button disabled={disabled}>{t('Apply cleanup policy')}</button><button type="button" disabled={busy || !active} onClick={() => void run(reload)}>{t('Reload')}</button></div>
    </form>}
    {status && <div className={css.syncState}>
      <p role="status">{t(status.phase === 'disabled' ? 'Automatic cleanup is off' : status.phase === 'running' ? 'Cleaning up old copies…' : status.phase === 'attention' ? 'Automatic cleanup needs attention' : status.phase === 'waiting' ? 'Automatic cleanup is scheduled' : 'Automatic cleanup finished')}</p>
      {status.completedAt && <small>{t('Last cleanup: {time}', { time: new Date(status.completedAt).toLocaleString() })}</small>}
      {!!(status.historyVersions || status.trashEntries) && <p>{t('Removed {versions} history versions and {entries} Trash entries.', { versions: status.historyVersions, entries: status.trashEntries })}</p>}
      {!!status.protectedTrash && <p>{t('{count} old Trash copies need manual review.', { count: status.protectedTrash })}</p>}
      {!!status.restoredEntries && <p>{t('Completed restorations cleaned: {count}.', { count: status.restoredEntries })}</p>}
      {!!status.protectedRestored && <p>{t('Restorations requiring manual review: {count}.', { count: status.protectedRestored })}</p>}
      {status.more && <p>{t('More old copies will be checked on the next pass.')}</p>}
      <button disabled={busy || !active || status.phase === 'running' || status.phase === 'disabled'} onClick={() => void run(() => editor.runRetention())}>{t('Run cleanup now')}</button>
    </div>}
    <p className={css.help}>{t('Checks run after activation and daily, with additional passes when old copies remain. Unfinished cleanup never resumes automatically.')}</p>
    {(error || status?.error) && <p role="alert">{error || detail(status!.error!)}</p>}
    <details className={css.syncSection} onToggle={event => {
      if (event.target !== event.currentTarget) return
      if (busy && !event.currentTarget.open) { event.currentTarget.open = true; return }
      setReview(event.currentTarget.open)
    }}>
      <summary>{t('Review retained copies')}</summary>
      {review && <>
        <PendingHistoryCleanup access={editor} t={t} disabled={!active || busy || status?.phase === 'running'} hideEmpty />
        <RetainedHistories editor={editor} t={t} disabled={!active || status?.phase === 'running'} busyChanged={setBusy} />
        {editor.documents && <DocumentTrashCleanup access={editor.documents} t={t} busyChanged={setBusy} changed={() => { void run(() => editor.retentionStatus()) }} />}
      </>}
    </details>
  </section>
}
