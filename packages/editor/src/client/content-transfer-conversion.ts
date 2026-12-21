import type { BlockTransferConversion } from '../shared/document-block-transfer.js'
import { selectedRoots } from '../shared/block-operations.js'
import { columnTypes } from '../shared/document-columns.js'
import { documentLink, parseDocumentLink } from '../shared/document-links.js'
import { markdownAnchors, markdownReferences } from '../shared/markdown-links.js'
import { markdownFile } from '../shared/markdown-library.js'
import type { MarkdownFileRecord } from '../shared/markdown-reuse.js'
import { captureTransferredMarkdown } from '../shared/markdown-source-transfer.js'
import { applyLinkEdits, rewriteMarkdownDestinations } from '../shared/markdown-relocation.js'
import { resourceUrl, workspaceAsset, markdownResourceLink } from '../shared/markdown-resources.js'
import { workspaceReference } from '../shared/source-files.js'
import { documentAsset } from '../shared/media.js'
import { mapDocumentStrings, MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { documentText, validateDocument, type NoteRecord, type DocumentBlock, type Json } from '../shared/document.js'
import { conversionWarnings, digest, importMarkdown, renderDocumentFile } from './document-transfer.js'
import type { DocumentSession } from './documents.js'
import { inlineImage, inlineImageType, mapInlineImages } from '../shared/document-inline-images.js'

export interface TransferConversion { value: BlockTransferConversion; reviewRequired: boolean; validate(): Promise<void>; release(): Promise<void> }
const unmapped = 'Some selected blocks could not retain their reference targets during conversion. The source is unchanged.'
const walk = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.flatMap(block => [block, ...walk(block.children ?? [])])
const asset = (value: string) => {
  const local = documentAsset(value) ?? workspaceAsset(value)
  return local && !markdownFile(local.path) && !local.path.endsWith('.rove.json') ? local : undefined
}
const text = (block: DocumentBlock) => documentText([{ id: block.id, type: block.type, content: block.content }])

/** Remove only the trailing authored marker, retaining inline styles and links. */
function removeMarker(value: Json | undefined, count: { value: number }): Json | undefined {
  if (Array.isArray(value)) return [...value].reverse().map(item => removeMarker(item, count)!).reverse()
  if (!value || typeof value !== 'object') return value
  if (typeof value.text === 'string') {
    const amount = Math.min(count.value, value.text.length); count.value -= amount
    return { ...value, text: value.text.slice(0, value.text.length - amount) }
  }
  return value.content ? { ...value, content: removeMarker(value.content, count)! } : value
}

/** The original import parser owns structure. Its headings retain document
 * order; authored paragraph/standalone markers identify the corresponding
 * native block, including list entries, images, code and tables. */
export function importedTransferTargets(blocks: DocumentBlock[], source: string, range: { from: number; to: number }) {
  const targets = new Map<string, string>(), headings: DocumentBlock[] = []
  const selected = markdownAnchors(source).filter(row => row.from >= range.from && row.to <= range.to), markers = new Set(selected.map(row => row.anchor))
  const convert = (rows: DocumentBlock[]): DocumentBlock[] => {
    const output: DocumentBlock[] = []
    for (const original of rows) {
      const block = structuredClone(original), plain = text(block), marker = /(?:^|\s)\^([\w-]+)\s*$/.exec(plain)
      if (marker && markers.has('^' + marker[1]) && block.type !== 'codeBlock') {
        const previous = output.at(-1)
        if (plain.trim() === '^' + marker[1] && previous && !block.children?.length) { targets.set('^' + marker[1], previous.id); continue }
        targets.set('^' + marker[1], block.id); block.content = removeMarker(block.content, { value: plain.length - marker.index })
        if (text(block) === '\u200b') block.content = []
      }
      if (block.type === 'heading') headings.push(block)
      if (block.children) block.children = convert(block.children)
      output.push(block)
    }
    return output
  }
  const converted = convert(blocks)
  const sourceHeadings = selected.filter(row => row.title !== undefined)
  if (sourceHeadings.length !== headings.length) throw new Error(unmapped)
  sourceHeadings.forEach((row, index) => targets.set(row.anchor, headings[index]!.id))
  const anchors = selected.map(row => { const target = targets.get(row.anchor); if (!target) throw new Error(unmapped); return { source: row.anchor, target } })
  return { blocks: converted, anchors }
}

async function resourceCopies(document: NoteRecord['document'], notes: DocumentSession, signal: AbortSignal, importFiles: boolean, destination: string) {
  const files = new Map<string, File>(), replacements = new Map<string, string>(), checks: (() => Promise<void>)[] = [], urls = new Set<string>()
  mapDocumentStrings(document, value => { if (asset(value)) urls.add(value); return value })
  let bytes = new TextEncoder().encode(JSON.stringify(document)).length
  for (const url of urls) {
    signal.throwIfAborted()
    const local = asset(url)!, lease = notes.acquireFileBlob(url)
    try {
      const blob = await lease.blob; signal.throwIfAborted()
      if ((bytes += blob.size) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      const hash = await digest(new Uint8Array(await blob.arrayBuffer()))
      if (documentAsset(url) && local.path.split('/').at(-2) !== hash) throw new Error('The local attachment has changed.')
      if (importFiles) files.set(url, new File([blob], local.name, { type: local.mediaType }))
      replacements.set(url, markdownResourceLink(destination, local.path, '', false).slice(3, -1))
      checks.push(async () => {
        signal.throwIfAborted(); const next = notes.acquireFileBlob(url)
        try { const value = await next.blob; if (await digest(new Uint8Array(await value.arrayBuffer())) !== hash) throw new Error('The local attachment has changed.') }
        finally { next.release() }
      })
    } finally { lease.release() }
  }
  return { files, replacements, validate: async () => { for (const check of checks) await check() } }
}

export async function nativeTransferConversion(record: NoteRecord, ids: string[], destination: string, notes: DocumentSession, signal: AbortSignal): Promise<TransferConversion> {
  const document = { ...structuredClone(record.document), blocks: selectedRoots(record.document.blocks, new Set(ids)) }
  const mappings = new Map(walk(document.blocks).map(block => [block.id, '^rove-' + crypto.randomUUID()]))
  const resources = await resourceCopies(document, notes, signal, false, destination)
  const converted = await renderDocumentFile(document, 'markdown', resources.replacements, false, mappings)
  signal.throwIfAborted()
  const warnings = conversionWarnings(document, 'markdown').filter(warning => !warning.startsWith('The package includes') && !warning.startsWith('Tags and properties') && !warning.startsWith('The converted file') && !warning.startsWith('Markdown stacks columns'))
  if (walk(document.blocks).some(block => columnTypes.includes(block.type))) warnings.push('Markdown shows columns as nested quotes in reading order so links to each group and column remain available.')
  const reviewRequired = warnings.some(warning => warning !== 'Internal note links require the original Rove workspace; linked notes are not included.')
  warnings.unshift('Converted content keeps local attachments and passage links. Layout and custom block behavior may change; the original files remain available in transfer history.')
  return { reviewRequired, value: { format: 'markdown', text: converted, anchors: [...mappings].map(([source, target]) => ({ source, target })), warnings },
    validate: async () => { signal.throwIfAborted(); await resources.validate() }, release: async () => {} }
}

export async function markdownTransferConversion(record: MarkdownFileRecord, range: { from: number; to: number }, notes: DocumentSession, signal: AbortSignal): Promise<TransferConversion> {
  let source = captureTransferredMarkdown(record.text, range)
  const references = markdownReferences(source), destinations = new Map<string, string>(), wikiEdits: { from: number; to: number; before: string; after: string }[] = []
  for (const reference of references) {
    signal.throwIfAborted()
    if (reference.embed || /^https?:/i.test(reference.href)) continue
    try {
      const resolved = documentLink(await notes.resolveLibraryLink({ from: record.path, href: reference.href, wiki: reference.wiki }))
      if (reference.wiki) {
        const label = reference.sourceText.slice(2, -2).split('|').at(-1)!.replace(/[\\[\]]/g, '\\$&')
        wikiEdits.push({ from: reference.from, to: reference.to, before: reference.sourceText, after: '[' + label + '](' + resolved + ')' })
      } else destinations.set(reference.href, resolved)
    } catch { /* Unresolved authored references stay visible in the converted text. */ }
  }
  source = applyLinkEdits(source, wikiEdits)
  source = rewriteMarkdownDestinations(source, href => destinations.get(href)).text
  const warnings = new Set<string>()
  const parsed = importedTransferTargets(importMarkdown(source, record.path, warnings), record.text, range)
  const now = new Date().toISOString()
  const mediaLinks = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
    const url = block.props?.url
    if (typeof url === 'string' && /^https?:\/\//i.test(url) && ['image', 'audio', 'video', 'file'].includes(block.type)) {
      warnings.add('Remote media is kept as links and is not downloaded during conversion.')
      return { id: block.id, type: 'paragraph', content: [{ type: 'link', href: url, content: [{ type: 'text', text: String(block.props?.alt || block.props?.name || block.props?.caption || url), styles: {} }] }], ...(block.children ? { children: mediaLinks(block.children) } : {}) }
    }
    return { ...block, ...(block.content === undefined ? {} : { content: mapInlineImages(block.content, props => {
      if (!/^https?:\/\//i.test(props.url)) return inlineImage(props)
      warnings.add('Remote media is kept as links and is not downloaded during conversion.')
      return { type: 'link', href: props.url, content: [{ type: 'text', text: props.alt || props.caption || props.url, styles: {} }] }
    }) }), ...(block.children ? { children: mediaLinks(block.children) } : {}) }
  })
  let document = validateDocument({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: '', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: mediaLinks(parsed.blocks) })
  const local = new Map<string, string>()
  for (const block of walk(document.blocks)) if (typeof block.props?.url === 'string') {
    const value = block.props.url, path = workspaceReference(record.path, value)
    if (path) local.set(value, resourceUrl(path))
  }
  // File hyperlinks are imported through the same managed attachment owner.
  const links = (value: Json | undefined): void => {
    if (Array.isArray(value)) { value.forEach(links); return }
    if (!value || typeof value !== 'object') return
    if (value.type === inlineImageType && value.props && typeof value.props === 'object' && !Array.isArray(value.props)) {
      if (typeof value.props.url === 'string') {
        const path = workspaceReference(record.path, value.props.url)
        if (path) local.set(value.props.url, resourceUrl(path))
      }
      if (typeof value.props.href === 'string') links({ type: 'link', href: value.props.href })
    }
    if (value.type === 'link' && typeof value.href === 'string' && !parseDocumentLink(value.href)) {
      const path = workspaceReference(record.path, value.href)
      if (path && !markdownFile(path) && !path.endsWith('.rove.json')) local.set(value.href, resourceUrl(path))
    }
    Object.values(value).forEach(links)
  }
  walk(document.blocks).forEach(block => links(block.content))
  document = mapDocumentStrings(document, value => local.get(value) ?? value)
  const resources = await resourceCopies(document, notes, signal, true, record.path)
  let release!: () => void, ready!: (value: NoteRecord['document']) => void, failed!: (error: unknown) => void
  const hold = new Promise<void>(resolve => { release = resolve }), prepared = new Promise<NoteRecord['document']>((resolve, reject) => { ready = resolve; failed = reject })
  const cancel = () => release(); signal.addEventListener('abort', cancel, { once: true })
  const unregister = notes.retainTransferPreparation(cancel)
  const work = notes.withImportedDocument(document, resources.files, async value => { signal.throwIfAborted(); ready(value); await hold }).catch(error => { failed(error) })
  try {
    const imported = await prepared; signal.throwIfAborted()
    return { reviewRequired: warnings.size > 0, value: { format: 'document', blocks: imported.blocks, anchors: parsed.anchors, warnings: ['Markdown formatting becomes editable blocks. Raw HTML and unavailable embeds remain readable source. Original files remain available in transfer history.', ...warnings] },
      validate: async () => { signal.throwIfAborted(); await resources.validate() }, release: async () => { unregister(); signal.removeEventListener('abort', cancel); release(); await work } }
  } catch (error) { unregister(); signal.removeEventListener('abort', cancel); release(); await work; throw error }
}
