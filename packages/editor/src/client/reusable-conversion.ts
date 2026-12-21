import { readMarkdownComments } from '../shared/markdown-comments.js'
import { stringify } from 'yaml'
import type { ReuseKind } from '../shared/document-reuse.js'
import type { DocumentBlock, NoteDocument, NoteRecord } from '../shared/document.js'
import { validateDocument } from '../shared/document.js'
import { documentLink, parseDocumentLink } from '../shared/document-links.js'
import { markdownFile, markdownSummary } from '../shared/markdown-library.js'
import { markdownMetadata } from '../shared/markdown-metadata.js'
import { markdownReuseKeys, type MarkdownReusable } from '../shared/markdown-reuse.js'
import { resolveMarkdownTransclusion } from '../shared/markdown-transclusion.js'
import { mapDocumentStrings, MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { documentAsset } from '../shared/media.js'
import { workspaceAsset, markdownResourceLink } from '../shared/markdown-resources.js'
import { parseMarkdownReference } from './markdown-parse.js'
import { conversionWarnings, digest, renderDocumentFile } from './document-transfer.js'
import type { DocumentSession } from './documents.js'
import type { EditorController } from './controller.js'

export type ReusableSource = { format: 'document'; record: NoteRecord } | { format: 'markdown'; record: MarkdownReusable }
export interface ReusableConversion {
  document: NoteDocument; text?: string; path: string; warnings: string[]; attachments: Map<string, File>;
  validate(): Promise<void>;
}
const stale = 'The reusable content changed. Select it again to refresh the preview.'
const assetInfo = (url: string) => {
  const managed = documentAsset(url)
  if (managed) return managed
  if (parseDocumentLink(url)?.blockId) return
  const local = workspaceAsset(url)
  // Canonical document links share the rove-file scheme with attachments. A
  // linked Markdown note must keep its target, not become an imported file card.
  return local && !markdownFile(local.path) && !local.path.endsWith('.rove.json') ? local : undefined
}

/** Conversion prepares an immutable review. All reads use the original owners;
 * no uploads, file creation, network fetches or destination edits occur here. */
export async function convertReusable(source: ReusableSource, destination: 'document' | 'markdown', kind: ReuseKind, notes: DocumentSession, editor: EditorController, path = source.record.path): Promise<ReusableConversion> {
  const checks: (() => Promise<void>)[] = [], warnings = new Set<string>([
    'Converted content is a separate copy. Links keep their original targets; embedded passages become snapshots.',
  ])
  const validateSource = async () => {
    const current = source.format === 'document' ? await notes.reusable(source.record.document.id, source.record.version) : await editor.reusableFile(source.record.path, source.record.version)
    if (('document' in current ? current.document.reuse : current.kind) !== kind) throw new Error(stale)
  }
  await validateSource()
  let document: NoteDocument
  if (source.format === 'markdown') {
    if (readMarkdownComments(source.record.text).region) warnings.add('Markdown discussions stay in the source file; converted blocks do not include them.')
    const record = source.record, summary = markdownSummary(record.path, record.text), href = documentLink({ documentId: summary.id })
    const result = await resolveMarkdownTransclusion({ from: '.rove/reuse/' + crypto.randomUUID() + '.md', href }, {
      resolve: input => input.href === href ? Promise.resolve({ documentId: summary.id, summary }) : notes.resolveLibraryLink(input),
      markdown: async file => {
        if (file === record.path) return record
        const value = await editor.readReferenceFile(file)
        checks.push(async () => { const next = await editor.readReferenceFile(file); if (next.version !== value.version || next.text !== value.text) throw new Error(stale) })
        return value
      },
      native: async id => {
        const value = await notes.resolveLink(id), captured = JSON.stringify(value)
        checks.push(async () => { if (JSON.stringify(await notes.resolveLink(id)) !== captured) throw new Error(stale) })
        return value
      },
      parse: source => parseMarkdownReference(source),
    }, { copyResources: true })
    if (result.issues.some(issue => issue.kind === 'limit')) throw new Error('This conversion exceeds the embedded-content limits. Reduce the content before reusing it.')
    if (result.issues.length) warnings.add('Some embedded passages are unavailable. Their references are retained.')
    warnings.add('Markdown formatting is converted to editable blocks. Raw HTML is kept as code; remote media is kept as links.')
    const metadata = markdownMetadata(record.text), now = new Date().toISOString()
    if (kind === 'template' && (metadata.warning || metadata.fields.some(field => field.value === undefined))) warnings.add('Some YAML properties cannot be converted. They remain in the source template.')
    const properties = Object.fromEntries(Object.entries(metadata.properties).filter(([key]) => !['tags', ...Object.values(markdownReuseKeys)].includes(key)))
    // Copies have independent structural identities. Canonical links continue to
    // address their original sources, including repeated embedded passages.
    const fresh = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
      const children = block.children ? { children: fresh(block.children) } : {}
      if (typeof block.props?.url === 'string' && /^https?:\/\//i.test(block.props.url)) {
        warnings.add('Markdown formatting is converted to editable blocks. Raw HTML is kept as code; remote media is kept as links.')
        return { id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'link', href: block.props.url, content: [{ type: 'text', text: String(block.props.name || block.props.url), styles: {} }] }], ...children }
      }
      return { ...block, id: crypto.randomUUID(), ...children }
    })
    document = validateDocument({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: record.title, createdAt: now, updatedAt: now, blocks: fresh(result.blocks), tags: kind === 'template' ? metadata.tags : [], properties: kind === 'template' ? properties : {} })
  } else {
    document = structuredClone(source.record.document)
    for (const warning of conversionWarnings(document, 'markdown')) {
      if (warning.startsWith('The package includes') || warning.startsWith('Tags and properties') || warning.startsWith('Remote media remains')) continue
      warnings.add(warning)
    }
    warnings.add('Local media stays linked to workspace files. Remote media is not downloaded.')
  }
  const urls = new Set<string>()
  mapDocumentStrings(document, value => { if (assetInfo(value)) urls.add(value); return value })
  const attachments = new Map<string, File>(), replacements = new Map<string, string>()
  let total = new TextEncoder().encode(JSON.stringify(document)).length
  for (const url of urls) {
    const asset = assetInfo(url)!, lease = notes.acquireFileBlob(url)
    try {
      const blob = await lease.blob
      if ((total += blob.size) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      const hash = await digest(new Uint8Array(await blob.arrayBuffer()))
      if (documentAsset(url) && hash !== asset.path.split('/').at(-2)) throw new Error('The local attachment has changed.')
      if (destination === 'document') attachments.set(url, new File([blob], asset.name, { type: asset.mediaType }))
      replacements.set(url, markdownResourceLink(path, asset.path, '', false).slice(3, -1))
      checks.push(async () => {
        const current = notes.acquireFileBlob(url)
        try { const value = await current.blob; if (value.size !== blob.size || await digest(new Uint8Array(await value.arrayBuffer())) !== hash) throw new Error('The local attachment has changed.') }
        finally { current.release() }
      })
    } finally { lease.release() }
  }
  let text: string | undefined
  if (destination === 'markdown') {
    text = await renderDocumentFile(document, 'markdown', replacements, kind === 'template')
    if (kind === 'template') {
      const properties = { ...document.properties }
      if (Object.keys(properties).some(key => Object.values(markdownReuseKeys).includes(key as typeof markdownReuseKeys.kind))) warnings.add('Reuse markers are removed from the new document; the source stays unchanged.')
      delete properties[markdownReuseKeys.kind]; delete properties[markdownReuseKeys.title]
      if (document.tags.length) {
        if ('tags' in properties && JSON.stringify(properties.tags) !== JSON.stringify(document.tags)) warnings.add('Document tags replace a property named tags in Markdown. The original property remains in the source.')
        properties.tags = document.tags
      }
      if (Object.keys(properties).length) text = '---\n' + stringify(properties, { lineWidth: 0 }) + '---\n\n' + text
    }
    if (new TextEncoder().encode(text).length > 1024 * 1024) throw new Error('Expected UTF-8 text up to 1 MiB.')
  }
  const validate = async () => { await validateSource(); for (const check of checks) await check(); await validateSource() }
  await validateSource()
  return { document, text, path, warnings: [...warnings], attachments, validate }
}
