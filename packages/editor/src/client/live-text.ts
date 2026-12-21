import { ChangeSet, EditorState, Text, Transaction, type ChangeSpec } from '@codemirror/state'
import { collab, getSyncedVersion, receiveUpdates, sendableUpdates } from '@codemirror/collab'
import { diff } from '@codemirror/merge'
import type { LiveTextJoined, LiveTextRequest, LiveTextResponse } from '../shared/live-text.js'
import { fileText, normalizedSource, rawSourceOffset, replaceRawSource, sourceViewOffset } from './source-text.js'
import { mapLivePeers, mapLiveSelection, sameLivePeers, type LivePeer, type LivePresenceUpdate } from '../shared/live-presence.js'

const stale = 'The live editing response is stale. Keep your draft and reconnect.'
const rawText = (value: string) => Text.of(value.split('\n'))
const rawDiff = (before: string, after: string) => ChangeSet.of(diff(before, after, { scanLimit: 4096 }).map(change =>
  ({ from: change.fromA, to: change.toA, insert: rawText(after.slice(change.fromB, change.toB)) })), before.length)

/** Keep the original transaction's positions, even in repeated text. Only raw
 * newline restoration outside that transaction needs a residual byte diff. */
export function liveRawChanges(transaction: Transaction): ChangeSet {
  const before = fileText(transaction.startState), after = fileText(transaction.state), changes: ChangeSpec[] = []
  transaction.changes.iterChanges((from, to, nextFrom, nextTo) => changes.push({
    from: rawSourceOffset(before, from), to: rawSourceOffset(before, to),
    insert: rawText(after.slice(rawSourceOffset(after, nextFrom), rawSourceOffset(after, nextTo))),
  }))
  const mapped = ChangeSet.of(changes, before.length), intermediate = mapped.apply(rawText(before)).toString()
  return intermediate === after ? mapped : mapped.compose(rawDiff(intermediate, after))
}

/** Project remote raw positions into the existing LF-normalized editor. Expand
 * split CRLF boundaries together so a newline edit never produces a stray CR. */
export function liveViewChanges(before: string, changes: ChangeSet): ChangeSet {
  const after = changes.apply(rawText(before)).toString()
  const ranges: { from: number; to: number; nextFrom: number; nextTo: number }[] = []
  const split = (text: string, at: number) => text[at - 1] === '\r' && text[at] === '\n'
  changes.iterChanges((from, to, nextFrom, nextTo) => {
    if (split(before, from) || split(after, nextFrom)) { from--; nextFrom-- }
    if (split(before, to) || split(after, nextTo)) { to++; nextTo++ }
    const previous = ranges.at(-1)
    if (previous && (from <= previous.to || nextFrom <= previous.nextTo)) {
      previous.to = Math.max(previous.to, to); previous.nextTo = Math.max(previous.nextTo, nextTo)
    } else ranges.push({ from, to, nextFrom, nextTo })
  })
  return ChangeSet.of(ranges.map(range => ({ from: sourceViewOffset(before, range.from), to: sourceViewOffset(before, range.to),
    insert: rawText(normalizedSource(after.slice(range.nextFrom, range.nextTo))) })), normalizedSource(before).length)
}

/** CodeMirror owns rebasing. The original editor retains selection, history,
 * exact-source effects and private recovery; this state is only the wire replica. */
export class LiveTextClient {
  private state: EditorState
  private confirmed: Text
  private sequence = 0
  private acknowledged = 0
  private readonly sequences = new WeakMap<Transaction, number>()
  private head: number
  fileVersion: string
  peers: readonly LivePeer[] = []
  constructor(readonly joined: LiveTextJoined, reviewedDraft = joined.text) {
    this.peers = joined.peers ?? []
    this.confirmed = rawText(joined.text); this.head = joined.version; this.fileVersion = joined.fileVersion
    this.state = EditorState.create({ doc: this.confirmed, extensions: collab({ startVersion: joined.version, clientID: joined.clientID }) })
    if (reviewedDraft !== joined.text) {
      if (joined.role !== 'write') throw new Error('This live editing participant has read-only access.')
      const update = this.state.update({ changes: rawDiff(joined.text, reviewedDraft) })
      this.sequences.set(update, ++this.sequence); this.state = update.state
    }
  }
  get text() { return this.state.doc.toString() }
  get savedText() { return this.confirmed.toString() }
  get version() { return getSyncedVersion(this.state) }
  get caughtUp() { return this.version === this.head }
  get pending() { return sendableUpdates(this.state).length }
  local(transaction: Transaction) {
    if (fileText(transaction.startState) !== this.text) throw new Error(stale)
    const changes = liveRawChanges(transaction)
    if (changes.empty) return
    if (this.joined.role !== 'write') throw new Error('This live editing participant has read-only access.')
    const update = this.state.update({ changes })
    this.sequences.set(update, ++this.sequence); this.state = update.state
    this.updatePeers(mapLivePeers(this.peers, (position, association) => changes.mapPos(position, association)))
  }
  private updatePeers(peers: readonly LivePeer[]) { if (!sameLivePeers(this.peers, peers)) this.peers = peers }
  private pendingChanges() {
    let changes = ChangeSet.empty(this.confirmed.length)
    for (const update of sendableUpdates(this.state)) changes = changes.compose(update.changes)
    return changes
  }
  request(presence?: LivePresenceUpdate): LiveTextRequest {
    const { room, clientID, token } = this.joined
    const inverse = presence && this.pendingChanges().invertedDesc
    return { room, clientID, token, version: this.version, updates: sendableUpdates(this.state).slice(0, 64).map(update => {
      const sequence = this.sequences.get(update.origin)
      if (sequence === undefined) throw new Error(stale)
      return { sequence, changes: update.changes.toJSON() }
    }), ...(presence && inverse ? { presence: { ...presence, selection: mapLiveSelection(presence.selection, (position, association) => inverse.mapPos(position, association)) } } : {}) }
  }
  receive(response: LiveTextResponse, editor: EditorState): Transaction {
    if (response.room !== this.joined.room || response.from !== this.version || !Array.isArray(response.updates)
      || response.version !== response.from + response.updates.length || !Number.isSafeInteger(response.headVersion)
      || response.headVersion < response.version || response.version < this.version || response.updates.length > 256
      || typeof response.fileVersion !== 'string' || !response.fileVersion || fileText(editor) !== this.text) throw new Error(stale)
    let acknowledged = this.acknowledged, confirmed = this.confirmed
    const updates = response.updates.map(update => {
      if (update.clientID === this.joined.clientID && (update.sequence !== ++acknowledged || acknowledged > this.sequence)) throw new Error(stale)
      const changes = ChangeSet.fromJSON(update.changes)
      confirmed = changes.apply(confirmed)
      return { changes, clientID: update.clientID }
    })
    const received = receiveUpdates(this.state, updates), nextRaw = received.state.doc.toString()
    const transaction = editor.update({ changes: liveViewChanges(this.text, received.changes), effects: replaceRawSource.of(nextRaw), filter: false,
      annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] })
    if (fileText(transaction.state) !== nextRaw) throw new Error(stale)
    this.state = received.state; this.confirmed = confirmed; this.acknowledged = acknowledged; this.head = response.headVersion
    if (this.caughtUp && response.peers) {
      const pending = this.pendingChanges()
      this.updatePeers(mapLivePeers(response.peers, (position, association) => pending.mapPos(position, association)))
    } else this.updatePeers(mapLivePeers(this.peers, (position, association) => received.changes.mapPos(position, association)))
    if (this.caughtUp) this.fileVersion = response.fileVersion
    return transaction
  }
}
