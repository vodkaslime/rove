import type { DocumentBlock, NoteDocument } from '../shared/document.js'
import { columnTypes } from '../shared/document-columns.js'
import { defaultBlockSpecs } from '@blocknote/core'
import { documentAsset } from '../shared/media.js'
import { MAX_TRANSFER_BYTES, mapDocumentStrings } from '../shared/document-portability.js'
import { parseDocumentLink } from '../shared/document-links.js'
import type { DocumentSession } from './documents.js'
import { digest, renderDocumentFile } from './document-transfer.js'
import { referenceBlockType, referenceSnapshotBlocks } from '../shared/document-embed.js'
import { workspaceAsset } from '../shared/markdown-resources.js'

export type PdfOptions = Omit<Parameters<Window['rove']['documents']['pdf']>[0], 'id' | 'html'>
export const defaultPdfOptions: PdfOptions = { pageSize: 'A4', landscape: false, margin: 'standard', pageNumbers: true }
export const pdfAvailable = () => typeof window !== 'undefined' && !!window.rove?.documents?.pdf

export function pdfWarnings(note: NoteDocument): string[] {
  const warnings = new Set<string>(['PDF is a reading copy. Use a Markdown or HTML package to preserve the original blocks and attachments.'])
  if (Object.keys(note.comments ?? {}).length) warnings.add('Comments remain in the original Rove document. They are not included in this reading copy.')
  const visit = (blocks: DocumentBlock[]) => { for (const block of blocks) {
    if (block.type === referenceBlockType) warnings.add('Embedded references export their saved copies. Live sources and later updates are not included.')
    else if (block.type === 'webLink') warnings.add('Web cards export saved details and links. Embedded players are not included.')
    else if (!(block.type in defaultBlockSpecs) && !['callout', 'math', 'mermaid', ...columnTypes].includes(block.type)) warnings.add('Custom blocks become readable text. Their complete data remains in the original document.')
    if (['audio', 'video', 'file'].includes(block.type)) warnings.add('Audio, video and file attachments appear as text references. Their files are not embedded in the PDF.')
    if (typeof block.props?.url === 'string' && /^https?:/i.test(block.props.url)) warnings.add('Remote media appears as links. Import images locally to include their pixels in the PDF.')
    if (block.children) visit(block.children)
  } }
  visit(note.blocks)
  visit(referenceSnapshotBlocks(note.blocks))
  mapDocumentStrings(note, value => { if (parseDocumentLink(value)) warnings.add('Internal note links require the original Rove workspace; linked notes are not included.'); return value })
  return [...warnings]
}

const inline = (value: string) => ({ type: 'text', text: value, styles: {} })
function readingBlocks(blocks: DocumentBlock[], attachmentLabel: string): DocumentBlock[] {
  return blocks.map(block => {
    const url = String(block.props?.url ?? ''), remote = /^https?:\/\//i.test(url)
    const reference = ['audio', 'video', 'file'].includes(block.type) || block.type === 'image' && remote
    return { ...(reference ? { id: block.id, type: 'paragraph', content: [
      inline(String(block.props?.name || attachmentLabel)),
      ...(block.props?.caption ? [inline(' — ' + block.props.caption)] : []),
      ...(remote ? [inline(' '), { type: 'link', href: url, content: [inline(url)] }] : []),
    ] } : block), ...(block.children ? { children: readingBlocks(block.children, attachmentLabel) } : {}) }
  })
}
export function pdfReadingDocument(original: NoteDocument, attachmentLabel: string): NoteDocument {
  return { ...original, blocks: readingBlocks(referenceSnapshotBlocks(original.blocks), attachmentLabel) }
}

