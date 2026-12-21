import { MAX_DOCUMENT_BYTES, validateDocument, type DocumentBlock, type Json, type NoteDocument } from './document.js'
import { selectedRoots } from './block-operations.js'

export type DocumentOperation =
  | { kind: 'title'; title: string }
  | { kind: 'tags'; tags: string[] }
  | { kind: 'properties'; values: Record<string, Json>; remove?: string[] }
  | { kind: 'update'; id: string; type?: string; props?: Record<string, Json>; removeProps?: string[]; content?: Json }
  | { kind: 'insert'; blocks: DocumentBlock[]; parent?: string | null; after?: string | null }
  | { kind: 'remove'; ids: string[] }
  | { kind: 'move'; ids: string[]; parent?: string | null; after?: string | null }

export interface DocumentEditTarget { instanceId: string; documentId: string; epoch: number; revision: number }
export interface DocumentEditRequest extends DocumentEditTarget { summary: string; operations: DocumentOperation[] }
export interface DocumentProposal {
  id: string; target: DocumentEditTarget; summary: string; createdAt: string;
  before: NoteDocument; after: NoteDocument; operations: DocumentOperation[];
}
export interface DocumentRead extends DocumentEditTarget {
  editorId: string; workspaceId: string; path: string; version: string;
  document: NoteDocument; dirty: boolean; saving: boolean; conflict: boolean; editable: boolean;
}
export interface DocumentEditReceipt extends DocumentEditTarget { proposalId: string }

const invalid = 'Invalid structured document edit.'
/** The same lossless JSON boundary applies before data reaches the editor engine. */
export function documentJson(value: unknown): asserts value is Json {
  const ancestors = new Set<object>(); let count = 0
  const visit = (value: unknown, depth: number) => {
    if (++count > 1000000 || depth > 128) throw new Error(invalid)
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return
    if (!value || typeof value !== 'object' || ancestors.has(value) || !Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new Error(invalid)
    ancestors.add(value)
    const descriptors = Object.getOwnPropertyDescriptors(value)
    for (const key of Reflect.ownKeys(descriptors)) {
      if (Array.isArray(value) && key === 'length') continue
      if (typeof key !== 'string') throw new Error(invalid)
      const descriptor = descriptors[key]!
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw new Error(invalid)
      if (Array.isArray(value) && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)) throw new Error(invalid)
      visit(descriptor.value, depth + 1)
    }
    if (Array.isArray(value) && Object.keys(value).length !== value.length) throw new Error(invalid)
    ancestors.delete(value)
  }
  visit(value, 0)
  if (new TextEncoder().encode(JSON.stringify(value)).length > MAX_DOCUMENT_BYTES) throw new Error('The document exceeds 16 MiB.')
}
const object = (value: unknown): value is Record<string, Json> => !!value && typeof value === 'object' && !Array.isArray(value)
const ids = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200) && new Set(value).size === value.length
const keys: Record<DocumentOperation['kind'], string[]> = {
  title: ['kind', 'title'], tags: ['kind', 'tags'], properties: ['kind', 'values', 'remove'],
  update: ['kind', 'id', 'type', 'props', 'removeProps', 'content'], insert: ['kind', 'blocks', 'parent', 'after'],
  remove: ['kind', 'ids'], move: ['kind', 'ids', 'parent', 'after'],
}
function locate(blocks: DocumentBlock[], id: string): { block: DocumentBlock; siblings: DocumentBlock[]; index: number } | undefined {
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]!
    if (block.id === id) return { block, siblings: blocks, index }
    const child = locate(block.children ?? [], id); if (child) return child
  }
}
function requireBlock(blocks: DocumentBlock[], id: string) {
  const found = locate(blocks, id)
  if (!found) throw new Error('An edited block no longer exists. Read the document again.')
  return found
}
function mergeProperties(before: Record<string, Json> | undefined, values: Record<string, Json>, remove?: string[]) {
  if (!object(values) || remove !== undefined && (!Array.isArray(remove) || remove.some(key => typeof key !== 'string'))) throw new Error(invalid)
  return Object.fromEntries(Object.entries({ ...before, ...values }).filter(([key]) => !remove?.includes(key)))
}

