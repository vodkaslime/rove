import { documentText, type DocumentBlock, type Json, type NoteSummary } from './document.js'
import { libraryFileId, libraryFilePath, validLibraryId } from './markdown-library.js'
import { inlineImageType } from './document-inline-images.js'

export interface DocumentLink { documentId: string; blockId?: string }
export interface DocumentReference extends DocumentLink { sourceBlockId: string; excerpt: string; sourceOffset?: number; sourceText?: string }
export interface DocumentBacklink extends DocumentReference { source: NoteSummary }
export interface DocumentBacklinks { references: DocumentBacklink[]; total: number; errors: { path: string; message: string }[] }

export function documentLink(target: DocumentLink): string {
  if (!validLibraryId(target.documentId) || target.blockId !== undefined && (!target.blockId || target.blockId.length > 200 || /[\x00-\x1f]/.test(target.blockId))) throw new Error('Invalid document link.')
  const path = libraryFilePath(target.documentId)
  return (path ? 'rove-file:' + encodeURIComponent(path) : 'rove-note:' + target.documentId) + (target.blockId ? '#' + encodeURIComponent(target.blockId) : '')
}

export function parseDocumentLink(href: string): DocumentLink | undefined {
  const match = /^(rove-note|rove-file):([^#]+)(?:#(.+))?$/.exec(href)
  if (!match) return
  try {
    const documentId = match[1] === 'rove-note' ? match[2]! : libraryFileId(decodeURIComponent(match[2]!))
    if (!validLibraryId(documentId) || match[1] === 'rove-note' && libraryFilePath(documentId) !== undefined || match[1] === 'rove-file' && encodeURIComponent(libraryFilePath(documentId)!) !== match[2]) return
    const blockId = match[3] ? decodeURIComponent(match[3]) : undefined
    if (blockId && (blockId.length > 200 || /[\x00-\x1f]/.test(blockId))) return
    return { documentId, ...(blockId ? { blockId } : {}) }
  } catch { return }
}

/** Inspect actual inline links, including table cells, never arbitrary provider metadata. */
export function documentReferences(blocks: DocumentBlock[]): DocumentReference[] {
  const result: DocumentReference[] = []
  const visit = (rows: DocumentBlock[]) => { for (const block of rows) {
    const found = new Map<string, DocumentLink>()
    // A native embed is a reference, but its captured data is not a second set
    // of authored backlinks. Other providers' arbitrary metadata stays opaque.
    if (block.type === 'rove.reference' && typeof block.props?.href === 'string') {
      const target = parseDocumentLink(block.props.href)
      if (target) found.set(documentLink(target), target)
    }
    const inline = (value: Json | undefined) => {
      if (Array.isArray(value)) { value.forEach(inline); return }
      if (!value || typeof value !== 'object') return
      if (value.type === 'link' && typeof value.href === 'string') {
        const target = parseDocumentLink(value.href)
        if (target) found.set(documentLink(target), target)
      }
      if (value.type === inlineImageType && value.props && typeof value.props === 'object' && !Array.isArray(value.props) && typeof value.props.href === 'string') {
        const target = parseDocumentLink(value.props.href)
        if (target) found.set(documentLink(target), target)
      }
      if (value.content) inline(value.content)
      if (value.type === 'tableContent' && Array.isArray(value.rows)) for (const row of value.rows)
        if (row && typeof row === 'object' && !Array.isArray(row) && Array.isArray(row.cells)) row.cells.forEach(inline)
    }
    inline(block.content)
    const excerpt = documentText([{ ...block, children: [] }]).slice(0, 240)
    for (const target of found.values()) result.push({ ...target, sourceBlockId: block.id, excerpt })
    if (block.children) visit(block.children)
  } }
  visit(blocks); return result
}