export async function exportDocumentPdf(notes: DocumentSession, original: NoteDocument, options: PdfOptions, signal: AbortSignal, attachmentLabel: string, includeTitle = true): Promise<Uint8Array> {
  if (!pdfAvailable()) throw new Error('PDF export requires the Rove desktop app.')
  const id = crypto.randomUUID(), controller = new AbortController(), bridge = window.rove.documents
  let lease: ReturnType<DocumentSession['acquireFileBlob']> | undefined, reader: FileReader | undefined
  let rejectCancellation!: (error: Error) => void
  const cancelled = new Promise<never>((_resolve, reject) => { rejectCancellation = reject })
  void cancelled.catch(() => undefined)
  const wait = <T,>(work: Promise<T>) => Promise.race([work, cancelled])
  const cancel = () => {
    if (controller.signal.aborted) return
    controller.abort(); rejectCancellation(new Error('PDF export was cancelled.'))
    reader?.abort(); lease?.release(); void bridge.cancelPdf(id).catch(() => undefined)
  }
  const check = () => { if (signal.aborted || controller.signal.aborted) throw new Error('PDF export was cancelled.') }
  const detach = notes.onDispose(cancel)
  signal.addEventListener('abort', cancel, { once: true })
  try {
    check()
    const note = pdfReadingDocument(original, attachmentLabel), replacements = new Map<string, string>()
    let total = new TextEncoder().encode(JSON.stringify(note)).length
    const visit = async (blocks: DocumentBlock[]) => { for (const block of blocks) {
      check()
      if (block.type === 'image' && typeof block.props?.url === 'string' && !replacements.has(block.props.url)) {
        const url = block.props.url, managed = documentAsset(url), asset = managed ?? workspaceAsset(url)
        if (asset) {
          lease = notes.acquireFileBlob(url)
          try {
            const blob = await wait(lease.blob); check()
            if ((total += blob.size) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
            const bytes = new Uint8Array(await wait(blob.arrayBuffer())); check()
            if (managed && await wait(digest(bytes)) !== managed.path.split('/').at(-2)) throw new Error('The local attachment has changed.')
            const activeReader = reader = new FileReader()
            const data = await wait(new Promise<string>((resolve, reject) => {
              activeReader.onload = () => resolve(String(activeReader.result)); activeReader.onerror = () => reject(activeReader.error)
              activeReader.onabort = () => reject(new Error('PDF export was cancelled.')); activeReader.readAsDataURL(blob)
            }))
            reader = undefined
            replacements.set(url, data)
          } finally { lease.release(); lease = undefined }
        } else if (!/^data:image\//i.test(url)) throw new Error('An image could not be included in the PDF. Repair the image and try again.')
      }
      if (block.children) await visit(block.children)
    } }
    await visit(note.blocks); check()
    const height = options.pageSize === 'A4' ? options.landscape ? 210 : 297 : options.landscape ? 215.9 : 279.4
    const imageHeight = height - (options.margin === 'narrow' ? 16 : 30) - 24
    const html = (await wait(renderDocumentFile(note, 'html', replacements, includeTitle))).replace('</style>',
      `@media print{body{padding:0;font-size:12pt;line-height:1.5}h1,h2,h3,h4{break-after:avoid}p{orphans:3;widows:3}img{max-height:${imageHeight}mm;object-fit:contain}table{table-layout:fixed;font-size:10pt}td>p,th>p{margin:0}thead{display:table-header-group}pre{white-space:pre-wrap;overflow-wrap:anywhere;break-inside:auto}figure{margin-inline:0}}` + '</style>')
    check()
    const result = await wait(bridge.pdf({ ...options, id, html })); check()
    if (result.error !== undefined) throw new Error(result.error)
    return new Uint8Array(result.data)
  } catch (error) { check(); throw error }
  finally { signal.removeEventListener('abort', cancel); detach(); reader?.abort(); lease?.release() }
}

export function downloadPdf(bytes: Uint8Array, title: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })), anchor = document.createElement('a')
  anchor.href = url; anchor.download = (title.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 100) || 'document') + '.pdf'
  document.body.append(anchor); anchor.click(); anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
