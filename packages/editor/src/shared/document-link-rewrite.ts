import type { DocumentBlock, Json, NoteDocument } from './document.js'
import { inlineImageType } from './document-inline-images.js'

export interface NativeLinkChange { blockId: string; before: string; after: string }

/** Only authored links are mutable references. Provider properties and captured
 * reference snapshots are opaque historical data, even when they contain URLs. */
export function rewriteNativeReferences(document: NoteDocument, rewrite: (href: string) => string | undefined) {
  const result = structuredClone(document), changes: NativeLinkChange[] = []
  const visit = (blocks: DocumentBlock[]) => { for (const block of blocks) {
    const replace = (value: Record<string, Json>, key: string) => {
      const before = value[key]
      if (typeof before !== 'string') return
      const after = rewrite(before)
      if (after !== undefined && after !== before) { value[key] = after; changes.push({ blockId: block.id, before, after }) }
    }
    const inline = (value: Json | undefined) => {
      if (Array.isArray(value)) { value.forEach(inline); return }
      if (!value || typeof value !== 'object') return
      if (value.type === 'link') replace(value, 'href')
      if (value.type === inlineImageType && value.props && typeof value.props === 'object' && !Array.isArray(value.props)) replace(value.props, 'href')
      if (value.content !== undefined) inline(value.content)
      if (value.type === 'tableContent' && Array.isArray(value.rows)) for (const row of value.rows)
        if (row && typeof row === 'object' && !Array.isArray(row) && Array.isArray(row.cells)) row.cells.forEach(inline)
    }
    if (block.type === 'rove.reference' && block.props) replace(block.props, 'href')
    inline(block.content)
    if (block.children) visit(block.children)
  } }
  visit(result.blocks)
  return { document: result, changes }
}
