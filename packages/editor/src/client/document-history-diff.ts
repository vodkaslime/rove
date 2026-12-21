import type { Node } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { presentableDiff } from '@codemirror/merge'
import type { DocumentDifference } from '../shared/library.js'

interface TextRun { start: number; end: number; position: number }
interface BlockText { text: string; runs: TextRun[]; from: number; to: number }

/** Text offsets are mapped per text node, never across table cells or inline atoms. */
export function historyBlockText(document: Node): Map<string, BlockText> {
  const result = new Map<string, BlockText>()
  document.descendants((node, position) => {
    if (node.type.spec.blockConfig?.layoutOnly && typeof node.attrs.id === 'string') { result.set(node.attrs.id, { text: '', runs: [], from: position, to: position + node.nodeSize }); return }
    if (node.type.name !== 'blockContainer' || !node.firstChild || typeof node.attrs.id !== 'string') return
    const content = node.firstChild, block: BlockText = { text: '', runs: [], from: position + 1, to: position + 1 + content.nodeSize }
    content.descendants((child, offset) => {
      if (child.isTextblock && block.text) block.text += '\n'
      if (child.isText) {
        block.runs.push({ start: block.text.length, end: block.text.length + child.text!.length, position: position + 2 + offset })
        block.text += child.text!
      } else if (child.isLeaf) block.text += child.type.name === 'hardBreak' ? '\n' : '\ufffc'
    })
    result.set(node.attrs.id, block)
  })
  return result
}

export function historyDecorations(document: Node, peer: Node, difference: DocumentDifference, side: 'before' | 'after'): DecorationSet {
  const own = historyBlockText(document), other = historyBlockText(peer), decorations: Decoration[] = [], started = Date.now()
  for (const row of difference.blocks) {
    const block = own.get(row.id), opposite = other.get(row.id)
    if (!block) continue
    decorations.push(Decoration.node(block.from, block.to, { 'data-history-kind': row.kind, 'data-history-moved': String(!!row.moved) }))
    if (row.kind !== 'changed' || !opposite || block.text === opposite.text || block.text.length + opposite.text.length > 100000 || Date.now() - started > 100) continue
    const before = side === 'before' ? block : opposite, after = side === 'after' ? block : opposite
    const changes = presentableDiff(before.text, after.text, { scanLimit: 1000, timeout: 25 })
    for (const change of changes) {
      const from = side === 'before' ? change.fromA : change.fromB, to = side === 'before' ? change.toA : change.toB
      for (const run of block.runs) {
        const start = Math.max(from, run.start), end = Math.min(to, run.end)
        if (start < end) decorations.push(Decoration.inline(run.position + start - run.start, run.position + end - run.start, { 'data-history-text': side }))
      }
    }
  }
  return DecorationSet.create(document, decorations)
}

/** Frozen preview documents need one calculation; selection changes reuse it. */
export function historyDiffPlugin(peer: () => Node | undefined, difference: DocumentDifference, side: 'before' | 'after') {
  let cached: { document: Node; peer: Node; decorations: DecorationSet } | undefined
  return new Plugin({ props: { decorations(state) {
    const opposite = peer()
    if (!opposite) return DecorationSet.empty
    if (cached?.document !== state.doc || cached.peer !== opposite) cached = { document: state.doc, peer: opposite, decorations: historyDecorations(state.doc, opposite, difference, side) }
    return cached.decorations
  } } })
}
