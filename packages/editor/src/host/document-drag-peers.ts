import { randomUUID } from 'node:crypto'
import { documentJson } from '../shared/document-edits.js'
import { validateDocument } from '../shared/document.js'
import { blockTransferPath } from '../shared/document-content-transfer.js'
import { dragPeerBusy, dragPeerChanged, dragPeerUnavailable, type DragPeerFrame, type DragPeerGesture, type DragPeerIdentity, type DragPeerReport, type DragPeerTransfer, type DragSource, type DragTransferValue } from '../shared/document-drag-peer.js'
import type { BlockTransferStatus } from '../shared/document-block-transfer.js'

interface Peer {
  workspaceId: string; pageId: string; ticket: string; live: boolean; frames: DragPeerFrame[]; wake?: () => void;
  pending: Map<string, { finish(value?: DragSource, error?: Error): void }>;
}
interface Gesture { token: string; source: Peer; destination?: Peer; expires: number; timer: ReturnType<typeof setTimeout> }
interface TransferHost {
  inspect(key: string): Promise<DragTransferValue>;
  execute(request: DragPeerTransfer, check: () => void): Promise<BlockTransferStatus>;
}
const uuid = (value: string) => typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(value)

/** Ephemeral gestures and affected-file holds over the original Remote carrier. */
export class DocumentDragPeers {
  private readonly peers = new Map<string, Peer>()
  private readonly gestures = new Map<string, Gesture>()
  private readonly guards = new Map<string, AbortController>()
  private stopped = false
  constructor(private readonly workspaceExists: (id: string) => boolean, private readonly host: (id: string, scope: string) => TransferHost,
    private readonly timeout = 5000, private readonly reviewLifetime = 10 * 60 * 1000) {}

