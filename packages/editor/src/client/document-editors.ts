import { BlockNoteEditor, blockToNode, createExtension } from '@blocknote/core'
import { documentTableOptions } from '../shared/document-schema.js'
import { CommentsExtension } from '@blocknote/core/comments'
import { DocumentCommentStore } from './document-comment-store.js'
import { captureCommentAnchors, restoreCommentAnchors } from './document-comment-anchors.js'
import type { DocumentComments } from '../shared/document-comments.js'
import { HistoryExtension } from '@blocknote/core/extensions'
import { documentPaste } from './document-clipboard.js'
import { documentTableImageIntake } from './document-table-image-intake.js'
import { documentCopy } from './document-copy.js'
import { Fragment } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { closeHistory, isHistoryTransaction, undoDepth } from 'prosemirror-history'
import { allowedDocumentHref } from './document-link-policy.js'
import { en, zh } from '@blocknote/core/locales'
import type { NoteRecord, NoteDocument, DocumentBlock } from '../shared/document.js'
import { sameDocumentContent } from '../shared/document-source.js'
import type { BlockTransferPreview, BlockTransferStatus } from '../shared/document-block-transfer.js'
import { DocumentBlockArchive } from '../shared/block-operations.js'
import { documentSchema, toEditorBlocks, type DocumentEditor } from './document-blocks.js'
import { DocumentBlockConversion } from './document-block-conversion.js'
import { documentSearch } from './document-search.js'
import { DocumentTransactions, replayDocumentTransactions, replaceDocumentTransaction } from './document-transactions.js'
import type { BlockTransferAction, DocumentSession } from './documents.js'
import type { DocumentViewport } from '../shared/document-views.js'
import type { EditorController, SourceTransferCheckpoint } from './controller.js'
import { LiveBlockSession } from './live-block-session.js'
import { replayLiveBlockTransaction } from './live-blocks.js'
import { nativeLivePeers, nativeLivePresence } from './live-presence-native.js'
import { sameLivePeers } from '../shared/live-presence.js'
import { liveDisplayName } from './live-presence-profile.js'

export interface EditingView {
  editor: DocumentEditor; archive: DocumentBlockArchive; scrollTop: number;
  restored: boolean; viewport?: DocumentViewport; selection?: { anchor: number; head: number }; dispose(): void;
}
interface OwnedView extends EditingView { slot: number; journal: DocumentTransactions; conversion: DocumentBlockConversion; forwarding: boolean }
interface EditingDocument { id: string; epoch: number; blocks: DocumentBlock[]; comments?: DocumentComments; archive: DocumentBlockArchive; views: Map<number, OwnedView>; failed: boolean; live?: LiveBlockSession }
interface TransferCheckpoint { id: string; epoch: number; document: NoteDocument; views: { view: OwnedView; state: EditorState }[] }
interface SourceCheckpoint { editor: EditorController; files: SourceTransferCheckpoint[] }
interface TransferHistory { value: BlockTransferStatus; before: TransferCheckpoint[]; after: TransferCheckpoint[]; sourceBefore: SourceCheckpoint[]; sourceAfter: SourceCheckpoint[]; pending?: 'apply' | 'undo' | 'redo' }
const owners = new WeakMap<DocumentSession, DocumentEditors>()

