import { validateDocumentComments, type DocumentComments } from './document-comments.js'
/** Portable document format. Unknown block properties are data and must be preserved. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export interface DocumentBlock { id: string; type: string; props?: Record<string, Json>; content?: Json; children?: DocumentBlock[] }
export interface NoteDocument {
  format: 'rove-document'; schemaVersion: 1; id: string; title: string;
  createdAt: string; updatedAt: string; blocks: DocumentBlock[]; tags: string[];
  properties: Record<string, Json>;
  reuse?: 'template' | 'fragment';
  comments?: DocumentComments;
}
export interface NoteRecord { path: string; version: string; document: NoteDocument }
export interface NoteSummary { id: string; path: string; title: string; updatedAt: string; tags: string[]; excerpt: string; reuse?: 'template' | 'fragment' }
export interface NoteAsset { path: string; name: string; mediaType: string; bytes: number }
export const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024
export function validateDocument(value: unknown): NoteDocument {
  const note = value as NoteDocument
  if (!note || note.format !== 'rove-document' || note.schemaVersion !== 1 || !/^[\da-f-]{36}$/.test(note.id)
    || typeof note.title !== 'string' || note.title.length > 500 || !Array.isArray(note.blocks)
    || !Array.isArray(note.tags) || note.tags.some(tag => typeof tag !== 'string' || tag.length > 128)
    || !note.properties || typeof note.properties !== 'object' || Array.isArray(note.properties)
    || note.reuse !== undefined && !['template', 'fragment'].includes(note.reuse)
    || !Number.isFinite(Date.parse(note.createdAt)) || !Number.isFinite(Date.parse(note.updatedAt))) throw new Error('Invalid Rove document.')
  validateDocumentComments(note.comments)
  const ids = new Set<string>(); let count = 0
  const visit = (blocks: DocumentBlock[], depth: number) => {
    if (depth > 64) throw new Error('Document nesting is too deep.')
    for (const block of blocks) {
      if (++count > 100000 || !block || typeof block.id !== 'string' || !block.id || block.id.length > 200 || ids.has(block.id)
        || typeof block.type !== 'string' || !block.type || block.type.length > 100) throw new Error('Invalid or duplicate document block identity.')
      ids.add(block.id)
      if (block.children !== undefined) { if (!Array.isArray(block.children)) throw new Error('Invalid block children.'); visit(block.children, depth + 1) }
    }
  }
  visit(note.blocks, 0)
  if (new TextEncoder().encode(JSON.stringify(note)).length > MAX_DOCUMENT_BYTES) throw new Error('The document exceeds 16 MiB.')
  return note
}
export function documentText(blocks: DocumentBlock[]): string {
  const text = (value: Json | undefined): string => {
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value.map(text).join('')
    if (!value || typeof value !== 'object') return ''
    if (typeof value.text === 'string') return value.text
    if (value.type === 'roveInlineMath' && value.props && typeof value.props === 'object' && !Array.isArray(value.props)) return String(value.props.source ?? '')
    if (value.type === 'roveInlineImage' && value.props && typeof value.props === 'object' && !Array.isArray(value.props)) return String(value.props.alt || value.props.caption || '')
    if (Array.isArray(value.rows)) return value.rows.map(row => row && typeof row === 'object' && !Array.isArray(row) && Array.isArray(row.cells) ? row.cells.map(text).join('\t') : '').join('\n')
    if (value.content !== undefined) return text(value.content)
    return ''
  }
  return blocks.map(block => [text(block.content), ...['name', 'caption', 'alt', 'title', 'source', ...(block.type === 'webLink' ? ['description', 'href'] : [])].map(key => typeof block.props?.[key] === 'string' ? block.props[key] : '')].filter(Boolean).join('\n')
    + (block.children?.length ? '\n' + documentText(block.children) : '')).join('\n')
}

/** A custom block's explicit summary is its reading/export fallback. Search can
 * still include metadata, but readers must not see the same title twice.
 */
export function documentFallbackText(block: DocumentBlock): string {
  const content = documentText([{ id: block.id, type: block.type, content: block.content }])
  return content.trim() ? content : documentText([{ ...block, children: undefined }])
}
