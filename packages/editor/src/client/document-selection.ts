import { docToBlocks } from '@blocknote/core'
import type { EditorState } from 'prosemirror-state'
import type { Mark } from 'prosemirror-model'
import type { DocumentEditor } from './document-blocks.js'
import { fromEditorBlocks } from './document-block-conversion.js'
import type { DocumentSession } from './documents.js'
import type { DocumentBlock } from '../shared/document.js'
import type { DocumentRead, DocumentOperation } from '../shared/document-edits.js'
import { selectionLimit, type SelectionPart } from '../shared/document-agent.js'

export interface SelectionSpan extends SelectionPart { from: number; to: number }
export interface DocumentSelection { current: DocumentRead; state: EditorState; spans: SelectionSpan[] }

/** Split at textblock and inline-atom boundaries, preserving non-text content exactly. */
export function textSelectionSpans(state: EditorState): SelectionSpan[] {
  const spans: SelectionSpan[] = [], { from, to } = state.selection
  if (from === to) throw new Error('Select text in the document before asking Agent.')
  state.doc.nodesBetween(from, to, (node, position) => {
    if (!node.isText) return
    const start = Math.max(from, position), end = Math.min(to, position + node.nodeSize)
    if (start >= end) return
    const text = node.text!.slice(start - position, end - position), previous = spans.at(-1)
    if (previous?.to === start) { previous.to = end; previous.text += text }
    else spans.push({ id: 'part-' + (spans.length + 1), text, from: start, to: end })
  })
  if (!spans.length) throw new Error('Select text in the document before asking Agent.')
  if (spans.length > 100 || spans.reduce((size, span) => size + span.text.length, 0) > selectionLimit) throw new Error('Select up to 65,536 characters in 100 text passages.')
  return spans
}
export function captureDocumentSelection(notes: DocumentSession, documentId: string, editor: DocumentEditor): DocumentSelection {
  if (!editor.isEditable) throw new Error('Switch to editing mode before asking Agent to change text.')
  const current = notes.readDocument(documentId), state = editor.prosemirrorState
  return { current, state, spans: textSelectionSpans(state) }
}
export function selectionTransaction(state: EditorState, spans: SelectionSpan[], replacements: SelectionPart[]) {
  const values = new Map(replacements.map(part => [part.id, part.text]))
  if (values.size !== spans.length || replacements.length !== values.size || spans.some(span => !values.has(span.id))) throw new Error('The Agent response must address exactly the selected text passages.')
  const transaction = state.tr
  for (const span of [...spans].reverse()) {
    const replacement = values.get(span.id)!
    if (typeof replacement !== 'string' || replacement.length > selectionLimit) throw new Error('Invalid document selection result.')
    if (replacement === span.text) continue
    // Retain formatting common to the entire passage, including non-inclusive
    // links. Never extend a link/style that covered only part of the selection.
    let common: readonly Mark[] | undefined
    state.doc.nodesBetween(span.from, span.to, node => {
      if (node.isText) common = common ? common.filter(mark => mark.isInSet(node.marks)) : node.marks
    })
    if (replacement) transaction.replaceWith(span.from, span.to, state.schema.text(replacement, common))
    else transaction.delete(span.from, span.to)
  }
  transaction.doc.check()
  return transaction
}
export function selectionOperations(selection: DocumentSelection, replacements: SelectionPart[]): DocumentOperation[] {
  const transaction = selectionTransaction(selection.state, selection.spans, replacements)
  const original = selection.current.document.blocks
  const before = fromEditorBlocks(docToBlocks(selection.state.doc) as unknown as DocumentBlock[], original)
  const after = fromEditorBlocks(docToBlocks(transaction.doc) as unknown as DocumentBlock[], original)
  const previous = new Map<string, DocumentBlock>()
  const visit = (blocks: DocumentBlock[], work: (block: DocumentBlock) => void) => { for (const block of blocks) { work(block); if (block.children) visit(block.children, work) } }
  visit(before, block => previous.set(block.id, block))
  const operations: DocumentOperation[] = []
  visit(after, block => {
    if (JSON.stringify(previous.get(block.id)?.content) !== JSON.stringify(block.content)) operations.push({ kind: 'update', id: block.id, content: block.content ?? [] })
  })
  return operations
}