/** Editor mutations belong to the document lifetime, including while no canvas is mounted. */
export class DocumentEditors {
  private readonly documents = new Map<string, EditingDocument>()
  private readonly transfers = new Map<string, TransferHistory>()
  private readonly sources = new Map<EditorController, () => void>()
  private transferPast: string[] = []
  private transferFuture: string[] = []
  private stopped = false
  private pruneScheduled = false
  private readonly unsubscribe: () => void
  private constructor(private readonly notes: DocumentSession) {
    notes.coordinateSharedOpening(id => this.joinLive(id, 'write', document.documentElement.lang.startsWith('zh') ? 'zh' : 'en', undefined, true))
    this.unsubscribe = notes.subscribe(() => {
      if (this.pruneScheduled) return
      this.pruneScheduled = true
      queueMicrotask(() => { this.pruneScheduled = false; if (!this.stopped) { this.synchronize(); this.prune() } })
    })
    const incoming = notes.onIncoming(record => this.validate(record))
    const transfers = notes.onBlockTransfer((value, action) => this.beginTransfer(value, action))
    const retained = notes.retainAttachmentOwner(() => {
      const result: import('../shared/attachment-library.js').AttachmentReferences = { references: [], errors: [] }
      for (const group of this.documents.values()) {
        const current = notes.document(group.id)?.current
        if (!current) continue
        const held = group.archive.attachments()
        if (held.error) result.errors.push({ path: current.path, message: held.error })
        for (const reference of held.references) result.references.push({ reference, use: { documentId: group.id,
          title: current.document.title, path: current.path, source: 'session', blockIds: reference.blockIds } })
      }
      // Transfer undo can restore source histories no longer reachable from the
      // current buffers. Keep their media in the original attachment inventory.
      for (const editor of this.sources.keys()) {
        const checkpoints = [...this.transfers.values()].flatMap(entry => [...entry.sourceBefore, ...entry.sourceAfter].filter(row => row.editor === editor).flatMap(row => row.files))
        const held = editor.editingAttachments(checkpoints)
        result.references.push(...held.references); result.errors.push(...held.errors)
      }
      return result
    })
    notes.onDispose(() => {
      this.stopped = true; this.unsubscribe(); incoming(); retained(); transfers()
      for (const document of this.documents.values()) for (const view of document.views.values()) view.dispose()
      this.documents.clear(); this.transfers.clear(); this.transferPast = []; this.transferFuture = []; for (const stop of this.sources.values()) stop(); this.sources.clear(); owners.delete(notes)
    })
  }
  includeSource(editor: EditorController) {
    if (this.sources.has(editor) || this.stopped) return
    const stop = editor.subscribe(() => {
      if (editor.getSnapshot().busy) return
      this.transferFuture = this.transferFuture.filter(key => this.transfers.get(key)!.sourceBefore.every(row => row.editor !== editor || row.files.every(file => editor.matchesTransferCheckpoint(file))))
    })
    this.sources.set(editor, stop)
  }
  private checkpoint(paths: Set<string>): TransferCheckpoint[] {
    this.synchronize()
    const result: TransferCheckpoint[] = []
    for (const group of this.documents.values()) {
      const current = this.notes.document(group.id)
      if (group.failed || current?.epoch !== group.epoch || !paths.has(current.current.path)) continue
      const views = [...group.views.values()].map(view => {
        view.forwarding = true
        try { view.editor.prosemirrorView.dispatch(closeHistory(view.editor.prosemirrorState.tr).setMeta('addToHistory', false)) }
        finally { view.forwarding = false }
        return { view, state: view.editor.prosemirrorState }
      })
      result.push({ id: group.id, epoch: group.epoch, document: current.current.document, views })
    }
    return result
  }
  private restoreCheckpoint(checkpoints: TransferCheckpoint[]) {
    this.synchronize()
    for (const checkpoint of checkpoints) {
      const group = this.documents.get(checkpoint.id + ':' + checkpoint.epoch), current = this.notes.document(checkpoint.id)
      if (!group || group.failed || current?.epoch !== checkpoint.epoch || !sameDocumentContent(current.current.document, checkpoint.document)) continue
      for (const { view, state } of checkpoint.views) {
        const active = view.editor.prosemirrorState, history = view.editor.getExtension(HistoryExtension)?.prosemirrorPlugins[0]
        if (group.views.get(view.slot) !== view || active.schema !== state.schema || !active.doc.eq(state.doc)
          || !history || !state.plugins.includes(history) || !active.plugins.includes(history)) continue
        // Restore the original ProseMirror state only after the original journal
        // has restored identical content, in this exact surviving editor. This
        // retains native history/redo rather than reconstructing editing steps.
        view.forwarding = true
        try {
          // Contextual controls register transient plugins. Keep the live plugin
          // configuration while restoring the surviving native history owner.
          const restored = state.reconfigure({ plugins: active.plugins })
          view.editor.prosemirrorView.updateState(restored)
          view.journal.take(restored)
          view.editor.prosemirrorView.dispatch(closeHistory(restored.tr).setSelection(restored.selection).setMeta('addToHistory', false))
          const { anchor, head } = view.editor.prosemirrorState.selection
          view.selection = { anchor, head }
          this.notes.rememberPosition(group.id, { anchor, head, scrollTop: view.scrollTop, viewport: view.viewport }, view.slot)
        } catch { group.failed = true; this.notes.failViews(group.id) }
        finally { view.forwarding = false }
      }
    }
  }
  private beginTransfer(value: BlockTransferPreview | BlockTransferStatus, action: BlockTransferAction) {
    if (!value.files.length) return () => {}
    const paths = new Set([value.source, ...value.files.map(file => file.path)])
    const before = this.checkpoint(paths), previous = this.transfers.get(value.key)
    const sourceBefore = [...this.sources.keys()].map(editor => ({ editor, files: editor.transferCheckpoint(paths) }))
    const intent = action === 'resume' ? previous?.pending ?? ('state' in value && value.state === 'undoing' ? 'undo' : 'apply') : action
    return (result?: BlockTransferStatus) => {
      if (!result || !result.files.length || this.stopped) return
      if (previous?.value.state === result.state && (action === 'resume' && !previous.pending || action === 'undo' && result.state === 'undone')) return
      const entry: TransferHistory = previous ?? { value: result, before, after: [], sourceBefore, sourceAfter: [] }
      if (action !== 'resume') {
        if (intent === 'undo') { entry.after = before; entry.sourceAfter = sourceBefore }
        else if (intent === 'redo') { entry.before = before; entry.sourceBefore = sourceBefore }
      }
      entry.value = result; entry.pending = intent
      this.transfers.set(result.key, entry)
      if (result.state === 'complete' || result.state === 'undone') {
        if (intent === 'undo' && previous) this.restoreCheckpoint(entry.before)
        if (intent === 'redo' && previous) this.restoreCheckpoint(entry.after)
        if (previous && (intent === 'undo' || intent === 'redo')) for (const row of intent === 'undo' ? entry.sourceBefore : entry.sourceAfter) row.editor.restoreTransferCheckpoint(row.files)
        const after = this.checkpoint(paths)
        const sourceAfter = [...this.sources.keys()].map(editor => ({ editor, files: editor.transferCheckpoint(paths) }))
        if (result.state === 'complete') { entry.after = after; entry.sourceAfter = sourceAfter }
        else { entry.before = after; entry.sourceBefore = sourceAfter }
        entry.pending = undefined
        this.transferPast = this.transferPast.filter(key => key !== result.key)
        this.transferFuture = intent === 'apply' ? [] : this.transferFuture.filter(key => key !== result.key)
        if (result.state === 'complete') this.transferPast.push(result.key)
        else this.transferFuture.push(result.key)
      }
      // Match native history's default bound. Older durable operations remain
      // available through the existing Block transfers history after eviction.
      while (this.transfers.size > 100) {
        const key = this.transfers.keys().next().value!
        this.transfers.delete(key); this.transferPast = this.transferPast.filter(value => value !== key); this.transferFuture = this.transferFuture.filter(value => value !== key)
      }
      for (const editor of this.sources.keys()) editor.refreshTransferHistory()
    }
  }
  transferHistory(documentId: string, redo: boolean): BlockTransferStatus | undefined {
    if (this.stopped) return
    const candidates = redo ? this.transferFuture : this.transferPast
    for (const key of [...candidates].reverse()) {
      const entry = this.transfers.get(key)!, checkpoints = redo ? entry.before : entry.after
      const sourceCheckpoints = redo ? entry.sourceBefore : entry.sourceAfter
      if (!checkpoints.some(checkpoint => checkpoint.id === documentId) && !sourceCheckpoints.some(row => row.files.some(file => file.id === documentId))) continue
      if (entry.pending) return
      if (!sourceCheckpoints.every(row => row.files.every(file => row.editor.matchesTransferCheckpoint(file)))) return
      for (const checkpoint of checkpoints) {
        const current = this.notes.document(checkpoint.id)
        if (!current || current.epoch !== checkpoint.epoch || current.conflict || current.error || current.organizing || current.loading
          || !sameDocumentContent(current.current.document, checkpoint.document)) return
        const group = this.documents.get(checkpoint.id + ':' + checkpoint.epoch)
        for (const saved of checkpoint.views) if (group?.views.get(saved.view.slot) === saved.view
          && undoDepth(saved.view.editor.prosemirrorState) !== undoDepth(saved.state)) return
      }
      return entry.value
    }
  }
  private invalidateTransferRedo(id: string) {
    this.transferFuture = this.transferFuture.filter(key => !this.transfers.get(key)!.before.some(checkpoint => checkpoint.id === id))
  }
  private content(editor: DocumentEditor, blocks: DocumentBlock[], comments?: DocumentComments) {
    const state = editor.prosemirrorState
    const content = toEditorBlocks(blocks.length ? blocks : [{ id: 'rove-empty-document', type: 'paragraph', content: [] }])
    const nodes = content.map(block => blockToNode(block as Parameters<typeof blockToNode>[0], state.schema, editor.schema.styleSchema))
    const doc = state.doc.copy(Fragment.from(state.doc.firstChild!.copy(Fragment.from(nodes))))
    doc.check(); return restoreCommentAnchors(doc, comments)
  }
  validate(record: NoteRecord) {
    const group = [...this.documents.values()].find(group => group.id === record.document.id), view = group?.views.values().next().value
    if (view) { this.content(view.editor, record.document.blocks, record.document.comments); return }
    // Validate against the maintained schema even before any editing canvas mounts.
    const editor = BlockNoteEditor.create({ schema: documentSchema(this.notes) })
    try { this.content(editor, record.document.blocks) } finally { editor.unmount() }
  }
  private synchronize() {
    for (const group of this.documents.values()) {
      const current = this.notes.document(group.id)
      if (!current || current.epoch !== group.epoch || (current.current.document.blocks === group.blocks && current.current.document.comments === group.comments) || group.failed) continue
      try {
        const undoable = current.replacement?.revision === current.revision && current.replacement.undoable
        const updates = [...group.views.values()].map(view => ({ view, transaction: replaceDocumentTransaction(view.editor.prosemirrorState, this.content(view.editor, current.current.document.blocks, current.current.document.comments), !!undoable) }))
        const local = updates[0]?.transaction
        if (local) group.live?.local([local])
        group.blocks = current.current.document.blocks; group.comments = current.current.document.comments; group.archive.remember(group.blocks)
        for (const { view, transaction } of updates) {
          if (transaction) {
            view.forwarding = true
            try { view.editor.prosemirrorView.dispatch(transaction) } finally { view.forwarding = false }
            const { anchor, head } = view.editor.prosemirrorState.selection
            view.selection = { anchor, head }
            this.notes.rememberPosition(group.id, { anchor, head, scrollTop: view.scrollTop, viewport: view.viewport }, view.slot)
          }
          view.conversion.prime(view.editor.document as unknown as DocumentBlock[], group.blocks)
        }
      } catch { group.failed = true; this.notes.failViews(group.id) }
    }
  }
  static for(notes: DocumentSession) {
    let owner = owners.get(notes)
    if (!owner) { owner = new DocumentEditors(notes); owners.set(notes, owner) }
    return owner
  }
  private renderPresence(group: EditingDocument) {
    const live = group.live, peers = live && !live.error ? live.client.peers.filter(peer => peer.clientID !== live.client.joined.clientID) : []
    for (const view of group.views.values()) {
      const state = view.editor.prosemirrorState
      if (sameLivePeers(nativeLivePeers.getState(state) ?? [], peers)) continue
      view.forwarding = true
      try { view.editor.prosemirrorView.dispatch(state.tr.setMeta(nativeLivePeers, peers).setMeta('addToHistory', false)) }
      finally { view.forwarding = false }
    }
  }
  async joinLive(id: string, role: 'read' | 'write', language: string, reviewed?: { revision: number; version: string }, automatic = false) {
    const current = this.notes.document(id)
    if (!current) return
    const view = this.get(current.current, current.epoch, language, this.notes.getSnapshot().paneSlots[this.notes.getSnapshot().activePane]!)
    const group = this.documents.get(id + ':' + current.epoch)!
    await this.notes.joinLiveBlocks(id, role, joined => {
      const live = new LiveBlockSession(joined, {
        state: () => {
          this.synchronize()
          if (this.stopped || group.failed || this.notes.document(id)?.epoch !== group.epoch)
            throw new Error('Document views could not synchronize. Save a separate copy or reload the document.')
          return view.editor.prosemirrorState
        },
        document: () => this.notes.document(id)!.current.document,
        exchange: request => this.notes.exchangeLiveBlocks(request),
        presence: () => {
          const focused = [...group.views.values()].find(peer => peer.editor.domElement?.isConnected && peer.editor.prosemirrorView.hasFocus())
          const selection = focused?.editor.prosemirrorState.selection
          return { name: liveDisplayName(), selection: selection ? { anchor: selection.anchor, head: selection.head } : null }
        },
        leave: async () => { group.live = undefined; this.renderPresence(group); return this.notes.leaveLiveBlockRoom(joined) },
        changed: () => { this.renderPresence(group); this.notes.liveBlocksChanged(id) },
        apply: (transaction, document, saved) => {
          const updates = [...group.views.values()].map(peer => ({ peer, transaction: replayLiveBlockTransaction(peer.editor.prosemirrorState, transaction) }))
          group.archive.remember(group.blocks)
          for (const { peer, transaction: received } of updates) {
            peer.forwarding = true
            try {
              if (received.docChanged) peer.editor.prosemirrorView.dispatch(received)
              if (!peer.editor.prosemirrorState.doc.eq(peer.editor.pmSchema.nodeFromJSON(transaction.doc.toJSON()))) throw new Error('Document view revisions diverged.')
              peer.journal.take(peer.editor.prosemirrorState)
              peer.conversion.prime(peer.editor.document as unknown as DocumentBlock[], document.blocks)
            } finally { peer.forwarding = false }
            const { anchor, head } = peer.editor.prosemirrorState.selection
            peer.selection = { anchor, head }
            this.notes.rememberPosition(id, { anchor, head, scrollTop: peer.scrollTop, viewport: peer.viewport }, peer.slot)
          }
          group.blocks = document.blocks; group.comments = document.comments
          this.notes.acceptLiveBlocks(id, document, saved)
          // Ordinary save identity reuse must not turn a live receipt into an
          // incoming whole-document replacement on the subscription microtask.
          group.blocks = this.notes.document(id)!.current.document.blocks; group.comments = this.notes.document(id)!.current.document.comments
        },
      }, !!reviewed)
      group.live = live; return live
    }, reviewed, automatic)
  }
  private prune() {
    const retained = new Set(this.notes.getSnapshot().openDocuments.map(tab => tab.id + ':' + tab.epoch))
    for (const [key, document] of this.documents) if (!retained.has(key)) {
      for (const view of document.views.values()) view.dispose()
      this.documents.delete(key)
    }
  }
  peek(id: string, epoch: number, slot: number): EditingView | undefined {
    if (this.stopped) return undefined
    return this.documents.get(id + ':' + epoch)?.views.get(slot)
  }
  get(current: NoteRecord, epoch: number, language: string, slot: number): EditingView {
    const id = current.document.id, key = id + ':' + epoch
    let document = this.documents.get(key)
    if (!document) {
      document = { id, epoch, blocks: current.document.blocks, archive: new DocumentBlockArchive(current.document.blocks), views: new Map(), failed: false }
      this.documents.set(key, document)
    }
    const group = document, existing = group.views.get(slot)
    if (existing) return existing
    const notes = this.notes, schema = documentSchema(notes), target = { id, epoch }, archive = group.archive
    const journal = new DocumentTransactions(), conversion = new DocumentBlockConversion(archive)
    const first = group.views.values().next().value
    const initial = first?.editor.document ?? (current.document.blocks.length ? toEditorBlocks(current.document.blocks) : undefined)
    const comments = new DocumentCommentStore(notes, id, epoch, slot, (): DocumentEditor => editor, notes.commentAuthor)
    const editor = BlockNoteEditor.create({ schema, tables: documentTableOptions,
      // Read-only prose must remain keyboard-focusable for search and selection.
      domAttributes: { editor: { tabindex: '0' } },
      pasteHandler: documentPaste(notes, target),
      links: { isValidLink: allowedDocumentHref },
      extensions: [CommentsExtension({ threadStore: comments, resolveUsers: async ids => ids.map(id => ({ id, username: id, avatarUrl: '' })) }), documentSearch(), documentCopy(notes, target, slot), documentTableImageIntake(notes, target, slot), nativeLivePresence(), createExtension(() => ({ key: 'roveDocumentTransactions', prosemirrorPlugins: [journal.plugin] }))()],
      initialContent: initial as typeof schema.PartialBlock[] | undefined,
      // The upstream image renderer does not catch resolver failures. Keep a
      // missing image renderable so its resource notification can restore it.
      dictionary: { ...(language === 'zh' ? zh : en) }, resolveFileUrl: url => notes.resolveFileUrl(url).catch(() => ''),
      uploadFile: (file, blockId) => notes.uploadFile(file, { ...target, blockId }, url => {
        // Commit before graceful teardown; this also forwards to another pane,
        // even if the editor that initiated the upload is currently unmounted.
        if (blockId && editor.getBlock(blockId)) editor.transact(transaction => {
          transaction.setMeta('addToHistory', false)
          editor.updateBlock(blockId, { props: { url } })
        })
      }),
    })
    const annotated = restoreCommentAnchors(editor.prosemirrorState.doc, current.document.comments)
    const restored = replaceDocumentTransaction(editor.prosemirrorState, annotated, false)
    if (restored) editor.prosemirrorView.dispatch(restored)
    journal.take(editor.prosemirrorState)
    group.comments = current.document.comments
    conversion.prime(editor.document as unknown as DocumentBlock[], current.document.blocks)
    let disposed = false
    const stopBefore = editor.onBeforeChange(() => {
      if (disposed || group.failed || this.stopped || notes.document(id)?.epoch !== epoch) return false
      if (notes.isBlockTransferLocked(id) && !view.forwarding) return false
      if (notes.document(id)?.liveEditing?.role === 'read' && !view.forwarding) return false
    })
    const view: OwnedView = { editor, archive, slot, journal, conversion, forwarding: false, scrollTop: 0, restored: false, dispose() {
      if (disposed) return
      disposed = true; stop(); stopBefore(); comments.dispose(); editor.unmount()
    } }
    group.views.set(slot, view)
    const stop = editor.onChange(() => {
      const transactions = journal.take(editor.prosemirrorState)
      if (disposed || this.stopped || notes.document(id)?.epoch !== epoch || view.forwarding) return
      if (transactions.some(transaction => transaction.docChanged && transaction.getMeta('addToHistory') !== false) && !isHistoryTransaction(transactions[0]!)) this.invalidateTransferRedo(id)
      let failed = false
      try {
        group.live?.local(transactions)
        // Validate every destination before applying any peer transaction.
        const peers = [...group.views.values()].filter(peer => peer !== view).map(peer => ({ peer, transaction: replayDocumentTransactions(peer.editor.prosemirrorState, transactions) }))
        for (const { peer, transaction } of peers) if (transaction) {
          peer.forwarding = true
          try { peer.editor.prosemirrorView.dispatch(transaction) }
          finally { peer.forwarding = false }
          const { anchor, head } = peer.editor.prosemirrorState.selection
          peer.selection = { anchor, head }
          notes.rememberPosition(id, { anchor, head, scrollTop: peer.scrollTop, viewport: peer.viewport }, peer.slot)
        }
      } catch { group.failed = true; failed = true }
      archive.remember(notes.document(id)!.current.document.blocks)
      const blocks = conversion.convert(editor.document as unknown as DocumentBlock[])
      const previous = notes.document(id)!.current.document.comments
      const anchors = captureCommentAnchors(editor.prosemirrorState.doc, previous)
      group.blocks = blocks; group.comments = anchors
      notes.update({ blocks, ...(anchors ? { comments: anchors } : {}) }, target)
      if (failed) notes.failViews(id)
    })
    this.renderPresence(group)
    return view
  }
}
