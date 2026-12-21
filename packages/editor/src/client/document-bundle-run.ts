import type { DocumentSession } from './documents.js'
import type { EditorController } from './controller.js'
import type { SourceSelection } from './source-selection.js'
import { fileText } from './source-text.js'
import { awaitMarkdownExport } from './markdown-export-run.js'
import { markdownExportCancelled, markdownExportChanged } from '../shared/markdown-export.js'
import { bundleDigest, bundleSummary, collectDocumentBundle, encodeDocumentBundle, type BundleNote, type DocumentBundle } from '../shared/document-bundle.js'
import { documentAsset } from '../shared/media.js'
import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { hasPendingAttachments } from '../shared/document-attachments.js'

/** A live root and explicitly saved linked notes; no implicit save, remote fetch
 * or source mutation. All resource reads use the existing lease owner. */
export class DocumentBundleRun {
  readonly root: BundleNote
  private readonly selection?: SourceSelection
  private readonly native?: { id: string; revision: number; epoch: number }
  private readonly dependencies = new Map<string, { version: string; source: string }>()
  private readonly links = new Map<string, { from: string; href: string; wiki?: boolean; path: string; id: string; blockId?: string }>()
  private readonly resources = new Map<string, Uint8Array>()
  private readonly detach: () => void
  private closed = false
  private bundle?: DocumentBundle
  constructor(private readonly notes: DocumentSession, private readonly editor?: EditorController) {
    if (editor) {
      const state = editor.getSnapshot()
      if (state.language !== 'markdown' || !state.path) throw new Error('Save a Markdown file before exporting a document package.')
      this.selection = { ...state, from: 0, to: state.text.length, text: state.text }
      this.root = { path: state.path, kind: 'markdown', source: fileText(editor.requireSelection(this.selection).state) }
    } else {
      const state = notes.getSnapshot()
      if (!state.current || state.pendingUploads || state.conflict || state.error || hasPendingAttachments(state.current.document.blocks) || state.sourceDrafts[state.current.document.id]) throw new Error('Finish pending document changes before exporting a linked bundle.')
      this.native = { id: state.current.document.id, revision: state.revision, epoch: state.epoch }
      this.root = { path: state.current.path, kind: 'document', source: JSON.stringify(state.current.document, null, 2) + '\n' }
    }
    this.detach = notes.onDispose(() => { this.closed = true; this.resources.clear(); this.bundle = undefined })
  }
  dispose() { this.closed = true; this.detach(); this.resources.clear(); this.bundle = undefined }
  check(signal?: AbortSignal) {
    if (signal?.aborted) throw new Error(markdownExportCancelled)
    if (this.closed) throw new Error(markdownExportChanged)
    if (this.selection) this.editor!.requireSelection(this.selection)
    if (this.native) {
      const state = this.notes.document(this.native.id)
      if (!state || state.revision !== this.native.revision || state.epoch !== this.native.epoch || state.current.path !== this.root.path || state.conflict || state.error
        || state.uploading || this.notes.getSnapshot().sourceDrafts[this.native.id]) throw new Error(markdownExportChanged)
    }
  }
  private async asset(url: string, signal: AbortSignal) {
    this.check(signal)
    const lease = this.notes.acquireFileBlob(url)
    try {
      const blob = await awaitMarkdownExport(lease.blob, signal)
      if (blob.size > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      const bytes = new Uint8Array(await awaitMarkdownExport(blob.arrayBuffer(), signal)), managed = documentAsset(url)
      if (managed && await bundleDigest(bytes) !== managed.path.split('/').at(-2)) throw new Error('The local attachment has changed.')
      this.check(signal); return bytes
    } finally { lease.release() }
  }
  async prepare(signal: AbortSignal) {
    this.check(signal); this.dependencies.clear(); this.links.clear(); this.resources.clear(); this.bundle = undefined
    const rootSummary = bundleSummary(this.root)
    const bundle = await collectDocumentBundle(this.root, {
      read: async path => {
        this.check(signal)
        const record = await awaitMarkdownExport(this.notes.readSavedDocument(path), signal)
        const source = record.kind === 'document' ? JSON.stringify(record.document, null, 2) + '\n' : record.source
        this.dependencies.set(path, { source, version: record.version })
        return { path, kind: record.kind, source }
      },
      resolve: async (from, reference) => {
        this.check(signal)
        // Self references can target an unsaved Markdown heading or block.
        if (from === this.root.path && reference.href.startsWith('#')) return this.root.path
        const input = { from, ...reference }, resolved = await awaitMarkdownExport(this.notes.resolveLibraryLink(input), signal)
        if (resolved.documentId === rootSummary.id) return this.root.path
        this.links.set(JSON.stringify(input), { ...input, path: resolved.summary.path, id: resolved.documentId, blockId: resolved.blockId })
        return resolved.summary.path
      },
      asset: async url => { const bytes = await this.asset(url, signal); this.resources.set(url, bytes); return bytes },
    })
    await this.verify(signal); this.bundle = bundle; return bundle
  }
  async verify(signal: AbortSignal) {
    this.check(signal)
    if (this.selection) await awaitMarkdownExport(this.editor!.prepareSelection(this.selection), signal)
    if (this.native) {
      const disk = await awaitMarkdownExport(this.notes.readSavedDocument(this.root.path), signal), state = this.notes.document(this.native.id)
      if (!state || disk.kind !== 'document' || disk.version !== state.current.version) throw new Error(markdownExportChanged)
    }
    for (const [path, captured] of this.dependencies) {
      const record = await awaitMarkdownExport(this.notes.readSavedDocument(path), signal)
      const source = record.kind === 'document' ? JSON.stringify(record.document, null, 2) + '\n' : record.source
      if (record.version !== captured.version || source !== captured.source) throw new Error(markdownExportChanged)
    }
    for (const captured of this.links.values()) {
      const current = await awaitMarkdownExport(this.notes.resolveLibraryLink({ from: captured.from, href: captured.href, ...(captured.wiki === undefined ? {} : { wiki: captured.wiki }) }), signal)
      if (current.summary.path !== captured.path || current.documentId !== captured.id || current.blockId !== captured.blockId) throw new Error(markdownExportChanged)
    }
    for (const [url, before] of this.resources) {
      const after = await this.asset(url, signal)
      if (after.length !== before.length || after.some((byte, index) => byte !== before[index])) throw new Error(markdownExportChanged)
    }
    this.check(signal)
  }
  async package(signal: AbortSignal, encode: (bundle: DocumentBundle) => Promise<Uint8Array> = encodeDocumentBundle) {
    if (!this.bundle) throw new Error('Prepare the document export first.')
    await this.verify(signal)
    const bytes = await encode(this.bundle)
    await this.verify(signal); return bytes
  }
}
