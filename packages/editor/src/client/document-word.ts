import mammoth from 'mammoth'
import { inspectWordDocument, invalidWordDocument } from '../shared/document-word.js'
import { MAX_DOCUMENT_BYTES } from '../shared/document.js'
import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'

/** Lazy-loaded browser conversion. Images stay immutable selected bytes until
 * the existing import publication explicitly acquires managed attachments. */
export async function convertWordDocument(file: File) {
  const arrayBuffer = await file.arrayBuffer(), warnings = inspectWordDocument(new Uint8Array(arrayBuffer))
  const attachments = new Map<string, File>(); let total = 0
  try {
    const result = await mammoth.convertToHtml({ arrayBuffer }, {
      externalFileAccess: false, includeEmbeddedStyleMap: false, includeDefaultStyleMap: true,
      styleMap: ['u => u', 'strike => s', "r[style-name='Emphasis'] => em", "r[style-name='Strong Emphasis'] => strong"], idPrefix: 'word-',
      convertImage: mammoth.images.imgElement(async image => {
        const bytes = await image.readAsArrayBuffer()
        if ((total += bytes.byteLength) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
        const type = image.contentType || 'application/octet-stream', extension = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp', 'image/tiff': 'tiff', 'image/bmp': 'bmp' } as Record<string, string>)[type] || 'bin'
        const name = 'word-image-' + (attachments.size + 1) + '.' + extension, url = name
        attachments.set(url, new File([bytes], name, { type }))
        return { src: url }
      }),
    })
    if (total > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    if (new TextEncoder().encode(result.value).length > MAX_DOCUMENT_BYTES) throw new Error('The document exceeds 16 MiB.')
    return { html: result.value, attachments, warnings, diagnostics: result.messages.map(message => message.message) }
  } catch (error) {
    if (error instanceof Error && /64 MiB|16 MiB/.test(error.message)) throw error
    throw new Error(invalidWordDocument)
  }
}
