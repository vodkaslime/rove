import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MessageKey, Translate } from '@rove/runtime/i18n'
import type { DocumentSession } from './documents.js'
import type { DocumentEditor } from './document-blocks.js'
import type { DocumentAgentAction } from '../shared/document-agent.js'
import type { DocumentAgentBridge, DocumentAgentState } from './document-agent-session.js'
import { captureDocumentSelection, selectionOperations } from './document-selection.js'
import { captureSourceSelection } from './source-selection.js'
import type { EditorController } from './controller.js'
import css from './document.module.css'

export const DocumentAgentContext = createContext<DocumentAgentBridge | undefined>(undefined)
export function SelectionAgent({ editor, notes, documentId, language, t, close }: { editor: DocumentEditor; notes: DocumentSession; documentId: string; language: string; t: Translate; close(): void }) {
  const [captured] = useState(() => { try { return { selection: captureDocumentSelection(notes, documentId, editor) } } catch (error) { return { error: error instanceof Error ? error.message : String(error) } } })
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot)
  const selection = captured.selection, current = state.documents[documentId]
  const stale = selection && (!current || current.epoch !== selection.current.epoch || current.revision !== selection.current.revision)
  return <SelectionRequest parts={selection?.spans} failure={captured.error} stale={!!stale} t={t} close={close}
    send={(action, instruction, bridge) => notes.agent.start(selection!, action, instruction, language === 'zh' ? 'Simplified Chinese' : 'English', bridge, replacements => selectionOperations(selection!, replacements))} />
}
export function SourceSelectionAgent({ editor, notes, language, t, close }: { editor: EditorController; notes: DocumentSession; language: string; t: Translate; close(): void }) {
  const [captured] = useState(() => { try { return { selection: captureSourceSelection(editor) } } catch (error) { return { error: error instanceof Error ? error.message : String(error) } } })
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot), selection = captured.selection
  const stale = selection && (!state.active || state.documentId !== selection.documentId || state.revision !== selection.revision || state.path !== selection.path || state.conflict)
  return <SelectionRequest parts={selection ? [{ id: 'part-1', text: selection.text }] : undefined} failure={captured.error} stale={!!stale} t={t} close={close}
    send={(action, instruction, bridge) => notes.agent.startSource(editor, selection!, action, instruction, language === 'zh' ? 'Simplified Chinese' : 'English', bridge)} />
}
function SelectionRequest({ parts, failure, stale, send: submit, t, close }: { parts?: { id: string; text: string }[]; failure?: string; stale: boolean; send(action: DocumentAgentAction, instruction: string, bridge: DocumentAgentBridge): Promise<unknown>; t: Translate; close(): void }) {
  const bridge = useContext(DocumentAgentContext), dialog = useRef<HTMLDialogElement>(null)
  const [action, setAction] = useState<DocumentAgentAction>('rewrite'), [instruction, setInstruction] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { dialog.current?.showModal() }, [])
  const send = async () => {
    if (!parts || !bridge || busy || stale) return
    setBusy(true); setError('')
    try { await submit(action, instruction, bridge); if (alive.current) close() }
    catch (error) { if (alive.current) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (alive.current) setBusy(false) }
  }
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.selectionDialog}`} aria-label={t('Ask Agent about selection')} onCancel={event => { if (busy) event.preventDefault(); else close() }}>
    <header><strong>{t('Ask Agent about selection')}</strong><button disabled={busy} aria-label={t('Close selection request')} onClick={close}>×</button></header>
    {parts && <><div className={css.selectionExcerpt}>{parts.map(span => <p key={span.id}>{span.text}</p>)}</div>
      <label>{t('Selection action')}<select aria-label={t('Selection action')} value={action} disabled={busy} onChange={event => setAction(event.target.value as DocumentAgentAction)}>
        <option value="rewrite">{t('Improve writing')}</option><option value="shorten">{t('Make shorter')}</option><option value="summarize">{t('Summarize selection')}</option><option value="translate">{t('Translate selection')}</option><option value="explain">{t('Explain selection')}</option><option value="custom">{t('Custom instruction')}</option>
      </select></label>
      <label>{t(action === 'translate' ? 'Target language and instructions' : 'Instructions (optional)')}<textarea aria-label={t(action === 'translate' ? 'Target language and instructions' : 'Instructions (optional)')} autoFocus disabled={busy} value={instruction} maxLength={4000} rows={3} onChange={event => setInstruction(event.target.value)} /></label>
      <p className={css.help}>{t('The selected text is sent to your configured Agent. Document edits wait for your review.')}</p>
    </>}
    {!bridge && <p role="status">{t('The Agent conversation service is unavailable.')}</p>}
    {(error || failure || stale) && <p role="alert">{t((error || failure || 'The document changed. Select the text again.') as MessageKey, {} as never)}</p>}
    <footer><button disabled={busy || !parts || !bridge || stale || action === 'translate' && !instruction.trim() || action === 'custom' && !instruction.trim()} onClick={() => void send()}>{t(busy ? 'Sending selection…' : 'Send to Agent')}</button></footer>
  </dialog>
}
export function SelectionResponse({ result, t, close }: { result: DocumentAgentState; t: Translate; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.selectionDialog}`} aria-label={t('Agent selection response')} onCancel={close}>
    <header><strong>{t('Agent selection response')}</strong><button aria-label={t('Close selection response')} onClick={close}>×</button></header>
    <div className={css.selectionExcerpt}>{result.error ? <p role="alert">{t(result.error as MessageKey, {} as never)}</p> : <><p>{result.summary}</p><p>{result.explanation || t('No text changes were proposed.')}</p></>}</div>
  </dialog>
}
