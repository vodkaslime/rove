import { readMarkdownComments } from '../shared/markdown-comments.js'
import type { EditorController } from './controller.js'
import type { DocumentSession } from './documents.js'
import type { SourceSelection } from './source-selection.js'
import { fileText } from './source-text.js'
import { markdownSummary, libraryFileId, libraryFilePath } from '../shared/markdown-library.js'
import { documentLink, parseDocumentLink } from '../shared/document-links.js'
import { markdownReferences, type LibraryLinkRequest, type ResolvedLibraryLink } from '../shared/markdown-links.js'
import { markdownAttachmentReferences, resourceUrl, workspaceAsset } from '../shared/markdown-resources.js'
import { resolveMarkdownTransclusion } from '../shared/markdown-transclusion.js'
import { documentAsset } from '../shared/media.js'
import { MAX_TRANSFER_BYTES, mapDocumentStrings, type ExportFormat } from '../shared/document-portability.js'
import { encodeMarkdownPackage, markdownExportCancelled, markdownExportChanged, markdownPackagePath } from '../shared/markdown-export.js'
import type { DocumentBlock, NoteDocument, NoteRecord } from '../shared/document.js'

export type MarkdownExportFormat = ExportFormat | 'pdf'
export interface MarkdownExportPreview {
  path: string; source: string; title: string; format: MarkdownExportFormat;
  document?: NoteDocument; displayDocument?: NoteDocument; warnings: string[]; assets: string[];
}
const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)
const checkSignal = (signal: AbortSignal) => { if (signal.aborted) throw new Error(markdownExportCancelled) }
export function awaitMarkdownExport<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) { void work.catch(() => {}); return Promise.reject(new Error(markdownExportCancelled)) }
  return new Promise((resolve, reject) => {
    const cancel = () => reject(new Error(markdownExportCancelled))
    signal.addEventListener('abort', cancel, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

/** Captured source, original read guards and original resource leases. No writes. */
export class MarkdownExportRun {
  readonly selection: SourceSelection
  readonly source: string
  private readonly files = new Map<string, { text: string; version: string }>()
  private readonly natives = new Map<string, NoteRecord>()
  private readonly links = new Map<string, { input: LibraryLinkRequest; value: ResolvedLibraryLink }>()
  private readonly resources = new Map<string, string>()
  private readonly assetBytes = new Map<string, Uint8Array>()
  private readonly urls = new Set<string>()
  private preview?: MarkdownExportPreview
  private closed = false
  private readonly detach: () => void
  constructor(readonly editor: EditorController, readonly notes: DocumentSession) {
    const state = editor.getSnapshot()
    if (state.language !== 'markdown' || !state.path) throw new Error('Save a Markdown file before exporting a document package.')
    markdownPackagePath(state.path)
    this.selection = { ...state, from: 0, to: state.text.length, text: state.text }
    this.source = fileText(editor.requireSelection(this.selection).state)
    this.check()
    this.detach = notes.onDispose(() => { this.closed = true; this.releasePreview() })
  }
  private releasePreview() { for (const url of this.urls) URL.revokeObjectURL(url); this.urls.clear(); this.assetBytes.clear() }
  dispose() { this.closed = true; this.detach(); this.releasePreview() }
  check() {
    try {
      if (this.closed) throw new Error(markdownExportChanged)
      this.editor.requireSelection(this.selection)
      if (this.editor.getSnapshot().documentId !== this.selection.documentId || this.editor.attachmentImports(this.selection.documentId).length) throw new Error(markdownExportChanged)
    } catch { throw new Error(markdownExportChanged) }
  }
  private addResources(path: string, source: string) {
    for (const asset of markdownAttachmentReferences(path, source)) this.resources.set(asset.path, asset.url)
  }
  async prepare(format: MarkdownExportFormat, parse: (source: string) => DocumentBlock[], signal: AbortSignal): Promise<MarkdownExportPreview> {
    try { return await this.capture(format, parse, signal) }
    catch (error) { this.preview = undefined; this.releasePreview(); throw error }
  }
  private async capture(format: MarkdownExportFormat, parse: (source: string) => DocumentBlock[], signal: AbortSignal): Promise<MarkdownExportPreview> {
    this.check(); checkSignal(signal)
    this.files.clear(); this.natives.clear(); this.links.clear(); this.resources.clear(); this.preview = undefined; this.releasePreview()
    await awaitMarkdownExport(this.editor.prepareSelection(this.selection), signal); this.check()
    const summary = markdownSummary(this.selection.path, this.source)
    const warnings = new Set<string>(['The package keeps your exact Markdown source and local attachments. Extract it before opening the document.'])
    warnings.add('Files referenced inside raw HTML or frontmatter are not included. Only Markdown resource links and captured embedded media are packaged.')
    this.addResources(this.selection.path, this.source)
    const references = markdownReferences(this.source)
    if (references.length) warnings.add('Linked notes are not included. HTML and PDF capture embedded passages; the Markdown source keeps its original references.')
    let document: NoteDocument | undefined
    if (format !== 'markdown') {
      if (readMarkdownComments(this.source).region) warnings.add('Published Markdown discussions remain in the original source, outside the reading copy.')
      warnings.add('The reading copy may simplify layout and unsupported Markdown. The original source is not changed.')
      warnings.add('Frontmatter remains in the original Markdown source. It is not displayed in the reading copy.')
      warnings.add('Raw HTML is shown as source. Remote media is shown as text and is not downloaded.')
      const href = documentLink({ documentId: summary.id })
      const result = await awaitMarkdownExport(resolveMarkdownTransclusion({ from: '.rove/export/' + crypto.randomUUID() + '.md', href }, {
        resolve: async input => {
          checkSignal(signal)
          if (input.href === href) return { documentId: summary.id, summary }
          const value = await awaitMarkdownExport(this.notes.resolveLibraryLink(input), signal)
          this.links.set(JSON.stringify(input), { input, value }); return value
        },
        markdown: async path => {
          if (path === this.selection.path) return { text: this.source, version: 'captured-source' }
          const file = await awaitMarkdownExport(this.editor.readReferenceFile(path), signal)
          this.files.set(path, file); this.addResources(path, file.text); return file
        },
        native: async id => {
          const file = await awaitMarkdownExport(this.notes.resolveLink(id), signal)
          this.natives.set(id, structuredClone(file)); return file
        }, parse,
      }), signal)
      if (result.issues.some(issue => issue.kind === 'limit')) throw new Error('The reading copy exceeds the reference expansion limit. Export the original Markdown package instead.')
      if (result.issues.length) warnings.add('Some embedded passages are unavailable. Their references are retained.')
      const now = new Date().toISOString()
      document = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: summary.title, createdAt: now, updatedAt: now, blocks: result.blocks, tags: [], properties: {} }
      mapDocumentStrings(document, value => {
        const asset = documentAsset(value) ?? workspaceAsset(value)
        if (asset) this.resources.set(asset.path, value)
        return value
      })
      if (format === 'pdf') warnings.add('PDF is a reading copy. Audio, video and file attachments are not embedded. Use a Markdown or HTML package to keep their files.')
    }
    for (const path of this.resources.keys()) markdownPackagePath(path)
    const frozen = new Map<string, string>()
    let size = new TextEncoder().encode(this.source).length
    for (const [path, url] of this.resources) {
      const bytes = await this.readAsset(url, signal)
      if ((size += bytes.length) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      this.assetBytes.set(path, bytes)
      if (document) {
        const media = documentAsset(url) ?? workspaceAsset(url)!
        const blob = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: media.mediaType }))
        this.urls.add(blob); frozen.set(url, blob)
      }
    }
    await this.verify(signal)
    return this.preview = { path: this.selection.path, source: this.source, title: summary.title, format, document,
      displayDocument: document ? mapDocumentStrings(document, value => frozen.get(value) ?? value) : undefined,
      warnings: [...warnings], assets: [...this.resources.keys()] }
  }
  private async readAsset(url: string, signal: AbortSignal) {
    checkSignal(signal)
    const lease = this.notes.acquireFileBlob(url)
    try {
      const blob = await awaitMarkdownExport(lease.blob, signal)
      if (blob.size > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      const bytes = new Uint8Array(await awaitMarkdownExport(blob.arrayBuffer(), signal)), managed = documentAsset(url)
      if (managed) {
        const hash = [...new Uint8Array(await awaitMarkdownExport(crypto.subtle.digest('SHA-256', new Uint8Array(bytes)), signal))].map(byte => byte.toString(16).padStart(2, '0')).join('')
        if (hash !== managed.path.split('/').at(-2)) throw new Error('The local attachment has changed.')
      }
      return bytes
    } finally { lease.release() }
  }
  async verify(signal: AbortSignal) {
    this.check(); checkSignal(signal)
    try {
      await awaitMarkdownExport(this.editor.prepareSelection(this.selection), signal)
      for (const [path, captured] of this.files) if (!equal(await awaitMarkdownExport(this.editor.readReferenceFile(path), signal), captured)) throw new Error(markdownExportChanged)
      for (const [id, captured] of this.natives) if (!equal(await awaitMarkdownExport(this.notes.resolveLink(id), signal), captured)) throw new Error(markdownExportChanged)
      for (const { input, value } of this.links.values()) {
        const current = await awaitMarkdownExport(this.notes.resolveLibraryLink(input), signal)
        if (current.documentId !== value.documentId || current.blockId !== value.blockId || current.summary.path !== value.summary.path) throw new Error(markdownExportChanged)
      }
      for (const [path, before] of this.assetBytes) {
        const after = await this.readAsset(this.resources.get(path)!, signal)
        if (before.length !== after.length || before.some((byte, index) => byte !== after[index])) throw new Error(markdownExportChanged)
      }
      this.check(); checkSignal(signal)
    } catch (error) { checkSignal(signal); throw new Error(markdownExportChanged, { cause: error }) }
  }
  async package(render: (note: NoteDocument, replacements: Map<string, string>) => Promise<string>, signal: AbortSignal): Promise<Uint8Array> {
    const preview = this.preview
    if (!preview || preview.format === 'pdf') throw new Error('Prepare the document export first.')
    await this.verify(signal)
    const files: Record<string, Uint8Array> = Object.create(null), replacements = new Map<string, string>()
    for (const [path, url] of this.resources) {
      checkSignal(signal)
      files[path] = this.assetBytes.get(path)!
      const output = markdownPackagePath(path).split('/').map(encodeURIComponent).join('/')
      replacements.set(url, output); replacements.set(resourceUrl(path), output)
      replacements.set(documentLink({ documentId: libraryFileId(path) }), output)
    }
    let html: string | undefined
    if (preview.document) {
      // Local source links remain usable in the extracted Markdown tree. Reading
      // copies link to that exact source when no separate reading page exists.
      mapDocumentStrings(preview.document, value => {
        const link = parseDocumentLink(value), path = link && libraryFilePath(link.documentId)
        if (path === this.selection.path && link) replacements.set(value, markdownPackagePath(path).split('/').map(encodeURIComponent).join('/') + (link.blockId ? '#' + encodeURIComponent(link.blockId) : ''))
        return value
      })
      html = await awaitMarkdownExport(render(preview.document, replacements), signal)
    }
    await this.verify(signal)
    const result = encodeMarkdownPackage(preview.path, preview.source, files, preview.warnings, html)
    this.check(); checkSignal(signal); return result
  }
}
