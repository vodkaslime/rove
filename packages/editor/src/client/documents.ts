import { markdownExcluded, markdownExcludedPaths } from '../shared/markdown-discovery.js'
import { documentLink } from '../shared/document-links.js'
import type { PassageLink } from './passage-clipboard.js'
import type { PublicationSettings, PublicationConfiguration, PublicationStatus, PublicationList, PublicationInput, ReadingPublication } from '../shared/document-publication.js'
import type { DocumentSharingSettings, DocumentSharingConfiguration, DocumentSharingStatus } from '../shared/document-collaboration.js'
import type { DocumentAccessGrant, DocumentAccessInput, DocumentAccessInvitation, DocumentAccessPreview, DocumentAccessResource } from '../shared/document-access.js'
import { commentDraftKey, validateCommentDraft, type DocumentCommentDraft } from '../shared/document-comment-drafts.js'
import { validateCommentBody } from '../shared/document-comments.js'
import type { HistoryRetentionOptions, HistoryRetentionPreview, HistoryRetentionResult, HistoryRetentionList, RetainedHistoryList } from '../shared/history-retention.js'
import type { RetainedVersions, RetainedVersionRequest, RetainedVersionPreview, RetainedVersionRestore, RetainedVersionResult } from '../shared/retained-history.js'
import type { TrashRetentionPreview, TrashRetentionResult, TrashCleanupList, TrashRetentionScope, RetainedTrashVariant } from '../shared/trash-retention.js'
import { createSnapshotStore, shallowEqual } from '@deepseek-ai/dsh-client-store'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { EditorInfo, Request } from './controller.js'
import type { TrashSelectionFile, TrashSelectionResult } from '../shared/files.js'
import { documentText, validateDocument, type DocumentBlock, type NoteAsset, type NoteDocument, type NoteRecord, type NoteSummary } from '../shared/document.js'
import { mapDocumentStrings } from '../shared/document-portability.js'
import { validateNavigation, type DocumentNavigation, type HistoryEntry, type HistoryRevision, type LibraryQuery, type LibraryResult } from '../shared/library.js'
import { insideLibrary, libraryFolders, type DocumentTrash, type DocumentTrashEntry } from '../shared/files.js'
import { documentViewLimit, validateDocumentViews, type DocumentPosition, type SavedDocumentViews } from '../shared/document-views.js'
import { DocumentBuffer, type DocumentBufferSnapshot } from './document-buffer.js'
import { attachmentTargetUrl, completeAttachment, findDocumentBlock, ownsAttachmentReceipt, pendingAttachments, pendingInlineImage, stageAttachment, type PendingAttachment } from '../shared/document-attachments.js'
import { DocumentResources } from './document-resources.js'
import { attachmentMediaType } from '../shared/media.js'
import { preservedAttachment, preservedAttachmentUrl, type AttachmentInspection, type PreservedAttachment } from '../shared/attachment-repair.js'
import { trashAttachment, trashAttachmentUrl } from '../shared/attachment-cleanup.js'
import { withAttachmentReferences, type AttachmentReferences, type AttachmentLibrary, type LibraryAttachment } from '../shared/attachment-library.js'
import { collectNativeAttachments, nativeRecoveryAttachments } from './attachment-owners.js'
import type { DocumentBacklinks } from '../shared/document-links.js'
import type { DocumentObservation, MergeChoice } from '../shared/document-merge.js'
import { documentSource, sameDocumentContent, parseDocumentSource, validateSourceDraft, type DocumentSourceDraft } from '../shared/document-source.js'
import { captureReusable, instantiateTemplate, reusableBlocks, type DocumentMetadata, type ReuseKind } from '../shared/document-reuse.js'
import { selectedRoots } from '../shared/block-operations.js'
import { libraryFileId, libraryFilePath, markdownFile, markdownSummary } from '../shared/markdown-library.js'
import { workspaceAsset } from '../shared/markdown-resources.js'
import { DocumentProposals } from './document-proposals.js'
import { documentStorageKind, type SavedDocument } from '../shared/document-discovery.js'
import { DocumentAgentSession } from './document-agent-session.js'
import { documentJson, editDocument, type DocumentEditTarget, type DocumentEditReceipt, type DocumentProposal, type DocumentRead, type DocumentOperation } from '../shared/document-edits.js'
import { DocumentBlockProviders } from './document-block-providers.js'
import { EditorExtensions } from './editor-extensions.js'
import type { BlockTransferPreview, BlockTransferStatus, BlockTransferRequest } from '../shared/document-block-transfer.js'
import type { LibraryMovePreview, LibraryMoveRecovery, LibraryMoveResult } from '../shared/library-moves.js'
import type { LiveBlockJoined, LiveBlockRequest, LiveBlockResponse } from '../shared/live-blocks.js'
import type { LiveBlockSession } from './live-block-session.js'

export interface OpenDocument { id: string; path: string; title: string; epoch: number; pinned: boolean; dirty: boolean; saving: boolean; error: string }
export interface DocumentSnapshot {
  notes: NoteSummary[]; markdown?: NoteSummary[]; current?: NoteRecord; dirty: boolean; saving: boolean; loading: boolean;
  error: string; conflict: boolean; recovery: boolean; durable: boolean; revision: number; epoch: number;
  listErrors: string[]; markdownExcludedPaths?: string[]; navigation: DocumentNavigation; libraryFolders: string[]; folders: string[]; organizing: boolean;
  openDocuments: OpenDocument[]; documents: Record<string, DocumentBufferSnapshot>;
  panes: (string | undefined)[]; paneSlots: number[]; activePane: number; sourceSlot?: number; sourceSlots: number[]; anyDirty: boolean; allDurable: boolean;
  pendingUploads: number; pendingPane?: number; reading: Record<string, boolean>;
  sourceDrafts: Record<string, DocumentSourceDraft>;
  commentDrafts: Record<string, DocumentCommentDraft>;
}
export type UploadAttachment = (file: File) => Promise<FileAttachmentRef>
export type DocumentDropResult = { kind: 'transfer'; value: BlockTransferStatus } | { kind: 'edit'; value: DocumentEditReceipt; ids: string[] } | { kind: 'unchanged' }
export type BlockTransferAction = 'apply' | 'resume' | 'undo' | 'redo'
/** Legacy current/dirty fields remain readable during migration to all-draft recovery. */
export interface DocumentRecovery { current?: NoteRecord; dirty: boolean; documents?: NoteRecord[]; bases?: Record<string, NoteRecord>; sources?: Record<string, DocumentSourceDraft>; commentDrafts?: Record<string, DocumentCommentDraft> }
function localCommentAuthor(): string {
  const author = createSnapshotStore<{ id: string } | undefined>(undefined, { persist: { name: 'rove.editor.comment-author.v1' } })
  const previous = author.getSnapshot()?.id
  const id = typeof previous === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(previous) ? previous : crypto.randomUUID()
  author.set({ id }); return id
}
const capacityError = 'Close a document before opening another. Up to 24 documents can be open.'

