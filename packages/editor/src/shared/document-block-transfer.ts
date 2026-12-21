import { selectedRoots } from './block-operations.js'
import { documentJson, editDocument } from './document-edits.js'
import { documentLink, parseDocumentLink } from './document-links.js'
import { rewriteNativeReferences } from './document-link-rewrite.js'
import { reusableBlocks } from './document-reuse.js'
import { documentSource, sameDocumentContent } from './document-source.js'
import { MAX_DOCUMENT_BYTES, documentText, validateDocument, type DocumentBlock, type NoteRecord, type NoteSummary } from './document.js'
import { libraryReference } from './markdown-links.js'
import { MARKDOWN_LIBRARY_BYTES } from './markdown-library.js'
import { rewriteMarkdownDestinations, type LinkEdit } from './markdown-relocation.js'
import { notePath } from './files.js'
import { markdownFile } from './markdown-library.js'
import { planContentTransfer } from './document-content-transfer.js'

/** Conversion belongs to the maintained Client parser/serializer. The Host
 * verifies the selected source, destination, identities and complete write set.
 * A conversion never supplies replacement source or destination files. */
export type BlockTransferConversion = ({ format: 'document'; blocks: DocumentBlock[] } | { format: 'markdown'; text: string }) & {
  anchors: { source: string; target: string }[]; warnings: string[];
}

export interface BlockTransferRequest {
  kind: 'copy' | 'move'; source: string; sourceVersion: string; destination: string; destinationVersion: string;
  ids: string[]; parent?: string | null; after?: string | null;
  range?: { from: number; to: number };
  destinationOffset?: number;
  destinationList?: number;
  conversion?: BlockTransferConversion;
}
export interface NativeTransferFile { record: NoteRecord; text: string }
export interface MarkdownTransferFile { summary: NoteSummary; version: string; text: string }
export interface BlockTransferFile {
  path: string; kind: 'document' | 'markdown'; version: string; before: string; after: string; links: number; edits?: LinkEdit[];
}
export interface BlockTransferPlan {
  kind: 'copy' | 'move'; source: string; destination: string; blockIds: string[]; files: BlockTransferFile[];
  warnings?: string[]; resources?: string[];
  markdownInsertion?: { from: number; to: number; list?: number };
}
export interface BlockTransferPreview {
  key: string; kind: 'copy' | 'move'; source: string; destination: string; blockIds: string[];
  /** An empty write set is an unchanged placement, without a durable journal or undo. */
  files: { path: string; kind: 'document' | 'markdown'; links: number }[];
  documents: NoteRecord[];
  markdown?: { path: string; version: string; text: string };
  markdownInsertion?: { from: number; to: number; list?: number };
  warnings?: string[];
}
export interface BlockTransferStatus extends Omit<BlockTransferPreview, 'documents' | 'markdown' | 'markdownInsertion'> {
  createdAt: string; state: 'pending' | 'complete' | 'undoing' | 'undone'; error?: string;
}

/** Build one reviewed, version-bound edit set. Target publication precedes
 * reference updates; source removal is always last. The caller owns persistence
 * and original-provider recovery, rather than applying these files in parallel. */
