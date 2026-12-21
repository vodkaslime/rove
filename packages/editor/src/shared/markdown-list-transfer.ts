import { invalidTransferPosition, markdownListAt, markdownTransferPassages, markdownTransferTree } from './document-transfer-position.js'
import type { MarkdownNode } from './markdown-links.js'
import { frontmatterRegion } from './markdown-metadata.js'
import { markdownLineStart as lineStart, outdentMarkdownPassage } from './markdown-indentation.js'

const invalid = 'Finish the open Markdown block before inserting transferred content.'
const start = (node: MarkdownNode) => node.position!.start.offset!
const end = (node: MarkdownNode) => node.position!.end.offset!

export function markdownListPosition(source: string, listOffset: number, offset: number | undefined) {
  const list = markdownListAt(source, listOffset), items = list?.children ?? []
  if (!list || !Number.isSafeInteger(offset)) throw new Error(invalidTransferPosition)
  let index = items.findIndex(item => start(item) === offset), after = false
  if (index < 0) { index = items.findIndex(item => end(item) === offset); after = true }
  const item = items[index]
  if (!item) throw new Error(invalidTransferPosition)
  const from = start(item), beginning = lineStart(source, from), leading = source.slice(beginning, from)
  const prefix = leading.replace(/(?:[-+*]|\d{1,9}[.)])(?=[\t ])/g, marker => ' '.repeat(marker.length))
  const inline = !after && prefix !== leading
  if (!/^[\t >]*$/.test(prefix)) throw new Error(invalidTransferPosition)
  const marker = /^([-+*]|\d{1,9}[.)])(?:[\t ]+|$)/.exec(source.slice(from, end(item)))
  if (!marker) throw new Error(invalidTransferPosition)
  const body = source.slice(from + marker[0].length, end(item))
  return { list, items, index: index + Number(after), at: after ? offset! : inline ? from : beginning, prefix, inline,
    marker: marker[1]!, number: list.ordered ? (list.start ?? 1) + index + Number(after) : undefined,
    checklist: /^\[[ xX]\][\t ]/.test(body) }
}

interface Item { text: string; paragraph: boolean }
/** Remove only a source item's container indentation. Its nested lists, code,
 * links, checkboxes and raw line endings remain authored content. */
function itemContent(source: string, item: MarkdownNode): Item {
  const child = item.children?.[0]
  if (!child) return { text: '', paragraph: false }
  const from = start(child)
  return { text: outdentMarkdownPassage(source, from, source.slice(from, end(item))), paragraph: child.type === 'paragraph' }
}

function fragmentItems(fragment: string): Item[] {
  const root = markdownTransferTree(fragment), result: Item[] = []
  for (const row of markdownTransferPassages(fragment)) {
    const node = root.children?.find(node => start(node) === row.from)
    if (!node) throw new Error(invalid)
    // A standalone block identity can address an entire list. Keep that list
    // nested as one passage rather than silently moving its identity to an item.
    if (node.type === 'list' && row.to === end(node)) result.push(...(node.children ?? []).map(item => itemContent(fragment, item)))
    else result.push({ text: fragment.slice(row.from, row.to), paragraph: node.type === 'paragraph' })
  }
  const definitions = (root.children ?? []).filter(node => node.type === 'definition').map(node => fragment.slice(start(node), end(node)))
  if (!result.length) throw new Error(invalid)
  if (definitions.length) result.at(-1)!.text += '\n\n' + definitions.join('\n')
  return result
}

function semantic(node: MarkdownNode): unknown {
  const { position: _, ...value } = node
  // Inserting multiple paragraphs can make a tight list loose. No authored
  // node, reference, code string or list start may otherwise change.
  const { spread: _spread, ...rest } = value as typeof value & { spread?: boolean }
  return { ...rest, ...(node.children ? { children: node.children.map(semantic) } : {}) }
}

export function insertMarkdownList(source: string, fragment: string, listOffset: number, offset: number | undefined) {
  const position = markdownListPosition(source, listOffset, offset), pieces = fragmentItems(fragment), eol = frontmatterRegion(source).eol
  const wrapped = pieces.map((piece, index) => {
    const marker = position.number === undefined ? position.marker : String(position.number + index) + position.marker.at(-1)
    const continuation = position.prefix + ' '.repeat(marker.length + 1)
    const checkbox = position.checklist && piece.paragraph && !/^\[[ xX]\][\t ]/.test(piece.text) ? '[ ] ' : ''
    return (position.inline && index === 0 ? '' : position.prefix) + marker + ' ' + checkbox + piece.text.replace(/\r?\n/g, newline => newline + continuation)
  }).join(eol)
  const left = source.slice(0, position.at), right = source.slice(position.at)
  const prefix = !position.inline && left && left !== '\ufeff' && !left.endsWith('\n') ? eol : ''
  const suffix = right && !right.startsWith('\n') && !right.startsWith('\r\n') ? eol + (position.inline ? position.prefix : '') : ''
  const from = position.at + prefix.length, to = from + wrapped.length, text = left + prefix + wrapped + suffix + right
  const root = markdownTransferTree(text), previous = markdownTransferTree(source)
  const find = (node: MarkdownNode): MarkdownNode | undefined => {
    if (node.type === 'list' && start(node) === listOffset) return node
    for (const child of node.children ?? []) { const result = find(child); if (result) return result }
  }
  const list = find(root), inserted = list?.children?.slice(position.index, position.index + pieces.length)
  if (!list || !inserted || inserted.length !== pieces.length || inserted.some(item => start(item) < from || end(item) > to)
    || list.children!.length !== position.items.length + pieces.length) throw new Error(invalid)
  list.children!.splice(position.index, pieces.length)
  if (JSON.stringify(semantic(root)) !== JSON.stringify(semantic(previous))) throw new Error(invalid)
  return { text, from, to, list: listOffset }
}

/** Preview a list item at its actual displayed ordinal without retaining the
 * surrounding indentation or rewriting the stored destination. */
export function markdownListExcerpt(source: string, list: MarkdownNode, items: MarkdownNode[]): string {
  if (!items.length) return ''
  const index = list.children!.indexOf(items[0]!), first = list.children![0]!
  const marker = /^([-+*]|\d{1,9}[.)])/.exec(source.slice(start(first)))?.[1]
  if (!marker) throw new Error(invalidTransferPosition)
  return items.map((item, offset) => {
    const token = list.ordered ? String((list.start ?? 1) + index + offset) + marker.at(-1) : marker
    return token + ' ' + itemContent(source, item).text.replace(/\r?\n/g, newline => newline + ' '.repeat(token.length + 1))
  }).join(frontmatterRegion(source).eol)
}
