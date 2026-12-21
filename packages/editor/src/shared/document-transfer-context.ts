import { documentText, type DocumentBlock } from './document.js'
import { markdownListAt, markdownTransferPassages, markdownTransferTree } from './document-transfer-position.js'
import { markdownListExcerpt } from './markdown-list-transfer.js'
import type { MarkdownNode } from './markdown-links.js'
import { frontmatterRegion } from './markdown-metadata.js'

const unavailable = 'The insertion preview is unavailable. View the complete destination document.'
export interface TransferContext<T> { before: T; inserted: T; after: T }
export interface TransferAncestor { type: string; label: string; index: number }

/** A contextual view uses the actual inserted siblings, including their complete
 * children and opaque data. The ancestor trail identifies nesting/column scope;
 * the complete preview remains the authoritative view of the page layout. */
export function nativeTransferContext(blocks: DocumentBlock[], ids: readonly string[]): TransferContext<DocumentBlock[]> & { ancestors: TransferAncestor[] } {
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error(unavailable)
  const selected = new Set(ids)
  const find = (rows: DocumentBlock[], ancestors: TransferAncestor[]): ReturnType<typeof nativeTransferContext> | undefined => {
    const first = rows.findIndex(row => selected.has(row.id))
    if (first >= 0) {
      const inserted = rows.slice(first, first + ids.length)
      if (inserted.length !== ids.length || inserted.some(row => !selected.has(row.id))) throw new Error(unavailable)
      let number = 0
      const ordinals = rows.map(row => number = row.type === 'numberedListItem' ? typeof row.props?.start === 'number' ? row.props.start : number + 1 : 0)
      const excerpt = (from: number, to: number) => {
        const content = rows.slice(from, to), head = content[0]
        // Separate preview editors cannot inherit numbering from preceding
        // siblings. Seed only their first item; stored blocks remain untouched.
        if (head?.type === 'numberedListItem') content[0] = { ...head, props: { ...head.props, start: ordinals[from]! } }
        return content
      }
      return { before: excerpt(Math.max(0, first - 1), first), inserted: excerpt(first, first + ids.length), after: excerpt(first + ids.length, first + ids.length + 1), ancestors }
    }
    for (const [index, row] of rows.entries()) if (row.children) {
      const context = find(row.children, [...ancestors, { type: row.type, label: documentText([{ ...row, children: undefined }]).replace(/\s+/g, ' ').trim().slice(0, 160), index }])
      if (context) return context
    }
  }
  const result = find(blocks, [])
  if (!result) throw new Error(unavailable)
  return result
}

/** Read exact final-source boundaries supplied by the transfer planner. Carry
 * original reference definitions for display only; never copy/rewrite a source
 * document merely to render its insertion context. */
export function markdownTransferContext(source: string, range: { from: number; to: number; list?: number }): TransferContext<string> {
  if (!Number.isSafeInteger(range.from) || !Number.isSafeInteger(range.to) || range.from < 0 || range.from >= range.to || range.to > source.length) throw new Error(unavailable)
  const definitions = new Map<string, string>()
  const visit = (node: MarkdownNode) => {
    if (node.type === 'definition' && node.identifier && node.position && !definitions.has(node.identifier))
      definitions.set(node.identifier, source.slice(node.position.start.offset!, node.position.end.offset!))
    node.children?.forEach(visit)
  }
  visit(markdownTransferTree(source))
  const eol = frontmatterRegion(source).eol, prefix = definitions.size ? [...definitions.values()].join(eol) + eol + eol : ''
  if (range.list !== undefined) {
    const list = markdownListAt(source, range.list), items = list?.children ?? []
    const selected = items.filter(item => item.position!.start.offset! >= range.from && item.position!.end.offset! <= range.to)
    if (!list || !selected.length || items.some(item => item.position!.start.offset! < range.from && item.position!.end.offset! > range.from
      || item.position!.start.offset! < range.to && item.position!.end.offset! > range.to)) throw new Error(unavailable)
    const first = items.indexOf(selected[0]!), next = first + selected.length
    return { before: first ? prefix + markdownListExcerpt(source, list, items.slice(first - 1, first)) : '',
      inserted: prefix + markdownListExcerpt(source, list, selected), after: next < items.length ? prefix + markdownListExcerpt(source, list, items.slice(next, next + 1)) : '' }
  }
  const passages = markdownTransferPassages(source)
  if (passages.some(row => row.from < range.from && row.to > range.from || row.from < range.to && row.to > range.to)) throw new Error(unavailable)
  const first = passages.findIndex(row => row.from >= range.from && row.to <= range.to)
  if (first < 0) throw new Error(unavailable)
  let last = first
  while (last + 1 < passages.length && passages[last + 1]!.to <= range.to) last++
  const excerpt = (from: number, to: number) => prefix + source.slice(from, to)
  const previous = passages[first - 1], next = passages[last + 1]
  return { before: previous ? excerpt(previous.from, previous.to) : '', inserted: excerpt(range.from, range.to), after: next ? excerpt(next.from, next.to) : '' }
}
