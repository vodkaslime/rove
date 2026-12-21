import { randomUUID } from 'node:crypto'
import { ChangeSet, Text } from '@codemirror/state'
import { rebaseUpdates } from '@codemirror/collab'
import { LiveScope, type LiveAccessGuard } from './live-scope.js'
import { livePeers, mapLiveSelection, readLivePresence, type LivePresenceMember } from '../shared/live-presence.js'
import type { LiveTextAccess, LiveTextIdentity, LiveTextJoined, LiveTextRequest, LiveTextResponse } from '../shared/live-text.js'

export interface LiveTextStorage {
  run<T>(work: () => Promise<T>, mutation: boolean): Promise<T>;
  read(path: string): Promise<{ path: string; text: string; version: string }>;
  version(path: string): Promise<string>;
  writable(path: string): Promise<void>;
  save(path: string, text: string, version: string): Promise<{ version: string; historyWarning?: string }>;
}
interface Accepted { clientID: string; sequence: number; changes: ChangeSet; bytes: number }
interface Participant extends LivePresenceMember { scope: string; token: string; sequence: number }
interface Room {
  id: string; path: string; text: Text; fileVersion: string; version: number; base: number;
  updates: Accepted[]; bytes: number; members: Map<string, Participant>; nextNumber: number; historyWarning?: string;
}
const maxDocument = 1024 * 1024, maxMessage = 2 * maxDocument, maxHistory = 8 * maxDocument
const stopped = 'Live editing ended. Keep your draft and reconnect.'
const expired = 'Live editing history expired. Keep your draft and reconnect.'
const outside = 'The live document changed outside this session. Keep your draft and review the saved file.'
const invalid = 'Invalid live editing update.'
const validVersion = (version: unknown): version is number => Number.isSafeInteger(version) && (version as number) >= 0

/** Domain coordination only. Original repository serialization, filesystem policy,
 * versioned saves and history own publication. CodeMirror owns transformations. */
