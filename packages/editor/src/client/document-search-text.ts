import { Schema, type Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } })
interface TextRun { state: EditorState; positions: number[] }
const cache = new WeakMap<Node, TextRun[]>()

/** A search-only projection. Original nodes, transactions and saved blocks remain
 * authoritative. Newlines join prose blocks; opaque content, cells and layout
 * containers bound runs so replacement cannot silently remove intervening media.
 */
export function documentSearchTextRuns(doc: Node): readonly TextRun[] {
  const existing = cache.get(doc)
  if (existing) return existing
  const runs: TextRun[] = []
  let text = '', positions: number[] = []
  const finish = () => {
    if (positions.length) runs.push({ state: EditorState.create({ schema, doc: schema.node('doc', null, schema.node('paragraph', null, text ? schema.text(text) : undefined)) }), positions })
    text = ''; positions = []
  }
  const visit = (node: Node, start: number) => {
    if (node.isTextblock) {
      if (positions.length) { text += '\n'; positions.push(start) }
      else positions.push(start)
      node.forEach((child, offset) => {
        const value = child.isText ? child.text! : /^(hardBreak|hard_break)$/.test(child.type.name) ? '\n' : '\ufffc'
        text += value
        for (let index = 1; index <= value.length; index++) positions.push(start + offset + (child.isText ? index : child.nodeSize))
      })
      return
    }
    if (node.isLeaf || node.isAtom) { finish(); return }
    const boundary = node.type.spec.tableRole === 'cell' || node.type.spec.tableRole === 'header_cell' || node.type.spec.blockConfig?.layoutOnly
    if (boundary) finish()
    node.forEach((child, offset) => visit(child, start + offset + 1))
    if (boundary) finish()
  }
  // The document itself has no opening token.
  doc.forEach((child, offset) => visit(child, offset + 1)); finish()
  cache.set(doc, runs)
  return runs
}

/** Map a source boundary into a run without rounding into hidden structure. */
export function searchTextOffset(positions: readonly number[], source: number, bias: -1 | 1): number {
  let lo = 0, hi = positions.length
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (positions[mid]! < source) lo = mid + 1; else hi = mid }
  return bias < 0 && positions[lo] !== source ? lo - 1 : lo
}

export function selectedDocumentSearchText(doc: Node, from: number, to: number): string {
  if (from >= to) return ''
  return documentSearchTextRuns(doc).flatMap(run => {
    const start = Math.max(0, searchTextOffset(run.positions, from, 1)), end = Math.min(run.positions.length - 1, searchTextOffset(run.positions, to, -1))
    return end > start ? [run.state.doc.textContent.slice(start, end)] : []
  }).join('\n')
}
