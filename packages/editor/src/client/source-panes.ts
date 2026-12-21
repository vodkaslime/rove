import { StateEffect, StateField, Transaction, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { fileText, replaceRawSource } from './source-text.js'
import { changeSourceAttachment, consumeSourceReplacement } from './source-attachments.js'
import type { SourceReadingPosition, SourceViewport } from './source-viewport.js'

export interface SourcePresentation { markdownMode: 'source' | 'live'; reading: boolean }
export const changeSourcePresentation = StateEffect.define<SourcePresentation>()
export const sourcePresentation = StateField.define<SourcePresentation>({
  create: () => ({ markdownMode: 'live', reading: false }),
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(changeSourcePresentation)) value = effect.value
    return value
  },
})
export interface SavedSourcePane extends SourcePresentation {
  slot: number; documentId: string; anchor: number; head: number; readingPosition?: SourceReadingPosition
}
export interface SourcePane {
  documentId: string
  states: Map<string, EditorState>
  view?: EditorView
  pendingViewport?: SourceViewport
}

/** Peer content maps native CodeMirror selections/history without copying either. */
export function sourcePeerTransactions(state: EditorState, transactions: readonly Transaction[]): Transaction[] {
  const result: Transaction[] = []
  for (const origin of transactions) {
    const effects: StateEffect<unknown>[] = origin.effects.filter(effect => effect.is(changeSourceAttachment) || effect.is(consumeSourceReplacement))
    // Undo restores raw newline bytes through the original source-text field.
    // Its private inverse effects are not peer effects; share the resulting raw
    // text so activating another pane cannot replace LF with CRLF after replay.
    if (origin.docChanged || fileText(origin.startState) !== fileText(origin.state)) effects.push(replaceRawSource.of(fileText(origin.state)))
    if (!origin.docChanged && !effects.length) continue
    if (!state.doc.eq(origin.startState.doc)) throw new Error('This document view is no longer active. Reopen it before editing.')
    const next = state.update({ changes: origin.changes, effects, filter: false,
      annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] })
    result.push(next); state = next.state
  }
  return result
}
