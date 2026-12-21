import { readMarkdownComments } from '../shared/markdown-comments.js'
import { BlockNoteEditor, defaultBlockSpecs } from '@blocknote/core'
import DOMPurify from 'dompurify'
import { splitParagraphImages } from './document-html.js'
import { documentSchema } from './document-blocks.js'
import { toEditorBlocks } from './document-block-conversion.js'
import { documentFallbackText, validateDocument, MAX_DOCUMENT_BYTES, type DocumentBlock, type NoteDocument } from '../shared/document.js'
import { documentAsset, attachmentMediaType } from '../shared/media.js'
import { parseDocumentLink } from '../shared/document-links.js'
import { decodeDocumentPackage, documentAssetUrls, encodeDocumentPackage, mapDocumentStrings, MAX_TRANSFER_BYTES, readDocumentArchive, type ExportFormat, type PortableAsset } from '../shared/document-portability.js'
import type { DocumentSession } from './documents.js'
import { prepareTechnicalExport, technicalMarkdown, technicalTypes } from '../shared/document-technical.js'
import { technicalMarkup } from './technical-render.js'
import mathCss from 'rove:math-styles'
import { columnTypes, stackColumns } from '../shared/document-columns.js'
import { webBlockType, webLinkParagraph } from '../shared/document-web.js'
import { referenceBlockType, referenceSnapshotBlocks } from '../shared/document-embed.js'
import { markdownPackageSource } from '../shared/markdown-export.js'
import { parseMarkdownReference } from './markdown-parse.js'
import { markdownReferences, markdownTree, type MarkdownNode } from '../shared/markdown-links.js'
import { markdownResourceLink, markdownMediaResources, type MarkdownMediaResource } from '../shared/markdown-resources.js'
import { markdownFile } from '../shared/markdown-library.js'
import { markdownMetadata } from '../shared/markdown-metadata.js'
import { transferMarkdown, restoreTransferBlock } from './transfer-markdown.js'
import { exportMarkdownTableLayout, importHTMLTableLayout, tableHTMLAlignment } from './markdown-table-layout.js'
import { anchoredHtml, restoreHtmlBlock } from './transfer-html.js'
import { stageImportAnchors } from './document-import-anchors.js'
import { tableMarkdownLoss } from '../shared/document-tables.js'
import { inlineImage, inlineImageType, mapInlineImages } from '../shared/document-inline-images.js'
import { prepareTableImages } from './document-inline-images.js'

export interface ImportPreview { document: NoteDocument; attachments: Map<string, File>; warnings: string[]; missing: string[]; exact: boolean; diagnostics?: string[] }
const known = new Set([...Object.keys(defaultBlockSpecs), 'callout', webBlockType, ...technicalTypes, ...columnTypes])
const text = (value: string) => [{ type: 'text', text: value, styles: {} }]
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const serializable = (blocks: DocumentBlock[], emptyToken: string): DocumentBlock[] => blocks.map(block => ({ ...(known.has(block.type) ? { ...block, ...(Array.isArray(block.content) && !block.content.length ? { content: text(emptyToken) } : {}) } : {
  id: block.id, type: 'paragraph', props: {}, content: text('[' + block.type + '] ' + documentFallbackText(block)),
}), ...(block.children ? { children: serializable(block.children, emptyToken) } : {}) }))

