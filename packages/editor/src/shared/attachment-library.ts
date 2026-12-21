import type { DocumentBlock, Json, NoteDocument } from './document.js'
import { documentAsset } from './media.js'
import type { PreservedAttachment } from './attachment-repair.js'
import type { AttachmentTrashEntry } from './attachment-cleanup.js'

export interface AttachmentReference { path: string; url: string; name: string; mediaType: string; blockIds: string[]; passage?: { offset: number; text: string } }
export interface AttachmentUse { documentId: string; title: string; path: string; source: 'document' | 'history' | 'trash' | 'draft' | 'session'; blockIds: string[]; passage?: { offset: number; text: string }; recovery?: boolean; owner?: string; window?: string; windowClosed?: boolean }
export interface LibraryAttachment extends AttachmentReference {
  status: 'present' | 'missing' | 'unavailable'; bytes?: number; version?: string; uses: AttachmentUse[];
}
export interface AttachmentLibrary { entries: LibraryAttachment[]; errors: { path: string; message: string }[]; recoveries?: PreservedAttachment[]; trash?: AttachmentTrashEntry[]; folders?: string[]; relocated?: { from: string; to: string }[]; windows?: { registered: number; responding: number; recovery?: number } }
export interface AttachmentReferences { references: { reference: AttachmentReference; use: AttachmentUse }[]; errors: AttachmentLibrary['errors'] }

/** Observed workspace files only. No-use counts are not garbage-collection proofs. */
export function attachmentStorage(library: AttachmentLibrary) {
  const present = library.entries.filter(entry => entry.status === 'present')
  const unreferenced = present.filter(entry => !entry.uses.length)
  const bytes = (entries: LibraryAttachment[]) => entries.reduce((total, entry) => total + (entry.bytes ?? 0), 0)
  return { files: present.length, bytes: bytes(present), unreferenced: unreferenced.length, unreferencedBytes: bytes(unreferenced),
    missing: library.entries.filter(entry => entry.status === 'missing').length, incomplete: library.errors.length > 0 || present.some(entry => entry.bytes === undefined) || library.entries.some(entry => entry.status === 'unavailable') }
}

/** Inspect all stored values, including provider data and metadata, without rewriting them. */
export function attachmentReferences(note: NoteDocument): AttachmentReference[] {
  const { blocks, ...metadata } = note
  return attachmentBlockReferences(blocks, metadata as unknown as Json)
}

export function attachmentBlockReferences(content: DocumentBlock[], metadata?: Json): AttachmentReference[] {
  const references = new Map<string, AttachmentReference>()
  const visit = (value: Json, blockId?: string): void => {
    if (typeof value === 'string') {
      const asset = documentAsset(value)
      if (!asset) return
      let reference = references.get(asset.path)
      if (!reference) { reference = { ...asset, url: value, blockIds: [] }; references.set(asset.path, reference) }
      if (blockId && !reference.blockIds.includes(blockId)) reference.blockIds.push(blockId)
    } else if (Array.isArray(value)) value.forEach(item => visit(item, blockId))
    else if (value) Object.values(value).forEach(item => visit(item, blockId))
  }
  const blocks = (rows: DocumentBlock[]) => { for (const { children, ...block } of rows) { visit(block as unknown as Json, block.id); if (children) blocks(children) } }
  if (metadata !== undefined) visit(metadata)
  blocks(content)
  return [...references.values()]
}

/** Merge observations without mutating the Host result or multiplying identical uses. */
export function withAttachmentReferences(library: AttachmentLibrary, observed: AttachmentReferences): AttachmentLibrary {
  const result = structuredClone(library), entries = new Map(result.entries.map(entry => [entry.path, entry]))
  const keys = new Map<string, Set<string>>()
  const useKey = (use: AttachmentUse) => JSON.stringify([use.documentId, use.path, use.source, use.recovery, use.owner, use.window, use.passage, [...use.blockIds].sort()])
  for (const entry of entries.values()) keys.set(entry.path, new Set(entry.uses.map(useKey)))
  for (const { reference, use } of observed.references) {
    const destination = result.relocated?.find(row => row.from === reference.path)?.to
    const path = destination && entries.has(destination) ? destination : reference.path
    let entry = entries.get(path)
    if (!entry) { entry = { ...structuredClone(reference), status: 'unavailable', uses: [] }; entries.set(path, entry); keys.set(path, new Set()) }
    const key = useKey(use), seen = keys.get(path)!
    if (!seen.has(key)) { seen.add(key); entry.uses.push(structuredClone(use)) }
  }
  for (const error of observed.errors) if (!result.errors.some(row => row.path === error.path && row.message === error.message)) result.errors.push({ ...error })
  result.entries = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  return result
}

/** An on-disk inventory must not hide attachments introduced by a local unsaved draft. */
export function withAttachmentDrafts(library: AttachmentLibrary, drafts: { path: string; document: NoteDocument }[]): AttachmentLibrary {
  const result = structuredClone(library), entries = new Map(result.entries.map(entry => [entry.path, entry]))
  for (const draft of drafts) {
    try {
      for (const ref of attachmentReferences(draft.document)) {
        let entry = entries.get(ref.path)
        if (!entry) { entry = { ...ref, status: 'unavailable', uses: [] }; entries.set(ref.path, entry) }
        entry.uses.push({ documentId: draft.document.id, title: draft.document.title, path: draft.path, source: 'draft', blockIds: ref.blockIds })
      }
    } catch (error) { result.errors.push({ path: draft?.path ?? '', message: error instanceof Error ? error.message : String(error) }) }
  }
  result.entries = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  return result
}
