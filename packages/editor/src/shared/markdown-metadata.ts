import { isAlias, isMap, isScalar, isSeq, parseDocument, type Node, type CST } from 'yaml'
import type { Json } from './document.js'

const MAX_HEADER_BYTES = 65536
const invalid = 'Frontmatter could not be read safely. Edit its YAML source; the document is unchanged.'
const unsupported = 'This property uses advanced YAML. Edit it in source to preserve its structure.'
export type MetadataKind = 'text' | 'number' | 'boolean' | 'list' | 'null' | 'source'
export interface MarkdownProperty { key: string; kind: MetadataKind; value?: Json; source: string }
export interface MarkdownMetadata { present: boolean; fields: MarkdownProperty[]; tags: string[]; properties: Record<string, Json>; warning?: string }
export type MetadataEdit = { type: 'add'; key: string; value: Json } | { type: 'set'; key: string; value: Json }
  | { type: 'remove'; key: string } | { type: 'rename'; key: string; name: string }
  | { type: 'list-set'; key: string; index: number; value: string }
  | { type: 'list-add'; key: string; value: string } | { type: 'list-remove'; key: string; index: number }
interface Change { from: number; to: number; insert: string }

/** Delimiters belong to the file, not to the YAML parser. Offsets are raw UTF-16. */
export function frontmatterRegion(source: string) {
  const opening = /^(\uFEFF)?---[ \t]*(\r?\n)/.exec(source)
  const eol = /\r?\n/.exec(source)?.[0] ?? '\n'
  if (!opening) return { present: false, from: source.startsWith('\uFEFF') ? 1 : 0, to: 0, end: 0, yaml: '', eol }
  const from = opening[0].length, closing = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m
  closing.lastIndex = 0
  const match = closing.exec(source.slice(from)), to = match ? from + match.index : source.length
  const yaml = source.slice(from, to), warning = !match || new TextEncoder().encode(yaml).length > MAX_HEADER_BYTES ? invalid : undefined
  return { present: true, from, to, end: match ? to + match[0].length : source.length, yaml, eol: opening[2]!, warning }
}

