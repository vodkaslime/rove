import type { Node } from 'prosemirror-model'
import { Transform } from 'prosemirror-transform'
import type { CommentAnchor, DocumentComments } from './document-comments.js'
import type { CommentPassage } from './document-comment-drafts.js'

// Comment marks change as discussions resolve. They must not invalidate a draft
// whose captured passage and surrounding block content are otherwise unchanged.
const blockContent = (node: Node) => {
  const comment = node.type.schema.marks.comment
  return JSON.stringify((comment ? new Transform(node).removeMark(0, node.content.size, comment).doc : node).toJSON())
}
export function captureCommentPassage(doc: Node, from: number, to: number): CommentPassage {
  if (from > to) [from, to] = [to, from]
  const quote = doc.textBetween(from, to, '\n'), anchors: CommentAnchor[] = [], blocks: Record<string, string> = Object.create(null)
  if (!quote.trim()) throw new Error('Select text before adding a comment.')
  doc.nodesBetween(from, to, (node, position) => {
    if (!node.isText) return
    const start = Math.max(from, position), end = Math.min(to, position + node.nodeSize)
    if (start >= end) return
    const location = doc.resolve(position)
    let depth = location.depth
    while (depth > 0 && location.node(depth).type.name !== 'blockContainer') depth--
    if (!depth) return
    const block = location.node(depth), blockId = String(block.attrs.id), offset = location.start(depth)
    blocks[blockId] = blockContent(block)
    const previous = anchors.at(-1), text = node.text!.slice(start - position, end - position)
    if (previous?.blockId === blockId && previous.to === start - offset) { previous.to = end - offset; previous.text += text }
    else anchors.push({ blockId, from: start - offset, to: end - offset, text })
  })
  if (!anchors.length) throw new Error('Select text before adding a comment.')
  // Normalize structural boundaries to the actual first/last selected text.
  return { quote, anchors, blocks }
}
export function resolveCommentPassage(doc: Node, passage: CommentPassage): { from: number; to: number } | undefined {
  const blocks = new Map<string, { node: Node; start: number }>()
  doc.descendants((node, pos) => { if (node.type.name === 'blockContainer') blocks.set(String(node.attrs.id), { node, start: pos + 1 }) })
  for (const [id, content] of Object.entries(passage.blocks)) if (!blocks.has(id) || blockContent(blocks.get(id)!.node) !== content) return
  const first = passage.anchors[0], last = passage.anchors.at(-1)
  if (!first || !last || !blocks.has(first.blockId) || !blocks.has(last.blockId)) return
  const from = blocks.get(first.blockId)!.start + first.from, to = blocks.get(last.blockId)!.start + last.to
  if (from >= to || to > doc.content.size) return
  try {
    const current = captureCommentPassage(doc, from, to)
    if (JSON.stringify(current.anchors) !== JSON.stringify(passage.anchors) || current.quote !== passage.quote) return
    return { from, to }
  } catch { return }
}

/** Block-local ProseMirror coordinates retain native marks through BlockNote's
 * JSON serialization, which intentionally omits the upstream comment mark.
 * Exact text checks prevent an outside edit from attaching a discussion to
 * unrelated text. Deleted or changed references remain accessible as threads. */
export function commentAnchors(doc: Node): Map<string, CommentAnchor[]> {
  const result = new Map<string, CommentAnchor[]>()
  doc.descendants((node, position) => {
    if (!node.isText) return
    const marks = node.marks.filter(mark => mark.type.name === 'comment' && mark.attrs.threadId)
    if (!marks.length) return
    const location = doc.resolve(position)
    let depth = location.depth
    while (depth > 0 && location.node(depth).type.name !== 'blockContainer') depth--
    if (!depth) return
    const blockId = String(location.node(depth).attrs.id), from = position - location.start(depth), to = from + node.nodeSize
    for (const mark of marks) {
      const anchors = result.get(mark.attrs.threadId) ?? [], previous = anchors.at(-1)
      if (previous?.blockId === blockId && previous.to === from) { previous.to = to; previous.text += node.text! }
      else anchors.push({ blockId, from, to, text: node.text! })
      result.set(mark.attrs.threadId, anchors)
    }
  })
  return result
}
export function captureCommentAnchors(doc: Node, comments: DocumentComments | undefined): DocumentComments | undefined {
  if (!comments || !Object.keys(comments).length) return comments
  const positions = commentAnchors(doc)
  let changed = false
  const result = Object.fromEntries(Object.entries(comments).map(([id, thread]) => {
    const anchors = positions.get(id) ?? []
    if (JSON.stringify(anchors) === JSON.stringify(thread.anchors)) return [id, thread]
    changed = true; return [id, { ...thread, anchors }]
  }))
  return changed ? result : comments
}
export function restoreCommentAnchors(doc: Node, comments: DocumentComments | undefined): Node {
  const type = doc.type.schema.marks.comment
  if (!type || !comments || !Object.keys(comments).length) return doc
  const blocks = new Map<string, { node: Node; start: number }>()
  doc.descendants((node, position) => { if (node.type.name === 'blockContainer') blocks.set(String(node.attrs.id), { node, start: position + 1 }) })
  const transform = new Transform(doc)
  for (const [id, thread] of Object.entries(comments)) for (const anchor of thread.anchors) {
    const block = blocks.get(anchor.blockId)
    if (!block || anchor.to > block.node.content.size) continue
    let valid = true, text = ''
    block.node.nodesBetween(anchor.from, anchor.to, (node, pos) => {
      if (node.isText) text += node.text!.slice(Math.max(0, anchor.from - pos), Math.min(node.nodeSize, anchor.to - pos))
      else if (node.isInline || node.type.name === 'blockGroup') valid = false
    })
    if (!valid || text !== anchor.text || text.length !== anchor.to - anchor.from) continue
    transform.addMark(block.start + anchor.from, block.start + anchor.to, type.create({ threadId: id, orphan: !!thread.deletedAt || !!thread.resolution?.resolved }))
  }
  return transform.doc
}


/** Initial editor mounting can reinitialize the upstream plugin state after the
 * saved marks were restored. Seed its public derived position index from those
 * same marks; do not manufacture a content edit merely to trigger its plugin. */
export function commentPositions(doc: Node): Map<string, { from: number; to: number }> {
  const result = new Map<string, { from: number; to: number }>()
  doc.descendants((node, pos) => {
    for (const mark of node.marks) if (mark.type.name === 'comment' && mark.attrs.threadId) {
      const previous = result.get(mark.attrs.threadId)
      result.set(mark.attrs.threadId, { from: Math.min(previous?.from ?? pos, pos), to: Math.max(previous?.to ?? 0, pos + node.nodeSize) })
    }
  })
  return result
}
