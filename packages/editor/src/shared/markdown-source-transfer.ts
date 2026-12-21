import { markdownAnchors, type MarkdownNode } from './markdown-links.js'
import { frontmatterRegion } from './markdown-metadata.js'
import { captureMarkdownFragment } from './markdown-reuse.js'
import { markdownTransferPassages, markdownTransferTree } from './document-transfer-position.js'
import { markdownLineStart, outdentMarkdownPassage } from './markdown-indentation.js'

const invalid = 'Choose complete Markdown blocks to transfer, outside document properties.'
const unsafe = 'Finish the open Markdown block before inserting transferred content.'
const start = (node: MarkdownNode) => node.position!.start.offset!
const end = (node: MarkdownNode) => node.position!.end.offset!
interface Range { from: number; to: number }
interface ListSelection extends Range { list: MarkdownNode; first: number; count: number }
interface TransferRange extends Range { definitions: Range[]; list?: MarkdownNode; first?: number; count?: number }
const walk = (node: MarkdownNode, visit: (node: MarkdownNode) => void) => { visit(node); node.children?.forEach(child => walk(child, visit)) }

function validateRange(text: string, range: Range) {
  const region = frontmatterRegion(text), from = region.present ? region.end : text.startsWith('\ufeff') ? 1 : 0
  if (region.warning || !range || Object.keys(range).some(key => !['from', 'to'].includes(key)) || !Number.isSafeInteger(range.from) || !Number.isSafeInteger(range.to)
    || range.from < from || range.to > text.length || range.from >= range.to || !text.slice(range.from, range.to).trim()) throw new Error(invalid)
}

/** Choose the deepest list that contains the actual selected text. A parent
 * item includes all its children; adjacent items form one complete range. */
function listSelection(text: string, range: Range, root: MarkdownNode): ListSelection | undefined {
  const selected = text.slice(range.from, range.to), from = range.from + selected.length - selected.trimStart().length, to = range.from + selected.trimEnd().length
  const anchors = markdownAnchors(text, root)
  let result: ListSelection | undefined
  walk(root, list => {
    if (list.type !== 'list') return
    const markers = anchors.filter(anchor => anchor.from === start(list) && anchor.markerFrom !== undefined && anchor.markerFrom >= end(list))
    const extent = Math.max(end(list), ...markers.map(anchor => anchor.to))
    if (extent < to || start(list) > from && (from < markdownLineStart(text, start(list)) || !/^[\t >]*$/.test(text.slice(from, start(list))))) return
    const items = list.children ?? [], first = to > end(list) ? 0 : items.findIndex(item => end(item) > from)
    let last = items.length - 1
    while (last >= 0 && start(items[last]!) >= to) last--
    if (first < 0 || last < first) return
    let right = end(items[last]!)
    // A standalone marker addresses the whole list. It moves only when every
    // item moves; partial extraction leaves it with the original container.
    if (first === 0 && last === items.length - 1) right = extent
    result = { from: start(items[first]!), to: right, list, first, count: last - first + 1 }
  })
  return result
}

export function markdownTransferSelection(text: string, range: Range): Range {
  if (!range || !Number.isSafeInteger(range.from) || !Number.isSafeInteger(range.to) || range.from < 0 || range.to > text.length || range.from >= range.to) throw new Error(invalid)
  const region = frontmatterRegion(text)
  range = { from: Math.max(range.from, region.present ? region.end : text.startsWith('\ufeff') ? 1 : 0), to: range.to }
  validateRange(text, range)
  const list = listSelection(text, range, markdownTransferTree(text))
  if (list) return { from: list.from, to: list.to }
  const rows = markdownTransferPassages(text).filter(row => row.to > range.from && row.from < range.to)
  if (!rows.length) throw new Error(invalid)
  return { from: rows[0]!.from, to: rows.at(-1)!.to }
}

/** The Host derives structure from the saved source. Client offsets cannot
 * authorize cutting part of a list item, technical block, table or identity. */
export function markdownTransferRange(text: string, range: Range): TransferRange {
  validateRange(text, range)
  const root = markdownTransferTree(text), rows = root.children ?? [], selected = rows.filter(row => end(row) > range.from && start(row) < range.to)
  const anchors = markdownAnchors(text, root), overlaps = anchors.filter(row => row.to > range.from && row.from < range.to && (row.from < range.from || row.to > range.to))
  const containers: MarkdownNode[] = [], definitions: Range[] = []
  walk(root, node => {
    if (['list', 'listItem', 'blockquote'].includes(node.type)) containers.push(node)
    if (node.type === 'definition' && start(node) >= range.from && end(node) <= range.to) definitions.push({ from: start(node), to: end(node) })
  })
  if (selected.some(row => row.type !== 'definition') && selected.every(row => start(row) >= range.from && end(row) <= range.to) && !overlaps.length)
    return { ...range, definitions }
  const list = listSelection(text, range, root)
  if (!list || list.from < range.from || list.to > range.to || text.slice(range.from, list.from).trim() || text.slice(list.to, range.to).trim()) throw new Error(invalid)
  if (overlaps.some(anchor => !containers.some(node => start(node) === anchor.from && start(node) <= range.from && end(node) >= range.to
    && anchor.markerFrom !== undefined && anchor.markerFrom >= range.to))) throw new Error(invalid)
  return { ...list, ...range, definitions }
}

