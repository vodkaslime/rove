import { EditorState, Text } from '@codemirror/state'
import type { NoteDocument, DocumentBlock } from '../shared/document.js'
import { bundleDigest, type DocumentBundle } from '../shared/document-bundle.js'
import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { inlineImage, mapInlineImages } from '../shared/document-inline-images.js'
import { markdownMediaResources } from '../shared/markdown-resources.js'
import { resourceUrl } from '../shared/markdown-resources.js'
import type { ImportPreview } from './document-transfer.js'
import type { DocumentSession } from './documents.js'
import { markdownImageEdit, markdownImageTarget } from './markdown-image-edit.js'
import { fileText, normalizedSource, sourceText } from './source-text.js'

export type ImageImport = { kind: 'document'; preview: ImportPreview } | { kind: 'bundle'; bundle: DocumentBundle }
const limit = 'Document transfers are limited to 64 MiB including attachments.'
const remote = (url: string) => /^https?:\/\//i.test(url)
const networkWarning = 'Remote media remains linked and requires network access; it is not downloaded into the package.'

/** Change actual body images only. Hyperlinks, prose, module payloads and
 * historical discussion targets must not become attachment destinations. */
function mapImages(note: NoteDocument, change: (url: string) => string): NoteDocument {
  const visit = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.map(block => ({ ...block,
    ...(block.type === 'image' && typeof block.props?.url === 'string' ? { props: { ...block.props, url: change(block.props.url) } } : {}),
    ...(block.type === 'table' && block.content !== undefined ? { content: mapInlineImages(block.content, props => inlineImage({ ...props, url: change(props.url) })) } : {}),
    ...(block.children ? { children: visit(block.children) } : {}),
  }))
  return { ...note, blocks: visit(note.blocks) }
}
function nativeImages(note: NoteDocument) {
  const urls: string[] = []
  mapImages(note, url => { if (remote(url)) urls.push(url); return url })
  return urls
}
export function importImageUrls(input: ImageImport): string[] {
  const urls = input.kind === 'document' ? nativeImages(input.preview.document) : input.bundle.notes.flatMap(note => note.kind === 'document'
    ? nativeImages(JSON.parse(note.source)) : markdownMediaResources(note.path, note.source).filter(image => image.remote).map(image => image.href))
  return [...new Set(urls)]
}
function importBytes(input: ImageImport) {
  return input.kind === 'document'
    ? new TextEncoder().encode(JSON.stringify(input.preview.document)).length + [...input.preview.attachments.values()].reduce((sum, file) => sum + file.size, 0)
    : input.bundle.notes.reduce((sum, note) => sum + new TextEncoder().encode(note.source).length, 0) + [...input.bundle.assets.values()].reduce((sum, bytes) => sum + bytes.byteLength, 0)
}

/** Review-only files share the existing Host download/cancellation policy.
 * Successful files survive a retry in this dialog; nothing is uploaded here. */
export async function downloadImportImages(input: ImageImport, notes: Pick<DocumentSession, 'fetchWebImage'>,
  cache: Map<string, File>, signal: AbortSignal, progress: (done: number, total: number) => void) {
  const urls = importImageUrls(input)
  if (urls.length > 256) throw new Error('Import up to 256 different web images at a time.')
  let total = importBytes(input), done = 0
  for (const url of urls) {
    signal.throwIfAborted()
    progress(done, urls.length)
    let file = cache.get(url)
    if (!file) {
      if (total >= MAX_TRANSFER_BYTES) throw new Error(limit)
      const request = notes.fetchWebImage(url), cancel = () => request.cancel()
      signal.addEventListener('abort', cancel, { once: true })
      try { file = await request.result }
      catch { signal.throwIfAborted(); throw new Error('An image could not be downloaded. Retry, or import with its original web link.') }
      finally { signal.removeEventListener('abort', cancel) }
      signal.throwIfAborted()
      if (total + file.size > MAX_TRANSFER_BYTES) throw new Error(limit)
      cache.set(url, file)
    }
    total += file.size
    if (total > MAX_TRANSFER_BYTES) throw new Error(limit)
    progress(++done, urls.length)
  }
  return localizeImportImages(input, cache)
}

export async function localizeImportImages(input: ImageImport, files: ReadonlyMap<string, File>): Promise<ImageImport> {
  const urls = importImageUrls(input), replacements = new Map<string, string>()
  if (urls.some(url => !files.has(url))) throw new Error('Download the remaining images before keeping local copies.')
  if (importBytes(input) + urls.reduce((sum, url) => sum + files.get(url)!.size, 0) > MAX_TRANSFER_BYTES) throw new Error(limit)
  if (input.kind === 'document') {
    const attachments = new Map(input.preview.attachments)
    for (const url of urls) {
      const token = resourceUrl('Import preview/' + crypto.randomUUID() + '/' + files.get(url)!.name)
      replacements.set(url, token); attachments.set(token, files.get(url)!)
    }
    const document = mapImages(input.preview.document, url => replacements.get(url) ?? url)
    const hasRemoteMedia = (blocks: DocumentBlock[]): boolean => blocks.some(block => ['image', 'audio', 'video', 'file'].includes(block.type) && typeof block.props?.url === 'string' && remote(block.props.url)
      || block.children && hasRemoteMedia(block.children))
    return { kind: 'document', preview: { ...input.preview, document, attachments, exact: false,
      warnings: input.preview.warnings.filter(warning => warning !== networkWarning || hasRemoteMedia(document.blocks)) } }
  }
  const bundle = input.bundle, assets = new Map(bundle.assets), roots = new Set([...bundle.notes.map(note => note.path), ...assets.keys()].map(path => path.split('/')[0]!.toLowerCase()))
  let folder = 'Imported images', suffix = 1
  while (roots.has(folder.toLowerCase())) folder = 'Imported images ' + ++suffix
  for (const url of urls) {
    const file = files.get(url)!, bytes = new Uint8Array(await file.arrayBuffer())
    const path = folder + '/' + await bundleDigest(bytes) + '/' + file.name
    replacements.set(url, path); assets.set(path, bytes)
  }
  const notes = bundle.notes.map(note => {
    if (note.kind === 'document') return { ...note, source: JSON.stringify(mapImages(JSON.parse(note.source), url => replacements.has(url) ? resourceUrl(replacements.get(url)!) : url)) }
    let state = EditorState.create({ doc: Text.of(normalizedSource(note.source).split('\n')), extensions: sourceText(note.source) })
    // The original occurrence editor preserves shared definitions, linked
    // thumbnails, table escaping, metadata and untouched source line endings.
    for (const image of markdownMediaResources(note.path, state.doc.toString()).filter(image => image.remote).reverse()) {
      const target = markdownImageTarget(state, note.path, image.from)
      state = state.update(markdownImageEdit(state, target, { alt: image.alt, title: image.title, width: image.width, height: image.height }, replacements.get(image.href)!)).state
    }
    return { ...note, source: fileText(state) }
  })
  return { kind: 'bundle', bundle: { ...bundle, notes, assets } }
}
