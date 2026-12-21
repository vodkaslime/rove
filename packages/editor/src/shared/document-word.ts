import { DOMParser } from '@xmldom/xmldom'
import { readDocumentArchive } from './document-portability.js'
import { MAX_DOCUMENT_BYTES } from './document.js'

export const invalidWordDocument = 'This is not a supported Word document. Open it in Word or LibreOffice and save an unencrypted .docx copy.'
export const externalWordResource = 'This Word document links to external files. Embed those files in Word or LibreOffice before importing.'
export const wordConversionWarning = 'Word import keeps editable content, not page layout. Headers, footers, comments, revision history, floating positions and unsupported objects are not preserved. Review the result before importing.'

/** Inspect the original bounded archive before the maintained converter reads
 * it. Package relationships never grant access to a filesystem or the network. */
export function inspectWordDocument(bytes: Uint8Array): string[] {
  let files: Record<string, Uint8Array>
  try { files = readDocumentArchive(bytes) }
  catch (error) {
    if (error instanceof Error && /limits|64 MiB/.test(error.message)) throw error
    throw new Error(invalidWordDocument)
  }
  if (!files['[Content_Types].xml'] || !files['word/document.xml'] || !files['_rels/.rels']) throw new Error(invalidWordDocument)
  const warnings = new Set([wordConversionWarning])
  let documentType = false
  for (const [path, data] of Object.entries(files)) {
    if (/vbaProject|vbaData/i.test(path)) throw new Error(invalidWordDocument)
    if (!/\.(xml|rels)$/i.test(path)) continue
    if (data.length > MAX_DOCUMENT_BYTES) throw new Error('The document exceeds 16 MiB.')
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(data) } catch { throw new Error(invalidWordDocument) }
    if (/<!DOCTYPE|<!ENTITY|\u0000/i.test(text)) throw new Error(invalidWordDocument)
    let invalid = false
    const reject = () => { invalid = true }
    let xml: ReturnType<DOMParser['parseFromString']>
    try { xml = new DOMParser({ errorHandler: { warning: reject, error: reject, fatalError: reject } }).parseFromString(text, 'application/xml') }
    catch { throw new Error(invalidWordDocument) }
    if (invalid || !xml.documentElement) throw new Error(invalidWordDocument)
    if (path === '[Content_Types].xml') {
      const types = xml.getElementsByTagNameNS('*', 'Override')
      for (let index = 0; index < types.length; index++) {
        const type = types.item(index)!
        if (/macroEnabled|vbaProject/i.test(type.getAttribute('ContentType') ?? '')) throw new Error(invalidWordDocument)
        if (type.getAttribute('PartName') === '/word/document.xml' && type.getAttribute('ContentType') === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml') documentType = true
      }
    }
    if (/\.rels$/i.test(path)) {
      const relationships = xml.getElementsByTagNameNS('*', 'Relationship')
      for (let index = 0; index < relationships.length; index++) {
        const relationship = relationships.item(index)!, target = relationship.getAttribute('Target') ?? '', type = relationship.getAttribute('Type') ?? ''
        const external = relationship.getAttribute('TargetMode')?.toLowerCase() === 'external' || /^[a-z][a-z\d+.-]*:|^\/\//i.test(target)
        if (external && type !== 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink') throw new Error(externalWordResource)
      }
    }
    if (path === 'word/document.xml' && xml.getElementsByTagNameNS('*', 'document').length !== 1) throw new Error(invalidWordDocument)
  }
  if (!documentType) throw new Error(invalidWordDocument)
  return [...warnings]
}
