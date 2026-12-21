import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { validateDocument, type Json, type NoteDocument } from './document.js'
import { documentAsset } from './media.js'

export const MAX_TRANSFER_BYTES = 64 * 1024 * 1024
export type ExportFormat = 'markdown' | 'html'
export interface PortableAsset { url: string; path: string; mediaType: string; bytes: number }
export interface DocumentPackage { document: NoteDocument; assets: PortableAsset[]; files: Record<string, Uint8Array> }

/** Transform values, never keys; extension data stays intact unless it contains an exact resource reference. */
export function mapDocumentStrings(note: NoteDocument, transform: (value: string) => string): NoteDocument {
  const visit = (value: Json): Json => typeof value === 'string' ? transform(value) : Array.isArray(value) ? value.map(visit)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item)])) : value
  return visit(note as unknown as Json) as unknown as NoteDocument
}
export function documentAssetUrls(note: NoteDocument): string[] {
  const urls = new Set<string>()
  mapDocumentStrings(note, value => { if (documentAsset(value)) urls.add(value); return value })
  return [...urls]
}
export function portablePath(path: string): boolean {
  return !!path && path.length <= 1024 && !/[\\\x00-\x1f]/.test(path) && !path.startsWith('/') && !path.includes(':')
    && path.split('/').every(part => !!part && part !== '.' && part !== '..')
}
export function encodeDocumentPackage(note: NoteDocument, format: ExportFormat, rendered: string, assets: PortableAsset[], files: Record<string, Uint8Array>): Uint8Array {
  validateDocument(note)
  const entries = { ...files, 'document.rove.json': strToU8(JSON.stringify(note, null, 2)),
    ['document.' + (format === 'html' ? 'html' : 'md')]: strToU8(rendered),
    'manifest.json': strToU8(JSON.stringify({ format: 'rove-document-package', version: 1, representation: format, assets }, null, 2)) }
  if (Object.keys(entries).length > 2048 || !Object.keys(entries).every(portablePath)) throw new Error('The archive contains unsafe paths or exceeds the document transfer limits.')
  if (Object.values(entries).reduce((sum, bytes) => sum + bytes.length, 0) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  return zipSync(entries, { level: 0 })
}
/** Check declared expansion sizes before allocating decompressed data. Nothing is extracted to disk. */
export function readDocumentArchive(bytes: Uint8Array): Record<string, Uint8Array> {
  if (bytes.length > MAX_TRANSFER_BYTES + 1024 * 1024) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  let size = 0, count = 0, invalid = false
  const seen = new Set<string>()
  const files = unzipSync(bytes, { filter(file) {
    size += file.originalSize; count++
    const directory = file.name.endsWith('/')
    const valid = !seen.has(file.name.toLowerCase()) && portablePath(directory ? file.name.slice(0, -1) : file.name) && Number.isSafeInteger(file.originalSize) && file.originalSize >= 0 && size <= MAX_TRANSFER_BYTES && count <= 2048
    seen.add(file.name.toLowerCase())
    if (!valid) invalid = true
    return valid && !directory
  } })
  if (invalid || Object.values(files).reduce((sum, data) => sum + data.length, 0) > MAX_TRANSFER_BYTES) throw new Error('The archive contains unsafe paths or exceeds the document transfer limits.')
  return files
}
export function decodeDocumentPackage(files: Record<string, Uint8Array>): DocumentPackage | undefined {
  if (!files['manifest.json']) return
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  if (manifest.format !== 'rove-document-package') return
  if (manifest.version !== 1 || !Array.isArray(manifest.assets) || !files['document.rove.json']) throw new Error('Invalid document package.')
  const note = validateDocument(JSON.parse(strFromU8(files['document.rove.json']))), required = new Set(documentAssetUrls(note)), seen = new Set<string>()
  for (const asset of manifest.assets as PortableAsset[]) {
    if (!asset || typeof asset.url !== 'string' || !required.has(asset.url) || seen.has(asset.url) || typeof asset.path !== 'string'
      || !portablePath(asset.path) || !asset.path.startsWith('assets/') || !files[asset.path] || files[asset.path].length !== asset.bytes
      || typeof asset.mediaType !== 'string' || asset.mediaType !== documentAsset(asset.url)?.mediaType) throw new Error('Invalid or missing packaged attachment.')
    seen.add(asset.url)
  }
  if (seen.size !== required.size) throw new Error('Invalid or missing packaged attachment.')
  return { document: note, assets: manifest.assets, files }
}
