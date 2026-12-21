import { strFromU8, strToU8, zipSync } from 'fflate'
import { documentText, validateDocument, type NoteSummary } from './document.js'
import { documentLink, documentReferences, parseDocumentLink } from './document-links.js'
import { rewriteNativeReferences } from './document-link-rewrite.js'
import { MAX_TRANSFER_BYTES, mapDocumentStrings, portablePath } from './document-portability.js'
import { libraryFileId, libraryFilePath, markdownFile, markdownSummary, MARKDOWN_LIBRARY_BYTES } from './markdown-library.js'
import { documentEmbedHref, libraryReference, markdownReferences } from './markdown-links.js'
import { rewriteMarkdownDestinations } from './markdown-relocation.js'
import { markdownAttachmentReferences, workspaceAsset } from './markdown-resources.js'
import { documentAsset } from './media.js'
import { collectionReferences, MAX_COLLECTION_FILES, validateMarkdownCollection } from './markdown-collection.js'

export const MAX_BUNDLE_DOCUMENTS = 256
export const invalidBundle = 'Invalid linked document bundle.'
export const incompleteBundle = 'A linked document is missing or ambiguous. Repair its link before exporting.'
export interface BundleNote { path: string; kind: 'document' | 'markdown'; source: string }
export interface DocumentBundle { root: string; notes: BundleNote[]; assets: Map<string, Uint8Array>; collection?: true }
export interface BundleImportResult { key: string; folder: string; root: string; files: string[]; complete: boolean; error?: string }
export interface BundleReference { href: string; wiki?: boolean }
interface Entry { path: string; bytes: number; sha256: string }
interface Manifest { format: 'rove-linked-documents' | 'rove-markdown-collection'; version: 1; root: string; notes: (Entry & { kind: BundleNote['kind'] })[]; assets: Entry[] }
const nativeFile = (path: string) => path.endsWith('.rove.json')
const documentPath = (path: string) => nativeFile(path) || markdownFile(path)
const localDocument = (href: string, wiki = false) => {
  const canonical = parseDocumentLink(href)
  if (canonical) { const path = libraryFilePath(canonical.documentId); return !path || documentPath(path) }
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('/')) return false
  try { return wiki ? documentEmbedHref(href, true) : href.startsWith('#') || documentPath(decodeURIComponent(href.split(/[?#]/)[0]!)) } catch { return false }
}
export async function bundleDigest(bytes: Uint8Array) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
export function bundleSummary(note: BundleNote): NoteSummary {
  if (!note || !portablePath(note.path) || typeof note.source !== 'string') throw new Error(invalidBundle)
  if (note.kind === 'markdown' && markdownFile(note.path)) {
    if (strToU8(note.source).length > MARKDOWN_LIBRARY_BYTES) throw new Error('Editor content is limited to 1 MiB.')
    if (note.source.includes('\0')) throw new Error('Expected UTF-8 text up to 1 MiB.')
    return markdownSummary(note.path, note.source)
  }
  if (note.kind !== 'document' || !nativeFile(note.path)) throw new Error(invalidBundle)
  const document = validateDocument(JSON.parse(note.source))
  return { id: document.id, path: note.path, title: document.title, updatedAt: document.updatedAt, tags: document.tags, excerpt: documentText(document.blocks).slice(0, 240) }
}
export function bundleReferences(note: BundleNote): BundleReference[] {
  return note.kind === 'markdown' ? markdownReferences(note.source).filter(ref => localDocument(ref.href, ref.wiki)).map(ref => ({ href: ref.href, wiki: ref.wiki }))
    : documentReferences(validateDocument(JSON.parse(note.source)).blocks).map(ref => ({ href: documentLink(ref) })).filter(ref => localDocument(ref.href))
}
export function bundleResources(note: BundleNote): { path: string; url: string }[] {
  if (note.kind === 'markdown') {
    const result = new Map(markdownAttachmentReferences(note.path, note.source).map(asset => [asset.path, asset.url]))
    rewriteMarkdownDestinations(note.source, href => {
      if (localDocument(href)) return undefined
      const asset = documentAsset(href), file = workspaceAsset(href)
      if (asset) result.set(asset.path, href)
      else if (file && !documentPath(file.path)) result.set(file.path, href)
      return undefined
    })
    return [...result].map(([path, url]) => ({ path, url }))
  }
  const result = new Map<string, string>()
  mapDocumentStrings(validateDocument(JSON.parse(note.source)), value => {
    if (localDocument(value)) return value
    const asset = documentAsset(value), file = workspaceAsset(value)
    if (asset) result.set(asset.path, value)
    else if (file && !documentPath(file.path)) result.set(file.path, value)
    return value
  })
  return [...result].map(([path, url]) => ({ path, url }))
}

export async function collectDocumentBundle(root: BundleNote, access: {
  read(path: string): Promise<BundleNote>;
  resolve(from: string, reference: BundleReference): Promise<string>;
  asset(url: string): Promise<Uint8Array>;
}): Promise<DocumentBundle> {
  const notes = [root], known = new Set([root.path]), assets = new Map<string, Uint8Array>()
  let size = strToU8(root.source).length
  for (let index = 0; index < notes.length; index++) {
    const note = notes[index]!; bundleSummary(note)
    for (const reference of bundleReferences(note)) {
      const path = await access.resolve(note.path, reference)
      if (known.has(path)) continue
      if (notes.length >= MAX_BUNDLE_DOCUMENTS) throw new Error('A linked document bundle can contain up to 256 documents.')
      const next = await access.read(path)
      if (next.path !== path) throw new Error(invalidBundle)
      notes.push(next); known.add(path); size += strToU8(next.source).length
      if (size > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    }
    for (const asset of bundleResources(note)) {
      if (assets.has(asset.path)) continue
      const bytes = await access.asset(asset.url)
      assets.set(asset.path, bytes); size += bytes.length
      if (size > MAX_TRANSFER_BYTES || assets.size + notes.length > 2047) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    }
  }
  const bundle = { root: root.path, notes, assets }; bundleCatalog(bundle); return bundle
}
export function bundleCatalog(bundle: DocumentBundle) {
  if (!bundle || !Array.isArray(bundle.notes) || !bundle.notes.length || bundle.notes.length > (bundle.collection ? MAX_COLLECTION_FILES : MAX_BUNDLE_DOCUMENTS) || !(bundle.assets instanceof Map)) throw new Error(invalidBundle)
  if (bundle.collection) validateMarkdownCollection(bundle)
  const summaries = bundle.notes.map(bundleSummary), paths = new Set<string>(), ids = new Set<string>()
  for (const summary of summaries) {
    if (ids.has(summary.id)) throw new Error(invalidBundle)
    ids.add(summary.id)
  }
  for (const path of [...summaries.map(note => note.path), ...bundle.assets.keys()]) {
    if (!portablePath(path) || paths.has(path.toLowerCase())) throw new Error(invalidBundle)
    paths.add(path.toLowerCase())
  }
  for (const path of paths) for (let at = path.indexOf('/'); at >= 0; at = path.indexOf('/', at + 1)) if (paths.has(path.slice(0, at))) throw new Error(invalidBundle)
  if (!summaries.some(note => note.path === bundle.root)) throw new Error(invalidBundle)
  if (bundle.collection) return summaries
  for (const note of bundle.notes) {
    for (const ref of bundleReferences(note)) {
      const target = libraryReference({ from: note.path, ...ref }, summaries)
      if (!target || !ids.has(target.documentId)) throw new Error(incompleteBundle)
    }
    for (const asset of bundleResources(note)) if (!bundle.assets.has(asset.path)) throw new Error('Invalid or missing packaged attachment.')
  }
  return summaries
}
/** A bounded original-format collection. No archive entry is extracted directly. */
export async function encodeDocumentBundle(bundle: DocumentBundle) {
  bundleCatalog(bundle)
  const files: Record<string, Uint8Array> = Object.create(null), manifest: Manifest = { format: bundle.collection ? 'rove-markdown-collection' : 'rove-linked-documents', version: 1, root: bundle.root, notes: [], assets: [] }
  let size = 0
  const add = async (path: string, bytes: Uint8Array) => {
    size += bytes.length
    if (size > MAX_TRANSFER_BYTES || Object.keys(files).length >= 2047) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    files['files/' + path] = bytes
    return { path, bytes: bytes.length, sha256: await bundleDigest(bytes) }
  }
  for (const note of bundle.notes) manifest.notes.push({ ...await add(note.path, strToU8(note.source)), kind: note.kind })
  for (const [path, bytes] of bundle.assets) manifest.assets.push(await add(path, bytes))
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  if (size + files['manifest.json'].length > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  return zipSync(files, { level: 0 })
}
export async function decodeDocumentBundle(files: Record<string, Uint8Array>): Promise<DocumentBundle | undefined> {
  if (!files['manifest.json']) return
  let manifest: Manifest
  try { manifest = JSON.parse(strFromU8(files['manifest.json'])) as Manifest } catch { return }
  if (manifest?.format !== 'rove-linked-documents' && manifest?.format !== 'rove-markdown-collection') return
  const collection = manifest.format === 'rove-markdown-collection'
  if (manifest.version !== 1 || !Array.isArray(manifest.notes) || !Array.isArray(manifest.assets) || typeof manifest.root !== 'string'
    || !manifest.notes.length || manifest.notes.length > (collection ? MAX_COLLECTION_FILES : MAX_BUNDLE_DOCUMENTS) || manifest.notes.length + manifest.assets.length > 2047) throw new Error(invalidBundle)
  const seen = new Set(['manifest.json']), notes: BundleNote[] = [], assets = new Map<string, Uint8Array>()
  let size = files['manifest.json'].length
  const read = async (entry: Entry) => {
    if (!entry || typeof entry.path !== 'string' || !portablePath(entry.path) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0
      || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error(invalidBundle)
    const path = 'files/' + entry.path, bytes = files[path]
    size += entry.bytes
    if (seen.has(path) || !bytes || bytes.length !== entry.bytes || size > MAX_TRANSFER_BYTES || await bundleDigest(bytes) !== entry.sha256) throw new Error(invalidBundle)
    seen.add(path); return bytes
  }
  for (const note of manifest.notes) {
    const bytes = await read(note)
    notes.push({ path: note.path, kind: note.kind, source: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) })
  }
  for (const asset of manifest.assets) { const bytes = await read(asset); assets.set(asset.path, bytes) }
  if (Object.keys(files).some(path => !seen.has(path))) throw new Error(invalidBundle)
  const bundle: DocumentBundle = { root: manifest.root, notes, assets, ...(collection ? { collection: true } : {}) }; bundleCatalog(bundle)
  for (const note of collection ? [] : notes) for (const { path, url } of bundleResources(note)) {
    const managed = documentAsset(url)
    if (managed && await bundleDigest(assets.get(path)!) !== path.split('/').at(-2)) throw new Error('The local attachment has changed.')
  }
  return bundle
}
const escapePart = (part: string) => encodeURIComponent(part).replace(/[!'()*]/g, value => '%' + value.charCodeAt(0).toString(16).toUpperCase())
function relative(from: string, to: string, wiki = false) {
  const base = from.split('/').slice(0, -1), parts = to.split('/')
  while (base.length && parts.length && base[0] === parts[0]) { base.shift(); parts.shift() }
  const path = [...base.map(() => '..'), ...parts.map(part => wiki ? part : escapePart(part))].join('/')
  return wiki && !path.startsWith('../') ? './' + path : path
}
/** Remap authored links and actual resources, leaving code and provider metadata
 * untouched. Original block IDs remain stable inside newly identified notes. */
export function relocateDocumentBundle(bundle: DocumentBundle, folder: string, identities: ReadonlyMap<string, string>): DocumentBundle {
  const summaries = bundleCatalog(bundle)
  if (!portablePath(folder)) throw new Error(invalidBundle)
  const paths = new Map([...summaries.map(note => note.path), ...bundle.assets.keys()].map(path => [path, folder + '/' + path]))
  if (bundle.collection) {
    const result: DocumentBundle = { collection: true, root: paths.get(bundle.root)!,
      notes: collectionReferences(bundle).notes.map(note => ({ ...note, path: paths.get(note.path)! })),
      assets: new Map([...bundle.assets].map(([path, bytes]) => [paths.get(path)!, bytes])),
    }
    // The Host validates the resulting paths against its configured libraries.
    return result
  }
  const targetId = (id: string) => libraryFilePath(id) ? libraryFileId(paths.get(libraryFilePath(id)!)!) : identities.get(id)
  for (const summary of summaries) if (!libraryFilePath(summary.id) && !/^[a-f0-9-]{36}$/.test(identities.get(summary.id) ?? '')) throw new Error(invalidBundle)
  const resource = (value: string) => {
    if (localDocument(value)) return value
    const asset = documentAsset(value), file = workspaceAsset(value), path = asset?.path ?? file?.path, after = path && paths.get(path)
    return after && asset ? 'rove-asset:' + encodeURIComponent(after) + '#' + encodeURIComponent(asset.mediaType)
      : after && file && !documentPath(file.path) ? 'rove-file:' + encodeURIComponent(after) : value
  }
  const notes = bundle.notes.map(note => {
    const path = paths.get(note.path)!
    if (note.kind === 'markdown') {
      const result = rewriteMarkdownDestinations(note.source, (href, wiki, embedded, aliased) => {
        if (!localDocument(href, wiki)) { const after = resource(href); return after === href ? undefined : after }
        const target = libraryReference({ from: note.path, href, wiki }, summaries)
        const summary = target && summaries.find(item => item.id === target.documentId)
        if (!target || !summary) throw new Error(incompleteBundle)
        if (href.startsWith('#')) return
        if (parseDocumentLink(href)) return documentLink({ ...target, documentId: targetId(target.documentId)! })
        const destination = paths.get(summary.path)!, anchor = target.blockId ? '#' + (wiki ? target.blockId : escapePart(target.blockId)) : ''
        // Explicit relative Wiki paths cannot fall back to another note's title,
        // and keep working when this collection's containing folder is moved.
        const after = relative(path, destination, wiki) + anchor
        return after + (wiki && !embedded && !aliased && after !== href ? '|' + href : '')
      })
      return { ...note, path, source: result.text }
    }
    const original = validateDocument(JSON.parse(note.source)), result = rewriteNativeReferences(original, href => {
      const target = parseDocumentLink(href)
      if (!target || !localDocument(href)) return
      return documentLink({ ...target, documentId: targetId(target.documentId)! })
    }).document
    result.id = identities.get(original.id)!
    return { ...note, path, source: JSON.stringify(mapDocumentStrings(result, resource), null, 2) + '\n' }
  })
  const result = { root: paths.get(bundle.root)!, notes, assets: new Map([...bundle.assets].map(([path, bytes]) => [paths.get(path)!, bytes])) }
  bundleCatalog(result); return result
}
