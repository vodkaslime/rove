import { EditorState, type Transaction } from 'prosemirror-state'
import { Mapping, Step } from 'prosemirror-transform'
import { collab, getVersion, receiveTransaction, sendableSteps } from 'prosemirror-collab'
import type { Node } from 'prosemirror-model'
import type { LiveBlockJoined, LiveBlockMetadataUpdate, LiveBlockRequest, LiveBlockResponse } from '../shared/live-blocks.js'
import { mapLivePeers, mapLiveSelection, sameLivePeers, type LivePeer, type LivePresenceUpdate } from '../shared/live-presence.js'
import { DocumentNodeCodec } from '../shared/document-node.js'
import { validateDocument } from '../shared/document.js'

const stale = 'The live editing response is stale. Keep your draft and reconnect.'

/** Preserve ProseMirror's mirror maps and rebased count when delivering the
 * wire replica's transaction to the original editor/history owner. */
export function replayLiveBlockTransaction(state: EditorState, received: Transaction): Transaction {
  if (!state.doc.eq(state.schema.nodeFromJSON(received.before.toJSON()))) throw new Error(stale)
  const transaction = state.tr.setMeta('addToHistory', false)
  for (const step of received.steps) transaction.step(Step.fromJSON(state.schema, step.toJSON()))
  // Replace the equivalent unannotated mapping after replay. The maintained
  // public copy operation retains mirror pairs required by original history.
  const mapped: { mapping: Mapping } = transaction
  mapped.mapping = new Mapping()
  mapped.mapping.appendMapping(received.mapping)
  const rebased = received.getMeta('rebased')
  if (rebased !== undefined) transaction.setMeta('rebased', rebased)
  if (!transaction.doc.eq(state.schema.nodeFromJSON(received.doc.toJSON()))) throw new Error(stale)
  return transaction
}

/** The upstream collab plugin owns pending steps and rebasing. Mounted editors
 * keep their existing history, selection, comments and private recovery owners. */
export class LiveBlockClient {
  private state: EditorState
  private confirmed: Node
  private head: number
  private sourceEpoch: number
  fileVersion: string
  metadata: LiveBlockResponse['metadata']
  peers: readonly LivePeer[] = []
  constructor(readonly joined: LiveBlockJoined, editor: EditorState) {
    this.peers = joined.peers ?? []
    this.sourceEpoch = joined.sourceEpoch ?? 0
    this.confirmed = editor.schema.nodeFromJSON(joined.node); this.head = joined.version; this.fileVersion = joined.record.version
    const { blocks, ...metadata } = joined.record.document; this.metadata = metadata
    this.state = EditorState.create({ doc: this.confirmed, plugins: [collab({ version: joined.version, clientID: joined.clientID })] })
  }
  get node() { return this.state.doc }
  get savedNode() { return this.confirmed }
  get version() { return getVersion(this.state) }
  get caughtUp() { return this.version === this.head }
  get pending() { return sendableSteps(this.state)?.steps.length ?? 0 }
  local(transactions: readonly Transaction[]) {
    for (const transaction of transactions) {
      if (!this.node.eq(this.state.schema.nodeFromJSON(transaction.before.toJSON()))) throw new Error(stale)
      if (!transaction.docChanged) continue
      if (this.joined.role !== 'write') throw new Error('This live editing participant has read-only access.')
      const update = this.state.tr
      for (const step of transaction.steps) update.step(Step.fromJSON(this.state.schema, step.toJSON()))
      if (!update.doc.eq(this.state.schema.nodeFromJSON(transaction.doc.toJSON()))) throw new Error(stale)
      this.state = this.state.apply(update)
      this.updatePeers(mapLivePeers(this.peers, (position, association) => update.mapping.map(position, association)))
    }
  }
  private updatePeers(peers: readonly LivePeer[]) { if (!sameLivePeers(this.peers, peers)) this.peers = peers }
  private pendingMapping() { return new Mapping(sendableSteps(this.state)?.steps.map(step => step.getMap()) ?? []) }
  request(metadata?: LiveBlockMetadataUpdate, presence?: LivePresenceUpdate): LiveBlockRequest {
    const { room, clientID, token } = this.joined
    const inverse = presence && this.pendingMapping().invert()
    return { room, clientID, token, version: this.version, sourceEpoch: this.sourceEpoch, steps: sendableSteps(this.state)?.steps.slice(0, 64).map(step => step.toJSON()) ?? [], ...(metadata ? { metadata } : {}),
      ...(presence && inverse ? { presence: { ...presence, selection: mapLiveSelection(presence.selection, (position, association) => inverse.map(position, association)) } } : {}) }
  }
  receive(response: LiveBlockResponse, editor: EditorState): Transaction {
    if (response.room !== this.joined.room || response.from !== this.version || !Array.isArray(response.updates)
      || response.version !== response.from + response.updates.length || response.updates.length > 256
      || !Number.isSafeInteger(response.headVersion) || response.headVersion < response.version
      || typeof response.fileVersion !== 'string' || !response.fileVersion || !editor.doc.eq(this.node)) throw new Error(stale)
    let confirmed = this.confirmed
    const steps = response.updates.map(update => {
      const step = Step.fromJSON(editor.schema, update.step), result = step.apply(confirmed)
      if (result.failed || !result.doc) throw new Error(stale)
      confirmed = result.doc; return step
    })
    if (response.source) {
      if (!Number.isSafeInteger(response.source.epoch) || response.source.epoch <= this.sourceEpoch
        || validateDocument(response.source.document).id !== this.joined.record.document.id) throw new Error(stale)
      if (response.version === response.headVersion && !new DocumentNodeCodec(response.source.document, editor.schema).node.eq(confirmed)) throw new Error(stale)
    }
    const received = receiveTransaction(this.state, steps, response.updates.map(update => update.clientID)), transaction = replayLiveBlockTransaction(editor, received)
    this.state = this.state.apply(received); this.confirmed = confirmed; this.head = response.headVersion
    if (this.caughtUp && response.peers) {
      const pending = this.pendingMapping()
      this.updatePeers(mapLivePeers(response.peers, (position, association) => pending.map(position, association)))
    } else this.updatePeers(mapLivePeers(this.peers, (position, association) => transaction.mapping.map(position, association)))
    if (this.caughtUp) { this.fileVersion = response.fileVersion; this.metadata = response.metadata; if (response.source) this.sourceEpoch = response.source.epoch }
    return transaction
  }
}
