import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { EditorController } from './controller.js'
import type { DocumentAgentSession, DocumentAgentState } from './document-agent-session.js'
import css from './document.module.css'

export function SourceSelectionControls({ editor, agent, result, t, ask, review, response, extensions }: { editor: EditorController; agent: DocumentAgentSession; result?: DocumentAgentState; t: Translate; ask(): void; review(): void; response(): void; extensions?: () => void }) {
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot), [error, setError] = useState('')
  const run = async (work: () => Promise<unknown>) => { try { setError(''); await work() } catch (error) { setError(error instanceof Error ? error.message : String(error)) } }
  const pending = result && ['starting', 'waiting'].includes(result.phase), proposal = result?.source
  return <span className={css.selectionStatus}>
    {!pending && proposal?.phase !== 'pending' && state.language === 'markdown' && state.from !== state.to && <button disabled={state.reading || state.busy || state.conflict} onClick={ask}>{t('Ask Agent about selection')}</button>}
    {extensions && state.language === 'markdown' && state.from !== state.to && <button disabled={state.reading || state.busy || state.conflict} aria-label={t('Selection extensions')} onClick={extensions}>{t('Extensions')}</button>}
    {pending && <span>{t('Agent is working…')}</span>}
    {result?.phase === 'error' && <button onClick={response}>{t('Selection request needs attention')}</button>}
    {result?.phase === 'ready' && (proposal?.phase === 'pending' ? <button onClick={review}>{t('Review changes ({count})', { count: 1 })}</button>
      : !proposal && <button onClick={response}>{t('Read Agent response')}</button>)}
    {proposal?.phase === 'accepted' && proposal.revision === state.revision && !state.conflict && <button disabled={state.reading || state.saving || state.busy} onClick={() => void run(() => agent.undoSource(result!.id))}>{t('Undo accepted changes')}</button>}
    {result && <button aria-label={t('Dismiss selection request')} title={t('Dismiss this request. Manage Agent execution in the conversation.')} onClick={() => void agent.dismiss(result.id)}>×</button>}
    {error && <span role="alert">{t(error as MessageKey, {} as never)}</span>}
  </span>
}

export function SourceSelectionReview({ editor, agent, result, t, close }: { editor: EditorController; agent: DocumentAgentSession; result: DocumentAgentState; t: Translate; close(): void }) {
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot), dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), alive = useRef(true)
  const proposal = result.source!, target = proposal.selection
  const stale = state.reading || !state.active || state.documentId !== target.documentId || state.revision !== target.revision || state.path !== target.path || state.conflict
  useEffect(() => { alive.current = true; dialog.current?.showModal(); return () => { alive.current = false } }, [])
  const accept = async () => {
    setBusy(true); setError('')
    try { await agent.acceptSource(result.id); if (alive.current) close() }
    catch (error) { if (alive.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (alive.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.reviewDialog} ${css.sourceSelectionReview}`} aria-label={t('Review proposed changes')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Review proposed changes')}</strong><button disabled={busy} aria-label={t('Close document panel')} onClick={close}>×</button></header>
    <p className={css.reviewSummary}>{result.summary}</p><p>{target.path || t('Untitled')}</p>
    <div className={css.reviewColumns}><section><h3>{t('Before')}</h3><pre>{target.text}</pre></section><section><h3>{t('After')}</h3><pre>{proposal.text}</pre></section></div>
    <p>{t('Only the selected Markdown will change. Everything outside the selection is kept.')}</p>
    {(error || stale) && <p role="alert">{t((error || 'The document changed. Select the text again.') as MessageKey, {} as never)}</p>}
    <footer><button disabled={busy} onClick={() => { agent.rejectSource(result.id); close() }}>{t('Reject proposal')}</button><button disabled={busy || stale || proposal.phase !== 'pending'} onClick={() => void accept()}>{t('Accept changes')}</button></footer>
  </dialog>
}
