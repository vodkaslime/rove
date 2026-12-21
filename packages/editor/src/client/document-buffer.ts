import type { Request } from './controller.js'
import { sameDocumentContent } from '../shared/document-source.js'
import type { DocumentBlock, NoteRecord } from '../shared/document.js'
import { mergeDocuments, type DocumentObservation, type MergeChoice } from '../shared/document-merge.js'
import type { HistoryRevision } from '../shared/library.js'
import { sameMetadata, type DocumentMetadata } from '../shared/document-reuse.js'
import { validateDocument } from '../shared/document.js'
import { isSaveConflict } from '../shared/save-errors.js'
import type { LiveBlockSession } from './live-block-session.js'
import type { LivePeer } from '../shared/live-presence.js'

export interface DocumentBufferSnapshot {
  liveEditing?: { role: 'read' | 'write'; pending: number; error: string; clientID: string; peers: readonly LivePeer[] };
  current: NoteRecord; dirty: boolean; saving: boolean; loading: boolean; organizing: boolean;
  error: string; conflict: boolean; recovery: boolean; durable: boolean; revision: number; epoch: number;
  uploading: number; uploadError: string;
  clipboard?: { token: string; owner?: string; status: 'preparing' | 'copied' | 'failed' | 'changed' | 'cancelled' };
  base?: NoteRecord; external?: NoteRecord; externalError?: string; replacement?: { revision: number; undoable: boolean };
  mergeUndo?: { revision: number; document: NoteRecord['document'] };
  sourceUndo?: { revision: number; document: NoteRecord['document'] };
  proposalUndo?: { revision: number; proposalId: string; document: NoteRecord['document'] };
  proposalRedo?: { revision: number; proposalId: string; document: NoteRecord['document'] };
  historyUndo?: { revision: number; document: NoteRecord['document'] };
}

