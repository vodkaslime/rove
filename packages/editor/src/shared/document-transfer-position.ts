import { math } from 'micromark-extension-math'
import { mathFromMarkdown } from 'mdast-util-math'
import { columnGroupType, columnType } from './document-columns.js'
import { documentText, type DocumentBlock } from './document.js'
import { markdownAnchors, markdownTree, type MarkdownNode } from './markdown-links.js'
import { frontmatterRegion } from './markdown-metadata.js'

export interface MarkdownTransferPassage { from: number; to: number; label: string }
export interface MarkdownTransferDestination extends MarkdownTransferPassage { key: string; depth: number; list?: number }
export interface NativeTransferPassage {
  id: string; label: string; depth: number;
  before: { parent?: string; after: string | null };
  after: { parent?: string; after: string };
}
export const invalidTransferPosition = 'Choose a complete destination block before or after which to insert the content.'
const compact = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 180)
const plain = (node: MarkdownNode): string => node.value ?? node.alt ?? (node.children ?? []).map(plain).join(' ')
export const markdownTransferTree = (source: string) => markdownTree(source, { extensions: [math()], mdastExtensions: [mathFromMarkdown()] })

/** Positions use exact saved source offsets. Standalone identities stay attached
 * to their passage; fenced code, math, lists, HTML and tables are indivisible. */
export function markdownTransferPassages(source: string): MarkdownTransferPassage[] {
  const region = frontmatterRegion(source)
  if (region.warning) throw new Error(region.warning)
  const root = markdownTransferTree(source)
  const markers = markdownAnchors(source, root).filter(anchor => anchor.markerFrom !== undefined).sort((a, b) => a.from - b.from)
  const result: MarkdownTransferPassage[] = []
  let markerIndex = 0
  for (const node of root.children ?? []) {
    const from = node.position!.start.offset!, end = node.position!.end.offset!
    if (node.type === 'definition' || from < (region.present ? region.end : 0) || from < (result.at(-1)?.to ?? -1)) continue
    while (markerIndex < markers.length && markers[markerIndex]!.from < from) markerIndex++
    let to = end, label = plain(node)
    while (markerIndex < markers.length && markers[markerIndex]!.from < to) {
      const marker = markers[markerIndex++]!
      to = Math.max(to, marker.to)
      if (marker.markerFrom! >= from && marker.markerTo! <= end && label.trimEnd().endsWith(marker.anchor)) label = label.trimEnd().slice(0, -marker.anchor.length)
    }
    result.push({ from, to, label: compact(label) })
  }
  return result
}

/** Destination choices can descend into lists without weakening the complete
 * top-level source-range contract used for destructive cross-file transfers. */
export function markdownTransferDestinations(source: string): MarkdownTransferDestination[] {
  const top = markdownTransferPassages(source), root = markdownTransferTree(source)
  const result: MarkdownTransferDestination[] = []
  const visit = (node: MarkdownNode, depth: number) => {
    if (node.type === 'list') {
      const list = node.position!.start.offset!
      for (const item of node.children ?? []) {
        const from = item.position!.start.offset!, to = item.position!.end.offset!
        result.push({ from, to, key: `list:${list}:${from}`, list, depth: depth + 1, label: compact(item.children?.[0] ? plain(item.children[0]) : '') })
        item.children?.forEach(child => visit(child, depth + 1))
      }
    } else node.children?.forEach(child => visit(child, depth))
  }
  for (const row of top) {
    result.push({ ...row, key: String(row.from), depth: 0 })
    const node = root.children?.find(node => node.position!.start.offset === row.from)
    if (node) visit(node, 0)
  }
  return result
}

export function markdownListAt(source: string, offset: number): MarkdownNode | undefined {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > source.length) return
  const visit = (node: MarkdownNode): MarkdownNode | undefined => {
    if (node.type === 'list' && node.position!.start.offset === offset) return node
    for (const child of node.children ?? []) { const found = visit(child); if (found) return found }
  }
  return visit(markdownTransferTree(source))
}

export function markdownTransferOffset(source: string, offset: number | undefined, start: boolean) {
  const region = frontmatterRegion(source), first = region.present ? region.end : source.startsWith('\ufeff') ? 1 : 0
  if (region.warning) throw new Error(region.warning)
  if (offset === undefined) return start ? first : source.length
  if (!Number.isSafeInteger(offset) || offset < first || offset > source.length
    || offset !== first && offset !== source.length && !markdownTransferPassages(source).some(row => row.from === offset || row.to === offset)) throw new Error(invalidTransferPosition)
  return offset
}

/** Structural column containers are traversed, never offered as siblings for
 * ordinary content. Their existing child blocks retain the real parent ID. */
export function nativeTransferPassages(blocks: DocumentBlock[]): NativeTransferPassage[] {
  const result: NativeTransferPassage[] = []
  const visit = (rows: DocumentBlock[], parent?: DocumentBlock, depth = 0) => {
    rows.forEach((block, index) => {
      if (parent?.type !== columnGroupType && block.type !== columnType) {
        const group = parent ? { parent: parent.id } : {}
        result.push({ id: block.id, label: compact(documentText([{ ...block, children: undefined }])), depth,
          before: { ...group, after: rows[index - 1]?.id ?? null }, after: { ...group, after: block.id } })
      }
      if (block.children) visit(block.children, block, depth + 1)
    })
  }
  visit(blocks)
  return result
}
