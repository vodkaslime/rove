import { randomUUID } from 'node:crypto'
import type { AttachmentReferences } from '../shared/attachment-library.js'
import type { AttachmentPeerClose, AttachmentPeerFrame, AttachmentPeerReport, AttachmentPeerRequest, AttachmentPeerReview, AttachmentPeerRecovery, AttachmentPeerRecoveryCandidate } from '../types.js'
import { MAX_PEER_REFERENCES, MAX_RETAINED_REFERENCES, type AttachmentPeerStorage, type StoredAttachmentPeer } from './attachment-peer-storage.js'

const disconnected = 'An editor window disconnected. Its last known attachment references are retained; this review is incomplete.'
const unanswered = 'An editor window did not answer the attachment review. Its last known references are retained.'
interface Peer extends StoredAttachmentPeer {
  ticket: string; live: boolean;
  size: number; frames: AttachmentPeerFrame[]; wake?: () => void; issue?: string;
  pending?: { id: string; finish: (answered: boolean) => void; result: Promise<boolean> };
}

/** Domain requests only; the original Gateway owns physical connection lifetimes. */
export class AttachmentPeers {
  private readonly peers = new Map<string, Peer>()
  private readonly revisions = new Map<string, number>()
  private stopped = false
  private reviews = 0
  private writes = Promise.resolve()
  private readonly guards = new Map<string, AbortController>()
  constructor(private readonly workspaceExists: (id: string) => boolean, private readonly timeoutMs = 5000, private readonly storage?: AttachmentPeerStorage) {
    for (const record of storage?.read() ?? []) {
      const peer: Peer = { ...structuredClone(record), ticket: '', live: false, frames: [], size: JSON.stringify(record.references).length }
      this.peers.set(this.key(peer), peer)
    }
  }
  private key(peer: Pick<Peer, 'workspaceId' | 'pageId'>) { return peer.workspaceId + ':' + peer.pageId }
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.writes.then(work)
    this.writes = result.then(() => undefined, () => undefined)
    return result
  }
  private async persist(next: Peer, removed: Peer[] = []) {
    const rows = [...this.peers.values()].filter(peer => this.key(peer) !== this.key(next) && !removed.includes(peer))
    if (!removed.includes(next)) rows.push(next)
    if (rows.length > 128 || rows.reduce((sum, peer) => sum + peer.size, 0) > MAX_RETAINED_REFERENCES) throw new Error('Too many editor windows are retained for attachment review.')
    await this.storage?.write(rows.map(({ workspaceId, pageId, recoveryId, recoveryLock, closed, references }) => ({ workspaceId, pageId, ...(recoveryId ? { recoveryId } : {}), ...(recoveryLock ? { recoveryLock: true } : {}), closed, references: structuredClone(references) })))
  }

  private workspace(id: string) {
    if (this.stopped) throw new Error('The editor attachment review has stopped.')
    if (!this.workspaceExists(id)) throw new Error('The workspace is not registered.')
  }

  async *follow(request: AttachmentPeerRequest, signal: AbortSignal): AsyncIterable<AttachmentPeerFrame> {
    const peer = await this.serial(async () => {
      this.workspace(request.workspaceId); signal.throwIfAborted()
      const valid = (value: string) => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)
      if (!valid(request.pageId) || request.recoveryId !== undefined && !valid(request.recoveryId)
        || request.recoveryLock !== undefined && typeof request.recoveryLock !== 'boolean' || request.recoveryLock && !request.recoveryId) throw new Error('Invalid editor window identity.')
      const key = this.key(request), previous = this.peers.get(key)
      const next: Peer = { ...request, ticket: randomUUID(), live: false, closed: false, frames: [], references: previous?.references ?? { references: [], errors: [] }, size: previous?.size ?? 0 }
      await this.persist(next)
      if (previous) this.disconnect(previous)
      next.live = !signal.aborted && !this.stopped
      this.peers.set(key, next); this.changed(next)
      return next
    })
    const aborted = () => this.disconnect(peer)
    signal.addEventListener('abort', aborted, { once: true })
    try {
      signal.throwIfAborted()
      yield { type: 'ready', ticket: peer.ticket, requestId: '' }
      while (peer.live && !signal.aborted) {
        const frame = peer.frames.shift()
        if (frame) { yield frame; continue }
        await new Promise<void>(resolve => { peer.wake = resolve; if (!peer.live || signal.aborted || peer.frames.length) resolve() })
        peer.wake = undefined
      }
    } finally { signal.removeEventListener('abort', aborted); this.disconnect(peer) }
  }

  private disconnect(peer: Peer) {
    if (!peer.live) return
    peer.live = false; this.changed(peer); peer.pending?.finish(false); peer.frames.length = 0; peer.wake?.()
  }
  private changed(peer: Peer) {
    this.revisions.set(peer.workspaceId, (this.revisions.get(peer.workspaceId) ?? 0) + 1)
    this.guards.get(peer.workspaceId)?.abort(new Error('Editor windows changed during attachment review. Refresh to inspect them again.'))
  }

  private ticket(workspaceId: string, ticket: string) {
    this.workspace(workspaceId)
    const peer = [...this.peers.values()].find(peer => peer.workspaceId === workspaceId && peer.ticket === ticket && peer.live && !peer.closed)
    if (!peer) throw new Error('The editor window connection changed. Review attachments again.')
    return peer
  }

  report(report: AttachmentPeerReport): Promise<boolean> { return this.serial(async () => {
    const peer = this.ticket(report.workspaceId, report.ticket)
    if (!peer.pending || peer.pending.id !== report.requestId) return false
    // Generated codecs validate the shape; domain bounds limit retained memory.
    const observed = report.references.errors.length ? {
      references: [...new Map([...peer.references.references, ...report.references.references].map(row => [JSON.stringify(row), row])).values()],
      errors: report.references.errors,
    } : report.references
    const size = JSON.stringify(observed).length
    const retained = [...this.peers.values()].reduce((sum, row) => sum + row.size, 0) - peer.size
    if (observed.references.length > 10000 || observed.errors.length > 1000
      || size > MAX_PEER_REFERENCES || retained + size > MAX_RETAINED_REFERENCES) {
      peer.issue = 'An editor window exceeded the attachment review limit.'
      peer.pending.finish(false); return false
    }
    // A complete scan includes this browser profile's persisted drafts, including
    // inactive modules. Only that profile may supersede its cleanly closed owners.
    const retired = this.reconciled(peer, observed)
    try { await this.persist({ ...peer, references: observed, size }, retired) }
    catch {
      peer.issue = 'Editor attachment references could not be saved. Refresh to retry.'
      peer.pending?.finish(false); return false
    }
    peer.references = structuredClone(observed); peer.size = size; peer.issue = undefined
    for (const old of retired) this.peers.delete(this.key(old))
    const pending = peer.pending?.id === report.requestId
    if (pending) peer.pending?.finish(true)
    return pending
  }) }

  private reconciled(peer: Peer, references: AttachmentReferences) {
    return peer.recoveryId && !references.errors.length ? [...this.peers.values()].filter(other => other !== peer && other.closed && other.workspaceId === peer.workspaceId && other.recoveryId === peer.recoveryId) : []
  }

  async recoveryCandidates(workspaceId: string, ticket: string): Promise<AttachmentPeerRecoveryCandidate[]> {
    await this.writes
    const peer = this.ticket(workspaceId, ticket)
    if (!peer.recoveryLock || !peer.recoveryId) return []
    return [...this.peers.values()].filter(other => other !== peer && !other.live && !other.closed && other.recoveryLock
      && other.workspaceId === workspaceId && other.recoveryId === peer.recoveryId)
      .map(other => ({ pageId: other.pageId, generation: other.ticket }))
  }

  /** The original Client retains browser locks until this durable handoff ends. */
  recover(request: AttachmentPeerRecovery, signal: AbortSignal): Promise<boolean> { return this.serial(async () => {
    const peer = this.ticket(request.workspaceId, request.ticket), observed = request.references
    signal.throwIfAborted()
    if (this.guards.has(request.workspaceId)) throw new Error('Wait for the attachment operation to finish.')
    if (!peer.recoveryLock || !peer.recoveryId || observed.errors.length || !request.owners.length
      || request.owners.length > 128 || new Set(request.owners.map(owner => owner.pageId)).size !== request.owners.length) return false
    const retired: Peer[] = []
    for (const candidate of request.owners) {
      const old = this.peers.get(request.workspaceId + ':' + candidate.pageId)
      if (!old || old === peer || old.live || old.closed || !old.recoveryLock || old.recoveryId !== peer.recoveryId
        || old.ticket !== candidate.generation) return false
      retired.push(old)
    }
    const size = JSON.stringify(observed).length
    if (observed.references.length > 10000 || size > MAX_PEER_REFERENCES) return false
    signal.throwIfAborted()
    try { await this.persist({ ...peer, references: observed, size }, retired) }
    catch { throw new Error('Editor attachment references could not be saved. Refresh to retry.') }
    peer.references = structuredClone(observed); peer.size = size; peer.issue = undefined
    for (const old of retired) { this.peers.delete(this.key(old)); this.changed(old) }
    return true
  }) }

  close(request: AttachmentPeerClose): Promise<boolean> { return this.serial(async () => {
    const peer = this.ticket(request.workspaceId, request.ticket), observed = request.references
    // A failed final recovery scan cannot release an earlier known reference.
    if (observed.errors.length || observed.references.length > 10000 || JSON.stringify(observed).length > MAX_PEER_REFERENCES) return false
    const next = { ...peer, closed: true, references: structuredClone(observed), size: JSON.stringify(observed).length }
    const retired = this.reconciled(peer, observed)
    if (!observed.references.length) retired.push(next)
    await this.persist(next, retired)
    // Keep the carrier waiting until its Client disposes it after receiving the
    // receipt; ending it here would trigger the original reconnect supervisor.
    peer.closed = true; peer.pending?.finish(false); peer.frames.length = 0; this.changed(peer)
    for (const old of retired) { this.peers.delete(this.key(old)); this.changed(old) }
    if (observed.references.length) { peer.references = next.references; peer.size = next.size; peer.issue = undefined }
    return true
  }) }

  private inspect(peer: Peer, type: 'inspect' | 'hold' = 'inspect'): Promise<boolean> {
    if (!peer.live) return Promise.resolve(false)
    if (peer.pending) return peer.pending.result
    const id = randomUUID()
    let resolve!: (value: boolean) => void
    const result = new Promise<boolean>(done => { resolve = done })
    const timer = setTimeout(() => finish(false), this.timeoutMs)
    const finish = (answered: boolean) => {
      if (peer.pending?.id !== id) return
      clearTimeout(timer); peer.pending = undefined; peer.frames = peer.frames.filter(frame => frame.requestId !== id); resolve(answered)
    }
    peer.pending = { id, result, finish }
    peer.frames.push({ type, ticket: peer.ticket, requestId: id }); peer.wake?.()
    return result
  }

  async review(workspaceId: string, ticket: string, signal: AbortSignal): Promise<AttachmentPeerReview> {
    await this.writes
    this.ticket(workspaceId, ticket); signal.throwIfAborted()
    if (this.guards.has(workspaceId)) throw new Error('Wait for the attachment operation to finish.')
    if (this.reviews >= 16) throw new Error('Too many attachment reviews are running. Try again shortly.')
    this.reviews++
    let abort!: () => void
    try {
      const peers = [...this.peers.values()].filter(peer => peer.workspaceId === workspaceId), revision = this.revisions.get(workspaceId)
      const cancelled = new Promise<never>((_, reject) => { abort = () => reject(signal.reason); signal.addEventListener('abort', abort, { once: true }) })
      const responses = await Promise.race([Promise.all(peers.map(peer => peer.closed ? false : this.inspect(peer))), cancelled])
      signal.throwIfAborted()
      const result: AttachmentPeerReview = { references: [], errors: [], windows: peers.filter(peer => !peer.closed).length, responding: responses.filter(Boolean).length, recoveryWindows: peers.filter(peer => peer.closed && this.peers.has(this.key(peer))).length }
      for (const [index, peer] of peers.entries()) {
        if (peer.closed && !this.peers.has(this.key(peer))) continue
        result.references.push(...peer.references.references.map(row => ({ reference: structuredClone(row.reference), use: { ...structuredClone(row.use), window: peer.pageId, windowClosed: peer.closed } })))
        result.errors.push(...structuredClone(peer.references.errors))
        if (peer.issue) result.errors.push({ path: '', message: peer.issue })
        if (!peer.closed && (!peer.live || !responses[index])) result.errors.push({ path: '', message: peer.live ? unanswered : disconnected })
      }
      if (this.revisions.get(workspaceId) !== revision) result.errors.push({ path: '', message: 'Editor windows changed during attachment review. Refresh to inspect them again.' })
      return result
    } finally { signal.removeEventListener('abort', abort); this.reviews-- }
  }

  /** Hold original editor owners for the entire reference scan and custody work. */
  async guard<T>(workspaceId: string, ticket: string, signal: AbortSignal,
    work: (references: AttachmentReferences, signal: AbortSignal) => Promise<T>): Promise<T> {
    await this.writes
    this.ticket(workspaceId, ticket); signal.throwIfAborted()
    if (this.guards.has(workspaceId)) throw new Error('Wait for the attachment operation to finish.')
    const peers = [...this.peers.values()].filter(peer => peer.workspaceId === workspaceId)
    if (peers.some(peer => !peer.closed && (!peer.live || peer.pending))) throw new Error('All editor windows must finish their current review and reconnect before cleaning attachments.')
    const controller = new AbortController(), lifetime = AbortSignal.any([signal, controller.signal])
    this.guards.set(workspaceId, controller)
    const requested: { peer: Peer; id: string }[] = []
    let abort!: () => void
    try {
      const responses = peers.map(peer => {
        if (peer.closed) return Promise.resolve(true)
        const result = this.inspect(peer, 'hold'); requested.push({ peer, id: peer.pending!.id }); return result
      })
      const cancelled = new Promise<never>((_, reject) => { abort = () => reject(lifetime.reason); lifetime.addEventListener('abort', abort, { once: true }); if (lifetime.aborted) abort() })
      const answered = await Promise.race([Promise.all(responses), cancelled])
      lifetime.throwIfAborted()
      if (answered.some(value => !value)) throw new Error('Some editor windows could not pause editing. Try again after their current operations finish.')
      const references: AttachmentReferences = { references: [], errors: [] }
      for (const peer of peers) {
        references.references.push(...structuredClone(peer.references.references))
        references.errors.push(...structuredClone(peer.references.errors))
      }
      if (references.errors.length) throw new Error(references.errors[0]!.message)
      return await work(references, lifetime)
    } finally {
      lifetime.removeEventListener('abort', abort)
      for (const { peer, id } of requested) {
        if (peer.pending?.id === id) peer.pending.finish(false)
        if (peer.live) { peer.frames.push({ type: 'release', ticket: peer.ticket, requestId: id }); peer.wake?.() }
      }
      if (this.guards.get(workspaceId) === controller) this.guards.delete(workspaceId)
    }
  }

  async dispose() { this.stopped = true; for (const guard of this.guards.values()) guard.abort(new Error('The editor attachment review has stopped.')); for (const peer of this.peers.values()) this.disconnect(peer); await this.writes; this.peers.clear() }
}
