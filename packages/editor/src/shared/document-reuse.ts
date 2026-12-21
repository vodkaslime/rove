import { documentLink, parseDocumentLink } from './document-links.js'
import { selectedRoots } from './block-operations.js'
import { validateDocument, type DocumentBlock, type NoteDocument } from './document.js'
import { rewriteNativeReferences } from './document-link-rewrite.js'

export type ReuseKind = 'template' | 'fragment'
export type DocumentMetadata = Pick<NoteDocument, 'tags' | 'properties'>

export function sameMetadata(a: DocumentMetadata, b: DocumentMetadata): boolean {
  const canonical = (value: unknown) => JSON.stringify(value, (_, child) => child && typeof child === 'object' && !Array.isArray(child)
    ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child)
  return canonical(a.tags) === canonical(b.tags) && canonical(a.properties) === canonical(b.properties)
}

/** Copy structural identities and real inline references; opaque provider data stays intact. */
export function reusableBlocks(source: NoteDocument, targetId: string, blocks = source.blocks, wholeDocument = true, identity: () => string = () => crypto.randomUUID()): DocumentBlock[] {
  const ids = new Map<string, string>()
  const collect = (rows: DocumentBlock[]) => { for (const block of rows) { ids.set(block.id, identity()); if (block.children) collect(block.children) } }
  collect(blocks)
  const rewritten = rewriteNativeReferences({ ...source, blocks }, href => {
    const link = parseDocumentLink(href)
    if (link?.documentId === source.id && (link.blockId ? ids.has(link.blockId) : wholeDocument))
      return documentLink({ documentId: targetId, ...(link.blockId ? { blockId: ids.get(link.blockId)! } : {}) })
  }).document.blocks
  const copy = (rows: DocumentBlock[]): DocumentBlock[] => rows.map(block => ({ ...structuredClone(block), id: ids.get(block.id)!,
    ...(block.children ? { children: copy(block.children) } : {}) }))
  return copy(rewritten)
}

export function captureReusable(source: NoteDocument, kind: ReuseKind, selection?: string[]): NoteDocument {
  const id = crypto.randomUUID(), blocks = kind === 'fragment' && selection ? selectedRoots(source.blocks, new Set(selection)) : source.blocks
  if (!blocks.length) throw new Error('Select content to save as a fragment.')
  const { comments: _comments, ...content } = structuredClone(source)
  return validateDocument({ ...content, id, reuse: kind, blocks: reusableBlocks(source, id, blocks, kind === 'template') })
}

export function instantiateTemplate(source: NoteDocument): NoteDocument {
  if (source.reuse !== 'template') throw new Error('Choose a document template.')
  const { reuse, comments, ...content } = structuredClone(source)
  return validateDocument({ ...content, blocks: reusableBlocks(source, source.id) })
}