export function conversionWarnings(note: NoteDocument, format: ExportFormat): string[] {
  const warnings = new Set<string>()
  warnings.add('The package includes the original Rove document. Reimport the ZIP to preserve all blocks and properties.')
  warnings.add('The converted file does not preserve editing history, block identities or every layout detail.')
  if (note.tags.length || Object.keys(note.properties).length) warnings.add('Tags and properties are retained in the original document, not in the converted file.')
  if (Object.keys(note.comments ?? {}).length) warnings.add('Comments remain in the original Rove document. They are not included in this reading copy.')
  const visit = (blocks: DocumentBlock[]) => { for (const block of blocks) {
    if (format === 'markdown' && tableMarkdownLoss(block)) warnings.add('Markdown simplifies merged cells and per-cell alignment. The original document retains them.')
    if (block.type === webBlockType) warnings.add('Web cards export saved details and links. Embedded players are not included.')
    if (format === 'markdown' && columnTypes.includes(block.type)) warnings.add('Markdown stacks columns in reading order. The original document retains the layout.')
    if (block.type === referenceBlockType) warnings.add('Embedded references export their saved copies. Live sources and later updates are not included.')
    else if (!known.has(block.type)) warnings.add('Custom blocks become readable text. Their complete data remains in the original document.')
    const colored = ['backgroundColor', 'textColor'].some(key => block.props?.[key] && block.props[key] !== 'default')
      || /"(?:backgroundColor|textColor)":"(?!default")[^"]+"/.test(JSON.stringify(block.content) ?? '')
    if (format === 'markdown' && (['callout', 'toggleListItem', 'audio', 'video', 'file'].includes(block.type)
      || colored)) warnings.add('Markdown simplifies callouts, toggles, media presentation and text colors.')
    if (block.children?.length) { warnings.add('Converted files may flatten nesting outside lists.'); visit(block.children) }
  } }
  visit(note.blocks)
  mapDocumentStrings(note, value => {
    if (parseDocumentLink(value)) warnings.add('Internal note links require the original Rove workspace; linked notes are not included.')
    return value
  })
  for (const url of mediaUrls(note.blocks)) if (/^https?:/i.test(url)) warnings.add('Remote media remains linked and requires network access; it is not downloaded into the package.')
  return [...warnings]
}
function* walkBlocks(blocks: DocumentBlock[]): Generator<DocumentBlock> { for (const block of blocks) { yield block; if (block.children) yield* walkBlocks(block.children) } }
function mediaUrls(blocks: DocumentBlock[]): string[] {
  const urls = new Set<string>()
  for (const block of walkBlocks(blocks)) {
    if (['image', 'audio', 'video', 'file'].includes(block.type) && typeof block.props?.url === 'string' && block.props.url) urls.add(block.props.url)
    if (block.content !== undefined) mapInlineImages(block.content, props => { if (props.url) urls.add(props.url); return inlineImage(props) })
  }
  return [...urls]
}