/** One canonical document, independent of focus, tab navigation and other saves. */
export class DocumentBuffer {
  private live?: LiveBlockSession
  private state: DocumentBufferSnapshot
  private timer?: ReturnType<typeof setTimeout>
  private deadline?: ReturnType<typeof setTimeout>
  private saving?: Promise<void>
  private closed = false
  private restoring = false
  private metadataPast: { before: DocumentMetadata; after: DocumentMetadata; field: string; time: number }[] = []
  private metadataFuture: typeof this.metadataPast = []
  private liveProposalDocuments?: NoteRecord['document'][]
  constructor(record: NoteRecord, epoch: number, private readonly request: Request, private readonly changed: () => void, recovered = false, base?: NoteRecord, private readonly persistence: 'host' | 'live' | 'private' = 'host') {
    this.state = { current: record, epoch, revision: 0, dirty: recovered, recovery: recovered, conflict: recovered,
      saving: false, loading: false, organizing: false, error: '', durable: !recovered, uploading: 0, uploadError: '', base: recovered ? base : record }
  }
  getSnapshot = () => this.state
  attachLive(live: LiveBlockSession) { this.live = live; this.liveChanged(); live.start() }
  liveChanged() {
    const live = this.live
    if (!live) return
    const status = { role: live.role, pending: live.pending, error: live.error, clientID: live.client.joined.clientID, peers: live.error ? [] : live.client.peers }, previous = this.state.liveEditing
    if (previous?.role === status.role && previous.pending === status.pending && previous.error === status.error
      && previous.peers === status.peers && this.state.saving === live.saving && this.state.error === live.error) return
    this.patch({ liveEditing: status, saving: live.saving, error: live.error })
  }
  acceptLive(document: NoteRecord['document'], saved?: NoteRecord) {
    const state = this.state, same = sameDocumentContent(document, state.current.document)
    const current = { ...(saved ?? state.current), document: same ? { ...document, blocks: state.current.document.blocks,
      ...(state.current.document.comments ? { comments: state.current.document.comments } : {}) } : document }
    this.patch({ current, ...(saved ? { base: saved, recovery: false, external: undefined, externalError: undefined } : {}),
      dirty: !sameDocumentContent(current.document, (saved ?? state.base ?? state.current).document), revision: state.revision + (same ? 0 : 1) })
  }
  async leaveLive() {
    const live = this.live
    if (!live) return
    await live.flush(); await live.stop()
    const uncertain = !!live.error || !!live.pending
    this.live = undefined
    this.patch({ liveEditing: undefined, saving: false, ...(uncertain ? { dirty: true, conflict: true, error: 'The document changed outside this editor. Review both versions before saving.' } : { error: '' }) })
  }
  retryLive() { return this.live?.flush(true) }
  private writable() { if (this.live?.role === 'read') throw new Error('This live editing participant has read-only access.') }
  requireOrdinary() { if (this.live) throw new Error('Leave live editing before moving, replacing or closing this file.') }
  retainedDocuments() {
    const state = this.state
    return [state.base?.document, state.external?.document, state.mergeUndo?.document,
      state.sourceUndo?.document, state.proposalUndo?.document, state.proposalRedo?.document, state.historyUndo?.document,
      ...(this.liveProposalDocuments ?? []),
      ...[...this.metadataPast, ...this.metadataFuture].flatMap(item => [item.before, item.after].map(metadata => ({ ...state.current.document, ...metadata, blocks: [] })))].filter(value => value !== undefined)
  }
  metadataHistory() {
    const current = this.state.current.document
    return { undo: !!this.metadataPast.length && sameMetadata(current, this.metadataPast.at(-1)!.after), redo: !!this.metadataFuture.length && sameMetadata(current, this.metadataFuture.at(-1)!.before) }
  }
  editMetadata(expected: DocumentMetadata, value: DocumentMetadata, field = '') {
    this.writable()
    const state = this.state
    if (this.closed || state.loading || state.organizing) throw new Error('Wait for the current document operation.')
    if (!sameMetadata(expected, state.current.document)) throw new Error('Document properties changed elsewhere. Review the current values and try again.')
    const next = structuredClone(value)
    validateDocument({ ...state.current.document, ...next })
    if (sameMetadata(next, expected)) return
    if (!this.metadataHistory().undo) this.metadataPast = []
    const previous = this.metadataPast.at(-1), time = Date.now()
    if (field && previous?.field === field && time - previous.time < 1000) { previous.after = next; previous.time = time }
    else this.metadataPast.push({ before: structuredClone({ tags: expected.tags, properties: expected.properties }), after: next, field, time })
    if (this.metadataPast.length > 100) this.metadataPast.shift()
    this.metadataFuture = []; this.updateMetadata(next)
  }
  undoMetadata(redo = false) {
    this.writable()
    if (this.closed || this.state.loading || this.state.organizing) throw new Error('Wait for the current document operation.')
    const history = this.metadataHistory(), stack = redo ? this.metadataFuture : this.metadataPast
    if (!(redo ? history.redo : history.undo)) throw new Error('Document properties changed elsewhere. Review the current values and try again.')
    const entry = stack.pop()!
    ;(redo ? this.metadataPast : this.metadataFuture).push(entry)
    this.updateMetadata(structuredClone(redo ? entry.after : entry.before))
  }
  private updateMetadata(value: DocumentMetadata) {
    this.patch({ current: { ...this.state.current, document: { ...this.state.current.document, ...value } }, dirty: true, revision: this.state.revision + 1 })
    if (!this.state.conflict && !this.state.error) this.schedule()
  }
  patch(value: Partial<DocumentBufferSnapshot>, notify = true) { this.state = { ...this.state, ...value }; if (notify) this.changed() }
  update(value: { title?: string; blocks?: DocumentBlock[]; comments?: import('../shared/document-comments.js').DocumentComments }) {
    this.writable()
    if (this.closed) throw new Error('This document view is no longer active. Reopen it before editing.')
    this.patch({ current: { ...this.state.current, document: { ...this.state.current.document, ...value } }, dirty: true, revision: this.state.revision + 1,
      clipboard: this.state.clipboard?.status === 'copied' ? undefined : this.state.clipboard })
    if (!this.state.conflict && !this.state.error) this.schedule()
  }
  schedule() {
    if (this.closed || this.persistence !== 'host') return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.flush() }, 400)
    this.deadline ??= setTimeout(() => { void this.flush() }, 2000)
  }
  async flush(): Promise<void> {
    clearTimeout(this.timer); clearTimeout(this.deadline); this.timer = undefined; this.deadline = undefined
    if (this.live) { await this.live.flush(); return }
    if (this.persistence !== 'host') { this.changed(); return }
    if (this.restoring || this.state.organizing) return
    if (this.saving) { await this.saving; if (this.state.dirty && !this.state.error) return this.flush(); return }
    if (!this.state.dirty || this.state.conflict) return
    const captured = this.state
    this.patch({ saving: true, error: '' })
    this.saving = Promise.resolve().then(async () => {
      try {
        const saved = await this.request<NoteRecord>('notes.save', { path: captured.current.path, document: captured.current.document, version: captured.current.version })
        const latest = this.state, unchanged = latest.revision === captured.revision
        let current = saved
        if (!unchanged) current = { ...saved, document: { ...latest.current.document, updatedAt: saved.document.updatedAt } }
        else if (saved.document.blocks === captured.current.document.blocks || JSON.stringify(saved.document.blocks) === JSON.stringify(captured.current.document.blocks)) {
          // A normal save changes the version, not the editing tree. Retain its
          // identities to avoid rebuilding every pane after each autosave, while
          // accepting all returned metadata and any genuinely changed blocks.
          current = { ...saved, document: { ...saved.document, blocks: captured.current.document.blocks } }
        }
        this.patch({ current, base: saved, external: undefined, externalError: undefined, dirty: !unchanged, recovery: false })
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        this.patch({ error: detail, conflict: isSaveConflict(detail) })
      } finally { this.saving = undefined; this.patch({ saving: false }) }
    })
    await this.saving
    if (this.state.dirty && !this.state.error) this.schedule()
  }
  async recover() {
    if (this.persistence === 'private') { this.patch({ conflict: false, error: '' }); return }
    try {
      const captured = this.state, disk = await this.request<NoteRecord>('notes.open', { path: captured.current.path })
      if (this.closed) return
      const conflict = disk.version !== captured.current.version
      this.patch({ conflict, external: conflict ? disk : undefined, error: conflict ? 'The disk document changed while a draft was pending. Both versions are retained.' : '' })
      if (!conflict) this.schedule()
    } catch (error) { if (!this.closed) this.patch({ error: String(error), recovery: true }) }
  }
  async refresh(record: NoteRecord, epoch: number) {
    if (this.live) return
    if (this.state.dirty || this.state.saving || this.state.loading) return
    if (record.document.id !== this.state.current.document.id) throw new Error('The document identity changed outside this editor.')
    const changed = record.version !== this.state.current.version
    this.patch({ current: record, base: record, external: undefined, externalError: undefined, ...(changed ? { epoch, revision: this.state.revision + 1, error: '', conflict: false, recovery: false } : {}) })
  }
  observe(observation: DocumentObservation) {
    if (this.live) return
    const state = this.state
    if (this.closed || state.saving || state.loading || state.organizing || state.uploading || observation.path !== state.current.path || observation.version !== state.current.version) return
    const record = observation.record
    if (observation.error || record && (record.document.id !== state.current.document.id || record.document.createdAt !== state.current.document.createdAt)) {
      const error = observation.error || 'The document identity changed outside this editor.'
      if (state.externalError !== error) this.patch({ dirty: true, conflict: true, external: undefined, externalError: error, error })
      return
    }
    if (!record) {
      if (state.external || state.externalError) { this.patch({ external: undefined, externalError: undefined, conflict: false, error: '' }); if (this.state.dirty) this.schedule() }
      return
    }
    if (record.path !== state.current.path) {
      if (sameDocumentContent(record.document, (state.base ?? state.current).document)) {
        const dirty = !sameDocumentContent(state.current.document, record.document)
        this.patch({ current: { ...record, document: dirty ? state.current.document : record.document }, base: record,
          dirty, conflict: false, error: '', external: undefined, externalError: undefined, recovery: false, revision: state.revision + 1 })
        if (dirty) this.schedule()
      } else if (!state.dirty) void this.refresh(record, state.epoch)
      else this.patch({ current: { ...state.current, path: record.path }, base: state.base && { ...state.base, path: record.path },
        external: record, externalError: undefined, conflict: true, revision: state.revision + 1,
        error: 'The document changed outside this editor. Review both versions before saving.' })
      return
    }
    if (state.external?.version === record.version) return
    if (!state.dirty) void this.refresh(record, state.epoch)
    else this.patch({ external: record, externalError: undefined, conflict: true, error: 'The document changed outside this editor. Review both versions before saving.' })
  }
  async merge(choices: Record<string, MergeChoice>, expected: { revision: number; version: string; diskVersion: string }, validate?: (record: NoteRecord) => void) {
    this.requireOrdinary()
    const captured = this.state
    const check = () => {
      if (this.closed || this.state.revision !== expected.revision || this.state.current.version !== expected.version || this.state.external?.version !== expected.diskVersion || this.state.saving || this.state.organizing || this.state.uploading)
        throw new Error('The document changed. Refresh the comparison before merging.')
    }
    check(); this.patch({ loading: true })
    try {
      const disk = await this.request<NoteRecord>('notes.open', { path: captured.current.path }); check()
      if (disk.version !== expected.diskVersion) { this.patch({ external: disk }); throw new Error('The disk document changed again. Refresh the comparison before merging.') }
      const merged = mergeDocuments(captured.base?.document, captured.current.document, disk.document, choices)
      if (merged.unresolved) throw new Error('Choose a version for each conflicting change.')
      const dirty = !sameDocumentContent(merged.document, disk.document)
      const current = dirty ? { ...disk, document: merged.document } : disk
      validate?.(current)
      const revision = this.state.revision + 1
      this.patch({ current, base: disk, external: undefined, externalError: undefined, dirty, conflict: false, recovery: false, error: '', revision, replacement: { revision, undoable: true }, mergeUndo: { revision, document: captured.current.document } })
    } finally { this.patch({ loading: false }); if (this.state.dirty && !this.state.conflict && !this.state.error) this.schedule() }
  }
  undoMerge() {
    this.requireOrdinary()
    const state = this.state
    if (!state.mergeUndo || state.mergeUndo.revision !== state.revision || state.saving || state.loading || state.conflict) throw new Error('The document changed after merging. Use version history to review earlier content.')
    const revision = state.revision + 1
    this.patch({ current: { ...state.current, document: state.mergeUndo.document }, dirty: true, revision, mergeUndo: undefined, replacement: { revision, undoable: true } }); this.schedule()
  }
  applySource(document: NoteRecord['document'], expectedRevision: number) {
    this.requireOrdinary()
    const state = this.state
    if (this.closed || state.revision !== expectedRevision || state.saving || state.loading || state.organizing || state.uploading || state.conflict)
      throw new Error('The document changed. Reopen its source before applying changes.')
    const revision = state.revision + 1
    this.patch({ current: { ...state.current, document }, dirty: true, revision, replacement: { revision, undoable: true }, sourceUndo: { revision, document: state.current.document } })
    if (!this.state.error) this.schedule()
  }
  undoSource() {
    this.requireOrdinary()
    const state = this.state
    if (!state.sourceUndo || state.sourceUndo.revision !== state.revision || state.saving || state.loading || state.conflict)
      throw new Error('The document changed after applying source. Use version history to review earlier content.')
    const revision = state.revision + 1
    this.patch({ current: { ...state.current, document: state.sourceUndo.document }, dirty: true, revision, sourceUndo: undefined, replacement: { revision, undoable: true } }); this.schedule()
  }
  applyProposal(document: NoteRecord['document'], expectedRevision: number, proposalId: string) {
    this.requireOrdinary()
    const state = this.state
    if (this.closed || state.revision !== expectedRevision || state.saving || state.loading || state.organizing || state.uploading || state.conflict)
      throw new Error('The document changed. Request a new proposal before applying changes.')
    validateDocument(document)
    const revision = state.revision + 1
    this.patch({ current: { ...state.current, document: { ...structuredClone(document), updatedAt: state.current.document.updatedAt } }, dirty: true, revision,
      replacement: { revision, undoable: true }, proposalUndo: { revision, proposalId, document: state.current.document }, proposalRedo: undefined, sourceUndo: undefined, mergeUndo: undefined })
    if (!this.state.error) this.schedule()
  }
  async applyLiveProposal(document: NoteRecord['document'], expectedRevision: number, proposalId: string, direction: 'apply' | 'undo' | 'redo' = 'apply') {
    const state = this.state, live = this.live
    if (!live || live.role !== 'write' || this.liveProposalDocuments || this.closed || state.revision !== expectedRevision
      || state.saving || state.loading || state.organizing || state.uploading || state.conflict || state.error)
      throw new Error('The document changed. Request a new proposal before applying changes.')
    validateDocument(document)
    this.liveProposalDocuments = [state.current.document, document]
    try {
      await live.applyProposal(state.current.document, document, crypto.randomUUID())
      // Input remains available while the Host saves. Never give a whole-document
      // undo checkpoint ownership of writing that arrived during that request.
      if (sameDocumentContent(this.state.current.document, document)) {
        const inverse = { revision: this.state.revision, proposalId, document: state.current.document }
        this.patch({ proposalUndo: direction === 'undo' ? undefined : inverse, proposalRedo: direction === 'undo' ? inverse : undefined })
      }
    } finally { this.liveProposalDocuments = undefined }
  }
  async undoLiveProposal(proposalId: string, expectedRevision: number, redo = false) {
    const state = this.state, pending = redo ? state.proposalRedo : state.proposalUndo
    if (!pending || pending.proposalId !== proposalId || pending.revision !== state.revision || state.revision !== expectedRevision)
      throw new Error('The document changed after accepting this proposal. Use version history to review earlier content.')
    await this.applyLiveProposal(pending.document, expectedRevision, proposalId, redo ? 'redo' : 'undo')
  }
  undoProposal(proposalId: string, expectedRevision: number, redo = false) {
    this.requireOrdinary()
    const state = this.state
    const pending = redo ? state.proposalRedo : state.proposalUndo
    if (!pending || pending.proposalId !== proposalId || pending.revision !== state.revision || state.revision !== expectedRevision
      || this.closed || state.saving || state.loading || state.organizing || state.uploading || state.conflict)
      throw new Error('The document changed after accepting this proposal. Use version history to review earlier content.')
    const revision = state.revision + 1
    const inverse = { revision, proposalId, document: state.current.document }
    this.patch({ current: { ...state.current, document: { ...pending.document, updatedAt: state.current.document.updatedAt } }, dirty: true, revision,
      proposalUndo: redo ? inverse : undefined, proposalRedo: redo ? undefined : inverse, replacement: { revision, undoable: true } }); this.schedule()
  }
  async reload(epoch: number) {
    this.requireOrdinary()
    await this.saving
    const captured = this.state
    this.patch({ loading: true })
    try {
      const record = await this.request<NoteRecord>('notes.open', { path: captured.current.path })
      if (this.closed) return
      if (this.state.revision !== captured.revision) throw new Error('The draft changed while reloading. Your changes are retained.')
      if (record.document.id !== captured.current.document.id) throw new Error('The document identity changed outside this editor.')
      this.patch({ current: record, base: record, external: undefined, externalError: undefined, dirty: false, conflict: false, error: '', recovery: false, revision: this.state.revision + 1, epoch })
    } finally { this.patch({ loading: false }) }
  }
  async restore(revision: HistoryRevision, expected: { documentId: string; version: string; revision: number }, validate?: (record: NoteRecord) => void) {
    this.requireOrdinary()
    const captured = this.state
    if (this.closed || captured.loading || captured.saving || captured.dirty || captured.conflict || captured.organizing || captured.uploading || captured.current.document.id !== expected.documentId || captured.current.version !== expected.version || captured.revision !== expected.revision)
      throw new Error('The current document changed. Preview the historical version again.')
    validateDocument(revision.document)
    if (revision.document.id !== captured.current.document.id) throw new Error('The document identity changed outside this editor.')
    validate?.({ ...captured.current, document: revision.document })
    this.restoring = true; this.patch({ loading: true })
    try {
      const restored = await this.request<NoteRecord>('notes.restoreRevision', { path: captured.current.path, key: revision.key, historyVersion: revision.version, version: expected.version })
      validateDocument(restored.document); validate?.(restored)
      const latest = this.state, unchanged = latest.revision === captured.revision
      if (unchanged) {
        const revision = latest.revision + 1
        this.patch({ current: restored, base: restored, revision, dirty: false, error: '', conflict: false,
          replacement: { revision, undoable: true }, historyUndo: { revision, document: captured.current.document }, sourceUndo: undefined, proposalUndo: undefined, mergeUndo: undefined })
      }
      else this.patch({ current: { ...restored, document: latest.current.document }, base: restored, dirty: true, error: 'New typing was kept while history was restored. Review it before saving.' })
    } finally { this.restoring = false; this.patch({ loading: false }) }
  }
  undoHistory(expectedRevision: number) {
    this.requireOrdinary()
    const state = this.state
    if (this.closed || !state.historyUndo || state.historyUndo.revision !== state.revision || state.revision !== expectedRevision
      || state.saving || state.loading || state.organizing || state.uploading || state.conflict)
      throw new Error('The document changed after restoration. Review version history before restoring again.')
    const revision = state.revision + 1
    this.patch({ current: { ...state.current, document: { ...state.historyUndo.document, updatedAt: state.current.document.updatedAt } }, dirty: true, revision,
      historyUndo: undefined, replacement: { revision, undoable: true } }); this.schedule()
  }
  async copy(title: string): Promise<{ record: NoteRecord; dirty: boolean; replace: boolean }> {
    this.requireOrdinary()
    await this.saving
    if (this.closed || this.state.loading) throw new Error('Wait for the current document operation.')
    const captured = this.state
    this.patch({ loading: true })
    try {
      const copied = await this.request<NoteRecord>('notes.create', { title, document: captured.current.document, folder: captured.current.path.slice(0, captured.current.path.lastIndexOf('/')) })
      const latest = this.state, unchanged = latest.revision === captured.revision
      return { record: unchanged ? copied : { ...copied, document: { ...latest.current.document, id: copied.document.id, createdAt: copied.document.createdAt, updatedAt: copied.document.updatedAt } }, dirty: !unchanged, replace: latest.dirty || latest.conflict }
    } finally { this.patch({ loading: false }) }
  }
  async relocate(destination: string | undefined, epoch: number): Promise<boolean> {
    this.requireOrdinary()
    if (this.closed || this.state.loading) throw new Error('Wait for the current document operation.')
    await this.flush()
    const captured = this.state
    if (captured.dirty) throw new Error('Save the current document before organizing it.')
    this.patch({ organizing: true, loading: true, error: '' })
    try {
      const record = destination === undefined
        ? await this.request<null>('notes.trashDocument', { path: captured.current.path, version: captured.current.version })
        : await this.request<NoteRecord>('notes.relocate', { path: captured.current.path, version: captured.current.version, destination })
      const latest = this.state, unchanged = latest.revision === captured.revision
      if (record) this.patch({ current: unchanged ? record : { ...record, document: latest.current.document }, base: record, dirty: !unchanged, epoch })
      else if (!unchanged) this.patch({ dirty: true, conflict: true, error: 'The document moved to Trash while you were typing. Save a separate copy to keep these changes.' })
      return !record && unchanged
    } finally { this.patch({ organizing: false, loading: false }); if (this.state.dirty && !this.state.conflict) this.schedule() }
  }
  async dispose() {
    if (this.closed) return
    this.closed = true; await this.flush(); await this.live?.stop()
    clearTimeout(this.timer); clearTimeout(this.deadline)
  }
  /** A safe copy already owns this pending text; do not write the displaced file. */
  retire() { this.requireOrdinary(); this.closed = true; clearTimeout(this.timer); clearTimeout(this.deadline) }
}
