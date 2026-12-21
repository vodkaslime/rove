import { zipSync, strToU8, strFromU8 } from 'fflate'
import { MAX_TRANSFER_BYTES, portablePath, type ExportFormat } from './document-portability.js'
import { markdownFile, MARKDOWN_LIBRARY_BYTES } from './markdown-library.js'

export interface MarkdownPackageManifest {
  format: 'rove-markdown-package'; version: 1; representation: ExportFormat;
  source: string; reading?: string; assets: { path: string; bytes: number }[];
}
export const markdownExportChanged = 'The export sources changed. Close this panel and export again.'
export const markdownExportCancelled = 'Document export was cancelled.'
export function markdownPackagePath(path: string) {
  if (!portablePath(path) || path.split('/').some(part => /[<>"|?*]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error('This file path cannot be included in a portable document package.')
  return 'files/' + path
}
export function encodeMarkdownPackage(path: string, source: string, resources: Record<string, Uint8Array>, warnings: readonly string[], html?: string): Uint8Array {
  if (!markdownFile(path) || strToU8(source).length > MARKDOWN_LIBRARY_BYTES) throw new Error('Editor content is limited to 1 MiB.')
  const original = markdownPackagePath(path), files: Record<string, Uint8Array> = Object.create(null)
  const assets: MarkdownPackageManifest['assets'] = []
  for (const [path, bytes] of Object.entries(resources)) {
    const packaged = markdownPackagePath(path)
    if (packaged === original) throw new Error('A packaged attachment conflicts with the source document.')
    files[packaged] = bytes; assets.push({ path: packaged, bytes: bytes.length })
  }
  files[original] = strToU8(source)
  if (html !== undefined) files['document.html'] = strToU8(html)
  const manifest: MarkdownPackageManifest = { format: 'rove-markdown-package', version: 1, representation: html === undefined ? 'markdown' : 'html', source: original, ...(html === undefined ? {} : { reading: 'document.html' }), assets }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  files['conversion.txt'] = strToU8(warnings.join('\n'))
  if (Object.keys(files).length > 2048 || Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0) > MAX_TRANSFER_BYTES)
    throw new Error('Document transfers are limited to 64 MiB including attachments.')
  return zipSync(files, { level: 0 })
}
/** An ordinary Markdown import selects the declared source, never its HTML reading copy. */
export function markdownPackageSource(files: Record<string, Uint8Array>): string | undefined {
  if (!files['manifest.json']) return
  const value = JSON.parse(strFromU8(files['manifest.json'])) as MarkdownPackageManifest
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Markdown document package.')
  if (value.format !== 'rove-markdown-package') return
  if (value.version !== 1 || !['markdown', 'html'].includes(value.representation) || typeof value.source !== 'string' || !portablePath(value.source)
    || !value.source.startsWith('files/') || !markdownFile(value.source) || !files[value.source] || files[value.source].length > MARKDOWN_LIBRARY_BYTES
    || !Array.isArray(value.assets) || value.reading !== undefined && (value.reading !== 'document.html' || !files[value.reading])) throw new Error('Invalid Markdown document package.')
  const seen = new Set([value.source])
  for (const asset of value.assets) {
    if (!asset || typeof asset.path !== 'string' || !portablePath(asset.path) || !asset.path.startsWith('files/') || seen.has(asset.path)
      || !Number.isSafeInteger(asset.bytes) || asset.bytes < 0 || files[asset.path]?.length !== asset.bytes) throw new Error('Invalid Markdown document package.')
    seen.add(asset.path)
  }
  return value.source
}
