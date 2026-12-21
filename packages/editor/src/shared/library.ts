import { documentText, type DocumentBlock, type Json, type NoteDocument, type NoteSummary } from './document.js'
import { validLibraryId } from './markdown-library.js'

export interface LibraryQuery {
  text?: string; literal?: boolean; tag?: string; folder?: string; updatedAfter?: string; updatedBefore?: string;
  offset?: number; limit?: number;
  documentIds?: string[]; order?: 'updated' | 'given';
  reuse?: 'template' | 'fragment'; property?: string; propertyValue?: string;
  propertyDate?: { after?: string; before?: string };
  match?: 'content' | 'title';
}
export interface LibraryResult { notes: NoteSummary[]; total: number; errors: { path: string; message: string }[] }
export interface HistoryEntry { key: string; version: string; title: string; updatedAt: string; excerpt: string }
export interface HistoryRevision extends HistoryEntry { document: NoteDocument }
export interface DocumentNavigation { favorites: string[]; recents: string[]; trail: string[]; cursor: number; surface?: 'document' | 'source' }
export interface OutlineEntry { id: string; title: string; level: number }

/** One folder vocabulary for mixed-library filters and contextual creation. */
export function documentLibraryFolders(native: readonly string[], markdown: readonly Pick<NoteSummary, 'path'>[] = []) {
  return [...new Set([...native, ...markdown.flatMap(note => {
    const parts = note.path.split('/')
    return parts.length === 1 ? ['.'] : parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'))
  })])].sort()
}

export function documentOutline(blocks: DocumentBlock[]): OutlineEntry[] {
  const result: OutlineEntry[] = []
  const visit = (rows: DocumentBlock[]) => { for (const block of rows) {
    if (block.type === 'heading') result.push({ id: block.id, title: documentText([{ ...block, children: [] }]), level: Number(block.props?.level) || 1 })
    if (block.children) visit(block.children)
  } }
  visit(blocks)
  return result
}

export interface BlockLocation { parent: string; path: number[] }
export interface BlockDifference { id: string; kind: 'added' | 'removed' | 'changed' | 'moved'; moved?: boolean; before?: DocumentBlock; after?: DocumentBlock; beforeLocation?: BlockLocation; afterLocation?: BlockLocation }
export interface DocumentDifference { metadata: { name: string; before: Json; after: Json; beforePresent: boolean; afterPresent: boolean }[]; blocks: BlockDifference[] }

/** Compare identities and complete block data, including formatting and provider payloads. */
export function compareDocuments(before: NoteDocument, after: NoteDocument): DocumentDifference {
  const flatten = (blocks: DocumentBlock[]) => {
    const result = new Map<string, { block: DocumentBlock; parent: string; order: string[]; path: number[] }>()
    const visit = (rows: DocumentBlock[], parent: string, path: number[]) => { const order = rows.map(row => row.id); for (const [index, block] of rows.entries()) {
      const { children, ...content } = block
      result.set(block.id, { block: content, parent, order, path: [...path, index + 1] })
      if (children) visit(children, block.id, [...path, index + 1])
    } }
    visit(blocks, '', []); return result
  }
  const previous = flatten(before.blocks), next = flatten(after.blocks), blocks: BlockDifference[] = []
  const reordered = new Map<string, Set<string>>()
  const canonical = (value: unknown): string => JSON.stringify(value, (_, child) => child && typeof child === 'object' && !Array.isArray(child)
    ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child)
  for (const [id, row] of previous) {
    const current = next.get(id)
    const beforeLocation = { parent: row.parent, path: row.path }
    if (!current) blocks.push({ id, kind: 'removed', before: row.block, beforeLocation })
    else {
      let moved = reordered.get(row.parent)
      if (!moved && row.parent === current.parent) {
        const present = new Set(current.order), common = new Set(row.order.filter(key => present.has(key)))
        const oldOrder = row.order.filter(key => common.has(key)), newOrder = current.order.filter(key => common.has(key))
        moved = new Set(oldOrder.filter((key, index) => key !== newOrder[index])); reordered.set(row.parent, moved)
      }
      const relocated = row.parent !== current.parent || !!moved?.has(id), changed = canonical(row.block) !== canonical(current.block)
      if (changed || relocated)
        blocks.push({ id, kind: changed ? 'changed' : 'moved', moved: relocated, before: row.block, after: current.block, beforeLocation, afterLocation: { parent: current.parent, path: current.path } })
    }
  }
  for (const [id, row] of next) if (!previous.has(id)) blocks.push({ id, kind: 'added', after: row.block, afterLocation: { parent: row.parent, path: row.path } })
  const metadata: DocumentDifference['metadata'] = []
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (['format', 'schemaVersion', 'id', 'createdAt', 'updatedAt', 'blocks'].includes(name)) continue
    const oldValue = (before as unknown as Record<string, Json>)[name] ?? null, newValue = (after as unknown as Record<string, Json>)[name] ?? null
    const beforePresent = Object.hasOwn(before, name), afterPresent = Object.hasOwn(after, name)
    if (beforePresent !== afterPresent || canonical(oldValue) !== canonical(newValue)) metadata.push({ name, before: oldValue, after: newValue, beforePresent, afterPresent })
  }
  return { metadata, blocks }
}

export function validateNavigation(value: unknown): DocumentNavigation {
  const initial: DocumentNavigation = { favorites: [], recents: [], trail: [], cursor: -1 }
  if (!value || typeof value !== 'object') return initial
  const record = value as DocumentNavigation
  const ids = (value: unknown, limit: number) => Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && validLibraryId(id)).slice(0, limit) : []
  const trail = ids(record.trail, 100)
  return { favorites: [...new Set(ids(record.favorites, 10000))], recents: [...new Set(ids(record.recents, 100))], trail,
    ...(record.surface === 'source' || record.surface === 'document' ? { surface: record.surface } : {}),
    cursor: Number.isSafeInteger(record.cursor) && record.cursor >= 0 && record.cursor < trail.length ? record.cursor : trail.length - 1 }
}
