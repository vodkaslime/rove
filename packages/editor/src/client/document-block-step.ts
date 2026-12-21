import { AttrStep, Step, StepResult, type Mappable } from 'prosemirror-transform'
import type { Node, Schema } from 'prosemirror-model'
import type { BlockNoteEditor } from '@blocknote/core'
import { closeHistory } from 'prosemirror-history'

/** Opaque provider state has no generic semantic merge. An old pane's undo
 * consumes its event without overwriting a newer payload from another pane.
 * Position mapping, history and peer transport remain ProseMirror operations.
 */
export class DocumentBlockStep extends AttrStep {
  constructor(pos: number, readonly expected: string, value: string, readonly skip = false) { super(pos, 'payload', value) }
  apply(doc: Node) {
    const node = doc.nodeAt(this.pos)
    if (this.skip || node?.type.name !== 'rovePreserved' || node.attrs.payload !== this.expected) return StepResult.ok(doc)
    return super.apply(doc)
  }
  invert(doc: Node) {
    const node = doc.nodeAt(this.pos)
    return this.skip || node?.type.name !== 'rovePreserved' || node.attrs.payload !== this.expected
      ? new DocumentBlockStep(this.pos, '', '', true)
      : new DocumentBlockStep(this.pos, this.value, this.expected)
  }
  map(mapping: Mappable) {
    const position = mapping.mapResult(this.pos, 1)
    return position.deletedAfter ? null : new DocumentBlockStep(position.pos, this.expected, this.value, this.skip)
  }
  toJSON() { return { stepType: 'roveDocumentBlock', pos: this.pos, expected: this.expected, value: this.value, skip: this.skip } }
  static fromJSON(_schema: Schema, json: { pos: number; expected: string; value: string; skip: boolean }) {
    if (!Number.isSafeInteger(json.pos) || json.pos < 0 || typeof json.expected !== 'string' || typeof json.value !== 'string' || typeof json.skip !== 'boolean') throw new Error('Invalid document block transaction.')
    return new DocumentBlockStep(json.pos, json.expected, json.value, json.skip)
  }
}
Step.jsonID('roveDocumentBlock', DocumentBlockStep)

export function updatePreservedBlock(editor: BlockNoteEditor<any, any, any>, id: string, expected: string, value: string) {
  if (value === expected) return
  let position: number | undefined
  editor.prosemirrorState.doc.descendants((node, offset) => {
    if (node.attrs.id !== id) return
    node.descendants((child, relative) => {
      if (position === undefined && child.type.name === 'rovePreserved' && child.attrs.payload === expected) position = offset + 1 + relative
      return position === undefined
    })
    return false
  })
  if (position === undefined) throw new Error('This content block changed or is no longer editable.')
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr).step(new DocumentBlockStep(position, expected, value)))
  editor.prosemirrorView.dispatch(closeHistory(editor.prosemirrorState.tr))
}
