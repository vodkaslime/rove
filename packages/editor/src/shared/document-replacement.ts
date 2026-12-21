import type { EditorState, Transaction } from 'prosemirror-state'
import type { Node } from 'prosemirror-model'

/** Apply the smallest changed document range so unaffected selections and undo
 * steps keep their mapped positions. External refreshes are not local edits;
 * accepting a reviewed merge is an ordinary undoable transaction.
 */
export function replaceDocumentTransaction(state: EditorState, next: Node, undoable: boolean): Transaction | undefined {
  if (state.doc.eq(next)) return
  const changes: { from: number; to: number; nextFrom: number; nextTo: number }[] = []
  const visit = (before: Node, after: Node, oldPosition: number, newPosition: number) => {
    if (before.eq(after)) return
    if (!before.sameMarkup(after)) { changes.push({ from: oldPosition, to: oldPosition + before.nodeSize, nextFrom: newPosition, nextTo: newPosition + after.nodeSize }); return }
    if (before.childCount && before.childCount === after.childCount && !before.inlineContent) {
      let a = oldPosition + 1, b = newPosition + 1
      for (let i = 0; i < before.childCount; i++) { const left = before.child(i), right = after.child(i); visit(left, right, a, b); a += left.nodeSize; b += right.nodeSize }
      return
    }
    const start = before.content.findDiffStart(after.content)
    if (start === null) return
    const end = before.content.findDiffEnd(after.content)!, overlap = start - Math.min(end.a, end.b)
    if (overlap > 0) { end.a += overlap; end.b += overlap }
    changes.push({ from: oldPosition + 1 + start, to: oldPosition + 1 + end.a, nextFrom: newPosition + 1 + start, nextTo: newPosition + 1 + end.b })
  }
  visit(state.doc, next, -1, -1)
  const transaction = state.tr.setMeta('addToHistory', undoable)
  for (const change of changes.sort((a, b) => b.from - a.from)) transaction.replace(change.from, change.to, next.slice(change.nextFrom, change.nextTo))
  if (!transaction.doc.eq(next)) throw new Error('Document replacement did not reproduce its source.')
  return transaction
}

