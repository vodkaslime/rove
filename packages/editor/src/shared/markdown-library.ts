import { fromMarkdown } from 'mdast-util-from-markdown'
import type { NoteSummary } from './document.js'
import { markdownMetadata, type MarkdownMetadata } from './markdown-metadata.js'
import { markdownAnchors, type MarkdownNode } from './markdown-links.js'
import { parseMarkdownWebCard } from './markdown-web.js'

export const MARKDOWN_LIBRARY_BYTES = 1048576
export const markdownFile = (path: string) => /\.(md|markdown)$/i.test(path)
export function libraryFileId(path: string) { return 'file:' + encodeURIComponent(path) }
export function libraryFilePath(id: string): string | undefined {
  if (!id.startsWith('file:')) return
  try {
    const path = decodeURIComponent(id.slice(5))
    if (!path || path.length > 4096 || path.startsWith('/') || /[\\\x00-\x1f]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..') || libraryFileId(path) !== id) return
    return path
  } catch { return }
}
export const validLibraryId = (id: string) => typeof id === 'string' && (/^[\da-f-]{36}$/.test(id) || libraryFilePath(id) !== undefined)

/** Derived presentation only; the original Markdown is never serialized or written. */
export function markdownSummary(path: string, source: string, metadata: MarkdownMetadata = markdownMetadata(source)): NoteSummary {
  const body = source.replace(/^\uFEFF/, '').replace(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/, '')
  const tree = fromMarkdown(body)
  const markers = new Map(markdownAnchors(body, tree as MarkdownNode).filter(row => row.markerFrom !== undefined).map(row => [row.to, row.anchor]))
  const plain = (node: { type: string; value?: string; alt?: string | null; children?: readonly unknown[]; position?: { end: { offset?: number } } }): string => {
    if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? ''
    if (node.type === 'html') { const card = parseMarkdownWebCard(node.value ?? ''); return card ? [card.title, card.description, card.href].filter(Boolean).join('\n') : '' }
    if (node.type === 'definition') return ''
    if (node.value !== undefined) return node.value
    const content = (node.children ?? []).map(child => plain(child as Parameters<typeof plain>[0])).join(['root', 'list', 'blockquote'].includes(node.type) ? '\n' : '')
    return ['heading', 'paragraph'].includes(node.type) && markers.has(node.position?.end.offset ?? -1) ? content.replace(/(?:^|\s)\^[\w-]+\s*$/, '') : content
  }
  const heading = tree.children.find(node => node.type === 'heading' && node.depth === 1)
  const reuse = metadata.properties['rove-reuse'] === 'template' || metadata.properties['rove-reuse'] === 'fragment' ? metadata.properties['rove-reuse'] : undefined
  const reusableTitle = reuse && typeof metadata.properties['rove-reuse-title'] === 'string' ? metadata.properties['rove-reuse-title'] : undefined
  const title = reusableTitle || (heading ? plain(heading).trim() : '') || path.split('/').at(-1)!.replace(/\.(md|markdown)$/i, '')
  // The original FS metadata API supplies versions, not modification dates.
  // An empty date is deliberately excluded from date-filtered results.
  return { id: libraryFileId(path), path, title: title.slice(0, 500), updatedAt: '', tags: metadata.tags, excerpt: plain(tree).trim().slice(0, 240), ...(reuse ? { reuse } : {}) }
}
