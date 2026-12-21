import { decodeDocumentBundle, encodeDocumentBundle } from '../shared/document-bundle.js'
import { MAX_TRANSFER_BYTES, readDocumentArchive } from '../shared/document-portability.js'
import { collectionFileLimit, collectionReferences, excludedCollectionPath, MAX_COLLECTION_FILES, prepareMarkdownCollection, type MarkdownCollectionPreview } from '../shared/markdown-collection.js'
import { markdownFile } from '../shared/markdown-library.js'
import { markdownPackageSource, type MarkdownPackageManifest } from '../shared/markdown-export.js'

/** Detect original Rove packages first. Directory and multi-Markdown intake use
 * ordinary source files through the existing checked bundle publication owner. */
export async function previewCollectionImport(selected: File[], directory = false, options: { keepSingle?: boolean } = {}): Promise<(MarkdownCollectionPreview & { file: File; singleMarkdown?: boolean }) | undefined> {
  if (!selected.length) return
  if (selected.length > MAX_COLLECTION_FILES) throw new Error(collectionFileLimit)
  if (selected.reduce((sum, file) => sum + file.size, 0) > MAX_TRANSFER_BYTES + 1024 * 1024) throw new Error('Document transfers are limited to 64 MiB including attachments.')
  let entries: Record<string, Uint8Array>
  if (selected.length === 1 && /\.zip$/i.test(selected[0]!.name)) {
    entries = readDocumentArchive(new Uint8Array(await selected[0]!.arrayBuffer()))
    const bundle = await decodeDocumentBundle(entries)
    if (bundle) return { bundle, file: selected[0]!, issues: bundle.collection ? collectionReferences(bundle).issues : [] }
    let format: unknown
    try { format = JSON.parse(new TextDecoder().decode(entries['manifest.json'])).format } catch {}
    if (format === 'rove-document-package') return
    if (format === 'rove-markdown-package') {
      if (!options.keepSingle) return
      const source = markdownPackageSource(entries)!
      const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json'])) as MarkdownPackageManifest
      // Import only the validated original and its declared media, never the
      // derived HTML reading copy or unrelated files beside the manifest.
      entries = Object.fromEntries([source, ...manifest.assets.map(asset => asset.path)].map(path => [path.slice('files/'.length), entries[path]!]))
    }
  } else {
    if (!directory && selected.filter(file => markdownFile(file.name)).length < (options.keepSingle ? 1 : 2)) return
    entries = Object.create(null)
    for (const file of selected) {
      const path = file.webkitRelativePath || file.name
      if (Object.hasOwn(entries, path)) throw new Error('Choose a Markdown collection with portable, unique file paths.')
      entries[path] = new Uint8Array(await file.arrayBuffer())
    }
  }
  // A selected vault folder or enclosing ZIP directory is the collection root.
  // Strip exactly that shared visible wrapper; retain all internal directories.
  const paths = Object.keys(entries), visible = paths.filter(path => !excludedCollectionPath(path)), wrapper = visible[0]?.split('/')[0]
  if (wrapper && visible.every(path => path.startsWith(wrapper + '/')))
    entries = Object.fromEntries(Object.entries(entries).map(([path, bytes]) => [path.startsWith(wrapper + '/') ? path.slice(wrapper.length + 1) : path, bytes]))
  if (!directory && paths.filter(markdownFile).length < (options.keepSingle ? 1 : 2)) return
  const preview = prepareMarkdownCollection(entries)
  const bytes = await encodeDocumentBundle(preview.bundle)
  const singleMarkdown = !directory && preview.bundle.notes.length === 1 && Object.keys(entries).filter(path => /\.(md|markdown|html?|docx|rove\.json)$/i.test(path)).length === 1
  return { ...preview, singleMarkdown, file: new File([new Uint8Array(bytes)], 'markdown-collection.zip', { type: 'application/zip' }) }
}
