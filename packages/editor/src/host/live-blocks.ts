import { createHash, randomUUID } from 'node:crypto'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { Step, Mapping, type StepMap } from 'prosemirror-transform'
import { validateDocument, type NoteDocument, type NoteRecord } from '../shared/document.js'
import { mergeDocuments } from '../shared/document-merge.js'
import { sameDocumentContent } from '../shared/document-source.js'
import { editableLiveBlockMetadata, liveBlockMetadata, type LiveBlockAccess, type LiveBlockJoined, type LiveBlockRequest, type LiveBlockResponse } from '../shared/live-blocks.js'
import type { LiveTextIdentity } from '../shared/live-text.js'
import { NativeDocumentCodec } from './native-document.js'
import { LiveScope, type LiveAccessGuard } from './live-scope.js'
import { livePeers, mapLiveSelection, readLivePresence, type LivePresenceMember } from '../shared/live-presence.js'
import { replaceDocumentTransaction } from '../shared/document-replacement.js'
import { documentJson } from '../shared/document-edits.js'

export interface LiveBlockStorage {
  run<T>(work: () => Promise<T>, mutation: boolean): Promise<T>;
  read(path: string): Promise<NoteRecord>;
  version(path: string): Promise<string>;
  writable(path: string): Promise<void>;
  save(path: string, document: NoteDocument, version: string): Promise<NoteRecord>;
}
interface Participant extends LivePresenceMember { scope: string; token: string; metadataID?: string; proposal?: { id: string; payload: string } }
interface Accepted { clientID: string; step: unknown; bytes: number; map: StepMap; beforeSize: number }
interface Room {
  id: string; path: string; record: NoteRecord; node: Node; codec: NativeDocumentCodec;
  version: number; base: number; updates: Accepted[]; bytes: number; members: Map<string, Participant>; nextNumber: number; sourceEpoch: number;
}
const stopped = 'Live editing ended. Keep your draft and reconnect.'
const expired = 'Live editing history expired. Keep your draft and reconnect.'
const outside = 'The live document changed outside this session. Keep your draft and review the saved file.'
const invalid = 'Invalid live editing update.'
const validVersion = (version: unknown): version is number => Number.isSafeInteger(version) && (version as number) >= 0
const maxMessage = 2 * 1024 * 1024, maxHistory = 8 * 1024 * 1024

/** ProseMirror's central-authority protocol accepts steps only at the current
 * version. Stale clients receive the accepted steps and rebase with upstream
 * collab before resubmission. Original repository/history own every file write. */
