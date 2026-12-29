import { statusLabel, moduleRecoveryLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import type { InspectedModuleDraft, ModuleDraftInfo } from '@rove/runtime'
import type { ClientRuntime } from './client-types.js'
import { runProjectClient } from './project-run.js'
import { ModuleSource } from './ModuleSource.js'
import { friendlyErrorText } from './friendly-error.js'

function DraftReview({ draft, busy, error, close, apply }: { draft: InspectedModuleDraft; busy: boolean; error: string; close: () => void; apply: (mode: 'save' | 'run') => void }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [stopError, setStopError] = useState('')
  const [stopping, setStopping] = useState(false)
  const saved = draft.status === 'applied'
  const current = saved ? undefined : draft.current
  useEffect(() => { const element = dialog.current!; element.showModal(); return () => element.close() }, [])
  const dismiss = () => { dialog.current?.close(); close() }
  return <dialog ref={dialog} className={`module-review source-review draft-review ${current ? 'has-current' : ''}`} aria-label={t("Review draft")} onCancel={event => { event.preventDefault(); if (!busy) dismiss() }}>
    <header className="source-review-header"><h2 tabIndex={-1} autoFocus>{draft.manifest.name}</h2><span className="module-status">{saved ? error ? t("Saved · activation failed") : t("Saved") : `${draft.baseDigest ? t("Update module") : t("New module")} · ${statusLabel(t, draft.status)}`}</span></header>
    <div className="source-review-body">
      <p>{draft.summary}</p>
      {draft.author?.parentSessionId && <p>{t("Created by a subagent. Installing creates a workspace run with fresh state that remains available after the subagent finishes.")}</p>}
      {draft.recovery && <p role="status">{moduleRecoveryLabel(t, draft.recovery)}</p>}
      {!saved && <details className="source-review-help"><summary>{t("Saving and startup")}</summary><p>{t("Save without running keeps these files for later and selects manual startup. An existing run keeps its current version. Install and run saves the files and activates this version.")}</p></details>}
      <div className={`source-comparison ${current ? 'has-current' : ''}`}>
        {current && <section><h3>{t("Current files")}</h3><ModuleSource {...current} prefix="Current" /></section>}
        <section><h3>{saved ? t("Saved files") : t("Proposed files")}</h3><ModuleSource source={draft.source} clientSource={draft.clientSource} manifest={draft.manifest} prefix={saved ? 'Saved' : 'Proposed'} /></section>
      </div>
    </div>
    <footer className="source-review-footer">
      {draft.status === 'pending' && draft.conflict && <div className="error" role="alert"><p>{friendlyErrorText(draft.conflict, t)}</p><details><summary>{t("Error details")}</summary><pre>{draft.conflict}</pre></details></div>}
      {draft.error && <div className="error" role="alert"><p>{friendlyErrorText(draft.error, t)}</p><details><summary>{t("Error details")}</summary><pre>{draft.error}</pre></details></div>}
      {error && <p className="error" role="alert">{error}</p>}
      {stopError && <p className="error" role="alert">{stopError}</p>}
      <div className="module-actions">
        <button className="review-close" disabled={busy} onClick={dismiss}>{t("Close")}</button>
        {draft.status === 'pending' && <><button disabled={busy || Boolean(draft.conflict)} onClick={() => apply('save')}>{t("Save without running")}</button><button className="primary-action" disabled={busy || Boolean(draft.conflict)} onClick={() => apply('run')}>{busy ? t("Applying…") : t("Install and run")}</button></>}
        {busy && <button className="stop-button" disabled={stopping} onClick={() => {
          setStopping(true)
          void window.rove.modules.stop(draft.manifest.name).catch(error => setStopError(friendlyErrorText(error, t))).finally(() => setStopping(false))
        }}>{t("Stop module")}</button>}
      </div>
    </footer>
  </dialog>
}

export function DraftsPane({ client, sessionId, drafts, refresh }: { client: ClientRuntime; sessionId: string; drafts: ModuleDraftInfo[]; refresh: () => void }) {
  const { t, locale } = useI18n()
  const [review, setReview] = useState<InspectedModuleDraft>()
  const reviewOpener = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setError('')
    try { await action() } catch (error) { setError(friendlyErrorText(error, t)) }
    finally { refresh(); setBusy(false) }
  }
  const pending = drafts.filter(draft => ['pending', 'failed', 'invalid'].includes(draft.status))
  const history = drafts.filter(draft => ['applied', 'dismissed'].includes(draft.status))
  if (!drafts.length) return null
  return <section className="drafts-pane" aria-label={t("Module drafts")}>
    {pending.length > 0 && <h3>{t("Module drafts ")}<span>{pending.length}</span></h3>}
    {pending.map(draft => <article className="draft-card" key={draft.id}>
      <header><strong>{draft.name}</strong><span className="module-status">{draft.status === 'pending' ? t("awaiting review") : statusLabel(t, draft.status)}</span></header>
      {draft.error ? <div className="error"><p>{friendlyErrorText(draft.error, t)}</p><details><summary>{t("Error details")}</summary><pre>{draft.error}</pre></details></div> : <p>{draft.summary}</p>}
      {draft.author?.parentSessionId && <small>{t("Created by a subagent · saved for workspace review")}</small>}
      {draft.recovery && <p role="status">{moduleRecoveryLabel(t, draft.recovery)}</p>}
      <div className="module-actions">
        <button disabled={busy || draft.status === 'invalid'} onClick={event => { reviewOpener.current = event.currentTarget; void run(async () => setReview(await window.rove.drafts.inspect(draft.id))) }}>{t("Review draft")}</button>
        {draft.author && <button disabled={busy} onClick={() => void run(() => client.sessionList.openAuthor(draft.author!.sessionId, draft.author!.parentSessionId))}>{t("Open author conversation")}</button>}
        {draft.status === 'pending' && <button disabled={busy} onClick={() => void run(async () => { await window.rove.drafts.dismiss(draft.id) })}>{t("Dismiss")}</button>}
      </div>
    </article>)}
    {history.length > 0 && <details className="draft-history"><summary>{t("Draft history ({count})", { count: history.length.toLocaleString(locale) })}</summary>
      {history.map(draft => <div key={draft.id}><strong>{draft.name}</strong> · {statusLabel(t, draft.status)}<p>{draft.summary}</p>
        {draft.author?.parentSessionId && <p>{t("Created by a subagent")}</p>}
        {draft.author && <div className="module-actions"><button disabled={busy} onClick={() => void run(() => client.sessionList.openAuthor(draft.author!.sessionId, draft.author!.parentSessionId))}>{t("Open author conversation")}</button></div>}
        {draft.recovery && <p role="status">{moduleRecoveryLabel(t, draft.recovery)}</p>}
        {draft.backupPath && <small>{t("Previous files were preserved.")}</small>}
      </div>)}
    </details>}
    {error && !review && <p className="error" role="alert">{error}</p>}
    {review && <DraftReview draft={review} busy={busy} error={error} close={() => {
      setReview(undefined)
      requestAnimationFrame(() => { if (reviewOpener.current?.isConnected) reviewOpener.current.focus() })
    }} apply={mode => void run(async () => {
      const id = review.id
      try {
        const module = await window.rove.drafts.apply(id, review.digest, mode)
        if (mode === 'run') await runProjectClient(client, sessionId, module)
        setReview(undefined)
      } catch (error) {
        setReview(await window.rove.drafts.inspect(id))
        throw error
      }
    })} />}
  </section>
}
