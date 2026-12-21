import { blockToNode } from '@blocknote/core'
import { closeHistory } from 'prosemirror-history'
import type { NoteDocument, NoteRecord } from '../shared/document.js'
import { reusableBlocks } from '../shared/document-reuse.js'
import { toEditorBlocks } from './document-blocks.js'
import { DocumentEditors } from './document-editors.js'
import type { DocumentSession } from './documents.js'

export interface FragmentTarget { id: string; epoch: number; revision: number; slot: number; blockId: string; language: string }
export function fragmentTarget(notes: DocumentSession, language: string): FragmentTarget {
  const state = notes.getSnapshot(), record = state.current
  if (!record) throw new Error('Choose a document')
  const slot = state.paneSlots[state.activePane]!, view = DocumentEditors.for(notes).get(record, state.epoch, language, slot)
  return { id: record.document.id, epoch: state.epoch, revision: state.revision, slot, blockId: view.editor.getTextCursorPosition().block.id, language }
}
export async function insertFragment(notes: DocumentSession, target: FragmentTarget, source: NoteRecord) {
  const record = await notes.reusable(source.document.id, source.version)
  if (record.document.reuse !== 'fragment') throw new Error('The insertion document changed. Open the fragment picker again.')
  insertFragmentContent(notes, target, record.document)
}
export function requireFragmentTarget(notes: DocumentSession, target: FragmentTarget) {
  notes.readDocument(target.id)
  const state = notes.document(target.id), snapshot = notes.getSnapshot(), index = snapshot.paneSlots.indexOf(target.slot)
  if (!state || state.epoch !== target.epoch || state.revision !== target.revision || state.loading || state.organizing
    || index < 0 || snapshot.panes[index] !== target.id || snapshot.reading[target.slot]) throw new Error('The insertion document changed. Open the fragment picker again.')
  const view = DocumentEditors.for(notes).get(state.current, state.epoch, target.language, target.slot), editor = view.editor
  if (!notes.canEditModuleBlock(target.id, target.epoch, target.slot) || !editor.isEditable || !editor.getBlock(target.blockId)) throw new Error('The insertion document changed. Open the fragment picker again.')
  return view
}
export function insertFragmentContent(notes: DocumentSession, target: FragmentTarget, content: NoteDocument) {
  const view = requireFragmentTarget(notes, target), editor = view.editor
  const copies = reusableBlocks(content, target.id), blocks = toEditorBlocks(copies) as Parameters<typeof editor.insertBlocks>[0]
  for (const block of blocks) blockToNode(block as Parameters<typeof blockToNode>[0], editor.prosemirrorState.schema, editor.schema.styleSchema).check()
  view.archive.remember(copies)
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
  const inserted = editor.insertBlocks(blocks, target.blockId, 'after')
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
  if (inserted.length) editor.setTextCursorPosition(inserted.at(-1)!.id, 'end')
  requestAnimationFrame(() => { if (editor.domElement?.isConnected) editor.focus() })
}
