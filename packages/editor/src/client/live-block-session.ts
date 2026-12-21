import { EditorState, type Transaction } from 'prosemirror-state'
import { DocumentNodeCodec } from '../shared/document-node.js'
import { replaceDocumentTransaction } from '../shared/document-replacement.js'
import { mergeDocuments } from '../shared/document-merge.js'
import { sameDocumentContent } from '../shared/document-source.js'
import type { NoteDocument, NoteRecord } from '../shared/document.js'
import { editableLiveBlockMetadata, liveBlockMetadata, type LiveBlockJoined, type LiveBlockMetadata, type LiveBlockMetadataUpdate, type LiveBlockProposal, type LiveBlockRequest, type LiveBlockResponse } from '../shared/live-blocks.js'
import { LiveBlockClient } from './live-blocks.js'
import type { LivePresenceUpdate } from '../shared/live-presence.js'

export interface LiveBlockOwner {
  state(): EditorState;
  document(): NoteDocument;
  exchange(request: LiveBlockRequest): Promise<LiveBlockResponse>;
  leave(): Promise<unknown>;
  apply(transaction: Transaction, document: NoteDocument, saved?: NoteRecord): void;
  changed(): void;
  presence?(): LivePresenceUpdate;
}
const propertiesChanged = 'Live document properties changed concurrently. Keep your draft and review the saved document.'
const metadata = (value: NoteDocument | LiveBlockMetadata) => editableLiveBlockMetadata(liveBlockMetadata({ ...value, blocks: [] }))
const equal = (a: LiveBlockMetadata, b: LiveBlockMetadata) => sameDocumentContent({ ...a, blocks: [] }, { ...b, blocks: [] })

/** One publication owner per original native buffer. An immutable metadata
 * receipt survives lost replies; newer local edits stay in the original draft. */