export class LiveBlockAuthority {
  private readonly rooms = new Map<string, Room>()
  constructor(private readonly storage: LiveBlockStorage) {}
  scope(guard?: LiveAccessGuard): LiveBlockAccess {
    const scope = randomUUID(), owner = new LiveScope((work, mutation) => this.storage.run(work, mutation), () => {
      for (const room of this.rooms.values()) for (const [token, member] of room.members) if (member.scope === scope) room.members.delete(token)
      this.retire()
    }, guard)
    return {
      join: (path, version, role) => owner.run(() => this.join(scope, path, version, role, owner), false),
      exchange: request => owner.run(() => this.exchange(scope, request, owner), !!request?.steps?.length || !!request?.metadata || !!request?.proposal),
      leave: identity => owner.run(async () => { const { room, member } = this.member(scope, identity); room.members.delete(member.token); this.retire() }, false),
      dispose: () => owner.dispose(),
    }
  }
  private retire() {
    const cutoff = Date.now() - 5 * 60000
    for (const [path, room] of this.rooms) {
      for (const [token, member] of room.members) if (member.seen < cutoff) room.members.delete(token)
      if (!room.members.size) this.rooms.delete(path)
    }
  }
  private member(scope: string, identity: LiveTextIdentity) {
    this.retire()
    if (!identity || typeof identity.room !== 'string' || typeof identity.clientID !== 'string' || typeof identity.token !== 'string') throw new Error(stopped)
    const room = [...this.rooms.values()].find(room => room.id === identity.room), member = room?.members.get(identity.token)
    if (!room || !member || member.scope !== scope || member.clientID !== identity.clientID) throw new Error(stopped)
    member.seen = Date.now(); return { room, member }
  }
  private async join(scope: string, path: string, expected: string, role: 'read' | 'write', owner: LiveScope): Promise<LiveBlockJoined> {
    this.retire()
    if (!['read', 'write'].includes(role) || typeof expected !== 'string' || !expected || expected.length > 8192) throw new Error(invalid)
    await owner.authorize(path, role)
    const record = await this.storage.read(path)
    if (record.version !== expected) throw new Error(outside)
    if (role === 'write') await this.storage.writable(record.path)
    const identity = await owner.authorize(record.path, role, record.document.id)
    let room = this.rooms.get(record.path)
    if (room && room.record.version !== record.version) { this.rooms.delete(record.path); room = undefined }
    if (!room) {
      if (this.rooms.size >= 16) throw new Error('Close an inactive live document before joining another.')
      const codec = new NativeDocumentCodec(record.document)
      room = { id: randomUUID(), path: record.path, record, codec, node: codec.node, version: 0, base: 0, updates: [], bytes: 0, members: new Map(), nextNumber: 1, sourceEpoch: 0 }
      this.rooms.set(record.path, room)
    }
    if (room.members.size >= 32) throw new Error('This live document already has 32 participants.')
    const member: Participant = { scope, clientID: randomUUID(), token: randomUUID(), role, seen: Date.now(), number: room.nextNumber++ }
    if (identity) member.presence = { name: identity.name, selection: null }
    room.members.set(member.token, member)
    return { room: room.id, clientID: member.clientID, token: member.token, record: structuredClone(room.record), node: JSON.parse(JSON.stringify(room.node.toJSON())), version: room.version, role, peers: livePeers(room.members.values()), sourceEpoch: room.sourceEpoch }
  }
  private async exchange(scope: string, request: LiveBlockRequest, owner: LiveScope): Promise<LiveBlockResponse> {
    const { room, member } = this.member(scope, request)
    await owner.authorize(room.path, member.role, room.record.document.id)
    if (!validVersion(request.version) || request.version > room.version || !Array.isArray(request.steps) || request.steps.length > 64) throw new Error(invalid)
    if (request.sourceEpoch !== undefined && (!validVersion(request.sourceEpoch) || request.sourceEpoch > room.sourceEpoch)) throw new Error(invalid)
    if (request.version < room.base) throw new Error(expired)
    const presence = readLivePresence(request.presence, room.updates[request.version - room.base]?.beforeSize ?? room.node.content.size)
    if (Buffer.byteLength(JSON.stringify([request.steps, request.metadata, request.proposal])) > maxMessage) throw new Error('Live editing updates exceed their message limit.')
    if ((request.steps.length || request.metadata || request.proposal) && member.role !== 'write') throw new Error('This live editing participant has read-only access.')
    if (request.metadata && (typeof request.metadata.id !== 'string' || !/^[a-f\d-]{36}$/.test(request.metadata.id))) throw new Error(invalid)
    const proposal = request.proposal
    const proposalPayload = proposal && createHash('sha256').update(JSON.stringify(proposal)).digest('hex')
    if (proposal) {
      if (typeof proposal.id !== 'string' || !/^[a-f\d-]{36}$/.test(proposal.id) || request.steps.length || request.metadata) throw new Error(invalid)
      documentJson(proposal); validateDocument(proposal.before); validateDocument(proposal.after)
      if (proposal.before.id !== proposal.after.id || proposal.before.createdAt !== proposal.after.createdAt) throw new Error(invalid)
      if (member.proposal?.id === proposal.id && member.proposal.payload !== proposalPayload) throw new Error(invalid)
    }
    if (await this.storage.version(room.path) !== room.record.version) { this.rooms.delete(room.path); throw new Error(outside) }
    const newMetadata = request.metadata && request.metadata.id !== member.metadataID
    const newProposal = proposal && member.proposal?.id !== proposal.id
    if (request.version === room.version && (request.steps.length || newMetadata || newProposal)) {
      await this.storage.writable(room.path)
      let node = room.node, document = room.record.document, codec = room.codec
      let steps = request.steps
      if (newProposal && proposal) {
        if (!sameDocumentContent(proposal.before, document)) throw new Error('The document changed. Request a new proposal before applying changes.')
        codec = new NativeDocumentCodec(proposal.after)
        const next = codec.node
        steps = replaceDocumentTransaction(EditorState.create({ doc: node }), next, false)?.steps.map(step => step.toJSON()) ?? []
        // Keep a reviewed operation within one existing exchange response.
        if (steps.length > 64) throw new Error('Live editing updates exceed their message limit.')
        document = proposal.after
      }
      const accepted = steps.map(value => {
        const beforeSize = node.content.size, step = Step.fromJSON(room.codec.schema, value), result = step.apply(node)
        if (result.failed || !result.doc) throw new Error(invalid)
        node = result.doc; node.check()
        // The maintained schema uses undefined for optional media attributes.
        // Normalize them at the original lossless-JSON transport boundary.
        const json = JSON.parse(JSON.stringify(step.toJSON()))
        return { clientID: newProposal ? 'proposal:' + proposal!.id : member.clientID, step: json, bytes: Buffer.byteLength(JSON.stringify(json)), map: step.getMap(), beforeSize }
      })
      if (accepted.reduce((size, update) => size + update.bytes, 0) > maxMessage) throw new Error('Live editing updates exceed their message limit.')
      if (newMetadata && request.metadata) {
        const base = validateDocument({ ...editableLiveBlockMetadata(request.metadata.base), blocks: [] }), value = validateDocument({ ...editableLiveBlockMetadata(request.metadata.value), blocks: [] })
        const merged = mergeDocuments(base, value, { ...editableLiveBlockMetadata(liveBlockMetadata(document)), blocks: [] })
        if (merged.unresolved) throw new Error('Live document properties changed concurrently. Keep your draft and review the saved document.')
        document = { ...merged.document, blocks: document.blocks }
      }
      node.descendants(child => {
        if (child.marks.some(mark => mark.type.name === 'comment' && !document.comments?.[mark.attrs.threadId]))
          throw new Error('A live document contains an unposted comment anchor.')
      })
      const prepared = codec.prepare(node, document), next = validateDocument(prepared.document)
      await owner.authorize(room.path, member.role, room.record.document.id)
      // Drain a save already admitted by the original queue. Publish the room
      // only after it succeeds; failed preparations never mutate its archive.
      const saved = sameDocumentContent(next, room.record.document) ? room.record : await this.storage.save(room.path, next, room.record.version)
      prepared.commit(); room.codec = codec; room.node = node; room.record = saved
      const mapping = new Mapping(accepted.map(update => update.map))
      for (const peer of room.members.values()) if (peer.presence) peer.presence.selection = mapLiveSelection(peer.presence.selection, (position, association) => mapping.map(position, association))
      room.updates.push(...accepted); room.version += accepted.length; room.bytes += accepted.reduce((sum, update) => sum + update.bytes, 0)
      if (newMetadata) member.metadataID = request.metadata!.id
      if (newProposal) { member.proposal = { id: proposal!.id, payload: proposalPayload! }; room.sourceEpoch++ }
    }
    const identity = await owner.authorize(room.path, member.role, room.record.document.id, true)
    if (identity) member.presence = { name: identity.name, selection: member.presence?.selection ?? null }
    if (presence) {
      const mapping = new Mapping(room.updates.slice(request.version - room.base).map(update => update.map))
      member.presence = { ...presence, name: identity?.name ?? presence.name, selection: mapLiveSelection(presence.selection, (position, association) => mapping.map(position, association)) }
    }
    const updates: LiveBlockResponse['updates'] = []; let bytes = 0
    for (const update of room.updates.slice(request.version - room.base, request.version - room.base + 256)) {
      if (updates.length && bytes + update.bytes > maxMessage) break
      updates.push({ clientID: update.clientID, step: update.step }); bytes += update.bytes
    }
    const response: LiveBlockResponse = { room: room.id, from: request.version, version: request.version + updates.length,
      headVersion: room.version, fileVersion: room.record.version, updates, metadata: liveBlockMetadata(room.record.document),
      metadataAccepted: !!request.metadata && member.metadataID === request.metadata.id, peers: livePeers(room.members.values()),
      ...(proposal ? { proposalAccepted: member.proposal?.id === proposal.id } : {}),
      // Reviewed blocks can introduce canonical fields outside the editor
      // schema. Send their original source until this Client acknowledges it.
      ...((request.sourceEpoch ?? 0) !== room.sourceEpoch ? { source: { epoch: room.sourceEpoch, document: room.record.document } } : {}) }
    while (room.updates.length > 4096 || room.bytes > maxHistory) { room.bytes -= room.updates.shift()!.bytes; room.base++ }
    return structuredClone(response)
  }
}
