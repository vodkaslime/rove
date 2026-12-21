import { diff3Merge } from 'node-diff3'
import { validateDocument, type DocumentBlock, type NoteDocument } from './document.js'

export type MergeChoice = 'local' | 'disk'
export interface DocumentMergeConflict { id: string; path: string[]; base: unknown; local: unknown; disk: unknown }
export interface DocumentMerge { document: NoteDocument; conflicts: DocumentMergeConflict[]; unresolved: number }
const canonical = (value: unknown): string | undefined => JSON.stringify(value, (_, child) => child && typeof child === 'object' && !Array.isArray(child)
  ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child)
const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b)
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
interface Entry { data: Omit<DocumentBlock, 'children'>; parent: string; children: boolean }
function flatten(blocks: DocumentBlock[]) {
  const entries = new Map<string, Entry>(), orders = new Map<string, string[]>()
  const visit = (blocks: DocumentBlock[], parent: string) => {
    orders.set(parent, blocks.map(block => block.id))
    for (const block of blocks) { const { children, ...data } = block; entries.set(block.id, { data, parent, children: children !== undefined }); if (children) visit(children, block.id) }
  }
  visit(blocks, ''); return { entries, orders }
}

/** Stable identities separate block content, parent movement and sibling order.
 * Diff3 combines independent text edits; ambiguous changes require an explicit
 * choice. No conflict markers are ever written into canonical documents.
 */