  private workspace(id: string) {
    if (this.stopped || !this.workspaceExists(id)) throw new Error(dragPeerUnavailable)
  }
  private peer(request: DragPeerIdentity) {
    this.workspace(request.workspaceId)
    const peer = [...this.peers.values()].find(peer => peer.workspaceId === request.workspaceId && peer.ticket === request.ticket && peer.live)
    if (!peer) throw new Error(dragPeerUnavailable)
    return peer
  }
  private send(peer: Peer, frame: DragPeerFrame) {
    if (!peer.live) throw new Error(dragPeerUnavailable)
    if (peer.frames.length >= 256) { this.disconnect(peer); throw new Error(dragPeerBusy) }
    peer.frames.push(frame); peer.wake?.()
  }
  async *follow(request: { workspaceId: string; pageId: string }, signal: AbortSignal): AsyncIterable<DragPeerFrame> {
    this.workspace(request.workspaceId); signal.throwIfAborted()
    if (!uuid(request.pageId)) throw new Error(dragPeerUnavailable)
    const key = request.workspaceId + ':' + request.pageId, old = this.peers.get(key)
    if (old) this.disconnect(old)
    if (this.peers.size >= 128) throw new Error(dragPeerBusy)
    const peer: Peer = { ...request, ticket: randomUUID(), live: true, frames: [], pending: new Map() }
    this.peers.set(key, peer); this.guards.get(peer.workspaceId)?.abort(new Error(dragPeerBusy))
    const abort = () => this.disconnect(peer)
    signal.addEventListener('abort', abort, { once: true })
    try {
      yield { type: 'ready', ticket: peer.ticket }
      while (peer.live && !signal.aborted) {
        const frame = peer.frames.shift()
        if (frame) { yield frame; continue }
        await new Promise<void>(resolve => { peer.wake = resolve; if (!peer.live || signal.aborted || peer.frames.length) resolve() })
        peer.wake = undefined
      }
    } finally { signal.removeEventListener('abort', abort); this.disconnect(peer) }
  }
  private disconnect(peer: Peer) {
    if (!peer.live) return
    peer.live = false; this.peers.delete(peer.workspaceId + ':' + peer.pageId)
    this.guards.get(peer.workspaceId)?.abort(new Error(dragPeerUnavailable))
    for (const pending of peer.pending.values()) pending.finish(undefined, new Error(dragPeerUnavailable))
    for (const gesture of this.gestures.values()) if (gesture.source === peer || gesture.destination === peer) this.retire(gesture)
    peer.frames.length = 0; peer.wake?.()
  }
  private retire(gesture: Gesture) {
    clearTimeout(gesture.timer); this.gestures.delete(gesture.token)
    for (const peer of [gesture.source, gesture.destination]) if (peer?.live) this.send(peer, { type: 'retire', ticket: peer.ticket, token: gesture.token })
  }
  private expiry(gesture: Gesture, lifetime: number) {
    clearTimeout(gesture.timer); gesture.expires = Date.now() + lifetime
    gesture.timer = setTimeout(() => this.retire(gesture), lifetime); gesture.timer.unref?.()
  }
  offer(request: DragPeerGesture) {
    const peer = this.peer(request)
    if (!uuid(request.token) || this.gestures.has(request.token)) throw new Error(dragPeerUnavailable)
    for (const gesture of this.gestures.values()) if (gesture.source === peer && !gesture.destination) this.retire(gesture)
    if (this.gestures.size >= 128 || [...this.gestures.values()].filter(value => value.source === peer).length >= 8) throw new Error(dragPeerBusy)
    const gesture: Gesture = { token: request.token, source: peer, expires: 0, timer: undefined! }
    this.gestures.set(gesture.token, gesture); this.expiry(gesture, 60_000)
    return true
  }
  end(request: DragPeerGesture, cancelled: boolean) {
    const peer = this.peer(request), gesture = this.gestures.get(request.token)
    if (!gesture || gesture.source !== peer && gesture.destination !== peer) return false
    if (cancelled || gesture.destination === peer) this.retire(gesture)
    else if (!gesture.destination) this.expiry(gesture, 2000)
    return true
  }
  private gesture(request: DragPeerGesture, claim = false) {
    const peer = this.peer(request), gesture = this.gestures.get(request.token)
    if (!gesture || gesture.expires <= Date.now() || !gesture.source.live || gesture.source.workspaceId !== peer.workspaceId
      || gesture.source === peer || gesture.destination && gesture.destination !== peer || !claim && gesture.destination !== peer) throw new Error(dragPeerUnavailable)
    return { peer, gesture }
  }
  private ask(peer: Peer, frame: Omit<Extract<DragPeerFrame, { type: 'prepare' | 'check' }>, 'ticket' | 'requestId'> | Omit<Extract<DragPeerFrame, { type: 'hold' }>, 'ticket' | 'requestId'>,
    signal: AbortSignal, requestId = randomUUID()) {
    signal.throwIfAborted()
    if (peer.pending.size >= 16) throw new Error(dragPeerBusy)
    const result = new Promise<DragSource | undefined>((resolve, reject) => {
      const abort = () => finish(undefined, signal.reason), timer = setTimeout(() => finish(undefined, new Error(dragPeerBusy)), this.timeout)
      const finish = (value?: DragSource, error?: Error) => {
        if (!peer.pending.delete(requestId)) return
        clearTimeout(timer); signal.removeEventListener('abort', abort)
        peer.frames = peer.frames.filter(frame => !('requestId' in frame) || frame.requestId !== requestId)
        if (error) reject(error); else resolve(value)
      }
      peer.pending.set(requestId, { finish }); signal.addEventListener('abort', abort, { once: true })
      try { this.send(peer, { ...frame, ticket: peer.ticket, requestId } as DragPeerFrame) } catch (error) { finish(undefined, error as Error) }
    })
    return { id: requestId, result }
  }
  report(request: DragPeerReport) {
    const peer = this.peer(request), pending = peer.pending.get(request.requestId)
    if (!pending) return false
    let error: Error | undefined
    if (request.error) error = new Error(request.error.slice(0, 2000))
    if (request.source && !error) {
      try {
        documentJson(structuredClone(request.source))
        const { source, ids } = request.source
        blockTransferPath(source.path)
        if (!source.version || !Array.isArray(ids) || ids.length > 10000 || ids.some(id => typeof id !== 'string' || id.length > 200)) throw new Error(dragPeerChanged)
        if ('document' in source) {
          validateDocument(source.document)
          if (source.workspaceId !== peer.workspaceId || source.dirty || source.saving || source.conflict || !source.editable || !ids.length) throw new Error(dragPeerChanged)
        } else if (source.format !== 'markdown' || typeof source.text !== 'string' || !source.range || !Number.isSafeInteger(source.range.from)
          || !Number.isSafeInteger(source.range.to) || source.range.from < 0 || source.range.to <= source.range.from || source.range.to > source.text.length) throw new Error(dragPeerChanged)
      } catch { error = new Error(dragPeerChanged) }
    }
    pending.finish(error ? undefined : request.source, error); return true
  }
  async resolve(request: DragPeerGesture, signal: AbortSignal): Promise<DragSource> {
    const { peer, gesture } = this.gesture(request, true)
    if (gesture.destination) throw new Error(dragPeerUnavailable)
    gesture.destination = peer; this.expiry(gesture, this.reviewLifetime)
    try {
      const source = await this.ask(gesture.source, { type: 'prepare', token: gesture.token }, signal).result
      this.gesture(request); signal.throwIfAborted()
      if (!source) throw new Error(dragPeerUnavailable)
      return source
    } catch (error) { this.retire(gesture); throw error }
  }
  async check(request: DragPeerGesture, signal: AbortSignal) {
    const { gesture } = this.gesture(request)
    await this.ask(gesture.source, { type: 'check', token: gesture.token }, signal).result
    this.gesture(request); signal.throwIfAborted(); return true
  }
  async transfer(request: DragPeerTransfer, signal: AbortSignal): Promise<BlockTransferStatus> {
    const destination = this.peer(request)
    if (!['apply', 'undo', 'redo', 'resume'].includes(request.action) || !uuid(request.key) || typeof request.scope !== 'string' || request.scope.length > 500) throw new Error(dragPeerChanged)
    if (this.guards.has(request.workspaceId)) throw new Error(dragPeerBusy)
    const controller = new AbortController(), lifetime = AbortSignal.any([signal, controller.signal])
    this.guards.set(request.workspaceId, controller)
    const holds: { peer: Peer; id: string }[] = []
    let result: BlockTransferStatus | undefined
    try {
      const gesture = request.token ? this.gesture({ ...request, token: request.token }).gesture : undefined
      const host = this.host(request.workspaceId, request.scope), value = await host.inspect(request.key)
      lifetime.throwIfAborted()
      const peers = [...this.peers.values()].filter(peer => peer.workspaceId === request.workspaceId && peer !== destination)
      await Promise.all(peers.map(peer => {
        const hold = this.ask(peer, { type: 'hold', value, action: request.action, ...(gesture?.source === peer ? { token: gesture.token } : {}) }, lifetime)
        holds.push({ peer, id: hold.id }); return hold.result
      }))
      const check = () => { lifetime.throwIfAborted(); this.peer(request); if (request.token) this.gesture({ ...request, token: request.token }) }
      check(); result = await host.execute(request, check); return result
    } finally {
      // Refresh and checkpoint belong to each original editor owner. A missing
      // receipt cannot erase a committed journal or masquerade as rollback.
      for (const { peer, id } of holds) {
        peer.pending.get(id)?.finish(undefined, new Error(dragPeerBusy))
        if (peer.live) this.send(peer, { type: 'release', ticket: peer.ticket, requestId: id, ...(result ? { result } : {}) })
      }
      if (request.token) { const gesture = this.gestures.get(request.token); if (gesture) this.retire(gesture) }
      if (this.guards.get(request.workspaceId) === controller) this.guards.delete(request.workspaceId)
    }
  }
  dispose() {
    this.stopped = true
    for (const controller of this.guards.values()) controller.abort(new Error(dragPeerUnavailable))
    for (const peer of this.peers.values()) this.disconnect(peer)
    for (const gesture of this.gestures.values()) this.retire(gesture)
  }
}
