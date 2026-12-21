import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView, drawSelection, keymap } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands'
import { bracketMatching, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { search, searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search'
import { json } from '@codemirror/lang-json'
import type { Translate, MessageKey } from '@rove/runtime/i18n'
import { MAX_DOCUMENT_BYTES } from '../shared/document.js'
import { parseDocumentSource, sameDocumentContent } from '../shared/document-source.js'
import { editorAppearance, editorHighlights, type EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import css from './document.module.css'
import code from './code-surface.module.css'

/** Original structured source, edited as a retained draft before guarded application. */
export function DocumentSource({ notes, editor, id, t, close }: { notes: DocumentSession; editor: EditorController; id: string; t: Translate; close(): void }) {
  const state = useSyncExternalStore(notes.subscribe, notes.getSnapshot), prefs = useSyncExternalStore(editor.subscribe, editor.getSnapshot).settings.value
  const [draft, setDraft] = useState(() => notes.sourceDraft(id)), [error, setError] = useState(''), [discarding, setDiscarding] = useState(false)
  const area = useRef<HTMLDivElement>(null), dialog = useRef<HTMLDialogElement>(null), view = useRef<EditorView>(undefined)
  const currentDraft = useRef(draft), appearance = useMemo(() => new Compartment(), []), phrases = useMemo(() => new Compartment(), [])
  const sourceHistory = useMemo(() => new Compartment(), [])
  const current = state.documents[id], pending = !!state.sourceDrafts[id]
  const stale = !current || !sameDocumentContent(current.current.document, draft.record.document)
  const apply = () => {
    setError('')
    try { notes.applySource(id, currentDraft.current); close() } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  useEffect(() => {
    dialog.current?.showModal()
    const instance = new EditorView({ parent: area.current!, state: EditorState.create({ doc: currentDraft.current.text, extensions: [
      json(), sourceHistory.of(history()), drawSelection(), bracketMatching(), indentOnInput(), syntaxHighlighting(editorHighlights), search({ top: true }), highlightSelectionMatches(),
      keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]), appearance.of(editorAppearance(prefs)), phrases.of([]),
      EditorState.transactionFilter.of(transaction => {
        if (transaction.docChanged && new TextEncoder().encode(transaction.newDoc.toString()).length > MAX_DOCUMENT_BYTES) { queueMicrotask(() => setError('The document exceeds 16 MiB.')); return [] }
        return transaction
      }),
      EditorView.updateListener.of(update => {
        if (!update.docChanged) return
        const next = { ...currentDraft.current, text: update.state.doc.toString() }; currentDraft.current = next; setDraft(next); setError(''); setDiscarding(false)
        try { notes.keepSourceDraft(id, next) } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
      }),
    ] }) })
    view.current = instance; instance.focus()
    return () => { view.current = undefined; instance.destroy() }
  }, [notes, id, appearance, phrases, sourceHistory])
  useEffect(() => { view.current?.dispatch({ effects: appearance.reconfigure(editorAppearance(prefs)) }) }, [prefs, appearance])
  useEffect(() => {
    view.current?.contentDOM.setAttribute('aria-label', t('Document source text'))
    view.current?.dispatch({ effects: phrases.reconfigure(EditorState.phrases.of({ Find: t('Find'), Replace: t('Replace'), next: t('Next match'), previous: t('Previous match'), all: t('Select all matches'), 'match case': t('Match case'), regexp: t('Regular expression'), 'by word': t('Whole word'), replace: t('Replace'), 'replace all': t('Replace all'), close: t('Close') })) })
  }, [t, phrases])
  const parsed = useMemo(() => {
    try { return { document: parseDocumentSource(draft.text, draft.record.document) } }
    catch (error) { return { error: error instanceof Error ? error.message : String(error) } }
  }, [draft])
  const discard = () => {
    notes.discardSourceDraft(id)
    const next = notes.sourceDraft(id); currentDraft.current = next; setDraft(next); setError(''); setDiscarding(false)
    view.current?.dispatch({ effects: sourceHistory.reconfigure([]) })
    view.current?.dispatch({ changes: { from: 0, to: view.current.state.doc.length, insert: next.text }, effects: sourceHistory.reconfigure(history()), annotations: Transaction.addToHistory.of(false) })
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([currentDraft.current.text], { type: 'application/json' })), anchor = document.createElement('a')
    anchor.href = url; anchor.download = (draft.record.document.title.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 100) || 'document') + '.source-draft.json'; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  return <dialog ref={dialog} className={`${css.locationDialog} ${css.sourceDialog}`} aria-label={t('Document source')} onCancel={close} onKeyDownCapture={event => {
    if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.nativeEvent.isComposing) return
    if (event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); apply() }
    if (['z', 'y'].includes(event.key.toLowerCase()) && (event.target as Element).closest('.cm-content') && view.current) {
      event.preventDefault(); event.stopPropagation(); if (event.shiftKey || event.key.toLowerCase() === 'y') redo(view.current); else undo(view.current)
    }
  }}>
    <header><strong>{t('Document source')}</strong><button aria-label={t('Close document source')} onClick={close}>×</button></header>
    <p className={css.help}>{t('Edit the original Rove JSON. Applying changes updates this document and saves it locally.')}</p>
    <div className={css.sourceLocation}><span title={current?.current.path}>{current?.current.path || draft.record.path}</span><button onClick={() => { if (view.current) openSearchPanel(view.current) }}>{t('Find and replace')}</button></div>
    <div className={`${css.sourceSurface} ${code.surface}`} ref={area} />
    {stale && <p role="status">{t('The document changed. Reopen its source before applying changes.')}</p>}
    {(error || parsed.error) && <p role="alert">{t((error || parsed.error!) as MessageKey, {} as never)}</p>}
    {pending && <p role={state.allDurable ? 'status' : 'alert'}>{t(state.allDurable ? 'Source draft kept on this device. Apply it to update the document.' : 'Source draft recovery is unavailable. Keep this window open or download the draft.')}</p>}
    {discarding ? <div className={css.sourceDiscard}><p>{t('Discard the source draft and load the current document?')}</p><button onClick={() => setDiscarding(false)}>{t('Keep editing')}</button><button onClick={discard}>{t('Discard source draft')}</button></div>
      : <footer><button onClick={download}>{t('Download source draft')}</button><button onClick={() => setDiscarding(true)}>{t('Reload source')}</button><button disabled={stale || !parsed.document || !pending || current?.saving || current?.loading || current?.conflict} onClick={apply}>{t('Apply source')}</button></footer>}
  </dialog>
}