export function planBlockTransfer(request: BlockTransferRequest, native: readonly NativeTransferFile[], markdown: readonly MarkdownTransferFile[] = [], identity: () => string = () => crypto.randomUUID()): BlockTransferPlan {
  documentJson(request)
  if (request && (typeof request.source === 'string' && markdownFile(request.source) || typeof request.destination === 'string' && markdownFile(request.destination)))
    return planContentTransfer(request, native, markdown, identity)
  if (!request || !['copy', 'move'].includes(request.kind) || !Array.isArray(request.ids) || !request.ids.length || request.ids.length > 10000
    || request.ids.some(id => typeof id !== 'string' || !id || id.length > 200) || new Set(request.ids).size !== request.ids.length
    || Object.keys(request).some(key => !['kind', 'source', 'sourceVersion', 'destination', 'destinationVersion', 'ids', 'parent', 'after'].includes(key))) throw new Error('Choose the blocks to transfer.')
  notePath(request.source); notePath(request.destination)
  const paths = new Set<string>(), documentIds = new Set<string>()
  for (const file of native) {
    notePath(file.record.path); validateDocument(file.record.document); documentJson(file.record.document)
    if (paths.has(file.record.path) || documentIds.has(file.record.document.id)) throw new Error('Resolve duplicate document identities before transferring blocks.')
    if (!file.record.version || !sameDocumentContent(validateDocument(JSON.parse(file.text)), file.record.document)) throw new Error('The document changed. Preview the transfer again.')
    paths.add(file.record.path); documentIds.add(file.record.document.id)
  }
  const source = native.find(file => file.record.path === request.source), destination = native.find(file => file.record.path === request.destination)
  if (!source || !destination || !request.sourceVersion || !request.destinationVersion
    || source.record.version !== request.sourceVersion || destination.record.version !== request.destinationVersion) throw new Error('The document changed. Preview the transfer again.')
  const original = source.record.document, target = destination.record.document
  const allIds = new Set<string>(), collect = (blocks: DocumentBlock[], ids: Set<string>) => { for (const block of blocks) { ids.add(block.id); if (block.children) collect(block.children, ids) } }
  collect(original.blocks, allIds)
  if (request.ids.some(id => !allIds.has(id))) throw new Error('A selected block no longer exists. Select the content again.')
  const selected = selectedRoots(original.blocks, new Set(request.ids)), movedIds = new Set<string>()
  collect(selected, movedIds)
  const blocks = request.kind === 'copy' ? reusableBlocks(original, target.id, selected, false, identity) : structuredClone(selected)
  if (source === destination) {
    const position = { ...(request.parent !== undefined ? { parent: request.parent } : {}), ...(request.after !== undefined ? { after: request.after } : {}) }
    const next = editDocument(original, [request.kind === 'move' ? { kind: 'move', ids: selected.map(block => block.id), ...position } : { kind: 'insert', blocks, ...position }])
    const after = documentSource(next)
    if (new TextEncoder().encode(after).length > MAX_DOCUMENT_BYTES) throw new Error('This block transfer exceeds the document library operation limit.')
    return { kind: request.kind, source: request.source, destination: request.destination, blockIds: blocks.map(block => block.id),
      files: sameDocumentContent(original, next) ? [] : [{ path: source.record.path, kind: 'document', version: source.record.version, before: source.text, after, links: 0 }] }
  }
  const nextSource = request.kind === 'move' ? editDocument(original, [{ kind: 'remove', ids: selected.map(block => block.id) }]) : original
  const nextTarget = editDocument(target, [{ kind: 'insert', blocks, ...(request.parent !== undefined ? { parent: request.parent } : {}), ...(request.after !== undefined ? { after: request.after } : {}) }])
  const remap = (href: string) => {
    const link = parseDocumentLink(href)
    if (link?.documentId === original.id && link.blockId && movedIds.has(link.blockId)) return documentLink({ documentId: target.id, blockId: link.blockId })
  }
  const files: BlockTransferFile[] = []
  for (const file of native) {
    const before = file.record.document
    let next = file === source ? nextSource : file === destination ? nextTarget : before, links = 0
    if (request.kind === 'move') { const result = rewriteNativeReferences(next, remap); next = result.document; links = result.changes.length }
    if (sameDocumentContent(before, next)) continue
    validateDocument(next); documentJson(next)
    files.push({ path: file.record.path, kind: 'document', version: file.record.version, before: file.text, after: documentSource(next), links })
  }
  if (request.kind === 'move') {
    const summaries: NoteSummary[] = [...native.map(({ record }) => ({ id: record.document.id, path: record.path, title: record.document.title,
      updatedAt: record.document.updatedAt, tags: record.document.tags, excerpt: documentText(record.document.blocks).slice(0, 240) })), ...markdown.map(file => file.summary)]
    for (const file of markdown) {
      if (paths.has(file.summary.path) || !file.version) throw new Error('The document changed. Preview the transfer again.')
      paths.add(file.summary.path)
      const result = rewriteMarkdownDestinations(file.text, (href, wiki) => {
        // An ambiguous authored alias must never silently lose its backlink.
        let link
        try { link = libraryReference({ from: file.summary.path, href, wiki }, summaries) } catch { return null }
        if (link?.documentId === original.id && link.blockId && movedIds.has(link.blockId)) return documentLink({ documentId: target.id, blockId: link.blockId })
      })
      if (result.unresolved.length) throw new Error('Resolve ambiguous document links before moving blocks.')
      if (result.edits.length) files.push({ path: file.summary.path, kind: 'markdown', version: file.version, before: file.text, after: result.text, links: result.edits.length, edits: result.edits })
    }
  }
  // Source removal cannot precede a durable destination or repaired backlinks.
  const priority = (path: string) => path === request.destination ? 0 : path === request.source ? 2 : 1
  files.sort((a, b) => priority(a.path) - priority(b.path) || a.path.localeCompare(b.path))
  const size = (value: string) => new TextEncoder().encode(value).length
  if (files.length > 10000 || files.some(file => size(file.after) > (file.kind === 'document' ? MAX_DOCUMENT_BYTES : MARKDOWN_LIBRARY_BYTES))
    || files.reduce((sum, file) => sum + size(file.before) + size(file.after), 0) > 128 * 1024 * 1024) throw new Error('This block transfer exceeds the document library operation limit.')
  return { kind: request.kind, source: request.source, destination: request.destination, blockIds: blocks.map(block => block.id), files }
}
