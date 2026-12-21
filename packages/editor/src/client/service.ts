import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { DocumentSession, type DocumentRecovery, type UploadAttachment } from './documents.js'
import { EditorController, type Draft, type Edit, type EditorInfo, type EditorSnapshot, type Request } from './controller.js'
import type { DocumentEditRequest, DocumentEditReceipt } from '../shared/document-edits.js'
import { DocumentBlockProviders, type DocumentBlockProvider } from './document-block-providers.js'
import { EditorExtensions, type EditorExtension } from './editor-extensions.js'
import { withAttachmentReferences, type AttachmentLibrary } from '../shared/attachment-library.js'
import { nativeRecoveryAttachments, sourceRecoveryAttachments, persistedAttachmentReferences } from './attachment-owners.js'
import type { AttachmentPeerReview } from '../types.js'
import type { AttachmentCleanupActions } from '../shared/attachment-cleanup.js'
import type { LibraryQuery } from '../shared/library.js'
import { documentStorageKind } from '../shared/document-discovery.js'
import { openLibraryDocument } from './library-navigation.js'
import { dragPeerUnavailable, type DragTransferAction, type DragTransferValue } from '../shared/document-drag-peer.js'
import type { BlockTransferStatus } from '../shared/document-block-transfer.js'

/** Public editor capability; it owns buffers, not module activation or dependency resolution. */
export class EditorService {
  readonly documentBlocks = new DocumentBlockProviders()
  readonly extensions = new EditorExtensions()
  constructor(private readonly prepareDocuments?: (notes: DocumentSession) => void) {}
  private readonly editors = new Map<string, EditorController & { documents: DocumentSession }>()
  // Retain failed recovery writes in this page's editor owner through module stop/start.
  private readonly undurable = new Map<string, Draft>()
  private readonly undurableDocuments = new Map<string, DocumentRecovery>()
  private readonly inventory = createSnapshotStore<EditorSnapshot[]>([])
  private disposal?: Promise<void>
  private readonly attachmentHolds = new Map<string, () => void>()
  private readonly requests = new Map<string, number>()
  private readonly requestSettled = new Set<() => void>()
  private readonly transferHolds = new Set<string>()
  private peerTransfers?: (workspaceId: string, scope: string, value: DragTransferValue, action: DragTransferAction, token?: string) => Promise<BlockTransferStatus>
  coordinatePeerTransfers(execute: NonNullable<EditorService['peerTransfers']>) {
    this.peerTransfers = execute
    return () => { if (this.peerTransfers === execute) this.peerTransfers = async () => { throw new Error(dragPeerUnavailable) } }
  }
  private attachmentCleanup?: (workspaceId: string) => AttachmentCleanupActions
  coordinateAttachmentCleanup(actions: (workspaceId: string) => AttachmentCleanupActions) { this.attachmentCleanup = actions }
  private attachmentPeers?: (workspaceId: string) => Promise<AttachmentPeerReview>
  coordinateAttachmentPeers(review: (workspaceId: string) => Promise<AttachmentPeerReview>) {
    this.attachmentPeers = review
    return () => { if (this.attachmentPeers === review) this.attachmentPeers = undefined }
  }
  getSnapshot = () => this.inventory.getSnapshot()
  subscribe = (changed: () => void) => this.inventory.subscribe(changed)
  create(info: EditorInfo, request: Request, upload?: UploadAttachment) {
    if (this.disposal) throw new Error('The editor has stopped.')
    if (this.transferHolds.has(info.workspaceId)) throw new Error('Wait for the current document operation.')
    if (this.attachmentHolds.has(info.workspaceId)) throw new Error('Wait for the attachment operation to finish.')
    const original = request
    request = (<T>(method: string, args?: Record<string, unknown>): Promise<T> => {
      if (this.attachmentHolds.has(info.workspaceId)) return Promise.reject(new Error('Wait for the attachment operation to finish.'))
      this.requests.set(info.workspaceId, (this.requests.get(info.workspaceId) ?? 0) + 1)
      const settled = () => { this.requests.set(info.workspaceId, this.requests.get(info.workspaceId)! - 1); for (const notify of this.requestSettled) notify() }
      try { return Promise.resolve(original<T>(method, args)).finally(settled) }
      catch (error) { settled(); return Promise.reject(error) }
    }) as Request
    const id = info.workspaceId + ':' + (info.identity ?? info.name)
    if (this.editors.has(id)) throw new Error('This editor module is already active on this page.')
    let unsubscribe: (() => void) | undefined
    const update = () => this.inventory.set([...this.editors.values()].map(editor => editor.getSnapshot()))
    const source = new EditorController(info, request, () => {
      if (!editor.getSnapshot().durable && editor.getSnapshot().anyDirty) this.undurable.set(id, editor.recoveryDraft())
      else this.undurable.delete(id)
      const document = editor.documents.getSnapshot()
      if (document.anyDirty && !document.allDurable) this.undurableDocuments.set(id, editor.documents.recoveryDraft())
      else this.undurableDocuments.delete(id)
      unsubscribe?.(); this.editors.delete(id); update()
    }, this.undurable.get(id), upload)
    const editor = Object.assign(source, { documents: new DocumentSession(info, request, upload, this.undurableDocuments.get(id), this.documentBlocks, this.extensions) })
    this.prepareDocuments?.(editor.documents)
    editor.documents.coordinateAttachmentReview(library => this.reviewAttachments(info.workspaceId, library))
    editor.documents.coordinateAttachmentCleanup({
      preview: signal => { if (!this.attachmentCleanup) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return this.attachmentCleanup(info.workspaceId).preview(signal) },
      apply: (files, signal) => { if (!this.attachmentCleanup) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return this.attachmentCleanup(info.workspaceId).apply(files, signal) },
      previewTrash: (days, signal) => { if (!this.attachmentCleanup) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return this.attachmentCleanup(info.workspaceId).previewTrash(days, signal) },
      deleteTrash: (entries, signal) => { if (!this.attachmentCleanup) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.'); return this.attachmentCleanup(info.workspaceId).deleteTrash(entries, signal) },
    })
    editor.coordinateFileMoves({ guard: (paths, work) => editor.documents.guardFileMove(paths, work), moved: (from, to) => editor.documents.movedFile(from, to) })
    editor.documents.coordinateBlockTransfers((paths, work) => editor.guardFileEdits(paths, work))
    editor.documents.coordinatePeerTransfers(async (value, action, token, fallback) => {
      let result: BlockTransferStatus | undefined
      const run = async () => {
        if (this.peerTransfers && !info.namespace) throw new Error(dragPeerUnavailable)
        return result = await (this.peerTransfers ? this.peerTransfers(info.workspaceId, info.namespace!, value, action, token) : fallback())
      }
      return this.guardContentTransfer(info.workspaceId, value, action, run, () => result, editor)
    })
    editor.documents.coordinateRemoval({ prepare: paths => editor.prepareFileRemoval(paths), guard: (paths, work) => editor.guardFileRemoval(paths, work) })
    editor.documents.coordinateLibraryMoves((plan, work, resume) => {
      let operation = () => editor.guardLibraryMove(plan, work, resume)
      if (plan.attachment || plan.external) {
        const paths = plan.files.map(row => row.path)
        // Reference repairs can rewrite documents owned by another module.
        // Keep each original buffer's draft checks, input guard and refresh.
        for (const peer of this.editors.values()) if (peer !== editor && peer.info.workspaceId === info.workspaceId) {
          const next = operation
          operation = () => peer.documents.guardFileMove(paths, () => peer.guardLibraryMove(plan, next, resume))
        }
      }
      return operation()
    })
    this.undurableDocuments.delete(id)
    this.undurable.delete(id)
    this.editors.set(id, editor)
    let libraryConfiguration = JSON.stringify([editor.getSnapshot().settings.value.libraryFolders ?? ['Notes'], editor.getSnapshot().settings.value.markdownExcludedPaths ?? []])
    editor.documents.adoptLibraryFolders(editor.getSnapshot().settings.value.libraryFolders, editor.getSnapshot().settings.value.markdownExcludedPaths)
    const sourceSubscription = editor.subscribe(() => {
      const { libraryFolders: folders, markdownExcludedPaths } = editor.getSnapshot().settings.value
      const configuration = JSON.stringify([folders ?? ['Notes'], markdownExcludedPaths ?? []])
      if (configuration !== libraryConfiguration) { libraryConfiguration = configuration; editor.documents.adoptLibraryFolders(folders, markdownExcludedPaths) }
      update()
    }), documentSubscription = editor.documents.subscribe(update), proposalSubscription = editor.documents.proposals.subscribe(update)
    unsubscribe = () => { sourceSubscription(); documentSubscription(); proposalSubscription() }; update()
    return editor
  }
  editingAttachments(workspaceId: string) {
    const result = persistedAttachmentReferences(workspaceId)
    const add = (observed: typeof result, owner: string) => { result.references.push(...observed.references.map(row => ({ ...row, use: { ...row.use, owner } }))); result.errors.push(...observed.errors) }
    for (const editor of this.editors.values()) if (editor.info.workspaceId === workspaceId) {
      add(editor.documents.editingAttachments(), editor.documents.instanceId); add(editor.editingAttachments(), editor.documents.instanceId)
    }
    for (const [id, draft] of this.undurableDocuments) if (id.startsWith(workspaceId + ':')) add(nativeRecoveryAttachments(draft), 'inactive:' + id)
    for (const [id, draft] of this.undurable) if (id.startsWith(workspaceId + ':')) add(sourceRecoveryAttachments(draft), 'inactive:' + id)
    return result
  }
  private guardContentTransfer<T>(workspaceId: string, value: DragTransferValue, action: DragTransferAction, work: () => Promise<T>, result: () => BlockTransferStatus | undefined, except?: EditorController) {
    if (this.disposal || this.transferHolds.has(workspaceId)) throw new Error('Wait for the current document operation.')
    this.transferHolds.add(workspaceId)
    let operation = work
    for (const editor of this.editors.values()) if (editor !== except && editor.info.workspaceId === workspaceId) {
      const next = operation
      operation = () => editor.documents.guardPeerBlockTransfer(value, action, next, result, (paths, work) => editor.guardFileEdits(paths, work))
    }
    return Promise.resolve().then(operation).finally(() => { this.transferHolds.delete(workspaceId) })
  }
  async holdContentTransfer(workspaceId: string, value: DragTransferValue, action: DragTransferAction, signal: AbortSignal, check: () => void) {
    signal.throwIfAborted(); check()
    let release!: (result?: BlockTransferStatus) => void, ready!: () => void, failed!: (error: unknown) => void, result: BlockTransferStatus | undefined
    const admitted = new Promise<void>((resolve, reject) => { ready = resolve; failed = reject })
    const held = new Promise<void>(resolve => { release = value => { result = value; resolve() } })
    const abort = () => release()
    signal.addEventListener('abort', abort, { once: true })
    const work = Promise.resolve().then(() => this.guardContentTransfer(workspaceId, value, action, async () => { signal.throwIfAborted(); check(); ready(); await held }, () => result))
      .catch(error => { failed(error) }).finally(() => signal.removeEventListener('abort', abort))
    try { await admitted; signal.throwIfAborted(); return async (value?: BlockTransferStatus) => { release(value); await work } }
    catch (error) { release(); await work; throw error }
  }
  /** Dirty buffers remain in place; the original editors own their temporary input guards. */
  holdAttachments(workspaceId: string) {
    if (this.disposal || this.attachmentHolds.has(workspaceId) || this.requests.get(workspaceId)) throw new Error('Wait for the current document operation.')
    const releases: (() => void)[] = []
    let released = false
    const release = () => {
      if (released) return
      released = true; this.attachmentHolds.delete(workspaceId)
      for (const stop of releases.reverse()) stop()
    }
    this.attachmentHolds.set(workspaceId, release)
    try {
      for (const editor of this.editors.values()) if (editor.info.workspaceId === workspaceId) {
        releases.push(editor.holdAttachments()); releases.push(editor.documents.holdAttachments())
      }
      return release
    } catch (error) { release(); throw error }
  }
  /** Await existing work without saving drafts, polling or forcing another owner to stop. */
  acquireAttachmentHold(workspaceId: string, signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted()
    const lifetime = AbortSignal.any([signal, AbortSignal.timeout(4000)])
    return new Promise((resolve, reject) => {
      let attempting = false, complete = false, last: unknown = new Error('Wait for the current document operation.')
      const cleanup = () => { unsubscribe(); this.requestSettled.delete(attempt); lifetime.removeEventListener('abort', abort) }
      const abort = () => { if (complete) return; complete = true; cleanup(); reject(signal.aborted ? signal.reason : last) }
      const attempt = () => {
        if (attempting || complete) return
        if (lifetime.aborted) { abort(); return }
        attempting = true
        try {
          const release = this.holdAttachments(workspaceId)
          if (complete || lifetime.aborted) { release(); if (!complete) abort(); return }
          complete = true; cleanup(); resolve(release)
        } catch (error) {
          last = error
          if (this.disposal) { complete = true; cleanup(); reject(error) }
        } finally { attempting = false }
      }
      const unsubscribe = this.subscribe(attempt)
      this.requestSettled.add(attempt); lifetime.addEventListener('abort', abort, { once: true }); attempt()
    })
  }
  private async reviewAttachments(workspaceId: string, library: AttachmentLibrary) {
    let result = withAttachmentReferences(library, this.editingAttachments(workspaceId))
    if (this.attachmentPeers) {
      try {
        const peers = await this.attachmentPeers(workspaceId)
        result = withAttachmentReferences(result, peers)
        result.windows = { registered: peers.windows, responding: peers.responding, recovery: peers.recoveryWindows }
      } catch { result.errors.push({ path: '', message: 'Other editor windows could not be inspected. Reconnect and refresh the attachment review.' }) }
    }
    return result
  }
  get(id: string) {
    const editor = this.editors.get(id)
    if (this.disposal || !editor) throw new Error('The selected editor is unavailable. Enable it and preview again.')
    return editor
  }
  list(workspaceId: string) { return this.getSnapshot().filter(editor => editor.workspaceId === workspaceId) }
  listEditors(workspaceId: string) {
    if (this.disposal) return []
    return this.list(workspaceId).filter(editor => editor.active).map(editor => ({ editorId: editor.id, instanceId: editor.instanceId,
      viewId: this.get(editor.id).info.identity === 'builtin:text-editor' ? 'rove-builtin-text-editor' : this.get(editor.id).info.name + '-editor',
      workspaceId: editor.workspaceId, root: editor.root, name: editor.name, libraryFolders: [...editor.settings.value.libraryFolders ?? ['Notes']] }))
  }
  registerDocumentBlock(provider: DocumentBlockProvider) { return this.documentBlocks.register(provider) }
  listDocumentBlocks(workspaceId: string) { return this.documentBlocks.list(workspaceId) }
  registerEditorExtension(provider: EditorExtension) { return this.extensions.register(provider) }
  listEditorExtensions(workspaceId: string) { return this.extensions.list(workspaceId) }
  applyEdit(id: string, edit: Edit) { this.get(id).applyEdit(edit) }
  listDocuments(workspaceId: string) {
    return [...this.editors.entries()].filter(([, editor]) => editor.info.workspaceId === workspaceId).flatMap(([editorId, editor]) => editor.documents.getSnapshot().openDocuments.filter(tab => editor.documents.document(tab.id)).map(tab => ({ editorId, instanceId: editor.documents.instanceId, documentId: tab.id, epoch: tab.epoch, path: tab.path, title: tab.title })))
  }
  readDocument(id: string, documentId?: string) { return this.get(id).documents.readDocument(documentId) }
  searchDocuments(id: string, query: LibraryQuery = {}) { return this.get(id).documents.searchLibrary(query) }
  readSavedDocument(id: string, path: string) { return this.get(id).documents.readSavedDocument(path) }
  async openDocument(id: string, path: string) {
    const editor = this.get(id), kind = documentStorageKind(path)
    const mode = await openLibraryDocument(editor.documents, editor, path)
    if (this.disposal || this.get(id) !== editor || !editor.getSnapshot().active) throw new Error('The editor has stopped.')
    editor.documents.selectSurface(mode)
    return kind === 'document' ? { kind, current: editor.documents.readDocument() } : { kind, current: editor.getSnapshot() }
  }
  proposeDocumentEdit(id: string, request: DocumentEditRequest) { return this.get(id).documents.proposals.propose(request) }
  listDocumentProposals(id: string, documentId?: string) { return this.get(id).documents.proposals.list(documentId) }
  acceptDocumentEdit(id: string, proposalId: string) { return this.get(id).documents.proposals.accept(proposalId) }
  rejectDocumentEdit(id: string, proposalId: string) { this.get(id).documents.proposals.reject(proposalId) }
  undoDocumentEdit(id: string, receipt: DocumentEditReceipt) { return this.get(id).documents.undoDocumentEdit(receipt) }
  hasUnstoredDrafts() { return this.undurable.size > 0 || this.undurableDocuments.size > 0 || this.getSnapshot().some(editor => editor.anyDirty && !editor.durable)
    || [...this.editors.values()].some(editor => { const state = editor.documents.getSnapshot(); return editor.hasAttachmentImports() || state.pendingUploads > 0 || state.anyDirty && !state.allDurable }) }
  /** Save while the original Remote providers are still live; manual files retain their drafts. */
  async flush() {
    if (this.attachmentHolds.size) throw new Error('Wait for the attachment operation to finish.')
    await Promise.all([...this.editors.values()].flatMap(editor => [editor.flushAll(), editor.documents.flushAll()]))
  }
  dispose() {
    if (this.disposal) return this.disposal
    let resolve!: () => void, reject!: (error: unknown) => void
    this.disposal = new Promise<void>((done, failed) => { resolve = done; reject = failed })
    // Publish the single drain before notifying extension subscribers. Providers
    // must withdraw synchronously, including during a reentrant disposal call.
    void (async () => {
      this.extensions.dispose(); this.documentBlocks.dispose()
      await Promise.all([...this.editors.values()].map(async editor => { await editor.prepareStop(); await editor.documents.dispose(); editor.dispose() }))
    })().then(resolve, reject)
    return this.disposal
  }
}
