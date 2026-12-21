import { documentText, validateDocument, type DocumentBlock, type Json, type NoteRecord } from './document.js'
import { documentLink, parseDocumentLink, type DocumentLink } from './document-links.js'
import { libraryFilePath } from './markdown-library.js'

export const referenceBlockType = 'rove.reference'
export type ReferenceScope = 'document' | 'block' | 'section'
export interface ContentReference { target: DocumentLink; scope: ReferenceScope; title: string; snapshot: DocumentBlock[] }

export function referenceTarget(block: DocumentBlock): DocumentLink | undefined {
  if (block.type !== referenceBlockType || typeof block.props?.href !== 'string') return
  return parseDocumentLink(block.props.href)
}
export function readContentReference(block: DocumentBlock): ContentReference {
  const target = referenceTarget(block), props = block.props
  if (!target || libraryFilePath(target.documentId) || !props || !['document', 'block', 'section'].includes(String(props.scope))
    || props.scope !== 'document' && !target.blockId || typeof props.title !== 'string' || !Array.isArray(props.snapshot)) throw new Error('Invalid embedded reference.')
  // Snapshots obey the same structural and size limits as ordinary documents.
  const now = '2026-12-11T00:00:00Z'
  const snapshot = validateDocument({ format: 'rove-document', schemaVersion: 1, id: target.documentId, title: props.title,
    createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: props.snapshot }).blocks
  return { target, scope: props.scope as ReferenceScope, title: props.title, snapshot }
}
export function referenceBlocks(record: NoteRecord, target: DocumentLink, scope: ReferenceScope): DocumentBlock[] {
  if (record.document.id !== target.documentId) throw new Error('The linked document changed while opening. Try again.')
  if (scope === 'document') return record.document.blocks
  const find = (blocks: DocumentBlock[]): DocumentBlock[] | undefined => {
    const index = blocks.findIndex(block => block.id === target.blockId)
    if (index >= 0) {
      const block = blocks[index]!
      if (scope === 'block') return [block]
      if (block.type !== 'heading') throw new Error('The referenced heading is no longer a heading.')
      let end = index + 1
      while (end < blocks.length && !(blocks[end]!.type === 'heading' && Number(blocks[end]!.props?.level ?? 1) <= Number(block.props?.level ?? 1))) end++
      return blocks.slice(index, end)
    }
    for (const block of blocks) { const result = find(block.children ?? []); if (result) return result }
  }
  const found = find(record.document.blocks)
  if (!found) throw new Error('The linked passage no longer exists.')
  return found
}
export function createContentReference(record: NoteRecord, target: DocumentLink, scope: ReferenceScope): DocumentBlock {
  const snapshot = structuredClone(referenceBlocks(record, target, scope)), title = record.document.title
  const block: DocumentBlock = { id: crypto.randomUUID(), type: referenceBlockType,
    props: { href: documentLink(target), scope, title, snapshot: snapshot as unknown as Json },
    content: [{ type: 'text', text: title + '\n' + documentText(snapshot), styles: {} }] }
  readContentReference(block); return block
}

export type ReferenceIssue = 'missing' | 'cycle' | 'limit' | 'invalid'
export interface ResolvedContentReference { blocks: DocumentBlock[]; title: string; issues: ReferenceIssue[] }
/** Static exports consume captured content only, without reading linked files or
 * invoking providers. Fail explicitly instead of producing a truncated export.
 */
export function referenceSnapshotBlocks(blocks: DocumentBlock[]): DocumentBlock[] {
  let count = 0
  const walk = (rows: DocumentBlock[], depth: number): DocumentBlock[] => rows.flatMap(block => {
    if (++count > 100000 || depth > 64) throw new Error('The embedded snapshot exceeds document limits.')
    const children = block.children ? walk(block.children, depth + 1) : undefined
    if (block.type !== referenceBlockType) return [{ ...block, ...(children ? { children } : {}) }]
    const ref = readContentReference(block)
    return [{ id: block.id, type: 'paragraph', content: [{ type: 'link', href: documentLink(ref.target), content: [{ type: 'text', text: ref.title, styles: {} }] }] },
      ...walk(ref.snapshot, depth + 1), ...children ?? []]
  })
  return walk(blocks, 0)
}
/** Resolve only actual reference nodes. Opaque provider metadata is never executed.
 * Limits are shared across the complete tree, including captured fallback data.
 */
export async function resolveContentReference(block: DocumentBlock, read: (id: string) => Promise<NoteRecord>, origin: string): Promise<ResolvedContentReference> {
  const issues = new Set<ReferenceIssue>(), records = new Map<string, Promise<NoteRecord>>()
  let count = 0
  const expand = async (reference: DocumentBlock, ancestors: Set<string>, depth: number, frozen = false): Promise<{ blocks: DocumentBlock[]; title: string }> => {
    let ref: ContentReference
    try { ref = readContentReference(reference) } catch { issues.add('invalid'); return { blocks: [], title: '' } }
    const key = documentLink(ref.target) + ':' + ref.scope
    if (depth > 8 || count >= 1000) { issues.add('limit'); return { blocks: [], title: ref.title } }
    if (ancestors.has(key)) { issues.add('cycle'); return { blocks: [], title: ref.title } }
    const next = new Set(ancestors).add(key)
    let blocks = ref.snapshot, title = ref.title
    try { if (!frozen) {
      let pending = records.get(ref.target.documentId)
      if (!pending) { pending = read(ref.target.documentId); records.set(ref.target.documentId, pending) }
      const record = await pending
      blocks = referenceBlocks(record, ref.target, ref.scope); title = record.document.title
    } } catch { issues.add('missing'); frozen = true }
    return { blocks: await walk(blocks, next, depth, frozen), title }
  }
  const walk = async (blocks: DocumentBlock[], ancestors: Set<string>, depth: number, frozen: boolean): Promise<DocumentBlock[]> => {
    const output: DocumentBlock[] = []
    for (const row of blocks) {
      if (++count > 1000 || depth > 64) { issues.add('limit'); break }
      if (row.type === referenceBlockType) output.push(...(await expand(row, ancestors, depth + 1, frozen)).blocks)
      else output.push({ ...structuredClone(row), ...(row.children ? { children: await walk(row.children, ancestors, depth + 1, frozen) } : {}) })
    }
    return output
  }
  const value = await expand(block, new Set([documentLink({ documentId: origin }) + ':document']), 0)
  return { ...value, issues: [...issues] }
}