export async function exportDocumentPackage(notes: DocumentSession, note: NoteDocument, format: ExportFormat): Promise<Uint8Array> {
  const replacements = new Map<string, string>(), assets: PortableAsset[] = [], files: Record<string, Uint8Array> = Object.create(null)
  let total = new TextEncoder().encode(JSON.stringify(note)).length
  for (const url of documentAssetUrls(note)) {
    const asset = documentAsset(url)!
    let name = asset.name.replace(/[<>:"|?*]/g, '_').replace(/[ .]+$/, '') || 'attachment'
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = '_' + name
    const path = 'assets/' + asset.path.split('/').at(-2) + '/' + name, lease = notes.acquireFileBlob(url)
    try {
      const blob = await lease.blob
      if ((total += blob.size) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (await digest(bytes) !== asset.path.split('/').at(-2)) throw new Error('The local attachment has changed.')
      files[path] = bytes; assets.push({ url, path, mediaType: asset.mediaType, bytes: bytes.length }); replacements.set(url, path.split('/').map(encodeURIComponent).join('/'))
    } finally { lease.release() }
  }
  files['conversion.txt'] = new TextEncoder().encode(conversionWarnings(note, format).join('\n'))
  return encodeDocumentPackage(note, format, await renderDocumentFile(note, format, replacements), assets, files)
}

export async function renderDocumentFile(note: NoteDocument, format: ExportFormat, replacements: Map<string, string>, includeTitle = true, anchors?: ReadonlyMap<string, string>): Promise<string> {
  note = { ...note, blocks: referenceSnapshotBlocks(note.blocks) }
  // Upstream serializers create image DOM nodes in the current document. Give
  // them inert local placeholders so conversion cannot fetch relative/remote URLs.
  const tokenPrefix = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#rove-' + crypto.randomUUID()
  const tokens = new Map<string, string>(), destinations = new Map<string, string>()
  for (const value of [...replacements.keys(), ...mediaUrls(note.blocks)]) {
    if (tokens.has(value)) continue
    const destination = replacements.get(value) ?? value
    if (!replacements.has(value) && !/^https?:\/\//i.test(value) && !/^data:(image|audio|video)\//i.test(value)) throw new Error('Unsupported document resource URL.')
    const token = tokenPrefix + '-' + tokens.size
    tokens.set(value, token); destinations.set(token, destination)
  }
  const restore = (output: string) => { for (const [token, destination] of destinations) output = output.split(token).join(format === 'html' ? escape(destination) : destination.replaceAll('(', '%28').replaceAll(')', '%29')); return output }
  const converted = structuredClone(note), schema = documentSchema()
  const stageResources = (blocks: DocumentBlock[]) => { for (const block of blocks) {
    if (['image', 'audio', 'video', 'file'].includes(block.type) && typeof block.props?.url === 'string' && tokens.has(block.props.url)) block.props.url = tokens.get(block.props.url)!
    const inline = (value: unknown): void => {
      if (!value || typeof value !== 'object') return
      if (Array.isArray(value)) { value.forEach(inline); return }
      const object = value as Record<string, unknown>
      if (object.type === 'link' && typeof object.href === 'string' && tokens.has(object.href)) object.href = tokens.get(object.href)!
      Object.values(object).forEach(inline)
    }
    inline(block.content)
    if (block.content !== undefined) block.content = mapInlineImages(block.content, props => inlineImage({ ...props, url: tokens.get(props.url) ?? props.url, href: replacements.get(props.href) ?? props.href }))
    if (block.children) stageResources(block.children)
  } }
  stageResources(converted.blocks)
  // Image serializers need inert placeholders, but hyperlink destinations can
  // remain relative paths. A data-image placeholder in href would be removed
  // by the existing sanitizer and silently drop a local attachment link.
  const restoreLinks = (value: unknown): void => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) { value.forEach(restoreLinks); return }
    const object = value as Record<string, unknown>
    if (object.type === 'link' && typeof object.href === 'string' && destinations.has(object.href)) object.href = destinations.get(object.href)
    Object.values(object).forEach(restoreLinks)
  }
  restoreLinks(converted.blocks)
  // The maintained serializer strips application schemes. Preserve only our
  // validated document links through inert HTTPS anchors, then restore their
  // exact targets after serialization and sanitization. No resource is fetched.
  const documentLinks = new Map<string, string>()
  const protectLinks = (value: unknown): void => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) { value.forEach(protectLinks); return }
    const object = value as Record<string, unknown>
    if (object.type === inlineImageType) {
      const props = object.props as Record<string, unknown>
      if (typeof props.href === 'string' && parseDocumentLink(props.href)) {
        const token = 'https://rove-link.invalid/' + crypto.randomUUID()
        documentLinks.set(token, props.href); props.href = token
      }
    }
    if (object.type === 'link' && typeof object.href === 'string' && parseDocumentLink(object.href)) {
      const token = 'https://rove-link.invalid/' + crypto.randomUUID()
      documentLinks.set(token, object.href); object.href = token
    }
    Object.values(object).forEach(protectLinks)
  }
  protectLinks(converted.blocks)
  const safeHtml = (html: string) => {
    const container = document.createElement('div')
    container.innerHTML = DOMPurify.sanitize(html.replace(/\bhref="([^"]+)"/g, (attribute, value: string) => destinations.has(value) ? 'href="' + escape(destinations.get(value)!) + '"' : attribute))
    tableHTMLAlignment(container); return container.innerHTML
  }
  // Detached audio/video nodes can load their src during upstream serialization.
  // Serialize those blocks as inert text, then add escaped static markup.
  const media = new Map<string, DocumentBlock>()
  const stageMedia = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
    const children = block.children ? { children: stageMedia(block.children) } : {}
    if (!(['audio', 'video'].includes(block.type) || format === 'markdown' && anchors && ['image', 'file'].includes(block.type)) || !block.props?.url) return { ...block, ...children }
    const token = 'ROVEEXPORTMEDIA' + crypto.randomUUID().replaceAll('-', '')
    media.set(token, block)
    return { id: block.id, type: 'paragraph', content: text(token), ...children }
  })
  const editor = BlockNoteEditor.create({ schema })
  try {
    const links = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => ({ ...(block.type === webBlockType ? webLinkParagraph(block) : block), ...(block.children ? { children: links(block.children) } : {}) }))
    const staged = stageMedia(converted.blocks)
    const technical = prepareTechnicalExport(format === 'markdown' ? links(anchors ? staged : stackColumns(staged)) : staged)
    // Upstream emits an object-replacement glyph for an empty text block.
    // Protect actual empty blocks with an inert token, preserving literal user glyphs.
    const emptyToken = 'ROVEEMPTY' + crypto.randomUUID().replaceAll('-', '')
    const blocks = serializable(technical.blocks, emptyToken) as typeof schema.PartialBlock[]
    const standalone = new Set([...walkBlocks(converted.blocks)].filter(block => ['math', 'mermaid', 'image', 'file', 'audio', 'video'].includes(block.type)).map(block => block.id))
    const markdown = () => {
      if (anchors) return transferMarkdown(editor, blocks, anchors, standalone)
      const output = editor.blocksToMarkdownLossy(blocks), container = document.createElement('div')
      container.innerHTML = editor.blocksToHTMLLossy(blocks)
      return exportMarkdownTableLayout(output, container)
    }
    let output = format === 'markdown' ? (includeTitle ? '# ' + note.title.replace(/[\r\n]/g, ' ') + '\n\n' : '') + markdown()
      : '<!doctype html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        + '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; font-src data:; img-src &#39;self&#39; data: https: http:; media-src &#39;self&#39; data: https: http:; base-uri &#39;none&#39;; form-action &#39;none&#39;">'
        + '<title>' + escape(note.title) + '</title><style>body{font:17px/1.65 system-ui,sans-serif;max-width:800px;margin:48px auto;padding:0 24px;color:#202522;background:#fff;overflow-wrap:anywhere}img,video{max-width:100%;height:auto}audio{max-width:100%}audio,video{display:block;margin-block:16px}video:not([width]){width:100%;max-width:720px}body>img{display:block;margin-block:16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccd1cc;padding:8px}pre{white-space:pre-wrap;background:#f3f5f3;padding:16px}blockquote,aside{margin:16px 0;border-left:3px solid #7e9569;padding-left:16px}a{color:#3c6540}[data-rove-columns]{align-items:flex-start;margin-block:20px}[data-rove-column]{overflow-wrap:anywhere}[data-rove-column]>:first-child{margin-top:0}@media(max-width:600px){[data-rove-columns]{display:block!important}[data-rove-column]{margin-block:20px}}@media print{body{margin:0;max-width:none}img,figure,pre,tr{break-inside:avoid}}</style></head><body>'
        + (includeTitle ? '<h1 data-rove-title>' + escape(note.title) + '</h1>' : '') + safeHtml(anchors ? anchoredHtml(editor, blocks, anchors) : editor.blocksToHTMLLossy(blocks)) + '</body></html>'
    for (const [token, block] of media) {
      const props = block.props!, url = String(props.url), label = String(props.name || props.caption || block.type), caption = String(props.caption || '')
      let rendered: string
      if (format === 'markdown') rendered = block.type === 'image'
        ? '![' + String(props.alt ?? props.name ?? '').replace(/[\\[\]\r\n]/g, ' ') + '](' + url + (caption ? ' "' + caption.replace(/[\\"]/g, '\\$&').replace(/[\r\n]/g, ' ') + '"' : '') + ')'
        : '[' + label.replace(/[\\[\]\r\n]/g, ' ') + '](' + url + ')' + (caption && caption !== label ? (anchors ? '\n' : '\n\n') + caption : '')
      else {
        const width = typeof props.previewWidth === 'number' && Number.isFinite(props.previewWidth) ? Math.min(8000, Math.max(32, props.previewWidth)) : undefined
        const player = props.showPreview === false ? '<a href="' + escape(url) + '">' + escape(label) + '</a>'
          : '<' + block.type + ' controls preload="metadata" aria-label="' + escape(label) + '" src="' + escape(url) + '"' + (block.type === 'video' ? ' playsinline' + (width ? ' width="' + width + '"' : '') : '') + '></' + block.type + '>'
        rendered = '<figure>' + player + (caption ? '<figcaption>' + escape(caption) + '</figcaption>' : '') + '</figure>'
      }
      if (format === 'html') output = restoreHtmlBlock(output, token, rendered)
      if (format === 'markdown' && anchors) output = restoreTransferBlock(output, token, rendered)
      output = output.split(token).join(rendered)
    }
    for (const [token, value] of technical.entries) {
      let rendered: string
      if (format === 'markdown') rendered = technicalMarkdown(value)
      else {
        let preview: string
        try { preview = await technicalMarkup(value) }
        catch { preview = '<code>' + escape(value.source) + '</code>' }
        const attribute = ' data-source-encoding="uri" data-rove-source="' + escape(encodeURIComponent(value.source)) + '"'
        rendered = value.inline ? '<span data-rove-inline-math' + attribute + '>' + preview + '</span>'
          : '<figure data-rove-technical="' + value.kind + '"' + attribute + '>' + preview + '</figure>'
      }
      if (format === 'html' && !value.inline) output = restoreHtmlBlock(output, token, rendered)
      if (format === 'markdown' && anchors && !value.inline) output = restoreTransferBlock(output, token, rendered)
      output = output.split(token).join(rendered)
    }
    if (format === 'html' && technical.entries.size) output = output.replace('</style>', 'figure{margin:16px 0;overflow-x:auto}figure svg{max-width:100%;height:auto}' + mathCss + '</style>')
    // A zero-width character distinguishes an independent empty paragraph from
    // a standalone marker attached to the preceding block in Markdown.
    output = restore(output.split(emptyToken).join(anchors ? '\u200b' : ''))
    for (const [token, href] of documentLinks) output = output.split(token).join(format === 'html' ? escape(href) : href)
    return output
  } finally { editor._tiptapEditor.destroy() }
}

