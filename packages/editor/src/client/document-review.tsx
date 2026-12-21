import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import { DocumentAppearance, DocumentMedia, DocumentTranslation } from './document-context.js'
import { proposalMatches } from './document-proposals.js'
import { DocumentPreview } from './document-preview.js'
import css from './document.module.css'

/** Reviewing never mounts a live editing peer or changes the underlying document. */
export function DocumentReview({ notes, id, t, language, theme, previewAttachment, close }: { notes: DocumentSession; id: string; t: Translate; language: string; theme: 'dark' | 'light'; previewAttachment(path: string): void; close(): void }) {
  const proposals = useSyncExternalStore(notes.proposals.subscribe, notes.proposals.getSnapshot), state = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const pending = proposals.filter(proposal => proposal.target.documentId === id), [selected, setSelected] = useState(pending[0]?.id)
  const proposal = pending.find(proposal => proposal.id === selected) ?? pending[0]
  const dialog = useRef<HTMLDialogElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const media = useMemo(() => ({ notes, preview: previewAttachment }), [notes, previewAttachment])
  useEffect(() => { dialog.current?.showModal() }, [])
  let current
  try { current = notes.readDocument(id) } catch { /* A closed document keeps its review readable but cannot be accepted. */ }
  const stale = !!proposal && !proposalMatches(proposal, current)
  const accept = async () => {
    if (!proposal || busy) return
    setBusy(true); setError('')
    try { await notes.proposals.accept(proposal.id); if (!notes.proposals.list(id).length) close() }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.reviewDialog}`} aria-label={t('Review proposed changes')} onCancel={close}>
    <header><strong>{t('Review proposed changes')}</strong><button aria-label={t('Close document review')} onClick={close}>×</button></header>
    {pending.length > 1 && <label>{t('Document proposal')}<select value={proposal?.id} disabled={busy} onChange={event => { setSelected(event.target.value); setError('') }}>{pending.map(item => <option key={item.id} value={item.id}>{item.summary}</option>)}</select></label>}
    {proposal ? <>
      <p className={css.reviewSummary}>{proposal.summary}</p>
      <p className={css.help}>{t('Nothing changes until you accept. Accepted changes save locally and can be undone.')}</p>
      <DocumentAppearance.Provider value={{ theme, editable: false }}><DocumentMedia.Provider value={media}><DocumentTranslation.Provider value={t}>
        <div className={css.reviewColumns} key={proposal.id}>
          <section aria-label={t('Before proposed changes')}><h3>{t('Before')}</h3><DocumentPreview document={proposal.before} notes={notes} t={t} language={language} theme={theme} /></section>
          <section aria-label={t('After proposed changes')}><h3>{t('After')}</h3><DocumentPreview document={proposal.after} notes={notes} t={t} language={language} theme={theme} /></section>
        </div>
      </DocumentTranslation.Provider></DocumentMedia.Provider></DocumentAppearance.Provider>
      {stale && <p role="status">{t('The document changed. Request a new proposal before applying changes.')}</p>}
      {!stale && current && !current.editable && <p role="status">{t('Resolve pending document operations, source drafts or conflicts before applying a proposal.')}</p>}
      {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
      <footer><button disabled={busy} onClick={() => { notes.proposals.reject(proposal.id); setError(''); if (!notes.proposals.list(id).length) close() }}>{t('Reject proposal')}</button><button disabled={busy || stale || !current?.editable || state.organizing} onClick={() => void accept()}>{t(busy ? 'Applying…' : 'Accept changes')}</button></footer>
    </> : <p>{t('No pending document proposals.')}</p>}
  </dialog>
}