export class LiveTextAuthority {
  private rooms = new Map<string, Room>()
  constructor(private readonly storage: LiveTextStorage) {}
  scope(guard?: LiveAccessGuard): LiveTextAccess {
    const scope = randomUUID(), owner = new LiveScope((work, mutation) => this.storage.run(work, mutation), () => {
      for (const room of this.rooms.values()) for (const [token, member] of room.members) if (member.scope === scope) room.members.delete(token)
      this.retire()
    }, guard)
    return {
      join: (path, version, role) => owner.run(() => this.join(scope, path, version, role, owner), false),
      exchange: request => owner.run(() => this.exchange(scope, request, owner), !!request?.updates?.length),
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
  private member(scope: string, value: LiveTextIdentity) {
    this.retire()
    if (!value || typeof value.room !== 'string' || typeof value.clientID !== 'string' || typeof value.token !== 'string') throw new Error(stopped)
    const room = [...this.rooms.values()].find(room => room.id === value.room), member = room?.members.get(value.token)
    if (!room || !member || member.scope !== scope || member.clientID !== value.clientID) throw new Error(stopped)
    member.seen = Date.now(); return { room, member }
  }
  private async join(scope: string, path: string, expected: string, role: 'read' | 'write', owner: LiveScope): Promise<LiveTextJoined> {
    this.retire()
    if (!['read', 'write'].includes(role) || typeof expected !== 'string' || !expected || expected.length > 8192) throw new Error(invalid)
    await owner.authorize(path, role)
    const file = await this.storage.read(path)
    if (Buffer.byteLength(file.text) > maxDocument || file.text.includes('\0')) throw new Error('Live editing supports UTF-8 Markdown up to 1 MiB.')
    if (file.version !== expected) throw new Error(outside)
    if (role === 'write') await this.storage.writable(file.path)
    const identity = await owner.authorize(file.path, role)
    let room = this.rooms.get(file.path)
    if (room && (room.fileVersion !== file.version || room.text.toString() !== file.text)) { this.rooms.delete(file.path); room = undefined }
    if (!room) {
      if (this.rooms.size >= 64) throw new Error('Close an inactive live document before joining another.')
      room = { id: randomUUID(), path: file.path, text: Text.of(file.text.split('\n')), fileVersion: file.version,
        version: 0, base: 0, updates: [], bytes: 0, members: new Map(), nextNumber: 1 }
      this.rooms.set(file.path, room)
    }
    if (room.members.size >= 32) throw new Error('This live document already has 32 participants.')
    const member: Participant = { scope, clientID: randomUUID(), token: randomUUID(), role, sequence: 0, seen: Date.now(), number: room.nextNumber++ }
    if (identity) member.presence = { name: identity.name, selection: null }
    room.members.set(member.token, member)
    return { room: room.id, clientID: member.clientID, token: member.token, path: room.path,
      text: room.text.toString(), version: room.version, fileVersion: room.fileVersion, role, peers: livePeers(room.members.values()) }
  }
  private async exchange(scope: string, request: LiveTextRequest, owner: LiveScope): Promise<LiveTextResponse> {
    const { room, member } = this.member(scope, request)
    await owner.authorize(room.path, member.role)
    if (!validVersion(request.version) || request.version > room.version || !Array.isArray(request.updates) || request.updates.length > 64) throw new Error(invalid)
    if (request.version < room.base) throw new Error(expired)
    const presence = readLivePresence(request.presence, room.updates[request.version - room.base]?.changes.length ?? room.text.length)
    if (Buffer.byteLength(JSON.stringify(request.updates)) > maxMessage) throw new Error('Live editing updates exceed their message limit.')
    if (request.updates.length && member.role !== 'write') throw new Error('This live editing participant has read-only access.')
    if (await this.storage.version(room.path) !== room.fileVersion) { this.rooms.delete(room.path); throw new Error(outside) }
    const over = room.updates.slice(request.version - room.base)
    const priorSequence = member.sequence - over.filter(update => update.clientID === member.clientID).length
    const updates = request.updates.map((update, index) => {
      if (!update || !validVersion(update.sequence) || update.sequence !== priorSequence + index + 1) throw new Error(invalid)
      return { clientID: member.clientID, changes: ChangeSet.fromJSON(update.changes) }
    })
    const rebased = rebaseUpdates(updates, over)
    if (rebased.length) {
      await this.storage.writable(room.path)
      let next = room.text
      const accepted = rebased.map((update, index) => {
        next = update.changes.apply(next)
        return { ...update, sequence: member.sequence + index + 1, bytes: Buffer.byteLength(JSON.stringify(update.changes.toJSON())) }
      })
      const text = next.toString()
      if (Buffer.byteLength(text) > maxDocument || text.includes('\0')) throw new Error('Live editing supports UTF-8 Markdown up to 1 MiB.')
      await owner.authorize(room.path, member.role)
      // Once guarded publication starts, drain it on disposal and acknowledge
      // its durable result in the room. Never roll memory back after a saved file.
      const saved = text === room.text.toString() ? { version: room.fileVersion } : await this.storage.save(room.path, text, room.fileVersion)
      room.text = next; room.fileVersion = saved.version
      for (const update of accepted) for (const peer of room.members.values()) if (peer.presence)
        peer.presence.selection = mapLiveSelection(peer.presence.selection, (position, association) => update.changes.mapPos(position, association))
      if (saved.historyWarning) room.historyWarning = saved.historyWarning; else delete room.historyWarning
      room.updates.push(...accepted); room.version += accepted.length; member.sequence += accepted.length
      room.bytes += accepted.reduce((sum, update) => sum + update.bytes, 0)
    }
    const identity = await owner.authorize(room.path, member.role, undefined, true)
    if (identity) member.presence = { name: identity.name, selection: member.presence?.selection ?? null }
    if (presence) {
      for (const update of room.updates.slice(request.version - room.base))
        presence.selection = mapLiveSelection(presence.selection, (position, association) => update.changes.mapPos(position, association))
      member.presence = { ...presence, name: identity?.name ?? presence.name }
    }
    const response: LiveTextResponse = { room: room.id, from: request.version, version: request.version,
      headVersion: room.version, fileVersion: room.fileVersion, peers: livePeers(room.members.values()),
      updates: room.updates.slice(request.version - room.base, request.version - room.base + 256).map(update => ({ clientID: update.clientID, sequence: update.sequence, changes: update.changes.toJSON() })),
      ...(room.historyWarning ? { historyWarning: room.historyWarning } : {}) }
    response.version += response.updates.length
    while (room.updates.length > 4096 || room.bytes > maxHistory) { room.bytes -= room.updates.shift()!.bytes; room.base++ }
    return response
  }
}