export class LiveBlockSession {
  readonly client: LiveBlockClient
  private readonly codec: DocumentNodeCodec
  private readonly confirmedCodec: DocumentNodeCodec
  private baseline: LiveBlockMetadata
  private appliedVersion: string
  private batch?: LiveBlockMetadataUpdate
  private proposal?: LiveBlockProposal
  private submitting = false
  private proposalError = ''
  private timer?: ReturnType<typeof setTimeout>
  private scheduledAt = 0
  private work?: Promise<void>
  private closing = false
  private stopped = false
  error = ''
  constructor(joined: LiveBlockJoined, private readonly owner: LiveBlockOwner, reviewedDraft = false) {
    this.client = new LiveBlockClient(joined, owner.state())
    if (!reviewedDraft && (!sameDocumentContent(joined.record.document, owner.document()) || !this.client.node.eq(owner.state().doc)))
      throw new Error('The document changed while joining live editing. Your draft is retained.')
    if (reviewedDraft) {
      if (joined.role !== 'write') throw new Error('This live editing participant has read-only access.')
      const state = owner.state(), base = EditorState.create({ schema: state.schema, doc: this.client.node })
      const transaction = replaceDocumentTransaction(base, state.doc, false)
      if (transaction) this.client.local([transaction])
    }
    this.codec = new DocumentNodeCodec(joined.record.document, owner.state().schema)
    if (reviewedDraft) this.codec.rememberSource(owner.document())
    this.confirmedCodec = new DocumentNodeCodec(joined.record.document, owner.state().schema)
    this.baseline = metadata(joined.record.document)
    this.appliedVersion = joined.record.version
  }
  get role() { return this.client.joined.role }
  get saving() { return !!this.work && this.pending > 0 }
  get pending() { return this.client.pending + (this.batch || !equal(metadata(this.owner.document()), this.baseline) ? 1 : 0) + (this.proposal ? 1 : 0) }
  async applyProposal(before: NoteDocument, after: NoteDocument, id: string) {
    if (this.stopped || this.closing || this.role !== 'write' || this.error || this.proposal || this.submitting) throw new Error('Resolve pending document operations, source drafts or conflicts before applying a proposal.')
    this.submitting = true; this.proposalError = ''
    try {
      await this.flush()
      if (this.stopped || this.closing || this.error || this.pending || !sameDocumentContent(before, this.owner.document()))
        throw new Error('The document changed. Request a new proposal before applying changes.')
      this.proposal = structuredClone({ id, before, after })
      await this.flush()
      if (this.error || this.proposalError) throw new Error(this.error || this.proposalError)
      if (this.proposal) throw new Error('Resolve pending document operations, source drafts or conflicts before applying a proposal.')
    } finally { this.submitting = false }
  }
  start(delay = 500) {
    if (!this.stopped && !this.closing && !this.error && this.timer && this.scheduledAt <= Date.now() + delay) return
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.stopped && !this.closing && !this.error) {
      this.scheduledAt = Date.now() + delay
      this.timer = setTimeout(() => { this.timer = undefined; void this.flush() }, delay)
    }
  }
  local(transactions: readonly Transaction[]) {
    try { this.client.local(transactions) }
    catch (error) { this.error = error instanceof Error ? error.message : String(error); this.owner.changed() }
    this.start(120)
  }
  async flush(retry = false): Promise<void> {
    if (this.stopped || this.closing) return
    if (this.work) { await this.work; if (retry || this.pending) return this.flush(retry); return }
    if (this.error && !retry) return
    this.error = ''; clearTimeout(this.timer); this.timer = undefined
    this.work = Promise.resolve().then(async () => {
      try {
        let batches = 0
        do {
          // state() first incorporates edits from the original buffer owners
          // before a metadata snapshot or wire request is captured.
          this.owner.state()
          const current = metadata(this.owner.document())
          if (!this.batch && !equal(current, this.baseline)) this.batch = { id: crypto.randomUUID(), base: this.baseline, value: structuredClone(current) }
          const proposal = !this.client.pending && !this.batch ? this.proposal : undefined
          const request = this.client.request(this.batch, this.owner.presence?.())
          const response = await this.owner.exchange({ ...request, ...(proposal ? { proposal } : {}) }), state = this.owner.state()
          if (this.stopped) return
          const sourceBase = response.source ? this.confirmedCodec.document(this.client.savedNode, { ...this.client.metadata, blocks: [] }) : undefined
          const transaction = this.client.receive(response, state)
          let saved: NoteRecord | undefined, local = this.owner.document(), conflict = false
          if (this.client.caughtUp) {
            if (response.source) {
              // ProseMirror maps typing; the original document merger retains
              // canonical fields and pending resources outside that schema.
              const retained = mergeDocuments(sourceBase, local, response.source.document).document
              this.codec.rememberSource(response.source.document); this.confirmedCodec.rememberSource(response.source.document)
              local = { ...local, blocks: retained.blocks }
            }
            // Pending attachment receipts and other private archive data must
            // never be mistaken for a confirmed, durably saved document.
            const confirmed = this.confirmedCodec.document(this.client.savedNode, { ...this.client.metadata, blocks: [] })
            saved = { ...this.client.joined.record, version: this.client.fileVersion, document: confirmed }
            // An accepted batch is the merge baseline even when its first reply
            // was lost. Reapplying the old baseline would duplicate local edits.
            const base = response.metadataAccepted && this.batch ? this.batch.value : this.baseline
            const merged = mergeDocuments({ ...base, blocks: [] }, { ...metadata(local), blocks: [] }, { ...metadata(confirmed), blocks: [] })
            conflict = !!merged.unresolved
            local = { ...merged.document, blocks: local.blocks }
            this.baseline = metadata(confirmed)
            if (response.metadataAccepted) this.batch = undefined
          }
          const document = this.codec.document(transaction.doc, local)
          if (transaction.docChanged || !sameDocumentContent(document, this.owner.document()) || saved && saved.version !== this.appliedVersion) {
            this.owner.apply(transaction, document, saved)
            if (saved) this.appliedVersion = saved.version
          }
          if (proposal) {
            this.proposal = undefined
            if (!response.proposalAccepted) this.proposalError = 'The document changed. Request a new proposal before applying changes.'
          }
          if (conflict) throw new Error(propertiesChanged)
        } while (!this.closing && (this.pending || !this.client.caughtUp) && ++batches < 32)
      } catch (error) {
        if (!this.stopped) {
          const message = error instanceof Error ? error.message : String(error)
          if (this.proposal && message === 'The document changed. Request a new proposal before applying changes.') {
            this.proposal = undefined; this.proposalError = message
          } else this.error = message
        }
      }
      finally { this.work = undefined; if (!this.stopped) { this.owner.changed(); this.start() } }
    })
    this.owner.changed(); await this.work
  }
  async stop() {
    if (this.stopped) return
    this.closing = true; clearTimeout(this.timer)
    await this.work; this.stopped = true
    await this.owner.leave().catch(() => {})
  }
}