function makeNote(title: string, blocks: DocumentBlock[]): NoteDocument {
  const now = new Date().toISOString()
  return validateDocument({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: title.slice(0, 500), createdAt: now, updatedAt: now, tags: [], properties: {}, blocks })
}
function fileReference(url: string, origin: string): string | undefined {
  if (!url || url.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(url) || url.startsWith('//')) return
  try {
    const resolved = new URL(url, 'https://import.invalid/' + origin)
    if (resolved.origin !== 'https://import.invalid') return
    return decodeURIComponent(resolved.pathname.slice(1))
  } catch { return }
}
/** Use the same maintained parser as the reading surface. Unavailable document
 * embeds remain readable source, never missing image files or fetched resources.
 */
export function importMarkdown(source: string, origin: string, warnings: Set<string>): DocumentBlock[] {
  const discussion = readMarkdownComments(source)
  if (discussion.region) {
    warnings.add('Markdown discussions stay in the source file; converted blocks do not include them.')
    source = source.slice(0, discussion.region.from) + source.slice(discussion.region.to)
  }
  const hasHtml = (node: MarkdownNode): boolean => node.type === 'html' || !!node.children?.some(hasHtml)
  if (hasHtml(markdownTree(source))) warnings.add('Raw HTML becomes readable code. Embedded frames and interactive controls are not carried over.')
  const references = new Map<string, string>(), media = new Map<string, MarkdownMediaResource>()
  const edits = markdownReferences(source).filter(reference => reference.embed).map(reference => {
    const token = 'ROVEIMPORTREFERENCE' + crypto.randomUUID().replaceAll('-', '')
    references.set(token, reference.sourceText)
    return { from: reference.from, to: reference.to, text: '\n\n' + token + '\n\n' }
  })
  if (references.size) warnings.add('Some embedded passages are unavailable. Their references are retained.')
  for (const resource of markdownMediaResources(origin, source)) if (resource.image) {
    const token = 'rove-import:' + crypto.randomUUID(); media.set(token, resource)
    edits.push({ from: resource.from, to: resource.to, text: '![](' + token + ')' })
  }
  for (const edit of edits.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
  const converted = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => {
    let type = block.type, props = block.props
    if (type === 'image' && typeof props?.url === 'string') {
      const resource = media.get(props.url), path = resource?.path ?? fileReference(props.url, origin)
      if (resource?.remote) props = { ...props, url: resource.href, alt: resource.alt, caption: resource.title ?? '', ...(resource.width ? { previewWidth: resource.width } : {}) }
      if (path) {
        const mime = attachmentMediaType(path, '')
        type = mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : 'file'
        props = { ...props, name: path.split('/').at(-1)!, showPreview: true,
          ...(resource ? { url: markdownResourceLink(origin, path, '', true).slice(4, -1), alt: resource.alt, caption: resource.title ?? '', ...(resource.width ? { previewWidth: resource.width } : {}) } : {}) }
      }
    }
    const content = block.content === undefined ? {} : { content: mapInlineImages(block.content, props => {
      const resource = media.get(props.url), path = resource?.path ?? fileReference(props.url, origin)
      return inlineImage({ ...props, ...(resource && (path || resource.remote) ? { url: resource.remote ? resource.href : markdownResourceLink(origin, path!, '', true).slice(4, -1), alt: resource.alt, caption: resource.title ?? '', width: resource.width ?? 0, height: resource.height ?? 0 } : {}) })
    }) }
    return { ...block, type, ...(props ? { props } : {}), ...content, ...(block.children ? { children: converted(block.children) } : {}) }
  })
  const note = makeNote('Import', converted(parseMarkdownReference(source, { preserveMarkers: true })))
  return mapDocumentStrings(note, value => references.get(value) ?? value).blocks
}
function inlineLinks(value: unknown, visit: (url: string) => void): void {
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) { value.forEach(item => inlineLinks(item, visit)); return }
  const object = value as Record<string, unknown>
  if (object.type === 'link' && typeof object.href === 'string') visit(object.href)
  if (object.type === inlineImageType) {
    const props = object.props as Record<string, unknown>
    if (typeof props.href === 'string' && props.href) visit(props.href)
  }
  Object.values(object).forEach(item => inlineLinks(item, visit))
}
export async function digest(bytes: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function validateImportBlocks(note: NoteDocument) {
  const urls = new Set(mediaUrls(note.blocks))
  const staged = mapDocumentStrings(note, value => urls.has(value) ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' : value)
  const schema = documentSchema()
  try {
    const editor = BlockNoteEditor.create({ schema, initialContent: staged.blocks.length ? toEditorBlocks(staged.blocks) as typeof schema.PartialBlock[] : undefined })
    editor._tiptapEditor.destroy()
  } catch { throw new Error('This document contains invalid block data. Its source file has not been changed.') }
}

export async function previewDocumentImport(selected: File[], options: { clipboard?: boolean } = {}): Promise<ImportPreview> {
  if (!selected.length) throw new Error('Choose a Word (.docx), Markdown, HTML, Rove document or ZIP file.')
  if (selected.some(file => /\.(doc|docm|dotm|dotx)$/i.test(file.name))) throw new Error('This is not a supported Word document. Open it in Word or LibreOffice and save an unencrypted .docx copy.')
  if (selected.reduce((sum, file) => sum + file.size, 0) > MAX_TRANSFER_BYTES + 1024 * 1024) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  const files = new Map<string, File>(), warnings = new Set<string>(), attachments = new Map<string, File>(), missing: string[] = []
  for (const file of selected) files.set(file.webkitRelativePath || file.name, file)
  const archives = selected.filter(file => /\.zip$/i.test(file.name))
  let note: NoteDocument | undefined, exact = false, origin = '', markdownOrigin: string | undefined, diagnostics: string[] | undefined
  if (archives.length) {
    if (archives.length !== 1 || selected.length !== 1) throw new Error('Choose one ZIP file, or a document with its attachments.')
    const entries = readDocumentArchive(new Uint8Array(await archives[0]!.arrayBuffer())), bundle = decodeDocumentPackage(entries)
    markdownOrigin = markdownPackageSource(entries)
    files.clear()
    if (bundle) {
      note = bundle.document; exact = true
      for (const asset of bundle.assets) {
        const bytes = bundle.files[asset.path]!, original = documentAsset(asset.url)!
        if (await digest(bytes) !== original.path.split('/').at(-2)) throw new Error('A packaged attachment does not match its original content.')
        attachments.set(asset.url, new File([new Uint8Array(bytes)], original.name, { type: asset.mediaType }))
      }
      warnings.add('Import creates a new document. Content and properties are preserved; history and workspace navigation are not imported.')
    } else for (const [path, bytes] of Object.entries(entries)) files.set(path, new File([new Uint8Array(bytes)], path.split('/').at(-1)!, { type: attachmentMediaType(path, '') }))
  }
  if (!note) {
    const candidates = [...files.entries()].filter(([path]) => markdownOrigin ? path === markdownOrigin : /\.(docx|md|markdown|html?|rove\.json)$/i.test(path))
    if (candidates.length !== 1) throw new Error('Choose exactly one document with its attachments. Multi-document import is not yet supported.')
    const [path, file] = candidates[0]!
    const word = /\.docx$/i.test(path)
    if (!word && file.size > MAX_DOCUMENT_BYTES) throw new Error('The document exceeds 16 MiB.')
    const converted = word ? await (await import('./document-word.js')).convertWordDocument(file) : undefined
    if (converted) {
      for (const warning of converted.warnings) warnings.add(warning)
      diagnostics = converted.diagnostics
      // Converter names are relative to the selected document, never disk paths.
      const directory = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
      for (const [name, image] of converted.attachments) files.set(directory + name, image)
    }
    const source = converted?.html ?? await file.text(); origin = path
    if (/\.rove\.json$/i.test(path)) { note = validateDocument(JSON.parse(source)); exact = true }
    else {
      const schema = documentSchema(), editor = BlockNoteEditor.create({ schema })
      let title = file.name.replace(/\.(docx|md|markdown|html?)$/i, ''), restoreAnchors: ReturnType<typeof stageImportAnchors> | undefined
      try {
        let blocks: DocumentBlock[]
        if (word || /\.html?$/i.test(path)) {
          const safe = DOMPurify.sanitize(source, { WHOLE_DOCUMENT: true, FORBID_TAGS: ['iframe', 'object', 'embed', 'form', 'button', ...(options.clipboard ? [] : ['input'])], ADD_ATTR: ['controls'] })
          const parsed = new DOMParser().parseFromString(safe, 'text/html')
          for (const input of parsed.querySelectorAll('input')) {
            if (input.type !== 'checkbox') input.remove()
            else input.disabled = true
          }
          title = parsed.title.trim() || title
          parsed.querySelector('[data-rove-title]')?.remove()
          if (word) restoreAnchors = stageImportAnchors(parsed.body)
          importHTMLTableLayout(parsed.body)
          prepareTableImages(parsed.body)
          splitParagraphImages(parsed.body)
          blocks = editor.tryParseHTMLToBlocks(parsed.body.innerHTML) as unknown as DocumentBlock[]
          if (!word) warnings.add('HTML scripts, embedded frames and interactive page controls are excluded. Unsupported layout may be simplified.')
        } else {
          blocks = importMarkdown(source, origin, warnings)
        }
        note = makeNote(title, JSON.parse(JSON.stringify(blocks)))
        restoreAnchors?.(note, warnings)
        if (markdownFile(path)) {
          const metadata = markdownMetadata(source)
          if (metadata.warning) warnings.add(metadata.warning)
          else { note.tags = metadata.tags; note.properties = metadata.properties }
        }
      } finally { editor._tiptapEditor.destroy() }
      warnings.add('Review the imported content. Conversion may simplify formatting, nesting and unsupported blocks.')
    }
    const resources = new Set(documentAssetUrls(note))
    for (const url of mediaUrls(note.blocks)) resources.add(url)
    inlineLinks(note.blocks, url => {
      const path = fileReference(url, origin)
      if (path && !markdownFile(path) && !path.endsWith('.rove.json')) resources.add(url)
    })
    for (const url of resources) {
      const local = documentAsset(url), path = local?.path ?? fileReference(url, origin)
      if (path) {
        const matches = [...files.entries()].filter(([key]) => key.split('/').at(-1) === path.split('/').at(-1))
        const file = files.get(path) ?? (matches.length === 1 ? matches[0]![1] : undefined)
        if (file) attachments.set(url, file); else missing.push(path)
      } else if (url.startsWith('data:')) {
        const match = /^data:([^,]*),(.*)$/s.exec(url)
        if (!match) throw new Error('Invalid embedded attachment.')
        const type = match[1]!.split(';')[0] || 'application/octet-stream'
        const bytes = /;base64$/i.test(match[1]!) ? Uint8Array.from(atob(match[2]!), char => char.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(match[2]!))
        const blob = new Blob([bytes], { type })
        attachments.set(url, new File([blob], 'embedded-' + attachments.size + '.' + (blob.type.split('/')[1]?.split('+')[0] || 'bin'), { type: blob.type }))
      } else if (/^https?:\/\//i.test(url)) warnings.add('Remote media remains linked and requires network access; it is not downloaded into the package.')
      else missing.push(url)
    }
  }
  if ([...attachments.values()].reduce((sum, file) => sum + file.size, 0) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  validateImportBlocks(note)
  return { document: note, attachments, warnings: [...warnings], missing, exact, ...(diagnostics?.length ? { diagnostics } : {}) }
}

export function downloadPackage(bytes: Uint8Array, title: string, format: ExportFormat | 'bundle' | 'site') {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' })), anchor = document.createElement('a')
  anchor.href = url; anchor.download = (title.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 100) || 'document') + '-' + format + '.zip'
  document.body.append(anchor); anchor.click(); anchor.remove()
  // Chromium starts the download asynchronously after the click.
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