/** Compare admitted sibling boundaries before removing or normalizing source.
 * A destination in another container is never the original placement. */
export function unchangedMarkdownTransfer(text: string, range: TransferRange, at: number, list?: number): boolean {
  const root = markdownTransferTree(text), selected = listSelection(text, range, root)
  let siblings: MarkdownNode[]
  if (list !== undefined) {
    if (!selected || start(selected.list) !== list) return false
    siblings = selected.list.children ?? []
  } else {
    if (range.list) return false
    siblings = root.children ?? []
  }
  const first = siblings.findIndex(node => end(node) > range.from)
  let last = siblings.length - 1
  while (last >= 0 && start(siblings[last]!) >= range.to) last--
  if (first < 0 || last < first || start(siblings[first]!) < range.from || end(siblings[last]!) > range.to) return false
  const left = first ? end(siblings[first - 1]!) : 0, right = last + 1 < siblings.length ? start(siblings[last + 1]!) : text.length
  return at >= left && at <= start(siblings[first]!) || at >= end(siblings[last]!) && at <= right
}

export function captureTransferredMarkdown(text: string, range: Range, identity?: string) {
  const selected = markdownTransferRange(text, range)
  return captureMarkdownFragment(text, range.from, range.to, identity, selected.list ? fragment => outdentMarkdownPassage(text, range.from, fragment) : undefined)
}

function semantic(node: MarkdownNode): unknown {
  const { position: _, spread: _spread, ...value } = node as MarkdownNode & { spread?: boolean }
  return { ...value, ...(node.children ? { children: node.children.filter(child => child.type !== 'definition').map(semantic) } : {}) }
}
function definitions(root: MarkdownNode) {
  const result = new Map<string, MarkdownNode>()
  walk(root, node => { if (node.type === 'definition' && node.identifier && !result.has(node.identifier)) result.set(node.identifier, node) })
  return result
}

/** Remove only admitted source content. Retained definitions keep their first
 * binding, including when authored inside a moved item. The existing journal
 * still owns publication, original snapshots, recovery and exact-file undo. */
export function removeTransferredMarkdown(text: string, range: Range): string {
  return removeTransferredMarkdownResult(text, range).text
}

/** Map a frozen destination boundary through this exact removal, including
 * reference definitions retained before a nested list. */
export function removeTransferredMarkdownResult(text: string, range: Range) {
  const selected = markdownTransferRange(text, range), region = frontmatterRegion(text)
  const root = markdownTransferTree(text), originalDefinitions = definitions(root), expected = structuredClone(root)
  const prune = (node: MarkdownNode) => {
    node.children = node.children?.flatMap(child => {
      if (selected.list && child.type === 'list' && start(child) === start(selected.list)) {
        child.children!.splice(selected.first!, selected.count!)
        if (!child.children!.length) return []
        if (child.ordered && selected.first === 0) child.start = Number(/^\d+/.exec(text.slice(start(child.children![0]!)))![0])
        return [child]
      }
      if (start(child) >= range.from && end(child) <= range.to) return []
      prune(child); return [child]
    })
  }
  prune(expected)
  let after = text.slice(0, range.from) + text.slice(range.to)
  let replacement = '', prefix = '', prefixAt = 0
  if (!selected.list) {
    const retained = selected.definitions.map(row => outdentMarkdownPassage(text, row.from, text.slice(row.from, row.to))).join(region.eol + region.eol)
    replacement = retained
    after = text.slice(0, range.from) + retained + text.slice(range.to)
  } else {
    const retained = [...originalDefinitions.values()].filter(node => start(node) >= range.from && end(node) <= range.to)
      .map(node => outdentMarkdownPassage(text, start(node), text.slice(start(node), end(node))))
    if (retained.length) {
      const at = region.present ? region.end : text.startsWith('\ufeff') ? 1 : 0
      prefixAt = at; prefix = region.eol + retained.join(region.eol) + region.eol + region.eol
      after = after.slice(0, at) + prefix + after.slice(at)
    }
  }
  const next = markdownTransferTree(after)
  if (JSON.stringify(semantic(expected)) !== JSON.stringify(semantic(next))) throw new Error(unsafe)
  const nextDefinitions = definitions(next)
  walk(next, node => {
    if (!['linkReference', 'imageReference'].includes(node.type) || !node.identifier) return
    const before = originalDefinitions.get(node.identifier), after = nextDefinitions.get(node.identifier)
    if (JSON.stringify(before && semantic(before)) !== JSON.stringify(after && semantic(after))) throw new Error(unsafe)
  })
  return { text: after, map(position: number) {
    const removed = position <= range.from ? position : position >= range.to ? position + replacement.length - (range.to - range.from) : range.from + replacement.length
    return removed + (prefix && removed >= prefixAt ? prefix.length : 0)
  } }
}