function readNode(node: unknown, budget: { count: number }, depth = 0): Json {
  if (++budget.count > 4096 || depth > 16) throw new Error(invalid)
  if (node == null) return null
  if (isAlias(node) || !isScalar(node) && !isSeq(node) && !isMap(node) || node.tag) throw new Error(unsupported)
  if (isScalar(node)) {
    const value: unknown = node.value
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return value
    throw new Error(unsupported)
  }
  if (isSeq(node)) return node.items.map(item => readNode(item, budget, depth + 1))
  return Object.fromEntries(node.items.map(pair => {
    if (!isScalar(pair.key) || typeof pair.key.value !== 'string') throw new Error(unsupported)
    return [pair.key.value, readNode(pair.value, budget, depth + 1)]
  }))
}
function ordinary(node: unknown): boolean {
  return node == null || isScalar(node) && !node.anchor && !node.tag
    || isSeq(node) && !node.anchor && !node.tag && node.items.every(item => isScalar(item) && typeof item.value === 'string' && !item.anchor && !item.tag)
}
function parse(source: string) {
  const region = frontmatterRegion(source), result: MarkdownMetadata = { present: region.present, fields: [], tags: [], properties: {} }
  if (region.warning) return { region, result: { ...result, warning: region.warning } }
  try {
    const doc = parseDocument(region.yaml, { keepSourceTokens: true, strict: true, uniqueKeys: true, schema: 'core' })
    const root = doc.contents
    if (doc.errors.length || root && !isMap(root) || isMap(root) && (root.anchor || root.tag || root.items.length > 256)) throw new Error(invalid)
    const map = isMap(root) ? root : undefined, budget = { count: 0 }
    for (const [index, pair] of (map?.items ?? []).entries()) {
      if (!isScalar(pair.key) || typeof pair.key.value !== 'string' || pair.key.anchor || pair.key.tag || !pair.key.range) throw new Error(invalid)
      const key = pair.key.value, node = pair.value
      let value: Json | undefined
      try { value = readNode(node, budget) } catch (error) { if (error instanceof Error && error.message === invalid) throw error }
      const explicitKey = map?.srcToken?.items[index]?.start.some(part => part.type === 'explicit-key-ind')
      const kind: MetadataKind = explicitKey || !ordinary(node) || value === undefined ? 'source' : Array.isArray(value) ? 'list' : value === null ? 'null' : typeof value === 'string' ? 'text' : typeof value === 'number' ? 'number' : 'boolean'
      const range = (node as Node | null)?.range
      result.fields.push({ key, kind, value, source: range ? region.yaml.slice(range[0], range[1]) : '' })
    }
    result.properties = Object.fromEntries(result.fields.filter(field => field.value !== undefined).map(field => [field.key, field.value!]))
    const tags = result.properties.tags
    result.tags = (typeof tags === 'string' ? [tags] : Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string') : [])
      .map(tag => tag.trim().replace(/^#/, '')).filter(Boolean)
    result.tags = [...new Set(result.tags)]
    return { region, result, map }
  } catch { return { region, result: { present: region.present, fields: [], tags: [], properties: {}, warning: invalid } } }
}
export function markdownMetadata(source: string): MarkdownMetadata { return parse(source).result }

function comments(token: unknown): { offset: number; source: string }[] {
  if (!token || typeof token !== 'object') return []
  const value = token as Record<string, unknown>
  if (value.type === 'comment' && typeof value.offset === 'number' && typeof value.source === 'string') return [{ offset: value.offset, source: value.source }]
  return Object.values(value).flatMap(item => Array.isArray(item) ? item.flatMap(comments) : typeof item === 'object' ? comments(item) : [])
}
/** Removing a field/item retains its comments as standalone comments. */
function erased(yaml: string, from: number, to: number, token: unknown) {
  let cursor = from, output = ''
  for (const comment of comments(token).filter(item => item.offset >= from && item.offset < to).sort((a, b) => a.offset - b.offset)) {
    output += yaml.slice(cursor, comment.offset).replace(/[^\s]/g, '') + comment.source
    cursor = comment.offset + comment.source.length
  }
  return output + yaml.slice(cursor, to).replace(/[^\s]/g, '')
}
function scalarChange(node: Node, value: Json, yaml: string, eol: string): Change {
  if (!node.range) throw new Error(unsupported)
  const [from, to] = node.range
  let insert = JSON.stringify(value)
  if (isScalar(node) && node.type === 'QUOTE_SINGLE' && typeof value === 'string' && !/[\r\n]/.test(value)) insert = "'" + value.replace(/'/g, "''") + "'"
  const token = node.srcToken
  if (token?.type === 'block-scalar') insert += token.props.flatMap(prop => prop.type === 'space' || prop.type === 'comment' ? [prop.source] : []).join('') + eol
  else if (from === to) insert = (from > 0 && !/\s/.test(yaml[from - 1]!) ? ' ' : '') + insert + ' '
  return { from, to, insert }
}
function removeItem(yaml: string, token: CST.BlockMap | CST.BlockSequence | CST.FlowCollection, index: number, from: number, to: number): Change[] {
  const item = token.items[index]!
  const changes = [{ from, to, insert: erased(yaml, from, to, item) }]
  if (token.type === 'flow-collection') {
    const comma = token.items[index + 1]?.start.find(part => part.type === 'comma') ?? item.start.find(part => part.type === 'comma')
    if (comma) changes.push({ from: comma.offset, to: comma.offset + 1, insert: '' })
  }
  return changes
}
function appendFlow(token: CST.FlowCollection, count: number, insert: string): Change {
  const end = token.end.find(item => item.type === 'flow-map-end' || item.type === 'flow-seq-end')
  if (!end) throw new Error(unsupported)
  const trailing = token.items[count]?.start.some(item => item.type === 'comma')
  return { from: end.offset, to: end.offset, insert: (count && !trailing ? ', ' : '') + insert }
}
function checkKey(key: string) {
  if (!key.trim() || key.length > 128 || /[\x00-\x1f]/.test(key)) throw new Error('Use a property name of 1–128 characters without control characters.')
}
function simple(value: Json) {
  return value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value) || Array.isArray(value) && value.every(item => typeof item === 'string')
}

/** Targeted edits only. Never serialize an existing header or the Markdown body. */
export function editMarkdownMetadata(source: string, edit: MetadataEdit): string {
  const { region, result, map } = parse(source)
  if (result.warning) throw new Error(result.warning)
  checkKey(edit.key)
  const index = result.fields.findIndex(field => field.key === edit.key), field = result.fields[index], pair = map?.items[index]
  const token = map?.srcToken, yaml = region.yaml, changes: Change[] = []
  if (edit.type === 'add') {
    if (field) throw new Error('A property with this name already exists.')
    if (!simple(edit.value)) throw new Error(unsupported)
    const entry = JSON.stringify(edit.key) + ': ' + JSON.stringify(edit.value)
    if (!region.present) {
      const added = source.slice(0, region.from) + '---' + region.eol + entry + region.eol + '---' + region.eol + source.slice(region.from)
      if (markdownMetadata(added).warning) throw new Error(invalid)
      return added
    }
    if (token?.type === 'flow-collection') changes.push(appendFlow(token, map!.items.length, entry))
    else changes.push({ from: yaml.length, to: yaml.length, insert: (yaml && !yaml.endsWith('\n') ? region.eol : '') + ' '.repeat(token?.type === 'block-map' ? token.indent : 0) + entry + region.eol })
  } else {
    if (!field || !pair || !isScalar(pair.key) || !pair.key.range || !token) throw new Error('The property changed. Review its current value and try again.')
    if (field.kind === 'source') throw new Error(unsupported)
    const node = pair.value as Node | null, item = token.items[index]!
    if (edit.type === 'rename') {
      checkKey(edit.name)
      if (edit.name === edit.key) return source
      if (result.fields.some(field => field.key === edit.name)) throw new Error('A property with this name already exists.')
      changes.push({ from: pair.key.range[0], to: pair.key.range[1], insert: JSON.stringify(edit.name) })
    } else if (edit.type === 'remove') {
      const colon = item.sep?.find(part => part.type === 'map-value-ind')
      const end = Math.max(node?.range?.[1] ?? 0, colon ? colon.offset + 1 : pair.key.range[1])
      changes.push(...removeItem(yaml, token, index, pair.key.range[0], end))
    } else if (edit.type === 'set') {
      if (!simple(edit.value) || isSeq(node)) throw new Error(unsupported)
      if (node) changes.push(scalarChange(node, edit.value, yaml, region.eol))
      else changes.push({ from: pair.key.range[1], to: pair.key.range[1], insert: ': ' + JSON.stringify(edit.value) })
    } else {
      if (!isSeq(node) || field.kind !== 'list' || !node.range || !node.srcToken || node.srcToken.type !== 'block-seq' && node.srcToken.type !== 'flow-collection') throw new Error(unsupported)
      const seq = node.srcToken
      if (edit.type === 'list-add') {
        if (seq.type === 'flow-collection') changes.push(appendFlow(seq, node.items.length, JSON.stringify(edit.value)))
        else changes.push({ from: node.range[1], to: node.range[1], insert: ' '.repeat(seq.indent) + '- ' + JSON.stringify(edit.value) + region.eol })
      } else {
        if (!Number.isSafeInteger(edit.index) || edit.index < 0 || edit.index >= node.items.length) throw new Error('The property changed. Review its current value and try again.')
        const child = node.items[edit.index] as Node
        if (!child.range) throw new Error(unsupported)
        if (edit.type === 'list-set') changes.push(scalarChange(child, edit.value, yaml, region.eol))
        else if (node.items.length === 1 && seq.type === 'block-seq') changes.push({ from: node.range[0], to: node.range[1], insert: '[]' + erased(yaml, node.range[0], node.range[1], seq) + (yaml[node.range[1] - 1] === '\n' ? '' : region.eol) })
        else changes.push(...removeItem(yaml, seq, edit.index, seq.type === 'block-seq' ? seq.items[edit.index]!.start.find(part => part.type === 'seq-item-ind')!.offset : child.range[0], child.range[1]))
      }
    }
  }
  let next = yaml
  for (const change of changes.sort((a, b) => b.from - a.from)) next = next.slice(0, change.from) + change.insert + next.slice(change.to)
  const output = source.slice(0, region.from) + next + source.slice(region.to), checked = markdownMetadata(output)
  if (checked.warning) throw new Error(unsupported)
  const changed = checked.fields.find(field => field.key === (edit.type === 'rename' ? edit.name : edit.key))
  if (edit.type === 'remove' ? changed !== undefined : !changed) throw new Error(unsupported)
  const expected = new Map(result.fields.map(field => [field.key, field.value]))
  if (edit.type === 'add' || edit.type === 'set') expected.set(edit.key, edit.value)
  else if (edit.type === 'remove') expected.delete(edit.key)
  else if (edit.type === 'rename') { expected.delete(edit.key); expected.set(edit.name, field!.value) }
  else {
    const list = [...field!.value as string[]]
    if (edit.type === 'list-add') list.push(edit.value)
    else if (edit.type === 'list-set') list[edit.index] = edit.value
    else list.splice(edit.index, 1)
    expected.set(edit.key, list)
  }
  if (checked.fields.length !== expected.size || checked.fields.some(field => !expected.has(field.key) || JSON.stringify(field.value) !== JSON.stringify(expected.get(field.key)))) throw new Error(unsupported)
  for (const original of result.fields) if (original.kind === 'source' && checked.fields.find(field => field.key === original.key)?.source !== original.source) throw new Error(unsupported)
  return output
}