export function mergeDocuments(base: NoteDocument | undefined, local: NoteDocument, disk: NoteDocument, choices: Record<string, MergeChoice> = {}): DocumentMerge {
  if (local.id !== disk.id || local.createdAt !== disk.createdAt || base && (base.id !== local.id || base.createdAt !== local.createdAt)) throw new Error('The document identity changed outside this editor.')
  const conflicts: DocumentMergeConflict[] = []; let unresolved = 0
  const conflict = (path: string[], before: unknown, mine: unknown, theirs: unknown) => {
    const id = JSON.stringify(path), choice = ['local', 'disk'].includes(choices[id]!) ? choices[id] : undefined
    conflicts.push({ id, path, base: before, local: mine, disk: theirs }); if (!choice) unresolved++
    return choice === 'disk' ? theirs : mine
  }
  const sequence = (before: string[], mine: string[], theirs: string[]): string[] | undefined => {
    // Bound pathological LCS work. Larger ambiguous changes remain reviewable.
    if (before.length + mine.length + theirs.length > 12000) return
    const regions = diff3Merge(mine, before, theirs)
    if (regions.some(region => 'conflict' in region)) return
    return regions.flatMap(region => region.ok ?? [])
  }
  const merge = (before: unknown, mine: unknown, theirs: unknown, path: string[]): unknown => {
    if (equal(mine, theirs) || equal(before, theirs)) return mine
    if (equal(before, mine)) return theirs
    if (path.length > 100) return conflict(path, before, mine, theirs)
    // Deleting a discussion/comment concurrently with a reply or edit needs a
    // whole-record choice. Field-level merge must not hide the other writer's
    // reply or construct an invalid deleted comment with a live body.
    if (path[0] === 'metadata' && path[1] === 'comments' && (path.length === 3 || path.length === 5 && path[3] === 'comments')
      && object(before) && object(mine) && object(theirs)
      && (before.deletedAt !== mine.deletedAt || before.deletedAt !== theirs.deletedAt)) return conflict(path, before, mine, theirs)

    // Content and properties are governed by the block type. A conversion made
    // alongside another writer's content edit needs a complete block choice.
    if (path.length === 3 && path[0] === 'blocks' && path[2] === 'data' && object(before) && object(mine) && object(theirs)
      && (before.type !== mine.type || before.type !== theirs.type)) return conflict(path, before, mine, theirs)
    if (['text', 'title', 'caption', 'alt'].includes(path.at(-1)!) && typeof before === 'string' && typeof mine === 'string' && typeof theirs === 'string') {
      const combined = sequence([...before], [...mine], [...theirs]); if (combined) return combined.join('')
    }
    if ((before === undefined || object(before)) && object(mine) && object(theirs)) {
      const original = before ?? {}
      return Object.fromEntries([...new Set([...Object.keys(original), ...Object.keys(mine), ...Object.keys(theirs)])]
        .map(key => [key, merge(original[key], mine[key], theirs[key], [...path, key])]).filter(([, value]) => value !== undefined))
    }
    if (Array.isArray(before) && Array.isArray(mine) && Array.isArray(theirs)) {
      if (before.length === mine.length && before.length === theirs.length && before.every((value, index) => object(value) && object(mine[index]) && object(theirs[index]) && value.type === mine[index].type && value.type === theirs[index].type))
        return before.map((value, index) => merge(value, mine[index], theirs[index], [...path, String(index)]))
      const combined = sequence(before.map(value => canonical(value)!), mine.map(value => canonical(value)!), theirs.map(value => canonical(value)!))
      if (combined) return combined.map(value => JSON.parse(value))
    }
    return conflict(path, before, mine, theirs)
  }
  if (!base) {
    const document = equal(local, disk) ? local : conflict(['document'], undefined, local, disk) as NoteDocument
    return { document: structuredClone(document), conflicts, unresolved }
  }
  const b = flatten(base.blocks), l = flatten(local.blocks), d = flatten(disk.blocks), entries = new Map<string, Entry>()
  for (const id of new Set([...b.entries.keys(), ...l.entries.keys(), ...d.entries.keys()])) {
    const entry = merge(b.entries.get(id), l.entries.get(id), d.entries.get(id), ['blocks', id]) as Entry | undefined
    if (entry) entries.set(id, structuredClone(entry))
  }
  const validParents = () => {
    for (const [id, entry] of entries) {
      const seen = new Set([id]); let parent = entry.parent
      while (parent) { if (seen.has(parent) || !entries.has(parent)) return false; seen.add(parent); parent = entries.get(parent)!.parent }
    }
    return true
  }
  let selectedLayout: typeof b | undefined
  if (!validParents()) {
    conflict(['structure'], base.blocks, local.blocks, disk.blocks)
    selectedLayout = choices[JSON.stringify(['structure'])] === 'disk' ? d : l
    for (const [id, entry] of entries) entry.parent = selectedLayout.entries.get(id)?.parent ?? ''
    for (const entry of entries.values()) if (entry.parent && !entries.has(entry.parent)) entry.parent = ''
  }
  const children = new Map<string, string[]>()
  for (const [id, entry] of entries) { const list = children.get(entry.parent) ?? []; list.push(id); children.set(entry.parent, list) }
  const materialize = (parent: string, depth: number): DocumentBlock[] => {
    if (depth > 64) throw new Error('Document nesting is too deep.')
    const members = children.get(parent) ?? [], present = new Set(members)
    const order = (source: typeof b) => (source.orders.get(parent) ?? []).filter(id => present.has(id))
    const before = order(b), mine = order(l), theirs = order(d)
    let combined = selectedLayout ? order(selectedLayout) : equal(mine, theirs) ? mine : equal(before, mine) ? theirs : equal(before, theirs) ? mine : sequence(before, mine, theirs)
    if (!combined || new Set(combined).size !== combined.length) combined = conflict(['order', parent], before, mine, theirs) as string[]
    // Choosing an order must never drop a block inserted only by the other writer.
    return [...new Set([...combined, ...members])].map(id => {
      const entry = entries.get(id)!, nested = materialize(id, depth + 1)
      return { ...entry.data, ...(entry.children || nested.length ? { children: nested } : {}) }
    })
  }
  const { blocks: _base, updatedAt: _b, ...baseMeta } = base, { blocks: _local, updatedAt: _l, ...localMeta } = local, { blocks: _disk, updatedAt: _d, ...diskMeta } = disk
  const document = { ...merge(baseMeta, localMeta, diskMeta, ['metadata']) as Omit<NoteDocument, 'blocks' | 'updatedAt'>, updatedAt: disk.updatedAt, blocks: materialize('', 0) }
  return { document: validateDocument(document), conflicts, unresolved }
}

export interface DocumentObservation { path: string; version: string; record?: import('./document.js').NoteRecord; error?: string }