/** Owns independent document buffers and local views, using original Store and Host services. */
export class DocumentSession {
  readonly instanceId = crypto.randomUUID()
  readonly commentAuthor = localCommentAuthor()
  readonly proposals = new DocumentProposals(this)
  readonly agent: DocumentAgentSession
  private readonly documentOperations = new Set<Promise<unknown>>()
  private blockTransferPreview?: { value: BlockTransferPreview; source?: DocumentEditTarget; check?: () => void }
  private readonly transferPreparations = new Set<() => void>()
  private readonly blockTransferLocks = new Set<string>()
  private transferGuard?: <T>(paths: string[], operation: () => Promise<T>) => Promise<T>
  private removalCoordinator?: { prepare(paths: string[]): Promise<void>; guard(paths: string[], operation: () => Promise<TrashSelectionResult>): Promise<TrashSelectionResult> }
  private libraryMoveGuard?: (plan: LibraryMovePreview, operation: () => Promise<LibraryMoveResult>, resume: boolean) => Promise<LibraryMoveResult>
  private readonly state = createSnapshotStore<DocumentSnapshot>({ notes: [], dirty: false, saving: false, loading: false, error: '', conflict: false, recovery: false, durable: true, revision: 0, epoch: 0, listErrors: [], navigation: validateNavigation(undefined), libraryFolders: ['Notes'], folders: ['Notes'], organizing: false, openDocuments: [], documents: {}, panes: [undefined], paneSlots: [0], activePane: 0, sourceSlots: [], anyDirty: false, allDurable: true, pendingUploads: 0, reading: {}, sourceDrafts: {}, commentDrafts: {} })
  private commentDrafts: Record<string, DocumentCommentDraft> = {}
  private commentRecoveryExtra: Record<string, DocumentCommentDraft> = {}
  private sourceDrafts: Record<string, DocumentSourceDraft> = {}
  private sourceRecoveryExtra: Record<string, DocumentSourceDraft> = {}
  private readonly recoveredSourceOnly = new Set<string>()
  private readonly recovery
  private readonly legacyRecovery
  private readonly navigation
  private readonly views
  private readonly recoveryKey: string
  private recoveryEncoding?: { value: DocumentRecovery; json: string }
  private readonly recoveryBases = new WeakMap<NoteRecord, string>()
  private readonly buffers = new Map<string, DocumentBuffer>()
  private readonly published = new Map<string, DocumentBufferSnapshot>()
  private readonly summaryCache = new Map<string, { record: NoteRecord; summary: NoteSummary }>()
  private tabs: { id: string; path: string; title: string; pinned: boolean }[] = []
  private panes: (string | undefined)[] = [undefined]
  private paneSlots = [0]
  private activePane = 0
  private sourceSlots: number[] = []
  private get sourceSlot() { return this.sourceSlots.length === 1 ? this.sourceSlots[0] : undefined }
  private initialization?: Promise<void>
  private initialized = false
  private navigating = false
  private navigatingPane?: number
  private refreshing = 0
  private refreshTicket = 0
  private libraryConfigurationError = false
  private hydrating = false
  private generation = 0
  private closed = false
  private stopping?: Promise<void>
  private readonly uploads = new Set<Promise<unknown>>()
  private readonly fileMoves = new Set<Promise<unknown>>()
  private readonly disposers = new Set<() => void>()
  private sharedOpening?: (id: string) => Promise<void>
  private readonly sharedOpeningIds = new Set<string>()
  coordinateSharedOpening(join: (id: string) => Promise<void>) { this.sharedOpening = join }
  private resumeShared(id: string) {
    const work = this.resumeSharedOnce(id)
    this.documentOperations.add(work)
    return work.finally(() => { this.documentOperations.delete(work) })
  }
  private async resumeSharedOnce(id: string) {
    if (!this.info.sharingSync || this.info.documentOnly || !this.sharedOpening || this.closed || this.stopping) return
    const buffer = this.buffer(id), initial = buffer.getSnapshot()
    if (initial.liveEditing || initial.dirty || initial.conflict || initial.error || initial.loading || initial.organizing || initial.uploading || this.sourceDrafts[id]) return
    this.sharedOpeningIds.add(id); buffer.patch({ organizing: true })
    try {
      const shared = await this.request<boolean>('sharing.document', { path: initial.current.path, documentId: id })
      if (this.closed || this.stopping || this.buffers.get(id) !== buffer) return
      if (!shared) return
      const current = buffer.getSnapshot()
      if (current.revision !== initial.revision || current.epoch !== initial.epoch || current.current.path !== initial.current.path || current.dirty || current.conflict)
        throw new Error('Shared editing could not resume. Your draft is retained. Open Live editing to reconnect.')
      await this.sharedOpening(id)
    } catch (error) {
      if (!this.closed && !this.stopping && this.buffers.get(id) === buffer) buffer.patch({ error: error instanceof Error ? error.message : String(error), ...(buffer.getSnapshot().dirty ? { conflict: true } : {}) })
    } finally {
      if (this.stopping && buffer.getSnapshot().dirty && !buffer.getSnapshot().liveEditing)
        buffer.patch({ conflict: true, error: 'Shared editing could not resume. Your draft is retained. Open Live editing to reconnect.' })
      this.sharedOpeningIds.delete(id); buffer.patch({ organizing: false })
      if (!this.closed && !this.stopping && buffer.getSnapshot().dirty && !buffer.getSnapshot().error && !buffer.getSnapshot().conflict) buffer.schedule()
    }
  }
  private readonly importing = new Map<string, Promise<void>>()
  private readonly uploadTokens = new Map<string, symbol>()
  private recoveryExtra: NoteRecord[] = []
  private readonly recoveryErrors: string[] = []
  private readonly recoveredRecords: NoteRecord[]
  private readonly resources: DocumentResources
  private readonly preservedResources: DocumentResources
  private readonly trashResources: DocumentResources
  private readonly incoming = new Set<(record: NoteRecord) => void>()
  private readonly attachmentOwners = new Set<() => AttachmentReferences>()
  private attachmentReview?: (library: AttachmentLibrary) => AttachmentLibrary | Promise<AttachmentLibrary>
  private holdingAttachments = false
  private attachmentCleanup?: import('../shared/attachment-cleanup.js').AttachmentCleanupActions
  coordinateAttachmentCleanup(actions: import('../shared/attachment-cleanup.js').AttachmentCleanupActions) { this.attachmentCleanup = actions }
  previewAttachmentCleanup(signal: AbortSignal) {
    if (!this.attachmentCleanup || this.closed || this.stopping) throw new Error('The editor has stopped.')
    return this.attachmentCleanup.preview(signal)
  }
  cleanAttachments(files: import('../shared/attachment-cleanup.js').AttachmentCleanupFile[], signal: AbortSignal) {
    if (!this.attachmentCleanup || this.closed || this.stopping) throw new Error('The editor has stopped.')
    return this.attachmentCleanup.apply(files, signal)
  }
  async restoreAttachmentTrash(key: string, variant: 'reviewed' | 'captured') {
    const path = await this.request<string>('notes.restoreAttachmentTrash', { key, variant })
    this.resources.invalidate(path); this.sourceResources.invalidate(path)
    return path
  }
  previewAttachmentTrashDeletion(days: number, signal: AbortSignal) {
    if (!this.attachmentCleanup || this.closed || this.stopping) throw new Error('The editor has stopped.')
    return this.attachmentCleanup.previewTrash(days, signal)
  }
  deleteAttachmentTrash(entries: import('../shared/attachment-cleanup.js').AttachmentTrashDeletion[], signal: AbortSignal) {
    if (!this.attachmentCleanup || this.closed || this.stopping) throw new Error('The editor has stopped.')
    return this.attachmentCleanup.deleteTrash(entries, signal)
  }
  acquireTrashAttachment(entry: import('../shared/attachment-cleanup.js').AttachmentTrashEntry, variant: 'reviewed' | 'captured') {
    return this.trashResources.acquire(trashAttachmentUrl(entry, variant), true)
  }
  private observers = 0
  private observation?: Promise<void>
  private observationTimer?: ReturnType<typeof setTimeout>
  private observedLibraryAt = 0
  constructor(readonly info: EditorInfo, private readonly request: Request, private readonly upload?: UploadAttachment, fallback?: DocumentRecovery, readonly blockProviders = new DocumentBlockProviders(), readonly extensions = new EditorExtensions()) {
    this.agent = new DocumentAgentSession(this, request)
    try {
      const roots = libraryFolders(info.settings.value.libraryFolders), exclusions = markdownExcludedPaths(info.settings.value.markdownExcludedPaths)
      this.state.set({ ...this.getSnapshot(), libraryFolders: roots, folders: roots, markdownExcludedPaths: exclusions })
    }
    catch (error) { this.libraryConfigurationError = true; this.state.set({ ...this.getSnapshot(), listErrors: [String(error)] }) }
    this.resources = new DocumentResources(request)
    this.sourceResources = new DocumentResources(request, workspaceAsset, 'files.resource')
    this.preservedResources = new DocumentResources(request, preservedAttachment, 'notes.preservedAsset')
    this.trashResources = new DocumentResources(request, trashAttachment, 'notes.attachmentTrashFile')
    const identity = info.workspaceId + ':' + (info.identity ?? info.name)
    this.recoveryKey = 'rove.documents.pending.v2.' + identity
    this.recovery = createSnapshotStore<DocumentRecovery | undefined>(undefined, { persist: { name: this.recoveryKey } })
    this.legacyRecovery = createSnapshotStore<DocumentRecovery>({ dirty: false }, { persist: { name: 'rove.documents.pending.v1.' + identity } })
    this.navigation = createSnapshotStore<DocumentNavigation>(validateNavigation(undefined), { persist: { name: 'rove.documents.navigation.v1.' + identity } })
    this.views = createSnapshotStore<SavedDocumentViews | undefined>(undefined, { persist: { name: 'rove.documents.views.v1.' + identity } })
    this.views.set(validateDocumentViews(this.views.getSnapshot()))
    this.state.set({ ...this.getSnapshot(), navigation: validateNavigation(this.navigation.getSnapshot()), reading: this.views.getSnapshot()?.reading ?? {} })
    if (fallback) this.recovery.set(fallback)
    const pending = this.recovery.getSnapshot() ?? this.legacyRecovery.getSnapshot()
    this.recoveredRecords = Array.isArray(pending.documents) ? pending.documents : pending.documents !== undefined
      ? [pending.documents as unknown as NoteRecord] : pending.dirty && pending.current ? [pending.current] : []
    // A module may be enabled and stopped without ever mounting its editor UI.
    // Own recovery immediately; disposal must never serialize an empty buffer set.
    for (const record of this.recoveredRecords) {
      try {
        validateDocument(record.document)
        const base = pending.bases?.[record.document.id]
        let validBase: NoteRecord | undefined
        try { if (base && typeof base.version === 'string' && base.version === record.version && base.path === record.path && validateDocument(base.document).id === record.document.id && base.document.createdAt === record.document.createdAt) validBase = base } catch { /* A bad optional base must not hide the recoverable draft. */ }
        this.add(record, true, validBase)
      }
      catch (error) { this.recoveryExtra.push(record); this.recoveryErrors.push(String(error)) }
    }
    const sources = pending.sources
    if (sources !== undefined && (!sources || typeof sources !== 'object' || Array.isArray(sources))) {
      this.sourceRecoveryExtra = { 'invalid-recovery': sources as unknown as DocumentSourceDraft }
      this.recoveryErrors.push('The recovered document source is invalid. Its data is retained.')
    }
    for (const [id, draft] of Object.entries(sources && typeof sources === 'object' && !Array.isArray(sources) ? sources : {})) {
      try {
        validateSourceDraft(draft)
        if (draft.record.document.id !== id) throw new Error('The recovered document source is invalid. Its data is retained.')
        if (!this.buffers.has(id) && this.tabs.length >= documentViewLimit) throw new Error(capacityError)
        this.sourceDrafts[id] = draft
        if (!this.buffers.has(id)) { this.add(draft.record); this.recoveredSourceOnly.add(id) }
      } catch { this.sourceRecoveryExtra = { ...this.sourceRecoveryExtra, [id]: draft }; this.recoveryErrors.push('The recovered document source is invalid. Its data is retained.') }
    }
    const comments = pending.commentDrafts
    if (comments !== undefined && (!comments || typeof comments !== 'object' || Array.isArray(comments))) {
      this.commentRecoveryExtra = { 'invalid-recovery': comments as unknown as DocumentCommentDraft }
      this.recoveryErrors.push('The recovered comment draft is invalid. Its data is retained.')
    }
    for (const [key, draft] of Object.entries(comments && typeof comments === 'object' && !Array.isArray(comments) ? comments : {})) {
      try {
        validateCommentDraft(draft)
        if (key !== commentDraftKey(draft.documentId, draft.slot)) throw new Error('Invalid draft identity.')
        this.commentDrafts[key] = draft
      } catch { this.commentRecoveryExtra = { ...this.commentRecoveryExtra, [key]: draft }; this.recoveryErrors.push('The recovered comment draft is invalid. Its data is retained.') }
    }
    this.emit()
  }
  getSnapshot = () => this.state.getSnapshot()
  subscribe = (listener: () => void) => this.state.subscribe(listener)
  async joinLiveBlocks(id: string, role: 'read' | 'write', create: (joined: LiveBlockJoined) => LiveBlockSession, reviewed?: { revision: number; version: string }, automatic = false) {
    const buffer = this.buffer(id)
    if (buffer.getSnapshot().liveEditing) return
    if (automatic && (buffer.getSnapshot().dirty || buffer.getSnapshot().conflict || buffer.getSnapshot().error))
      throw new Error('Review the recovered shared draft before joining live editing.')
    this.requireAttachmentsFinished(id); this.requireSourceFinished(id)
    if (!reviewed && !automatic) await buffer.flush()
    // Joining is an explicit read boundary. A clean pane can still be one
    // observation interval behind a peer's reviewed save or a Host restart.
    // The original observer refreshes clean buffers and protects local drafts.
    if (!reviewed) {
      const record = await this.reviewExternal(id)
      if (automatic) {
        const current = buffer.getSnapshot()
        if (record.document.createdAt !== current.current.document.createdAt)
          throw new Error('The document identity changed outside this editor.')
        await buffer.refresh(record, current.epoch)
      }
    }
    const state = buffer.getSnapshot()
    if (reviewed && (role !== 'write' || state.revision !== reviewed.revision || state.current.version !== reviewed.version || state.base?.version !== reviewed.version))
      throw new Error('The document changed. Refresh the comparison before merging.')
    if ((!reviewed && (state.dirty || state.error)) || state.conflict || state.loading || state.organizing && !(automatic && this.sharedOpeningIds.has(id)) || pendingAttachments(state.current.document.blocks).length || this.closed || this.stopping)
      throw new Error('Save and resolve this document before joining live editing.')
    buffer.patch({ loading: true })
    try {
      const joined = await this.request<LiveBlockJoined>('liveBlocks.join', { path: state.current.path, fileVersion: state.current.version, role })
      try {
        if (this.closed || this.stopping || buffer.getSnapshot().revision !== state.revision
          || joined.record.version !== state.current.version || joined.record.path !== state.current.path
          || joined.record.document.id !== id || joined.record.document.createdAt !== state.current.document.createdAt)
          throw new Error('The document changed while joining live editing. Your draft is retained.')
        if (reviewed && !sameDocumentContent(joined.record.document, state.base!.document))
          throw new Error('The document changed while joining live editing. Your draft is retained.')
        // A live replica can encode equivalent cells differently from the
        // Host's original archive. At this clean, acknowledged-version boundary,
        // refresh canonical source from the Host before constructing the session.
        if (!reviewed && !sameDocumentContent(joined.record.document, state.current.document)) {
          this.validateIncoming(joined.record)
          buffer.acceptLive(joined.record.document, joined.record)
        }
        buffer.attachLive(create(joined))
      } catch (error) { await this.leaveLiveBlockRoom(joined).catch(() => {}); throw error }
    } finally { buffer.patch({ loading: false }) }
  }
  exchangeLiveBlocks(request: LiveBlockRequest) { return this.request<LiveBlockResponse>('liveBlocks.exchange', { ...request }) }
  leaveLiveBlockRoom({ room, clientID, token }: LiveBlockJoined) { return this.request('liveBlocks.leave', { room, clientID, token }) }
  liveBlocksChanged(id: string) { this.buffer(id).liveChanged() }
  acceptLiveBlocks(id: string, document: NoteDocument, saved?: NoteRecord) { this.buffer(id).acceptLive(document, saved) }
  async leaveLiveBlocks(id: string) { this.requireAttachmentsFinished(id); const buffer = this.buffer(id); await buffer.leaveLive(); if (buffer.getSnapshot().conflict) await this.reviewExternal(id) }
  async retryLiveBlocks(id: string) { await this.buffer(id).retryLive() }
  holdAttachments() {
    if (this.closed || this.stopping || this.holdingAttachments || this.navigating || this.hydrating || this.refreshing || this.observation
      || this.documentOperations.size || this.fileMoves.size || this.uploads.size || this.importing.size
      || [...this.buffers.values()].some(buffer => { const state = buffer.getSnapshot(); return state.saving || state.loading || state.organizing || state.uploading }))
      throw new Error('Wait for the current document operation.')
    this.holdingAttachments = true
    const buffers = [...this.buffers.values()]
    for (const buffer of buffers) buffer.patch({ organizing: true })
    let released = false
    return () => {
      if (released) return
      released = true; this.holdingAttachments = false
      for (const buffer of buffers) { buffer.patch({ organizing: false }); const state = buffer.getSnapshot(); if (state.dirty && !state.error && !state.conflict) buffer.schedule() }
    }
  }
  onDispose(dispose: () => void) { this.disposers.add(dispose); return () => { this.disposers.delete(dispose) } }
  prepareClipboard(target: { id: string; epoch: number; clipboardOwner?: string }, token: string, run: () => Promise<'copied' | 'changed' | 'cancelled'>) {
    return this.documentOperation(async () => {
      if (this.closed || this.stopping || this.document(target.id)?.epoch !== target.epoch) return
      const buffer = this.buffer(target.id)
      const origin = target.clipboardOwner === undefined ? {} : { owner: target.clipboardOwner }
      buffer.patch({ clipboard: { token, ...origin, status: 'preparing' } })
      let status: 'copied' | 'changed' | 'cancelled' | 'failed'
      try { status = await run() }
      catch (error) { status = error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'failed' }
      if (buffer.getSnapshot().clipboard?.token === token) buffer.patch({ clipboard: { token, ...origin, status } })
    })
  }
  clearClipboard(id: string) { this.buffers.get(id)?.patch({ clipboard: undefined }) }
  fetchWebPage(href: string) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const id = crypto.randomUUID()
    const cancel = () => { void this.request('notes.cancelWebPage', { id }).catch(() => {}) }
    const detach = this.onDispose(cancel)
    return { cancel, result: this.request<import('../shared/document-web.js').WebPageDetails>('notes.webPage', { id, href }).finally(detach) }
  }
  fetchWebImage(href: string) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const id = crypto.randomUUID()
    const cancel = () => { void this.request('notes.cancelWebPage', { id }).catch(() => {}) }
    const detach = this.onDispose(cancel)
    const result = this.request<import('../shared/document-web.js').DownloadedImage>('notes.webImage', { id, href }).then(value => {
      const bytes = Uint8Array.from(atob(value.data), char => char.charCodeAt(0))
      return new File([bytes], value.name, { type: value.mediaType })
    }).finally(detach)
    return { cancel, result }
  }
  onIncoming(validate: (record: NoteRecord) => void) { this.incoming.add(validate); return () => { this.incoming.delete(validate) } }
  validateIncoming(record: NoteRecord) {
    documentJson(record.document); validateDocument(record.document)
    try { for (const validate of this.incoming) validate(record) }
    catch { throw new Error('This document contains invalid block data. Its source file has not been changed.') }
  }
  readDocument(id = this.selected(), allowLiveProposal = false): DocumentRead {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const state = this.buffer(id).getSnapshot()
    return { editorId: this.info.workspaceId + ':' + (this.info.identity ?? this.info.name), workspaceId: this.info.workspaceId,
      instanceId: this.instanceId, documentId: state.current.document.id, epoch: state.epoch, revision: state.revision,
      path: state.current.path, version: state.current.version, document: structuredClone(state.current.document), dirty: state.dirty, saving: state.saving, conflict: state.conflict,
      editable: (!state.liveEditing || allowLiveProposal && state.liveEditing.role === 'write') && !state.saving && !state.loading && !state.organizing && !state.uploading && !state.conflict && !state.error && !this.navigating && !this.fileMoves.size && !this.importing.has(state.current.document.id) && !this.sourceDrafts[state.current.document.id] }
  }
  private ownsEditablePane(id: string, epoch: number, slot: number, pendingUpload = false) {
    const state = this.document(id), pane = this.paneSlots.indexOf(slot), view = this.getSnapshot()
    return !this.closed && (pendingUpload || !this.stopping) && !!state && state.epoch === epoch && pane >= 0 && this.panes[pane] === id && !this.sourceSlots.includes(slot)
      && !(this.panes.length === 1 && view.navigation.surface === 'source')
      && !view.reading[slot] && state.liveEditing?.role !== 'read'
  }
  canComposeCommentDraft(id: string, epoch: number, slot: number) { return this.ownsEditablePane(id, epoch, slot) }
  canEditModuleBlock(id: string, epoch: number, slot: number) {
    const state = this.document(id)
    return this.ownsEditablePane(id, epoch, slot) && !!state && !state.loading && !state.organizing && !state.conflict && !state.error
      && !this.navigating && !this.fileMoves.size && !this.importing.has(id) && !this.sourceDrafts[id]
  }
  requireDocumentTarget(target: DocumentEditTarget, allowLiveProposal = false) {
    if (target.instanceId !== this.instanceId || typeof target.documentId !== 'string' || !this.buffers.has(target.documentId))
      throw new Error('The document changed. Request a new proposal before applying changes.')
    const current = this.readDocument(target.documentId, allowLiveProposal)
    if (current.epoch !== target.epoch || current.revision !== target.revision) throw new Error('The document changed. Request a new proposal before applying changes.')
    if (!current.editable) throw new Error('Resolve pending document operations, source drafts or conflicts before applying a proposal.')
    return current
  }
  applyDocumentProposal(proposal: DocumentProposal, available: () => boolean, allowLiveProposal = false): Promise<DocumentEditReceipt> {
    return this.documentOperation(async () => {
      this.requireDocumentTarget(proposal.target, allowLiveProposal)
      const live = !!this.document(proposal.target.documentId)?.liveEditing
      if (!live) await this.reviewExternal(proposal.target.documentId)
      const current = this.requireDocumentTarget(proposal.target, allowLiveProposal)
      if (!available()) throw new Error('This document proposal is no longer available.')
      this.validateIncoming({ path: current.path, version: current.version, document: proposal.after })
      if (live) await this.buffer(current.documentId).applyLiveProposal(proposal.after, current.revision, proposal.id)
      else this.buffer(current.documentId).applyProposal(proposal.after, current.revision, proposal.id)
      return { ...proposal.target, revision: this.buffer(current.documentId).getSnapshot().revision, proposalId: proposal.id }
    })
  }
  undoDocumentEdit(receipt: DocumentEditReceipt, available: () => boolean = () => true, redo = false) {
    return this.documentOperation(async () => {
      this.requireDocumentTarget(receipt, true)
      const live = !!this.document(receipt.documentId)?.liveEditing
      if (!live) await this.reviewExternal(receipt.documentId)
      this.requireDocumentTarget(receipt, true)
      if (!available()) throw new Error('The document changed. Open the extension again.')
      if (live) await this.buffer(receipt.documentId).undoLiveProposal(receipt.proposalId, receipt.revision, redo)
      else this.buffer(receipt.documentId).undoProposal(receipt.proposalId, receipt.revision, redo)
    })
  }
  private documentOperation<T>(run: () => Promise<T>): Promise<T> {
    if (this.holdingAttachments) throw new Error('Wait for the attachment operation to finish.')
    const work = Promise.resolve().then(run)
    this.documentOperations.add(work)
    return work.finally(() => { this.documentOperations.delete(work); if (!this.closed) this.emit() })
  }
  observe() {
    this.observers++
    const poll = () => {
      clearTimeout(this.observationTimer)
      if (!this.observers || this.closed || this.stopping) return
      this.observationTimer = setTimeout(() => { void this.observeOnce().finally(poll) }, 2000)
    }
    const focused = () => { void this.observeOnce(true).finally(poll) }
    if (this.observers === 1) poll()
    window.addEventListener('focus', focused)
    return () => { window.removeEventListener('focus', focused); if (--this.observers === 0) clearTimeout(this.observationTimer) }
  }
  observeOnce(library = false): Promise<void> {
    if (this.observation) return this.observation
    if (this.closed || this.stopping || !this.initialized) return Promise.resolve()
    return this.observation = (async () => {
      const documents = [...this.buffers.values()].map(buffer => buffer.getSnapshot()).filter(state => !state.liveEditing && !state.loading && !state.saving && !state.organizing && !state.uploading).map(state => ({ path: state.current.path, version: state.current.version, documentId: state.current.document.id, createdAt: state.current.document.createdAt }))
      const changed = await this.request<DocumentObservation[]>('notes.observe', { documents })
      if (this.closed || this.stopping) return
      for (const observation of changed) {
        const buffer = [...this.buffers.values()].find(buffer => buffer.getSnapshot().current.path === observation.path)
        if (!buffer) continue
        try {
          if (observation.record) for (const validate of this.incoming) validate(observation.record)
          buffer.observe(observation)
          const current = buffer.getSnapshot().current
          if (current.path !== observation.path) {
            library = true
            const source = this.sourceDrafts[current.document.id]
            if (source) this.sourceDrafts[current.document.id] = { ...source, record: observation.record && sameDocumentContent(source.record.document, observation.record.document)
              ? observation.record : { ...source.record, path: current.path } }
          }
        }
        catch { buffer.observe({ path: observation.path, version: observation.version, error: 'The disk document contains invalid block data. Your version is retained.' }) }
      }
      if (library || Date.now() - this.observedLibraryAt > 15000) { this.observedLibraryAt = Date.now(); await this.refresh(true) }
    })().catch(() => { /* Keep the last versions through a temporary Host outage; guarded writes still apply. */ }).finally(() => { this.observation = undefined; if (!this.closed) this.emit() })
  }
  async reviewExternal(id: string, recovery = false) {
    const buffer = this.buffer(id), state = buffer.getSnapshot()
    const record = await this.request<NoteRecord>('notes.open', { path: state.current.path })
    for (const validate of this.incoming) validate(record)
    buffer.observe({ path: state.current.path, version: state.current.version, ...(record.version !== state.current.version ? { record } : {}) })
    if (recovery && !buffer.getSnapshot().liveEditing) buffer.patch({ external: record, conflict: true })
    return record
  }
  mergeExternal(id: string, choices: Record<string, MergeChoice>, expected: { revision: number; version: string; diskVersion: string }) {
    this.requireAttachmentsFinished(id)
    return this.buffer(id).merge(choices, expected, record => {
      try { for (const validate of this.incoming) validate(record) }
      catch { throw new Error('The combined document contains invalid block data. Save a separate copy to retain your changes.') }
    })
  }
  undoMerge(id: string) { this.buffer(id).undoMerge() }
  commentDraft(id: string, slot: number): DocumentCommentDraft | undefined { return this.commentDrafts[commentDraftKey(id, slot)] }
  keepCommentDraft(draft: DocumentCommentDraft, epoch: number, expected?: DocumentCommentDraft) {
    if (!this.canEditModuleBlock(draft.documentId, epoch, draft.slot)) throw new Error('This document is not available for comments. Return to an editable pane and resolve pending changes.')
    if (expected && this.commentDraft(draft.documentId, draft.slot) !== expected) throw new Error('This comment draft changed. Reopen the document before continuing.')
    validateCommentDraft(draft)
    this.commentDrafts = { ...this.commentDrafts, [commentDraftKey(draft.documentId, draft.slot)]: draft }
    this.emit()
  }
  updateCommentDraftBody(expected: DocumentCommentDraft, body: DocumentBlock[]) {
    // A file error or pane transition can arrive between input and React's next
    // render. Retain this already-owned private input without publishing it or
    // allowing an older composer to overwrite a newer draft. Teardown's final
    // original recovery emission still owns input received while draining.
    if (this.closed) throw new Error('The editor has stopped.')
    if (this.commentDraft(expected.documentId, expected.slot) !== expected) throw new Error('This comment draft changed. Reopen the document before continuing.')
    validateCommentBody(body, true)
    const next = { ...expected, body }
    this.commentDrafts = { ...this.commentDrafts, [commentDraftKey(next.documentId, next.slot)]: next }; this.emit()
    return next
  }
  updateCommentDraftReplacements(expected: DocumentCommentDraft, replacements?: string[]) {
    if (this.closed) throw new Error('The editor has stopped.')
    if (this.commentDraft(expected.documentId, expected.slot) !== expected) throw new Error('This comment draft changed. Reopen the document before continuing.')
    const next = { ...expected }
    if (replacements) next.replacements = replacements
    else delete next.replacements
    validateCommentDraft(next)
    this.commentDrafts = { ...this.commentDrafts, [commentDraftKey(next.documentId, next.slot)]: next }; this.emit()
    return next
  }
  updateCommentDraftBlocks(expected: DocumentCommentDraft, blocks: DocumentBlock[]) {
    if (this.closed) throw new Error('The editor has stopped.')
    if (this.commentDraft(expected.documentId, expected.slot) !== expected || !expected.blockSuggestion) throw new Error('This comment draft changed. Reopen the document before continuing.')
    const next = { ...expected, blockSuggestion: { ...expected.blockSuggestion, blocks } }
    validateCommentDraft(next)
    this.commentDrafts = { ...this.commentDrafts, [commentDraftKey(next.documentId, next.slot)]: next }; this.emit()
    return next
  }
  discardCommentDraft(id: string, slot: number) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    this.commentDrafts = { ...this.commentDrafts }; delete this.commentDrafts[commentDraftKey(id, slot)]; this.emit()
  }
  otherCommentDraft(id: string, slot: number) {
    const other = 1 - slot, index = this.paneSlots.indexOf(other)
    return index >= 0 && this.panes[index] === id && !this.sourceSlots.includes(other) ? undefined : this.commentDraft(id, other)
  }
  continueOtherCommentDraft(id: string, slot: number, epoch: number) {
    const draft = this.otherCommentDraft(id, slot)
    if (!draft || this.commentDraft(id, slot)) throw new Error('Finish or discard the current comment first.')
    if (!this.canEditModuleBlock(id, epoch, slot)) throw new Error('This document is not available for comments. Return to an editable pane and resolve pending changes.')
    const next = { ...this.commentDrafts }; delete next[commentDraftKey(id, draft.slot)]
    next[commentDraftKey(id, slot)] = { ...draft, slot }; this.commentDrafts = next; this.emit()
  }
  sourceDraft(id: string): DocumentSourceDraft { return this.sourceDrafts[id] ?? { record: this.buffer(id).getSnapshot().current, text: documentSource(this.buffer(id).getSnapshot().current.document) } }
  keepSourceDraft(id: string, draft: DocumentSourceDraft) {
    if (this.holdingAttachments) throw new Error('Wait for the attachment operation to finish.')
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    validateSourceDraft(draft)
    if (draft.record.document.id !== id) throw new Error('The document identity changed outside this editor.')
    this.sourceDrafts = { ...this.sourceDrafts }
    if (draft.text === documentSource(draft.record.document)) delete this.sourceDrafts[id]
    else this.sourceDrafts[id] = draft
    this.emit()
  }
  discardSourceDraft(id: string) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    this.sourceDrafts = { ...this.sourceDrafts }; delete this.sourceDrafts[id]; this.emit()
  }
  applySource(id: string, draft: DocumentSourceDraft) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    this.requireAttachmentsFinished(id)
    const buffer = this.buffer(id), state = buffer.getSnapshot()
    if (!sameDocumentContent(state.current.document, draft.record.document)) throw new Error('The document changed. Reopen its source before applying changes.')
    const document = parseDocumentSource(draft.text, state.current.document)
    try { for (const validate of this.incoming) validate({ ...state.current, document }) }
    catch { throw new Error('This document contains invalid block data. Its source file has not been changed.') }
    if (!sameDocumentContent(document, state.current.document)) buffer.applySource(document, state.revision)
    this.discardSourceDraft(id)
  }
  undoSource(id: string) { this.buffer(id).undoSource() }
  editMetadata(id: string, expected: DocumentMetadata, value: DocumentMetadata, field = '') {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    this.buffer(id).editMetadata(expected, value, field)
  }
  undoMetadata(id: string, redo = false) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    this.buffer(id).undoMetadata(redo)
  }
  metadataHistory(id: string) { return this.buffer(id).metadataHistory() }
  async reusable(id: string, version?: string): Promise<NoteRecord> {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (this.buffers.has(id)) {
      this.requireAttachmentsFinished(id); this.requireSourceFinished(id); await this.flush(id)
      if (this.buffer(id).getSnapshot().dirty) throw new Error('Save or resolve this reusable document before using it.')
    }
    const record = await this.request<NoteRecord>('notes.resolveLink', { id })
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (!record.document.reuse || version && record.version !== version) throw new Error('The reusable content changed. Select it again to refresh the preview.')
    return record
  }
  async saveReusable(id: string, kind: ReuseKind, title: string, selection?: string[]) {
    this.requireAttachmentsFinished(id); this.requireSourceFinished(id)
    const source = this.buffer(id).getSnapshot().current.document
    const document = captureReusable(source, kind, selection)
    return this.create(title, this.getSnapshot().libraryFolders[0]!, document, false)
  }
  async useTemplate(id: string, version: string, title: string, folder = this.getSnapshot().libraryFolders[0]!) {
    const record = await this.reusable(id, version)
    return this.create(title, folder, instantiateTemplate(record.document))
  }
  private requireSourceFinished(id: string) { if (this.sourceDrafts[id]) throw new Error('Apply or discard this document source draft before closing or organizing the document.') }
  document(id: string) { return this.buffers.get(id)?.getSnapshot() }
  failViews(id: string) { this.buffer(id).patch({ conflict: true, error: 'Document views could not synchronize. Save a separate copy or reload the document.' }) }
  private nativePane() { return this.sourceSlots.includes(this.paneSlots[this.activePane]!) && !this.sourceSlots.includes(this.paneSlots[1 - this.activePane]!) && this.panes.length > 1 ? 1 - this.activePane : this.activePane }
  private selected() { const pane = this.nativePane(); return this.sourceSlots.includes(this.paneSlots[pane]!) ? undefined : this.panes[pane] }
  private buffer(id = this.selected()) {
    const buffer = id && this.buffers.get(id)
    if (!buffer) throw new Error('This document view is no longer active. Reopen it before editing.')
    return buffer
  }
  recoveryDraft(): DocumentRecovery {
    const documents = [...this.buffers.values()].filter(buffer => buffer.getSnapshot().dirty).map(buffer => buffer.getSnapshot().current).concat(this.recoveryExtra)
    const current = documents.find(record => record?.document?.id === this.selected()) ?? documents[0]
    const bases = Object.fromEntries([...this.buffers.values()].map(buffer => buffer.getSnapshot()).filter(state => state.dirty && state.base).map(state => [state.current.document.id, state.base!]))
    const sources = { ...this.sourceRecoveryExtra, ...this.sourceDrafts }
    const commentDrafts = { ...this.commentRecoveryExtra, ...this.commentDrafts }
    return { ...(Object.keys(commentDrafts).length ? { commentDrafts } : {}), dirty: documents.length > 0 || Object.keys(sources).length > 0 || Object.keys(commentDrafts).length > 0, ...(current ? { current } : {}), documents, ...(Object.keys(bases).length ? { bases } : {}), ...(Object.keys(sources).length ? { sources } : {}) }
  }
  private recoveryJson(value: DocumentRecovery) {
    const { bases, sources, ...body } = value
    const parts = [JSON.stringify(body).slice(0, -1)]
    if (bases) {
      // Saved merge bases are immutable and usually unchanged between keys.
      // Reuse their standard JSON only for the readback comparison. The original
      // Store still receives and synchronously persists the complete plain value.
      const entries = Object.entries(bases).map(([id, record]) => {
        let json = this.recoveryBases.get(record)
        if (json === undefined) { json = JSON.stringify(record); this.recoveryBases.set(record, json) }
        return JSON.stringify(id) + ':' + json
      })
      parts.push(',"bases":{', entries.join(','), '}')
    }
    if (sources) parts.push(',"sources":', JSON.stringify(sources))
    parts.push('}')
    return parts.join('')
  }
  private emit = () => {
    const pending = this.recoveryDraft()
    let durable = !pending.dirty
    if (!this.hydrating) {
      // V2 restores every draft from documents; current is a legacy duplicate.
      // Keep the public fallback intact, but do not persist a second full copy.
      const value = { ...pending }; delete value.current
      const previous = this.recoveryEncoding
      // Records and source drafts are immutable snapshots. Status-only emissions
      // must not serialize or synchronously write the same large recovery again.
      const changed = !previous || previous.value.dirty !== value.dirty
        || !shallowEqual(previous.value.documents, value.documents)
        || !shallowEqual(previous.value.bases, value.bases)
        || !shallowEqual(previous.value.sources, value.sources)
        || !shallowEqual(previous.value.commentDrafts, value.commentDrafts)
      let encoded: typeof previous
      try { encoded = changed ? { value, json: this.recoveryJson(value) } : previous } catch {}
      this.recoveryEncoding = encoded
      let stored: string | null | undefined
      try { stored = localStorage.getItem(this.recoveryKey) } catch {}
      if (!encoded || changed || stored !== encoded.json) {
        // A fresh root also retries a failed original-Store write. Never trust a
        // cached acknowledgement after another window removes/corrupts storage.
        this.recovery.set({ ...(encoded?.value ?? value) })
        try { stored = localStorage.getItem(this.recoveryKey) } catch { stored = undefined }
      }
      durable ||= !!encoded && stored === encoded.json
    }
    for (const buffer of this.buffers.values()) {
      const state = buffer.getSnapshot(), next = !state.dirty || durable
      if (state.durable !== next) buffer.patch({ durable: next }, false)
    }
    const previous = this.getSnapshot(), current = this.selected() ? this.document(this.selected()!) : undefined
    const summaries = new Map(previous.notes.filter(note => insideLibrary(note.path, previous.libraryFolders)).map(note => [note.id, note]))
    for (const buffer of this.buffers.values()) {
      const state = buffer.getSnapshot(), record = state.current, { document, path } = record
      const before = this.published.get(document.id), cached = this.summaryCache.get(document.id)
      // A background save advances the version after its canvas has unmounted.
      // Keep its position tied to the new saved version, but never bless positions
      // across an external reload (which changes the editing generation).
      if (before?.saving && before.epoch === state.epoch && before.current.version !== record.version) {
        const views = this.views.getSnapshot()
        if (views) this.views.set({ ...views, tabs: views.tabs.map(tab => tab.id === document.id ? { ...tab, ...(tab.position ? { position: { ...tab.position, version: record.version } } : {}), ...(tab.positions ? { positions: Object.fromEntries(Object.entries(tab.positions).map(([slot, position]) => [slot, { ...position, version: record.version }])) } : {}) } : tab) })
      }
      const visible = insideLibrary(path, previous.libraryFolders)
      if (cached?.record === record) { if (visible) summaries.set(document.id, cached.summary) }
      else {
        const summary = { id: document.id, path, title: document.title, updatedAt: document.updatedAt, tags: document.tags, ...(document.reuse ? { reuse: document.reuse } : {}), excerpt: state.dirty && cached ? cached.summary.excerpt : documentText(document.blocks).slice(0, 240) }
        this.summaryCache.set(document.id, { record, summary }); if (visible) summaries.set(document.id, summary)
      }
      this.published.set(document.id, state)
    }
    this.state.set({ ...previous, current: current?.current, dirty: current?.dirty ?? false, saving: current?.saving ?? false,
      loading: this.navigating || this.refreshing > 0 || !!current?.loading, organizing: current?.organizing ?? false,
      error: current?.error ?? '', conflict: current?.conflict ?? false, recovery: current?.recovery ?? false, durable: current?.durable ?? true,
      revision: current?.revision ?? 0, epoch: current?.epoch ?? 0, anyDirty: pending.dirty, allDurable: durable,
      notes: [...summaries.values()], documents: Object.fromEntries([...this.buffers].map(([id, buffer]) => [id, buffer.getSnapshot()])),
      listErrors: [...new Set([...previous.listErrors, ...this.recoveryErrors])],
      panes: [...this.panes], paneSlots: [...this.paneSlots], activePane: this.activePane, sourceSlot: this.sourceSlot, sourceSlots: [...this.sourceSlots], pendingPane: this.navigatingPane, pendingUploads: [...this.buffers.values()].reduce((sum, buffer) => sum + buffer.getSnapshot().uploading, 0),
      sourceDrafts: this.sourceDrafts, commentDrafts: this.commentDrafts,
      openDocuments: this.tabs.map(tab => { const value = this.document(tab.id); return { ...tab, path: value?.current.path ?? tab.path, title: value?.current.document.title ?? tab.title, epoch: value?.epoch ?? 0, dirty: !!value?.dirty || !!this.sourceDrafts[tab.id], saving: value?.saving ?? false, error: value?.error ?? '' } }) })
    if (!this.hydrating && this.initialized) this.rememberViews()
  }
  private rememberViews() {
    const state = this.getSnapshot(), previous = this.views.getSnapshot(), positions = new Map(previous?.tabs.map(tab => [tab.id, { position: tab.position, positions: tab.positions }]))
    const next: SavedDocumentViews = { tabs: state.openDocuments.map(({ id, path, pinned }) => ({ id, path, pinned, ...positions.get(id) })),
      ...(this.selected() ? { selected: this.selected() } : {}), ...(this.panes.length > 1 ? { panes: this.panes.map(id => id ?? null), activePane: this.activePane } : {}), slots: [...this.paneSlots], ...(this.sourceSlots.length ? { sourceSlots: [...this.sourceSlots], ...(this.sourceSlot !== undefined ? { sourceSlot: this.sourceSlot } : {}) } : {}), ...(Object.keys(state.reading).length ? { reading: state.reading } : {}) }
    if (JSON.stringify(previous) !== JSON.stringify(next)) this.views.set(next)
  }
  position(id: string, slot = this.paneSlots[this.nativePane()]!) { const tab = this.views.getSnapshot()?.tabs.find(tab => tab.id === id); return tab?.positions?.[slot] ?? tab?.position }
  setReading(reading: boolean, slot = this.paneSlots[this.nativePane()]!) {
    if (this.closed || this.stopping || !this.paneSlots.includes(slot)) return
    const modes = { ...this.getSnapshot().reading }
    if (reading) modes[slot] = true
    else delete modes[slot]
    this.state.set({ ...this.getSnapshot(), reading: modes }); this.emit()
  }
  rememberPosition(id: string, position: Omit<DocumentPosition, 'version'>, slot = this.paneSlots[this.nativePane()]!) {
    const record = this.document(id)?.current, views = this.views.getSnapshot()
    if (record && views) this.views.set({ ...views, tabs: views.tabs.map(tab => tab.id === id ? { ...tab, position: { ...position, version: record.version }, positions: { ...tab.positions, [slot]: { ...position, version: record.version } } } : tab) })
  }
  private add(record: NoteRecord, recovered = false, base?: NoteRecord) {
    const id = record.document.id
    if (this.buffers.has(id)) return this.buffers.get(id)!
    const buffer = new DocumentBuffer(record, ++this.generation, this.request, this.emit, recovered, base, this.info.privateDraft ? 'private' : this.info.documentOnly ? 'live' : 'host')
    this.buffers.set(id, buffer)
    if (!this.tabs.some(tab => tab.id === id)) this.tabs.push({ id, path: record.path, title: record.document.title, pinned: false })
    return buffer
  }
  private show(id: string, pane = this.nativePane(), visit = true) {
    this.activePane = Math.max(0, Math.min(pane, this.panes.length - 1)); this.panes[this.activePane] = id
    this.sourceSlots = this.sourceSlots.filter(slot => slot !== this.paneSlots[this.activePane])
    this.surface('document')
    if (visit) this.visit(id)
    this.emit()
  }
  activatePane(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.panes.length || index === this.activePane) return
    this.activePane = index; this.surface(this.sourceSlots.includes(this.paneSlots[index]!) ? 'source' : 'document'); this.emit()
  }
  split() {
    if (this.closed || this.stopping || this.panes.length > 1) return
    if (this.getSnapshot().navigation.surface === 'source') this.sourceSlots = [this.paneSlots[0]!]
    this.panes.push(undefined); this.paneSlots.push(this.paneSlots.includes(0) ? 1 : 0); this.activePane = 1
    this.surface('document'); this.emit()
  }
  showInOtherPane() {
    const id = this.selected()
    if (!id || this.closed || this.stopping || this.navigating) return
    const other = this.panes.length === 1 ? 1 : 1 - this.activePane
    if (this.panes.length === 1) this.split()
    this.show(id, other, false)
  }
  closePane(index: number) {
    if (this.closed || this.stopping || this.navigating || this.panes.length < 2 || ![0, 1].includes(index)) return
    const surface = this.sourceSlots.includes(this.paneSlots[1 - index]!) ? 'source' : 'document'
    const reading = { ...this.getSnapshot().reading }; delete reading[this.paneSlots[index]!]
    this.state.set({ ...this.getSnapshot(), reading })
    this.panes.splice(index, 1); this.paneSlots.splice(index, 1); this.sourceSlots = []; this.activePane = 0; this.surface(surface); this.emit()
  }
  togglePinned(id: string) { this.tabs = this.tabs.map(tab => tab.id === id ? { ...tab, pinned: !tab.pinned } : tab); this.emit() }
  private forget(id: string) {
    this.buffers.get(id)?.retire(); this.buffers.delete(id); this.published.delete(id); this.summaryCache.delete(id); this.tabs = this.tabs.filter(tab => tab.id !== id)
    this.panes = this.panes.map(value => value === id ? undefined : value); this.emit()
  }
  async closeDocument(id: string) {
    this.buffer(id).requireOrdinary()
    this.requireSourceFinished(id)
    const tab = this.tabs.find(tab => tab.id === id)
    if (!tab) return
    if (tab.pinned) throw new Error('Unpin the document before closing it.')
    if (this.closed || this.stopping || this.navigating || this.document(id)?.loading) throw new Error('Wait for the current document operation.')
    const buffer = this.buffers.get(id)
    this.requireAttachmentsFinished(id)
    await buffer?.flush()
    if (buffer?.getSnapshot().dirty) throw new Error('Resolve the current save before closing this document.')
    const sourceOnly = this.panes.length === 1 && this.getSnapshot().navigation.surface === 'source'
    const pane = sourceOnly ? -1 : this.panes.findIndex((value, index) => value === id && !this.sourceSlots.includes(this.paneSlots[index]!)), index = this.tabs.indexOf(tab)
    const next = [...this.tabs.slice(index + 1), ...this.tabs.slice(0, index).reverse()].find(tab => !this.panes.includes(tab.id))
    this.forget(id)
    if (pane >= 0 && next) await this.open(next.path, true, pane)
  }
  initialize() { return this.initialization ??= this.initializeOnce() }
  private async initializeOnce() {
    if (this.closed || this.initialized && this.buffers.size) return
    this.hydrating = true
    const savedViews = this.views.getSnapshot(), records = this.recoveredRecords
    try {
      await this.refresh()
      if (this.closed) return
      for (const id of this.recoveredSourceOnly) {
        try { await this.buffer(id).reload(++this.generation) }
        catch (error) { this.buffer(id).patch({ error: String(error), conflict: true }) }
      }
      this.recoveredSourceOnly.clear()
      if (savedViews) for (const saved of savedViews.tabs) {
        const summary = this.getSnapshot().notes.find(note => note.id === saved.id)
        const existing = this.tabs.find(tab => tab.id === saved.id)
        if (existing) existing.pinned = saved.pinned
        else if (summary) this.tabs.push({ id: saved.id, path: summary.path, title: summary.title, pinned: saved.pinned })
        else try {
          const record = await this.request<NoteRecord>('notes.open', { path: saved.path })
          if (record.document.id !== saved.id) throw new Error('The document identity changed outside this editor.')
          this.tabs.push({ id: saved.id, path: record.path, title: record.document.title, pinned: saved.pinned })
        } catch (error) { this.state.set({ ...this.getSnapshot(), listErrors: [...this.getSnapshot().listErrors, String(error)] }) }
      }
      const recovered = records.find(record => record?.document?.id && this.buffers.has(record.document.id))
      const state = this.getSnapshot(), selected = savedViews?.selected ?? recovered?.document.id ?? state.navigation.trail[state.navigation.cursor] ?? state.navigation.recents[0]
      const defaults = this.tabs.find(tab => tab.id === selected)?.id ?? this.tabs[0]?.id
      const savedPanes = savedViews?.panes
      this.panes = savedPanes?.length === 2 ? savedPanes.map(id => id && this.tabs.some(tab => tab.id === id) ? id : undefined) : [defaults]
      this.paneSlots = savedViews?.slots ? [...savedViews.slots] : this.panes.map((_, index) => index)
      this.activePane = savedPanes?.length === 2 && savedViews?.activePane === 1 ? 1 : 0
      this.sourceSlots = savedPanes?.length === 2 ? savedViews?.sourceSlots ?? (savedViews?.sourceSlot !== undefined ? [savedViews.sourceSlot] : []) : []
      if (this.sourceSlots.length) this.surface(this.sourceSlots.includes(this.paneSlots[this.activePane]!) ? 'source' : 'document')
      if (!savedViews && !this.tabs.length && state.notes[0]) await this.open(state.notes[0].path)
      else for (let index = 0; index < this.panes.length; index++) {
        const id = this.panes[index], tab = this.tabs.find(tab => tab.id === id)
        if (tab && !this.buffers.has(tab.id)) {
          try { const record = await this.request<NoteRecord>('notes.open', { path: tab.path }); if (record.document.id !== tab.id) throw new Error('The document identity changed outside this editor.'); this.add(record) }
          catch (error) { this.state.set({ ...this.getSnapshot(), listErrors: [...this.getSnapshot().listErrors, String(error)] }); this.panes[index] = undefined }
        }
      }
      if (!this.selected() && recovered) this.panes[this.nativePane()] = recovered.document.id
    } finally { this.hydrating = false; if (!this.closed) this.initialized = true; this.emit() }
    await Promise.all([...this.buffers.values()].map(async buffer => {
      const current = buffer.getSnapshot()
      if (current.recovery) {
        try {
          if (this.info.sharingSync && !this.info.documentOnly && await this.request<boolean>('sharing.document', { path: current.current.path, documentId: current.current.document.id })) {
            if (!this.closed && !this.stopping) {
              await this.reviewExternal(current.current.document.id, true)
              buffer.patch({ error: 'Review the recovered shared draft before joining live editing.' })
            }
          } else await buffer.recover()
        } catch (error) { buffer.patch({ conflict: true, error: error instanceof Error ? error.message : String(error) }) }
      }
      if (!this.closed && !this.stopping) await this.retryAttachments(buffer.getSnapshot().current.document.id)
    }))
    for (const id of this.buffers.keys()) await this.resumeShared(id)
  }
  adoptLibraryFolders(value: unknown, excluded?: unknown) {
    if (this.closed || this.stopping) return
    try {
      const folders = libraryFolders(value), exclusions = markdownExcludedPaths(excluded)
      if (!this.libraryConfigurationError && JSON.stringify(folders) === JSON.stringify(this.getSnapshot().libraryFolders) && JSON.stringify(exclusions) === JSON.stringify(this.getSnapshot().markdownExcludedPaths ?? [])) return
      this.libraryConfigurationError = false
      this.state.set({ ...this.getSnapshot(), libraryFolders: folders, folders, markdownExcludedPaths: exclusions, markdown: this.getSnapshot().markdown?.filter(note => !markdownExcluded(note.path, exclusions)) })
      void this.refresh(true)
    } catch (error) {
      this.libraryConfigurationError = true
      this.refreshTicket++
      this.state.set({ ...this.getSnapshot(), listErrors: [String(error)] })
    }
  }
  async refresh(background = false) {
    const ticket = ++this.refreshTicket
    if (!background) { this.refreshing++; this.emit() }
    try {
      const result = await this.request<{ notes: NoteSummary[]; markdown?: NoteSummary[]; libraryFolders?: string[]; folders?: string[]; errors: { path: string; message: string }[] }>('notes.list')
      if (!this.closed && ticket === this.refreshTicket) this.state.set({ ...this.getSnapshot(), notes: result.notes, markdown: result.markdown ?? [], libraryFolders: result.libraryFolders ?? this.getSnapshot().libraryFolders, folders: result.folders ?? this.getSnapshot().libraryFolders, listErrors: result.errors.map(row => row.path + ': ' + row.message) })
    } catch (error) { if (!this.closed && ticket === this.refreshTicket) this.state.set({ ...this.getSnapshot(), listErrors: [...this.getSnapshot().listErrors, String(error)] }) }
    finally { if (!background) this.refreshing--; this.emit() }
  }
  private navigate(value: DocumentNavigation) { this.navigation.set(value); this.state.set({ ...this.getSnapshot(), navigation: value }); this.emit() }
  private surface(surface: 'document' | 'source') {
    if (this.getSnapshot().navigation.surface === surface) return
    const navigation = { ...this.getSnapshot().navigation, surface }
    this.navigation.set(navigation); this.state.set({ ...this.getSnapshot(), navigation })
  }
  selectSurface(surface: 'document' | 'source') {
    if (this.closed || this.stopping) return
    if (this.panes.length > 1) {
      if (surface === 'source') {
        if (!this.sourceSlots.length) this.sourceSlots = [this.paneSlots[this.activePane]!]
        else if (!this.sourceSlots.includes(this.paneSlots[this.activePane]!)) this.activePane = this.paneSlots.indexOf(this.sourceSlots[0]!)
      } else {
        this.activePane = this.nativePane()
        this.sourceSlots = this.sourceSlots.filter(slot => slot !== this.paneSlots[this.activePane])
      }
    }
    this.surface(surface); this.emit()
  }
  showSource(slot = this.paneSlots[this.activePane]!, otherPane = false) {
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    const origin = this.paneSlots.indexOf(slot)
    if (origin < 0) throw new Error('This document view is no longer active. Reopen it before editing.')
    if (otherPane && this.panes.length === 1) this.split()
    this.activePane = otherPane ? 1 - origin : origin
    const target = this.paneSlots[this.activePane]!
    if (this.panes.length > 1 && !this.sourceSlots.includes(target)) this.sourceSlots.push(target)
    this.surface('source'); this.emit()
    return target
  }
  private visit(id: string) {
    const navigation = this.getSnapshot().navigation
    const trail = navigation.trail[navigation.cursor] === id ? navigation.trail.slice(0) : [...navigation.trail.slice(0, navigation.cursor + 1), id].slice(-100)
    this.navigate({ ...navigation, trail, cursor: navigation.trail[navigation.cursor] === id ? navigation.cursor : trail.length - 1, recents: [id, ...navigation.recents.filter(previous => previous !== id)].slice(0, 100) })
  }
  toggleFavorite(id: string) {
    if (!this.libraryEntries().some(note => note.id === id)) return
    const navigation = this.getSnapshot().navigation
    this.navigate({ ...navigation, favorites: navigation.favorites.includes(id) ? navigation.favorites.filter(previous => previous !== id) : [...navigation.favorites, id] })
  }
  canTravel(direction: -1 | 1) {
    const state = this.getSnapshot(), navigation = state.navigation
    for (let index = navigation.cursor + direction; index >= 0 && index < navigation.trail.length; index += direction)
      if (this.libraryEntries().some(note => note.id === navigation.trail[index])) return true
    return false
  }
  async travel(direction: -1 | 1, openFile?: (path: string) => Promise<boolean>) {
    if (direction !== -1 && direction !== 1) throw new Error('Invalid document navigation direction.')
    const navigation = this.getSnapshot().navigation
    for (let index = navigation.cursor + direction; index >= 0 && index < navigation.trail.length; index += direction) {
      const note = this.libraryEntries().find(note => note.id === navigation.trail[index])
      if (!note) continue
      const file = libraryFilePath(note.id)
      if (file && !openFile) continue
      const opened = file ? await openFile!(file) : (await this.open(note.path, false), this.getSnapshot().current?.document.id === note.id)
      if (opened) this.navigate({ ...this.getSnapshot().navigation, trail: navigation.trail, cursor: index, recents: [note.id, ...navigation.recents.filter(id => id !== note.id)].slice(0, 100) })
      return
    }
  }
  private searchArguments(query: LibraryQuery) {
    // Original Harness calls carry JSON only. Clearing an optional filter must
    // omit its key, not send an own property whose value is undefined.
    const args = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined))
    if (query.propertyDate && typeof query.propertyDate === 'object' && !Array.isArray(query.propertyDate)) {
      args.propertyDate = Object.fromEntries(Object.entries(query.propertyDate).filter(([, value]) => value !== undefined))
    }
    return args
  }
  search(query: LibraryQuery) { return this.request<LibraryResult>('notes.search', this.searchArguments(query)) }
  coordinateBlockTransfers(guard: NonNullable<DocumentSession['transferGuard']>) { this.transferGuard = guard }
  coordinateRemoval(coordinator: NonNullable<DocumentSession['removalCoordinator']>) { this.removalCoordinator = coordinator }
  coordinateLibraryMoves(guard: NonNullable<DocumentSession['libraryMoveGuard']>) { this.libraryMoveGuard = guard }
  previewExternalFolder(from: string, to: string) {
    return this.documentOperation(async () => {
      await this.flushAll()
      return this.request<LibraryMovePreview>('library.previewExternalFolder', { from, to })
    })
  }
  previewExternalMove(from: string, to: string, version: string, rebase: boolean) {
    return this.documentOperation(async () => {
      await this.flushAll()
      // A read-only preview retains the source owner's captured revision. The
      // original move guard coordinates all affected editors when applying it.
      return this.request<LibraryMovePreview>('library.previewExternalMove', { from, to, version, rebase })
    })
  }
  previewLibraryMove(paths: string[], folder: string) {
    return this.documentOperation(async () => {
      await this.flushAll()
      const run = () => this.request<LibraryMovePreview>('library.previewMove', { paths, folder })
      return this.transferGuard ? this.transferGuard(paths, run) : run()
    })
  }
  previewFolderMove(from: string, to: string, sourcePaths: string[]) {
    return this.documentOperation(async () => {
      await this.flushAll()
      const paths = [...new Set([...this.libraryEntries().map(row => row.path), ...sourcePaths])]
      const run = () => this.request<LibraryMovePreview>('library.previewFolderMove', { from, to })
      return this.transferGuard ? this.transferGuard(paths, run) : run()
    })
  }
  previewAttachmentRename(path: string, version: string, name: string, sourcePaths: string[]) {
    return this.documentOperation(async () => {
      await this.flushAll()
      const paths = [...new Set([...this.libraryEntries().map(row => row.path), ...sourcePaths])]
      const run = () => this.request<LibraryMovePreview>('library.previewAttachmentRename', { path, version, name })
      return this.transferGuard ? this.transferGuard(paths, run) : run()
    })
  }
  applyLibraryMove(plan: LibraryMovePreview, resume = false) {
    return this.documentOperation(async () => {
      const paths = [...plan.files.map(row => row.path), ...plan.locations.map(row => row.to), ...plan.folder?.entries.flatMap(row => [row.path, row.destination]) ?? [], ...plan.attachment ? [plan.attachment.from, plan.attachment.to] : []]
      const operation = () => this.guardFileMove(paths, async () => {
        const result = await this.request<LibraryMoveResult>(resume ? 'library.resumeMove' : 'library.applyMove', { key: plan.key })
        for (const move of result.moved) {
          if (move.kind === 'markdown') { this.movedFile(move.from, move.to); continue }
          const buffer = this.buffers.get(move.documentId)
          if (!buffer) continue
          const before = buffer.getSnapshot()
          // Change the path before the final observation; an old path may now
          // belong to an unrelated file. Failed reads retain a visible conflict.
          buffer.patch({ current: { ...before.current, path: move.to }, base: { ...(before.base ?? before.current), path: move.to }, conflict: true, error: 'The moved file could not be refreshed. Reload it or open file move recovery.' })
          try {
            const record = await this.request<NoteRecord>('notes.open', { path: move.to })
            await buffer.refresh(record, ++this.generation)
          } catch { /* The moved path and retained content remain recoverable. */ }
        }
        return result
      })
      const result = await (this.libraryMoveGuard ? this.libraryMoveGuard(plan, operation, resume) : operation())
      await this.refresh(); return result
    })
  }
  libraryMoveRecoveries() { return this.request<{ entries: LibraryMoveRecovery[]; errors: string[] }>('library.moveRecoveries') }
  libraryMoveOriginal(key: string, index: number) { return this.request<{ path: string; text: string; captured: boolean }>('library.moveOriginal', { key, index }) }
  async capturedLibraryMove(key: string, index: number) {
    const chunks: Uint8Array<ArrayBuffer>[] = []; let offset = 0, version: string | undefined
    do {
      const result = await this.request<{ data: string; bytes: number; version: string }>('library.moveCaptured', { key, index, offset, length: 512 * 1024 })
      if (version && result.version !== version) throw new Error('The captured original changed while reading. Try again.')
      version = result.version
      const data = Uint8Array.from(atob(result.data), char => char.charCodeAt(0)); chunks.push(data); offset += data.length
      if (offset >= result.bytes) return new Blob(chunks, { type: 'application/octet-stream' })
      if (!data.length) throw new Error('The captured original changed while reading. Try again.')
    } while (true)
  }
  async folderMoveOriginal(key: string, index: number, captured: boolean) {
    const chunks: Uint8Array<ArrayBuffer>[] = []; let offset = 0, version: string | undefined
    do {
      const result = await this.request<{ data: string; bytes: number; version: string }>('library.folderMoveOriginal', { key, index, captured, offset, length: 512 * 1024 })
      if (version && result.version !== version) throw new Error('The captured original changed while reading. Try again.')
      version = result.version
      const data = Uint8Array.from(atob(result.data), char => char.charCodeAt(0)); chunks.push(data); offset += data.length
      if (offset >= result.bytes) return new Blob(chunks, { type: 'application/octet-stream' })
      if (!data.length) throw new Error('The captured original changed while reading. Try again.')
    } while (true)
  }
  previewTrashSelection(paths: string[]) {
    return this.documentOperation(async () => {
      for (const buffer of this.buffers.values()) if (paths.includes(buffer.getSnapshot().current.path)) {
        const id = buffer.getSnapshot().current.document.id
        this.requireSourceFinished(id); this.requireAttachmentsFinished(id); await this.flush(id)
      }
      await this.removalCoordinator?.prepare(paths)
      return this.guardFileMove(paths, () => this.request<TrashSelectionFile[]>('library.previewTrash', { paths }))
    })
  }
  trashSelection(files: TrashSelectionFile[]) {
    return this.documentOperation(async () => {
      const paths = files.map(file => file.path)
      const run = () => this.guardFileMove(paths, async () => {
        const result = await this.request<TrashSelectionResult>('library.trashSelection', { files })
        for (const file of result.removed) if (this.buffers.has(file.documentId)) this.forget(file.documentId)
        // Native selections cannot reappear through retained summary buffers.
        this.state.set({ ...this.getSnapshot(), notes: this.getSnapshot().notes.filter(note => !result.removed.some(file => file.path === note.path)), markdown: this.getSnapshot().markdown?.filter(note => !result.removed.some(file => file.path === note.path)) })
        return result
      })
      const result = await (this.removalCoordinator ? this.removalCoordinator.guard(paths, run) : run())
      await this.refresh(); return result
    })
  }
  previewBlockTransfer(source: DocumentEditTarget, ids: string[], destination: string, kind: 'copy' | 'move', after?: string | null) {
    return this.documentOperation(async () => {
      const before = this.readDocument(source.documentId)
      if (source.instanceId !== this.instanceId || source.epoch !== before.epoch || source.revision !== before.revision) throw new Error('The document changed. Preview the transfer again.')
      await this.flushAll()
      const current = this.requireDocumentTarget(source)
      if (current.dirty) throw new Error('Save or resolve the affected documents before moving this file.')
      const target = await this.request<NoteRecord>('notes.open', { path: destination })
      this.requireDocumentTarget(source)
      const value = await this.request<BlockTransferPreview>('notes.previewBlockTransfer', { kind, source: current.path, sourceVersion: current.version,
        destination, destinationVersion: target.version, ids, ...(after !== undefined ? { after } : {}) })
      this.requireDocumentTarget(source)
      for (const record of value.documents) this.validateIncoming(record)
      this.blockTransferPreview = { value, source: { ...source } }
      return value
    })
  }
  blockTransferHistory() { return this.request<{ entries: BlockTransferStatus[]; errors: { path: string; message: string }[] }>('notes.blockTransferHistory') }
  /** A native block drop uses the same guarded transfer as the menu. Same-note
   * panes use the original document edit/undo owner instead of a file transfer. */
  dropDocumentBlocks(source: DocumentEditTarget, destination: DocumentEditTarget, ids: string[], position: Pick<BlockTransferRequest, 'parent' | 'after'>, kind: 'copy' | 'move', available: () => void): Promise<DocumentDropResult> {
    return this.documentOperation(async () => {
      const check = () => {
        available()
        for (const target of [source, destination]) {
          const current = this.readDocument(target.documentId)
          if (target.instanceId !== current.instanceId || target.epoch !== current.epoch || target.revision !== current.revision || current.conflict)
            throw new Error('The document changed. Preview the transfer again.')
        }
      }
      check(); await this.flushAll(); check()
      const from = this.requireDocumentTarget(source), to = this.requireDocumentTarget(destination)
      if (from.dirty || to.dirty) throw new Error('Save or resolve the affected documents before moving this file.')
      if (!['copy', 'move'].includes(kind) || !ids.length || ids.length > 10000 || new Set(ids).size !== ids.length || ids.some(id => !findDocumentBlock(from.document.blocks, id)))
        throw new Error('Choose the blocks to transfer.')
      if (from.documentId === to.documentId) {
        const blocks = kind === 'copy' ? reusableBlocks(from.document, from.documentId, selectedRoots(from.document.blocks, new Set(ids)), false) : []
        const operations: DocumentOperation[] = [kind === 'copy' ? { kind: 'insert', blocks, ...position } : { kind: 'move', ids, ...position }]
        const proposal: DocumentProposal = { id: crypto.randomUUID(), target: source, summary: kind === 'copy' ? 'Copy blocks' : 'Move blocks', createdAt: new Date().toISOString(),
          before: from.document, after: editDocument(from.document, operations), operations }
        if (sameDocumentContent(proposal.before, proposal.after)) return { kind: 'unchanged' }
        const value = await this.applyDocumentProposal(proposal, () => { check(); return true })
        return { kind: 'edit', value, ids: kind === 'copy' ? blocks.map(block => block.id) : ids }
      }
      const preview = await this.previewContentTransfer({ kind, source: from.path, sourceVersion: from.version, destination: to.path, destinationVersion: to.version, ids, ...position }, check, source)
      check()
      return { kind: 'transfer', value: await this.applyBlockTransfer(preview) }
    })
  }
  retainTransferPreparation(release: () => void) {
    if (this.closed || this.stopping) { release(); throw new Error('The editor has stopped.') }
    this.transferPreparations.add(release)
    return () => { this.transferPreparations.delete(release) }
  }
  private peerTransferToken?: string
  private peerTransferExecutor?: (value: BlockTransferPreview | BlockTransferStatus, action: BlockTransferAction, token: string | undefined, fallback: () => Promise<BlockTransferStatus>) => Promise<BlockTransferStatus>
  coordinatePeerTransfers(execute: NonNullable<DocumentSession['peerTransferExecutor']>) { this.peerTransferExecutor = execute }
  previewContentTransfer(request: BlockTransferRequest, check: () => void, source?: DocumentEditTarget, peerToken?: string) {
    return this.documentOperation(async () => {
      check()
      await this.flushAll(); check()
      if (source) this.requireDocumentTarget(source)
      const value = await this.request<BlockTransferPreview>('notes.previewBlockTransfer', { ...request })
      check()
      if (source) this.requireDocumentTarget(source)
      for (const record of value.documents) this.validateIncoming(record)
      // The original native editability check runs before acquiring our own
      // file locks. The immutable selection/version check also runs inside them.
      this.blockTransferPreview = { value, check, ...(source ? { source: { ...source } } : {}) }
      this.peerTransferToken = peerToken
      return value
    })
  }
  blockTransferOriginal(key: string, path: string) { return this.request<{ path: string; text: string }>('notes.blockTransferOriginal', { key, path }) }
  private readonly transferObservers = new Set<(value: BlockTransferPreview | BlockTransferStatus, action: BlockTransferAction) => (result?: BlockTransferStatus) => void>()
  onBlockTransfer(observer: (value: BlockTransferPreview | BlockTransferStatus, action: BlockTransferAction) => (result?: BlockTransferStatus) => void) {
    this.transferObservers.add(observer)
    return () => { this.transferObservers.delete(observer) }
  }
  applyBlockTransfer(value: BlockTransferPreview | BlockTransferStatus, action: BlockTransferAction = 'apply') {
    return this.documentOperation(async () => {
      if (this.closed || this.stopping) throw new Error('The editor has stopped.')
      if (action === 'apply') {
        const preview = this.blockTransferPreview
        if (preview?.value.key !== value.key) throw new Error('The document changed. Preview the transfer again.')
        if (preview.source) this.requireDocumentTarget(preview.source)
        preview.check?.(); value = preview.value
      }
      const completed: ((result?: BlockTransferStatus) => void)[] = []
      const paths = [...new Set([value.source, ...value.files.map(file => file.path)])], run = () => this.guardBlockTransfer(paths, () => {
        if (this.closed || this.stopping) throw new Error('The editor has stopped.')
        if (action === 'apply') this.blockTransferPreview?.check?.()
        for (const observe of this.transferObservers) completed.push(observe(value, action))
        const request = () => this.request<BlockTransferStatus>('notes.' + (action === 'apply' ? 'applyBlockTransfer' : action === 'undo' ? 'undoBlockTransfer' : action === 'redo' ? 'redoBlockTransfer' : 'resumeBlockTransfer'), { key: value.key })
        return this.peerTransferExecutor ? this.peerTransferExecutor(value, action, action === 'apply' ? this.peerTransferToken : undefined, request) : request()
      })
      let result: BlockTransferStatus | undefined
      try {
        result = await (this.transferGuard ? this.transferGuard(paths, run) : run())
        this.blockTransferPreview = undefined
        return result
      } finally { for (const finish of completed) finish(result) }
    })
  }
  async searchLibrary(query: LibraryQuery) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (!query || typeof query !== 'object' || Array.isArray(query)) throw new Error('Invalid document search.')
    const result = await this.request<LibraryResult>('library.search', this.searchArguments(query))
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    return structuredClone(result)
  }
  async readSavedDocument(path: string): Promise<SavedDocument> {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const kind = documentStorageKind(path)
    const result = kind === 'document'
      ? { kind, ...await this.request<NoteRecord>('notes.open', { path }) }
      : { kind, ...await this.request<{ path: string; text: string; version: string }>('open', { path, create: false }) }
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const identity = { origin: 'saved' as const, editorId: this.info.workspaceId + ':' + (this.info.identity ?? this.info.name), workspaceId: this.info.workspaceId }
    return structuredClone(result.kind === 'document' ? { ...identity, ...result } : { ...identity, kind: result.kind, path: result.path, version: result.version, source: result.text })
  }
  libraryEntries() { const state = this.getSnapshot(); return [...state.notes, ...state.markdown ?? []] }
  isBlockTransferLocked(id: string) { return this.holdingAttachments || this.blockTransferLocks.has(id) }
  async guardPeerBlockTransfer<T>(value: BlockTransferPreview | BlockTransferStatus, action: BlockTransferAction, work: () => Promise<T>, result: () => BlockTransferStatus | undefined, sourceGuard: (paths: string[], work: () => Promise<T>) => Promise<T>) {
    const completed: ((result?: BlockTransferStatus) => void)[] = []
    const paths = [...new Set([value.source, ...value.files.map(file => file.path)])]
    try {
      return await sourceGuard(paths, () => this.guardBlockTransfer(paths, () => {
        for (const observe of this.transferObservers) completed.push(observe(value, action))
        return work()
      }))
    } finally { for (const finish of completed) finish(result()) }
  }
  private async guardBlockTransfer<T>(paths: string[], work: () => Promise<T>): Promise<T> {
    const locked: string[] = []
    try {
      return await this.guardFileMove(paths, () => {
        for (const buffer of this.buffers.values()) {
          const record = buffer.getSnapshot().current
          if (paths.includes(record.path)) { locked.push(record.document.id); this.blockTransferLocks.add(record.document.id) }
        }
        return work()
      })
    } finally { for (const id of locked) this.blockTransferLocks.delete(id) }
  }
  async guardFileMove<T>(paths: string[], work: () => Promise<T>): Promise<T> {
    for (const buffer of this.buffers.values()) if (paths.includes(buffer.getSnapshot().current.path)) buffer.requireOrdinary()
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    const affected = [...this.buffers.values()].filter(buffer => paths.includes(buffer.getSnapshot().current.path))
    for (const buffer of affected) {
      const state = buffer.getSnapshot()
      if (state.dirty || state.saving || state.loading || state.organizing || state.uploading || state.conflict || this.sourceDrafts[state.current.document.id]) throw new Error('Save or resolve the affected documents before moving this file.')
    }
    for (const buffer of affected) buffer.patch({ organizing: true })
    const pending = Promise.resolve().then(work)
    this.fileMoves.add(pending)
    try { return await pending }
    finally {
      for (const buffer of affected) buffer.patch({ organizing: false })
      // Finish refresh before disposal drains these buffers. Outside writes
      // still pass through the normal conflict owner, retaining any new draft.
      await this.observation
      await this.observeOnce(true)
      this.fileMoves.delete(pending)
      if (!this.closed) this.emit()
    }
  }
  movedFile(from: string, to: string) {
    const before = libraryFileId(from), after = libraryFileId(to), current = this.getSnapshot().navigation
    const replace = (ids: string[]) => ids.map(id => id === before ? after : id)
    this.navigate({ ...current, favorites: [...new Set(replace(current.favorites))], recents: [...new Set(replace(current.recents))], trail: replace(current.trail) })
    void this.refresh(true).catch(() => {})
  }
  visitFile(path: string, source?: string) {
    const id = libraryFileId(path)
    if (!libraryFilePath(id) || !markdownFile(path) || this.closed || this.stopping) return
    if (!markdownExcluded(path, this.getSnapshot().markdownExcludedPaths ?? []) && !this.getSnapshot().markdown?.some(note => note.id === id) && source !== undefined)
      this.state.set({ ...this.getSnapshot(), markdown: [...this.getSnapshot().markdown ?? [], markdownSummary(path, source)] })
    if (this.libraryEntries().some(note => note.id === id)) this.visit(id)
  }
  async resolveLink(id: string) {
    const saved = await this.request<NoteRecord>('notes.resolveLink', { id })
    const buffer = this.document(id)
    return buffer?.current.path === saved.path && (buffer.dirty || buffer.saving) ? buffer.current : saved
  }
  backlinks(id: string, offset = 0) { return this.request<DocumentBacklinks>('notes.backlinks', { id, offset }) }
  resolveLibraryLink(input: import('../shared/markdown-links.js').LibraryLinkRequest) { return this.request<import('../shared/markdown-links.js').ResolvedLibraryLink>('library.resolveLink', { ...input }) }
  async openLink(id: string, slot = this.paneSlots[this.activePane]!, otherPane = false) {
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    const origin = this.paneSlots.indexOf(slot)
    if (origin < 0) throw new Error('This document view is no longer active. Reopen it before editing.')
    this.navigating = true; this.navigatingPane = origin; this.emit()
    try {
      const record = await this.request<NoteRecord>('notes.resolveLink', { id })
      if (this.closed || this.stopping) return
      if (record.document.id !== id) throw new Error('The linked document changed while opening. Try again.')
      const previous = this.buffers.get(id), pending = previous?.getSnapshot()
      if (!this.tabs.some(tab => tab.id === id) && this.tabs.length >= documentViewLimit) throw new Error(capacityError)
      if (pending?.current.path !== record.path && (pending?.dirty || pending?.saving || pending?.uploading)) throw new Error('The linked document moved while changes were pending. Recover the open draft before continuing.')
      if (previous) await previous.refresh(record, ++this.generation)
      else this.add(record)
      if (otherPane && this.panes.length === 1) this.split()
      const available = this.panes.findIndex((_, index) => !this.sourceSlots.includes(this.paneSlots[index]!))
      const pane = otherPane ? 1 - origin : this.sourceSlots.includes(slot) && available >= 0 ? available : origin
      this.show(id, pane); await this.resumeShared(id); await this.retryAttachments(id)
      return this.paneSlots[pane]
    } finally { this.navigating = false; this.navigatingPane = undefined; this.emit() }
  }
  retainedHistories(offset = 0) { return this.request<RetainedHistoryList>('history.retained', { offset }) }
  retainedHistoryVersions(namespace: string, offset = 0) { return this.request<RetainedVersions>('history.retainedVersions', { namespace, offset }) }
  previewRetainedVersion(input: RetainedVersionRequest) { return this.request<RetainedVersionPreview>('history.previewRetained', { ...input }) }
  restoreRetainedVersion(input: RetainedVersionRestore) { return this.documentOperation(() => {
    if (this.closed || this.stopping) throw new Error('The editor stopped.')
    return this.request<RetainedVersionResult>('history.restoreRetained', { ...input })
  }) }
  previewHistoryRetention(path: string, options: HistoryRetentionOptions) { return this.request<HistoryRetentionPreview>('history.previewCleanup', { path, options }) }
  cleanHistory(preview: HistoryRetentionPreview, selected: string[]) { return this.documentOperation(() => {
    if (this.closed || this.stopping) throw new Error('The editor stopped.')
    return this.request<HistoryRetentionResult>('history.clean', { preview, selected })
  }) }
  pendingHistoryCleanup() { return this.request<HistoryRetentionList>('history.pendingCleanup') }
  resumeHistoryCleanup(key: string) { return this.documentOperation(() => {
    if (this.closed || this.stopping) throw new Error('The editor stopped.')
    return this.request<HistoryRetentionResult>('history.resumeCleanup', { key })
  }) }
  history(path: string) { return this.request<{ entries: HistoryEntry[]; errors: string[] }>('notes.history', { path }) }
  historyRevision(path: string, key: string) { return this.request<HistoryRevision>('notes.historyRevision', { path, key }) }

  restoreRevision(revision: HistoryRevision, expected: { documentId: string; version: string; revision: number }) {
    return this.documentOperation(async () => {
      this.requireAttachmentsFinished(expected.documentId); this.requireSourceFinished(expected.documentId)
      if (this.navigating || this.fileMoves.size) throw new Error('Wait for the current document operation.')
      await this.buffer(expected.documentId).restore(revision, expected, record => this.validateIncoming(record))
      await this.refresh()
    })
  }
  undoHistory(id: string, revision: number) {
    return this.documentOperation(async () => {
      this.requireAttachmentsFinished(id); this.requireSourceFinished(id)
      if (this.navigating || this.fileMoves.size) throw new Error('Wait for the current document operation.')
      await this.reviewExternal(id)
      this.requireAttachmentsFinished(id); this.requireSourceFinished(id)
      this.buffer(id).undoHistory(revision)
    })
  }
  createLinkedDocument(title: string, folder: string) {
    return this.documentOperation(async () => {
      const result = await this.create(title, folder, undefined, false)
      if (!result || this.closed || this.stopping) throw new Error('The new file was saved. Open it from the document library.')
      return result
    })
  }
  async create(title: string, folder = this.getSnapshot().libraryFolders[0]!, document?: NoteDocument, show = true) {
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    if (show && this.tabs.length >= documentViewLimit) throw new Error(capacityError)
    this.initialized = true
    const pane = this.nativePane()
    this.navigating = true; this.navigatingPane = pane >= 0 ? pane : this.activePane; this.emit()
    try {
      const current = await this.request<NoteRecord>('notes.create', { title, folder, ...(document ? { document } : {}) })
      if (this.closed) return
      if (show) { this.add(current); this.setReading(false, this.paneSlots[pane]); this.show(current.document.id, pane) }
      await this.refresh(); return current
    } finally { this.navigating = false; this.navigatingPane = undefined; this.emit() }
  }
  async importDocument(content: NoteDocument, attachments: Map<string, File>, folder = this.getSnapshot().libraryFolders[0]!) {
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    if (this.tabs.length >= documentViewLimit) throw new Error(capacityError)
    const source = structuredClone(validateDocument(content)), pane = this.nativePane(), assetFolder = this.getSnapshot().libraryFolders[0]!
    this.initialized = true; this.navigating = true; this.navigatingPane = pane; this.emit()
    try {
      await this.withImportedDocument(source, attachments, async document => {
        const current = await this.request<NoteRecord>('notes.create', { title: document.title, folder, document })
        if (this.closed || this.stopping) return
        this.add(current); this.setReading(false, this.paneSlots[pane]); this.show(current.document.id, pane); await this.refresh()
      }, assetFolder)
    } finally { this.navigating = false; this.navigatingPane = undefined; this.emit() }
  }
  publicationConfiguration() { return this.request<PublicationConfiguration>('publications.configuration') }
  sharingConfiguration() { return this.request<DocumentSharingConfiguration>('sharing.configuration') }
  configureSharing(value: DocumentSharingSettings, revision: number) { return this.documentOperation(() => this.request<DocumentSharingConfiguration>('sharing.configure', { value, revision })) }
  sharingStatus() { return this.request<DocumentSharingStatus>('sharing.status') }
  invitations() { return this.request<DocumentAccessGrant[]>('access.list') }
  previewInvitation(path: string, fileVersion: string) { return this.request<DocumentAccessPreview>('access.resources.preview', { path, fileVersion }) }
  async previewInvitationPath(path: string) {
    const saved = await this.request<{ version: string }>(path.endsWith('.rove.json') ? 'notes.open' : 'open', { path })
    return this.previewInvitation(path, saved.version)
  }
  createInvitation(input: DocumentAccessInput & { fileVersion: string }) { return this.documentOperation(() => this.request<DocumentAccessInvitation>('access.create', { input })) }
  updateInvitation(id: string, version: string, input: Pick<DocumentAccessInput, 'name' | 'role' | 'hours'>) { return this.documentOperation(() => this.request<DocumentAccessGrant>('access.update', { id, version, input })) }
  replaceInvitationResources(id: string, version: string, fileVersion: string, resources: DocumentAccessResource[]) { return this.documentOperation(() => this.request<DocumentAccessGrant>('access.resources.replace', { id, version, fileVersion, resources })) }
  revokeInvitation(id: string, version: string) { return this.documentOperation(() => this.request<DocumentAccessGrant>('access.revoke', { id, version })) }
  removeInvitation(id: string, version: string) { return this.documentOperation(() => this.request<null>('access.remove', { id, version })) }
  configurePublications(value: PublicationSettings, revision: number) { return this.documentOperation(() => this.request<PublicationConfiguration>('publications.configure', { value, revision })) }
  publicationStatus() { return this.request<PublicationStatus>('publications.status') }
  publications() { return this.request<PublicationList>('publications.list') }
  revokePublication(id: string, version: string) { return this.documentOperation(() => this.request<ReadingPublication>('publications.revoke', { id, version })) }
  removePublication(id: string, version: string) { return this.documentOperation(() => this.request<null>('publications.remove', { id, version })) }
  publishReadingSite(bytes: Uint8Array, input: PublicationInput, verify: () => Promise<void>, signal: AbortSignal) {
    return this.documentOperation(async () => {
      if (!this.upload) throw new Error('The original file upload service is unavailable.')
      const ref = await this.upload(new File([bytes.slice().buffer], 'reading-site.zip', { type: 'application/zip' }))
      await verify()
      if (signal.aborted || this.closed || this.stopping) throw new Error('The editor has stopped.')
      return this.request<ReadingPublication>('publications.publish', { input, ref })
    })
  }
  bundleImports() { return this.request<{ entries: { key: string; folder: string }[]; errors: { path: string; message: string }[] }>('notes.bundleImports') }
  importBundle(file: File | string, folder = this.getSnapshot().libraryFolders[0]!) {
    return this.documentOperation(async () => {
      if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
      let result: import('../shared/document-bundle.js').BundleImportResult
      if (typeof file === 'string') result = await this.request('notes.resumeBundleImport', { key: file })
      else {
        if (!this.upload) throw new Error('The original file upload service is unavailable.')
        const ref = await this.upload(file)
        if (this.closed || this.stopping) throw new Error('The editor has stopped.')
        result = await this.request('notes.importBundle', { ref, folder })
      }
      if (!this.closed && !this.stopping) {
        await this.refresh()
      }
      return result
    })
  }
  /** Reuse the original upload/attachment owner for both imports and converted
   * fragments. Pending work participates in cleanup and module shutdown. */
  async withImportedDocument<T>(content: NoteDocument, attachments: Map<string, File>, apply: (document: NoteDocument) => T | Promise<T>, folder = this.getSnapshot().libraryFolders[0]!): Promise<T> {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (this.holdingAttachments) throw new Error('Wait for the current document operation.')
    const source = structuredClone(validateDocument(content))
    const work = Promise.resolve().then(async () => {
      const replacements = new Map<string, string>()
      for (const [url, file] of attachments) {
        if (this.closed || this.stopping) throw new Error('The editor has stopped.')
        if (!this.upload) throw new Error('The original file upload service is unavailable.')
        const ref = await this.upload(file)
        if (this.closed || this.stopping) throw new Error('The editor has stopped.')
        const asset = await this.request<NoteAsset>('notes.importAsset', { ref, mediaType: attachmentMediaType(file.name, file.type), folder })
        replacements.set(url, 'rove-asset:' + encodeURIComponent(asset.path) + '#' + encodeURIComponent(asset.mediaType))
      }
      if (this.closed || this.stopping) throw new Error('The editor has stopped.')
      return apply(validateDocument(mapDocumentStrings(source, value => replacements.get(value) ?? value)))
    })
    this.uploads.add(work); this.emit()
    try { return await work }
    finally { this.uploads.delete(work); if (!this.closed) this.emit() }
  }
  async open(path: string, recordVisit = true, pane = this.nativePane()) {
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    this.initialized = true
    const known = [...this.buffers.values()].find(buffer => buffer.getSnapshot().current.path === path)
    if (known && (known.getSnapshot().dirty || known.getSnapshot().uploading || this.panes.includes(known.getSnapshot().current.document.id))) { const id = known.getSnapshot().current.document.id; this.show(id, pane, recordVisit); await this.resumeShared(id); return }
    if (!this.tabs.some(tab => tab.path === path) && this.tabs.length >= documentViewLimit) throw new Error(capacityError)
    this.navigating = true; this.navigatingPane = pane >= 0 ? pane : this.activePane; this.emit()
    try {
      const record = await this.request<NoteRecord>('notes.open', { path })
      if (this.closed) return
      const previous = this.buffers.get(record.document.id)
      if (previous) await previous.refresh(record, ++this.generation)
      else this.add(record)
      this.show(record.document.id, pane, recordVisit)
      await this.resumeShared(record.document.id)
      await this.retryAttachments(record.document.id)
    } finally { this.navigating = false; this.navigatingPane = undefined; this.emit() }
  }
  update(value: { title?: string; blocks?: DocumentBlock[]; comments?: import('../shared/document-comments.js').DocumentComments }, expected?: { id: string; epoch: number }) {
    if (this.holdingAttachments) throw new Error('Wait for the attachment operation to finish.')
    if (this.closed) return
    const buffer = this.buffer(expected?.id)
    if (this.isBlockTransferLocked(buffer.getSnapshot().current.document.id)) throw new Error('Wait for the current document operation.')
    if (expected && buffer.getSnapshot().epoch !== expected.epoch) throw new Error('This document view is no longer active. Reopen it before editing.')
    buffer.update(value)
  }
  async copyPassageLink(id: string, blockId: string, write: (link: PassageLink) => Promise<void>, available: () => boolean) {
    const target = this.readDocument(id)
    const check = () => {
      if (!available()) throw new Error('The document changed. Select the text again.')
      return this.requireDocumentTarget(target)
    }
    if (!available()) throw new Error('The document changed. Select the text again.')
    await this.flush(id); check()
    await this.reviewExternal(id)
    const current = check()
    if (current.dirty) throw new Error('Save this document before copying a passage link.')
    const blocks: DocumentBlock[] = []
    const visit = (rows: DocumentBlock[]) => { for (const block of rows) { if (block.id === blockId) blocks.push(block); visit(block.children ?? []) } }
    visit(current.document.blocks)
    if (blocks.length !== 1) throw new Error('This passage has an ambiguous identity. Give it a unique block ID first.')
    const block = blocks[0]!, label = documentText([{ ...block, children: [] }]).replace(/\s+/g, ' ').trim().slice(0, 160) || current.document.title
    await write({ href: documentLink({ documentId: id, blockId }), label })
  }
  async flush(id = this.selected()) { if (id) await this.buffer(id).flush() }
  async flushAll() { await Promise.all([...this.buffers.values()].map(buffer => buffer.flush())) }
  async reloadDisk(id = this.selected()) { this.requireAttachmentsFinished(id); await this.buffer(id).reload(++this.generation) }
  async saveCopy(title: string, id = this.selected()) {
    this.buffer(id).requireOrdinary()
    if (id) this.requireSourceFinished(id)
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    const buffer = this.buffer(id), before = buffer.getSnapshot(), pane = this.selected() === id ? this.nativePane() : this.panes.findIndex((value, index) => value === before.current.document.id && !this.sourceSlots.includes(this.paneSlots[index]!))
    const affected = this.panes.map((value, index) => value === before.current.document.id ? index : -1).filter(index => index >= 0)
    this.requireAttachmentsFinished(id)
    if (!before.dirty && !before.conflict && this.tabs.length >= documentViewLimit) throw new Error(capacityError)
    this.navigating = true; this.navigatingPane = pane >= 0 ? pane : this.activePane; this.emit()
    try {
      const copy = await buffer.copy(title)
      if (this.closed) return
      const created = this.add(copy.record)
      if (copy.dirty) created.patch({ dirty: true })
      if (copy.replace) this.forget(before.current.document.id)
      if (copy.replace) for (const index of affected) this.panes[index] = copy.record.document.id
      if (pane >= 0) this.show(copy.record.document.id, pane)
      if (copy.dirty) created.schedule()
      await this.refresh()
    } finally { this.navigating = false; this.navigatingPane = undefined; this.emit() }
  }
  async createFolder(path: string) { await this.request('notes.createFolder', { path }); await this.refresh() }
  trash() { return this.request<DocumentTrash>('notes.trash') }
  previewTrashRetention(olderThanDays: number, scope?: TrashRetentionScope) { return this.request<TrashRetentionPreview>('trash.previewCleanup', { olderThanDays, ...(scope ? { scope } : {}) }) }
  pendingTrashCleanup() { return this.request<TrashCleanupList>('trash.pendingCleanup') }
  cleanTrash(preview: TrashRetentionPreview, selected: string[]) { return this.documentOperation(() => this.request<TrashRetentionResult>('trash.clean', { preview, selected })) }
  resumeTrashCleanup(key: string) { return this.documentOperation(() => this.request<TrashRetentionResult>('trash.resumeCleanup', { key })) }
  capturedTrashFile(key: string) { return this.readTrashFile(key, 'captured') }
  retainedTrashFile(key: string, variant: RetainedTrashVariant, version: string) { return this.readTrashFile(key, variant, version) }
  private readTrashFile(key: string, variant: RetainedTrashVariant, expectedVersion?: string) {
    return this.documentOperation(async () => {
      const chunks: Uint8Array<ArrayBuffer>[] = []; let offset = 0, version: string | undefined
      do {
        const result = await this.request<{ data: string; bytes: number; version: string }>(expectedVersion ? 'files.trashRetained' : 'files.trashCaptured', { key, offset, length: 512 * 1024, ...(expectedVersion ? { variant, version: expectedVersion } : {}) })
        if (version && result.version !== version) throw new Error('The captured original changed while reading. Try again.')
        version = result.version
        const data = Uint8Array.from(atob(result.data), char => char.charCodeAt(0)); chunks.push(data); offset += data.length
        if (offset >= result.bytes) return new Blob(chunks, { type: 'application/octet-stream' })
        if (!data.length) throw new Error('The captured original changed while reading. Try again.')
      } while (true)
    })
  }
  async relocate(destination?: string, id = this.selected()) {
    if (id) this.requireSourceFinished(id)
    this.requireAttachmentsFinished(id)
    const buffer = this.buffer(id), current = buffer.getSnapshot().current, pane = this.panes.indexOf(current.document.id)
    const removed = await buffer.relocate(destination, ++this.generation)
    if (removed) this.forget(current.document.id)
    await this.refresh()
    if (removed && pane >= 0) {
      const next = this.getSnapshot().notes.find(note => note.id !== current.document.id && !this.panes.includes(note.id))
      if (next) await this.open(next.path, true, pane)
    }
  }
  async restoreTrash(entry: DocumentTrashEntry, destination?: string) {
    if (this.closed || this.stopping || this.navigating) throw new Error('Wait for the current document operation.')
    if (entry.kind === 'markdown') {
      return this.documentOperation(async () => {
        const record = await this.request<{ path: string; text: string; version: string }>('files.restoreTrash', { key: entry.key, version: entry.version, ...(destination ? { destination } : {}) })
        await this.refresh(); return record.path
      })
    }
    if (this.tabs.length >= documentViewLimit) throw new Error(capacityError)
    if (this.buffers.has(entry.documentId)) throw new Error('Close the existing document before restoring its copy from Trash.')
    this.navigating = true; this.navigatingPane = this.activePane; this.emit()
    try {
      const record = await this.request<NoteRecord>('notes.restoreTrash', { key: entry.key, version: entry.version, ...(destination ? { destination } : {}) })
      if (!this.closed) { this.add(record); this.show(record.document.id); await this.refresh() }
    } finally { this.navigating = false; this.navigatingPane = undefined; this.emit() }
  }
  private requireAttachmentsFinished(id = this.selected(), ownImport = false) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (id && (this.document(id)?.uploading || !ownImport && this.importing.has(id))) throw new Error('Wait for attachments to finish uploading before closing or replacing this document.')
  }
  async uploadFile(input: File | Promise<File>, target?: { id: string; epoch: number; blockId?: string; commentSlot?: number; inlineUrl?: string }, commit?: (url: string) => void) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (!this.upload) throw new Error('The original file upload service is unavailable.')
    const folder = this.getSnapshot().libraryFolders[0]!
    const buffer = this.buffer(target?.id), captured = buffer.getSnapshot()
    if (captured.liveEditing?.role === 'read') throw new Error('This live editing participant has read-only access.')
    // Private suggestion media shares the original upload/import lifetime, but
    // its receipts belong to private recovery, never to the document body.
    const privateDraft = target?.commentSlot === undefined ? undefined : this.commentDraft(target.id, target.commentSlot)
    if (target?.commentSlot !== undefined && (!privateDraft?.blockSuggestion || !this.canComposeCommentDraft(target.id, target.epoch, target.commentSlot)))
      throw new Error('This comment draft changed. Reopen the document before continuing.')
    const readBlocks = () => {
      if (!privateDraft) return buffer.getSnapshot().current.document.blocks
      const latest = this.commentDraft(privateDraft.documentId, privateDraft.slot)
      if (!latest?.blockSuggestion || latest.blockSuggestion.before !== privateDraft.blockSuggestion!.before
        || !target?.blockId && !this.ownsEditablePane(privateDraft.documentId, captured.epoch, privateDraft.slot, true))
        throw new Error('This comment draft changed. Reopen the document before continuing.')
      return latest.blockSuggestion.blocks
    }
    const writeBlocks = (blocks: DocumentBlock[]) => {
      if (!privateDraft) buffer.update({ blocks })
      else { readBlocks(); this.updateCommentDraftBlocks(this.commentDraft(privateDraft.documentId, privateDraft.slot)!, blocks) }
    }
    const original = target?.blockId ? findDocumentBlock(readBlocks(), target.blockId) : undefined
    if (target?.inlineUrl !== undefined && (!target.blockId || !pendingInlineImage(target.inlineUrl) || attachmentTargetUrl(original, target.inlineUrl) !== target.inlineUrl))
      throw new Error('The attachment target changed. Its current content is retained.')
    if (target && target.epoch !== captured.epoch) throw new Error('This document view is no longer active. Reopen it before editing.')
    if (captured.loading || captured.organizing) throw new Error('Wait for the current document operation.')
    const uploadKey = target?.blockId ? captured.current.document.id + ':' + (privateDraft ? 'comment:' + privateDraft.slot + ':' : '') + target.blockId + (target.inlineUrl ? ':' + target.inlineUrl : '') : undefined, token = Symbol()
    if (uploadKey) this.uploadTokens.set(uploadKey, token)
    buffer.patch({ uploading: captured.uploading + 1, uploadError: '' })
    const pending = Promise.resolve().then(async () => {
      const file = await input
      const ref = await this.upload!(file)
      // Detail forms import without changing a block until their guarded Apply.
      // They still belong to the original private draft across each await.
      if (privateDraft) readBlocks()
      if (uploadKey && this.uploadTokens.get(uploadKey) !== token) throw new Error('The attachment target changed. Its current content is retained.')
      if (this.closed || this.document(captured.current.document.id)?.epoch !== captured.epoch) throw new Error('This document view is no longer active. Reopen it before editing.')
      const current = target?.blockId ? findDocumentBlock(readBlocks(), target.blockId) : undefined
      const previousUrl = attachmentTargetUrl(original, target?.inlineUrl)
      const receipt: PendingAttachment | undefined = original && current && current.type === original.type && previousUrl !== undefined && attachmentTargetUrl(current, target?.inlineUrl) === previousUrl
        ? { blockId: original.id, ref, folder, mediaType: attachmentMediaType(file.name, file.type), previousUrl, ...(target?.inlineUrl ? { inlineUrl: target.inlineUrl } : {}) } : undefined
      if (target?.blockId && !receipt) throw new Error('The attachment target changed. Its current content is retained.')
      if (receipt) writeBlocks(stageAttachment(readBlocks(), receipt))
      const asset = await this.request<NoteAsset>('notes.importAsset', { ref, mediaType: attachmentMediaType(file.name, file.type), folder })
      if (privateDraft) readBlocks()
      if (this.closed || this.document(captured.current.document.id)?.epoch !== captured.epoch) throw new Error('This document view is no longer active. Reopen it before editing.')
      const url = 'rove-asset:' + encodeURIComponent(asset.path) + '#' + encodeURIComponent(asset.mediaType)
      const latest = receipt ? findDocumentBlock(readBlocks(), receipt.blockId) : undefined
      const canCommit = !receipt || ownsAttachmentReceipt(latest, receipt) && attachmentTargetUrl(latest, receipt.inlineUrl) === receipt.previousUrl && this.uploadTokens.get(uploadKey!) === token
      if (!canCommit) throw new Error('The attachment target changed. Its current content is retained.')
      if (receipt) writeBlocks(completeAttachment(readBlocks(), receipt, url))
      // Commit the block change before teardown can flush and release its editor.
      commit?.(url)
      return url
    })
    this.uploads.add(pending)
    try { return await pending }
    catch (error) {
      if (!uploadKey || this.uploadTokens.get(uploadKey) === token) buffer.patch({ uploadError: 'The attachment could not be uploaded. Select the file again.' })
      throw error
    }
    finally {
      this.uploads.delete(pending)
      if (uploadKey && this.uploadTokens.get(uploadKey) === token) this.uploadTokens.delete(uploadKey)
      buffer.patch({ uploading: buffer.getSnapshot().uploading - 1 })
    }
  }
  retryAttachments(id = this.selected()): Promise<void> {
    if (!id) return Promise.resolve()
    const previous = this.importing.get(id)
    if (previous) return previous
    const buffer = this.buffer(id)
    const work = Promise.resolve().then(async () => {
      this.requireAttachmentsFinished(id, true)
      if (buffer.getSnapshot().loading || buffer.getSnapshot().organizing) throw new Error('Wait for the current document operation.')
      const entries = pendingAttachments(buffer.getSnapshot().current.document.blocks).map(receipt => ({ receipt, draft: undefined as DocumentCommentDraft | undefined }))
      for (const draft of Object.values(this.commentDrafts)) if (draft.documentId === id && draft.blockSuggestion)
        entries.push(...pendingAttachments(draft.blockSuggestion.blocks).map(receipt => ({ receipt, draft })))
      if (!entries.length) return
      buffer.patch({ loading: true, uploadError: '' })
      try {
        for (const { receipt: entry, draft } of entries) {
          const asset = await this.request<NoteAsset>('notes.importAsset', { ref: entry.ref, mediaType: entry.mediaType, folder: entry.folder })
          if (this.closed) return
          const url = 'rove-asset:' + encodeURIComponent(asset.path) + '#' + encodeURIComponent(asset.mediaType)
          if (draft) {
            const latest = this.commentDraft(id, draft.slot)
            if (latest?.blockSuggestion && latest.blockSuggestion.before === draft.blockSuggestion!.before)
              this.updateCommentDraftBlocks(latest, completeAttachment(latest.blockSuggestion.blocks, entry, url))
          } else {
            buffer.update({ blocks: completeAttachment(buffer.getSnapshot().current.document.blocks, entry, url) })
            buffer.patch({ epoch: ++this.generation })
          }
        }
      } finally { buffer.patch({ loading: false }) }
    }).catch(() => { buffer.patch({ uploadError: 'The uploaded attachment is retained. Retry importing it.' }) }).finally(() => { this.importing.delete(id); if (!this.closed) this.emit() })
    this.importing.set(id, work)
    return work
  }
  private readonly sourceResources: DocumentResources
  private fileResources(url: string) { return url.startsWith('rove-file:') ? this.sourceResources : this.resources }
  resolveFileUrl = (url: string) => this.fileResources(url).resolve(url)
  acquireFileUrl = (url: string, refresh = false) => this.fileResources(url).acquire(url, refresh)
  acquireFileBlob = (url: string, refresh = true) => this.fileResources(url).acquireBlob(url, refresh)
  fileRevision = (url: string) => this.fileResources(url).revision(url)
  refreshFile = (url: string) => this.fileResources(url).refresh(url)
  onFileChange = (url: string, listener: () => void) => this.fileResources(url).subscribe(url, listener)
  acquirePreservedFile = (entry: PreservedAttachment) => this.preservedResources.acquire(preservedAttachmentUrl(entry), true)
  inspectAttachment = (path: string) => this.request<AttachmentInspection>('notes.inspectAsset', { path })
  async resumeAttachmentRepair(key: string) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const work = this.request<{ path: string }>('notes.resumeAssetRepair', { key }).then(result => this.resources.invalidate(result.path))
    this.uploads.add(work)
    try { await work } finally { this.uploads.delete(work); if (!this.closed) this.emit() }
  }

  async attachmentLibrary() {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    const empty: AttachmentLibrary = { entries: [], errors: [] }
    const observed = await (this.attachmentReview ? this.attachmentReview(empty) : withAttachmentReferences(empty, this.editingAttachments()))
    // Draft-only resources need the same Host inspection as saved references.
    // Send paths, not private content; the original review owns their uses.
    const library = await this.request<AttachmentLibrary>('notes.attachments', { paths: observed.entries.map(entry => entry.path) })
    const result = withAttachmentReferences(library, { references: observed.entries.flatMap(({ uses, status: _status, bytes: _bytes, version: _version, ...reference }) => uses.map(use => ({ reference, use }))), errors: observed.errors })
    if (observed.windows) result.windows = observed.windows
    return withAttachmentReferences(result, this.editingAttachments())
  }
  coordinateAttachmentReview(review: (library: AttachmentLibrary) => AttachmentLibrary | Promise<AttachmentLibrary>) { this.attachmentReview = review }
  retainAttachmentOwner(read: () => AttachmentReferences) { this.attachmentOwners.add(read); return () => { this.attachmentOwners.delete(read) } }
  editingAttachments(): AttachmentReferences {
    const result = nativeRecoveryAttachments({ dirty: true, documents: this.recoveryExtra, sources: { ...this.sourceRecoveryExtra, ...this.sourceDrafts }, commentDrafts: { ...this.commentRecoveryExtra, ...this.commentDrafts } })
    for (const buffer of this.buffers.values()) {
      const state = buffer.getSnapshot()
      collectNativeAttachments(result, state.current, state.dirty || state.saving ? 'draft' : 'session')
      for (const document of buffer.retainedDocuments()) collectNativeAttachments(result, { ...state.current, document }, 'session')
    }
    for (const read of this.attachmentOwners) {
      try { const held = read(); result.references.push(...held.references); result.errors.push(...held.errors) }
      catch { result.errors.push({ path: '', message: 'Some editing-session attachments could not be inspected.' }) }
    }
    if (this.uploads.size || this.importing.size) result.errors.push({ path: '', message: 'Attachment imports are still pending. Finish or cancel them before reviewing storage again.' })
    return result
  }
  async restoreAttachment(entry: LibraryAttachment, file: File, inspection?: AttachmentInspection) {
    if (this.closed || this.stopping) throw new Error('The editor has stopped.')
    if (!this.upload) throw new Error('The original file upload service is unavailable.')
    if (file.size > 256 * 1024 * 1024) throw new Error('Choose an attachment up to 256 MiB.')
    const work = Promise.resolve().then(async () => {
      // Preserve the original leaf name in both the provider and workspace store.
      const ref = await this.upload!(new File([file], entry.name, { type: entry.mediaType }))
      if (inspection?.status === 'corrupt' && inspection.path === entry.path) await this.request('notes.repairAsset', { path: entry.path, version: inspection.version, digest: inspection.digest, ref, mediaType: entry.mediaType })
      else await this.request<NoteAsset>('notes.restoreAsset', { path: entry.path, ref, mediaType: entry.mediaType })
      this.resources.invalidate(entry.path)
    })
    this.uploads.add(work)
    try { await work } finally { this.uploads.delete(work); if (!this.closed) this.emit() }
  }

  dispose() {
    clearTimeout(this.observationTimer)
    return this.stopping ??= Promise.resolve().then(async () => {
      for (const release of this.transferPreparations) release()
      this.transferPreparations.clear()
      await this.agent.dispose()
      await Promise.allSettled([...this.uploads, ...this.importing.values(), ...this.fileMoves, ...this.documentOperations])
      this.closed = true; await Promise.all([...this.buffers.values()].map(buffer => buffer.dispose()))
      for (const dispose of this.disposers) dispose()
      this.disposers.clear()
      this.proposals.clear()
      this.resources.dispose(); this.sourceResources.dispose(); this.preservedResources.dispose(); this.trashResources.dispose(); this.emit()
    })
  }
}