/** Stable-ID operations preserve all untouched data, including unknown fields. */
export function editDocument(original: NoteDocument, operations: DocumentOperation[]): NoteDocument {
  documentJson(original); validateDocument(original)
  documentJson(operations)
  if (!Array.isArray(operations) || !operations.length || operations.length > 1000) throw new Error(invalid)
  const result = structuredClone(original)
  for (const operation of structuredClone(operations)) {
    if (!operation || !object(operation) || !Object.hasOwn(keys, operation.kind) || Object.keys(operation).some(key => !keys[operation.kind].includes(key))) throw new Error(invalid)
    switch (operation.kind) {
      case 'title': result.title = operation.title; break
      case 'tags': result.tags = operation.tags; break
      case 'properties': result.properties = mergeProperties(result.properties, operation.values, operation.remove); break
      case 'update': {
        if (typeof operation.id !== 'string' || !operation.id) throw new Error(invalid)
        const current = requireBlock(result.blocks, operation.id).block
        if (operation.type !== undefined) current.type = operation.type
        if (operation.props !== undefined || operation.removeProps !== undefined) current.props = mergeProperties(current.props, operation.props ?? {}, operation.removeProps)
        if (Object.hasOwn(operation, 'content')) current.content = operation.content!
        break
      }
      case 'insert':
      case 'move': {
        for (const key of ['parent', 'after'] as const) {
          const value = operation[key]
          if (value !== undefined && value !== null && (typeof value !== 'string' || !value || value.length > 200)) throw new Error(invalid)
        }
        let blocks: DocumentBlock[]
        if (operation.kind === 'insert') {
          if (!Array.isArray(operation.blocks) || !operation.blocks.length) throw new Error(invalid)
          blocks = structuredClone(operation.blocks)
        } else {
          if (!ids(operation.ids)) throw new Error(invalid)
          operation.ids.forEach(id => requireBlock(result.blocks, id))
          blocks = selectedRoots(result.blocks, new Set(operation.ids))
          // Dropping a contiguous group immediately after its own final root
          // leaves it in place. Descendant anchors and self-nesting stay invalid.
          const group = operation.parent ? requireBlock(result.blocks, operation.parent).block.children : result.blocks
          const first = group?.findIndex(block => block.id === blocks[0]!.id) ?? -1
          if (operation.after === blocks.at(-1)!.id && first >= 0
            && blocks.every((block, index) => group![first + index]?.id === block.id)) break
          if (operation.parent && locate(blocks, operation.parent) || operation.after && locate(blocks, operation.after)) throw new Error('A block cannot be moved inside itself or anchored to its own contents.')
          for (const block of blocks) { const at = requireBlock(result.blocks, block.id); at.siblings.splice(at.index, 1) }
        }
        const parent = operation.parent ? requireBlock(result.blocks, operation.parent).block : undefined
        const siblings = parent ? parent.children ??= [] : result.blocks
        const index = operation.after === null ? 0 : operation.after === undefined ? siblings.length : siblings.findIndex(block => block.id === operation.after) + 1
        if (operation.after && index === 0) throw new Error('Choose an insertion anchor in the destination block group.')
        siblings.splice(index, 0, ...blocks); break
      }
      case 'remove': {
        if (!ids(operation.ids)) throw new Error(invalid)
        operation.ids.forEach(id => requireBlock(result.blocks, id))
        for (const block of selectedRoots(result.blocks, new Set(operation.ids))) { const at = requireBlock(result.blocks, block.id); at.siblings.splice(at.index, 1) }
        break
      }
    }
    validateDocument(result)
  }
  documentJson(result)
  return result
}
