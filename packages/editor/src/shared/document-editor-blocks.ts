import { defaultBlockSpecs } from '@blocknote/core'
import { columnTypes } from './document-columns.js'
import type { DocumentBlock, Json } from './document.js'
import type { DocumentBlockArchive } from './block-operations.js'

import { fileConfig, imageConfig, preservedType } from './document-schema.js'
export { preservedType } from './document-schema.js'
const standardTypes = new Set([...Object.keys(defaultBlockSpecs), 'callout', 'math', 'mermaid', 'webLink', ...columnTypes])
const mediaTypes = new Set(['image', 'file', 'audio', 'video'])
const presentationProps = new Set(['backgroundColor', 'textColor', 'textAlignment'])

function retainedProps(original: DocumentBlock | undefined, block: DocumentBlock) {
  const props = { ...original?.props, ...block.props }
  if (original && original.type !== block.type) {
    const schema: Record<string, { default: unknown }> | undefined = original.type === 'file' ? fileConfig.propSchema : original.type === 'image' ? imageConfig.propSchema
      : defaultBlockSpecs[original.type as keyof typeof defaultBlockSpecs]?.config.propSchema
    // A paragraph's default text color is not an image property. Keeping it
    // privately after a type change makes the live file look perpetually dirty.
    // Keep authored appearance and unknown provider data. Known media fields
    // belong to the media block: an undo back to a paragraph must not retain
    // an invisible URL/name that keeps an otherwise removed file referenced.
    for (const [key, property] of Object.entries(schema ?? {})) {
      if (!Object.hasOwn(block.props ?? {}, key) && (original.props?.[key] === property.default || mediaTypes.has(original.type) && !presentationProps.has(key))) delete props[key]
    }
  }
  return props
}

export function toEditorBlocks(blocks: DocumentBlock[]): DocumentBlock[] {
  return blocks.map(block => {
    const children = block.children ? toEditorBlocks(block.children) : undefined
    if (standardTypes.has(block.type)) return { ...block, ...(children ? { children } : {}) }
    const { children: _, ...payload } = block
    return { id: block.id, type: preservedType, props: { payload: JSON.stringify(payload) }, ...(children ? { children } : {}) }
  })
}

export function fromEditorBlocks(blocks: DocumentBlock[], previous: DocumentBlock[]): DocumentBlock[] {
  const originals = new Map<string, DocumentBlock>()
  const collect = (rows: DocumentBlock[]) => { for (const row of rows) { originals.set(row.id, row); if (row.children) collect(row.children) } }
  collect(previous)
  const restore = (rows: DocumentBlock[]): DocumentBlock[] => rows.map(block => {
    const original = originals.get(block.id)
    const result: DocumentBlock = block.type === preservedType
      ? { ...JSON.parse(String(block.props?.payload)), id: block.id }
      : { ...original, ...block, props: retainedProps(original, block) }
    if (block.children?.length || original?.children) result.children = restore(block.children ?? [])
    else delete result.children
    return result
  })
  // BlockNote exposes optional fields as undefined. The original RPC deliberately
  // accepts JSON only; normalize those optional fields at the editor boundary.
  return JSON.parse(JSON.stringify(restore(blocks))) as DocumentBlock[]
}

interface ConvertedBlock { original?: DocumentBlock; value: DocumentBlock }
const sameChildren = (a: DocumentBlock[] | undefined, b: DocumentBlock[] | undefined) => a === b
  || !!a && !!b && a.length === b.length && a.every((block, index) => block === b[index])

/** BlockNote 0.57 caches blocks by immutable ProseMirror node. Keep that sharing
 * at the JSON boundary instead of cloning the whole document on every edit.
 * The archive remains the authority for fields outside the editing schema.
 */
export class DocumentBlockConversion {
  private readonly cache = new WeakMap<DocumentBlock, ConvertedBlock>()
  private readonly defaults = new Map<string, { type: string; props: Record<string, Json>; missingProps: boolean; rendered?: string; content?: Json }>()
  constructor(private readonly archive: DocumentBlockArchive) {}
  /** A Host can prepare a guarded publication without mutating the accepted
   * archive or its default-field decisions before the file save succeeds. */
  fork(archive: DocumentBlockArchive) {
    const copy = new DocumentBlockConversion(archive)
    for (const [id, value] of this.defaults) copy.defaults.set(id, value)
    return copy
  }
  /** Remember defaults supplied by the maintained editor schema, without
   * materializing absent fields in an otherwise unchanged source document. */
  prime(rendered: DocumentBlock[], canonical: DocumentBlock[]) {
    const source = new Map<string, DocumentBlock>()
    const collect = (blocks: DocumentBlock[]) => { for (const block of blocks) { source.set(block.id, block); if (block.children) collect(block.children) } }
    collect(canonical)
    const visit = (blocks: DocumentBlock[]) => { for (const block of blocks) {
      const original = source.get(block.id)
      if (original && block.type !== preservedType) this.defaults.set(block.id, { type: block.type,
        props: Object.fromEntries(Object.entries(block.props ?? {}).filter(([key]) => !Object.hasOwn(original.props ?? {}, key))),
        missingProps: original.props === undefined, rendered: JSON.stringify(block.content), content: original.content })
      if (block.children) visit(block.children)
    } }
    visit(rendered)
  }
  convert(blocks: DocumentBlock[]): DocumentBlock[] {
    const changed: ConvertedBlock[] = []
    const restore = (rows: DocumentBlock[]): DocumentBlock[] => rows.map(block => {
      const original = this.archive.get(block.id), cached = this.cache.get(block)
      // Even a cached parent must observe separately updated descendant metadata.
      const children = block.children?.length || original?.children ? restore(block.children ?? []) : undefined
      if (cached && cached.original === original && sameChildren(cached.value.children, children)) return cached.value
      const { children: _, ...data } = block, { children: __, ...prior } = original ?? {}
      const body = block.type === preservedType ? { ...JSON.parse(String(block.props?.payload)), id: block.id }
        : { ...prior, ...data, props: retainedProps(original, block) }
      // Normalize only this block. Tables and inline content still cross the
      // original JSON-only boundary; already normalized children are shared.
      const value = JSON.parse(JSON.stringify(body)) as DocumentBlock
      const defaults = this.defaults.get(block.id)
      if (defaults?.type === block.type) {
        for (const [key, fallback] of Object.entries(defaults.props)) if (value.props && JSON.stringify(block.props?.[key]) === JSON.stringify(fallback)) delete value.props[key]
        if (defaults.missingProps && value.props && !Object.keys(value.props).length) delete value.props
        if (JSON.stringify(block.content) === defaults.rendered) {
          if (defaults.content === undefined) delete value.content
          else value.content = defaults.content
        }
      }
      if (children) value.children = children
      else delete value.children
      const entry = { original, value }
      this.cache.set(block, entry); changed.push(entry)
      return value
    })
    const result = restore(blocks)
    this.archive.remember(result)
    // The next input sees these canonical snapshots as its originals. A later
    // outside edit invalidates the affected entry through the archive identity.
    for (const entry of changed) entry.original = this.archive.get(entry.value.id)
    return result
  }
}
