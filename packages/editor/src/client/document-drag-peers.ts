import type { Context } from '@deepseek-ai/cordis'
import { RemoteStreamCarrierError, type RemoteStream } from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@rove/editor/remote'
import { dragPeerBusy, dragPeerUnavailable, type DragPeerFrame, type DragSource, type DragTransferAction, type DragTransferValue } from '../shared/document-drag-peer.js'
import type { BlockTransferStatus } from '../shared/document-block-transfer.js'
import type { EditorService } from './service.js'
import type { DocumentSession } from './documents.js'
import { registerDragBridge, type DragSourceOwner } from './document-drag-bridge.js'
import { retainExternalTransfer, type ExternalTransferOrigin } from './content-transfer-origin.js'
import type { MarkdownTransferTarget } from './content-transfer-target.js'

interface WorkspacePeer {
  stream: RemoteStream<DragPeerFrame>; ticket?: string; signal?: AbortSignal; ready: Set<() => void>;
  holds: Map<string, (result?: BlockTransferStatus) => Promise<void>>;
}
interface Offered { workspaceId: string; owner: DragSourceOwner; prepared?: DragSource; offered: Promise<void> }

/** The original Gateway supervises connections; gestures never survive a generation. */
export class DocumentDragPeerClient {
  private readonly workspaces = new Map<string, WorkspacePeer>()
  private readonly registrations = new Map<DocumentSession, () => void>()
  private readonly retired = new WeakSet<DocumentSession>()
  private readonly sources = new Map<string, Offered>()
  private readonly targets = new Map<string, { alive: boolean }>()
  private stopped = false
  private readonly unsubscribe: () => void
  private readonly uncoordinate: () => void
  constructor(private readonly ctx: Context, private readonly editors: EditorService, private readonly pageId: string) {
    const update = () => {
      for (const state of editors.getSnapshot()) {
        if (!editors.listEditors(state.workspaceId).some(info => info.editorId === state.id)) continue
        const notes = editors.get(state.id).documents
        if (this.registrations.has(notes) || this.retired.has(notes)) continue
        this.ensure(state.workspaceId)
        const remove = registerDragBridge(notes, {
          offer: (token, owner) => this.offer(state.workspaceId, token, owner),
          end: (token, cancelled) => this.end(state.workspaceId, token, cancelled),
          resolve: token => this.resolve(state.workspaceId, token),
        })
        const unregister = notes.retainTransferPreparation(() => { this.retired.add(notes); remove(); this.registrations.delete(notes) })
        this.registrations.set(notes, () => { unregister(); remove() })
      }
    }
    this.unsubscribe = editors.subscribe(update)
    this.uncoordinate = editors.coordinatePeerTransfers((workspace, scope, value, action, token) => this.transfer(workspace, scope, value, action, token))
    update()
  }
  private ensure(workspaceId: string) {
    const existing = this.workspaces.get(workspaceId)
    if (existing) return existing
    if (this.stopped) throw new Error(dragPeerUnavailable)
    const remote = this.ctx.remote.roveEditorDrag, pageId = this.pageId
    const stream = this.ctx.remote.$stream<DragPeerFrame>({ name: 'Editor content transfers',
      open: signal => remote.follow({ workspaceId, pageId }, signal),
      ended: () => new RemoteStreamCarrierError('Editor content transfer stream ended.'),
    })
    const peer: WorkspacePeer = { stream, ready: new Set(), holds: new Map() }; this.workspaces.set(workspaceId, peer)
    void (async () => {
      try {
        for await (const item of stream) {
          const frame = item.value
          if (frame.type === 'ready') {
            peer.ticket = frame.ticket; peer.signal = item.signal
            item.signal.addEventListener('abort', () => { if (peer.signal === item.signal) { peer.ticket = undefined; void this.release(peer); this.retireWorkspace(workspaceId) } }, { once: true })
            item.accept(); for (const ready of peer.ready) ready()
          } else if (frame.ticket === peer.ticket && !item.signal.aborted) {
            if (frame.type === 'retire') { this.retire(frame.token); continue }
            if (frame.type === 'release') {
              const release = peer.holds.get(frame.requestId); peer.holds.delete(frame.requestId); await release?.(frame.result); continue
            }
            let source: DragSource | undefined, error: string | undefined
            try {
              const offered = 'token' in frame && frame.token ? this.sources.get(frame.token) : undefined
              if ('token' in frame && frame.token && (!offered || offered.workspaceId !== workspaceId)) throw new Error(dragPeerUnavailable)
              offered?.owner.check()
              if (frame.type === 'prepare') {
                source = await offered!.owner.prepare(); offered!.owner.check(); offered!.prepared = source
              } else if (frame.type === 'hold') {
                if (offered && offered.prepared?.source.path !== frame.value.source) throw new Error(dragPeerUnavailable)
                const release = await this.editors.holdContentTransfer(workspaceId, frame.value, frame.action, item.signal, () => offered?.owner.check())
                if (item.signal.aborted) { await release(); item.signal.throwIfAborted() }
                peer.holds.set(frame.requestId, release)
              }
            } catch (cause) { error = cause instanceof Error ? cause.message : String(cause) }
            if (item.signal.aborted) { await this.release(peer); continue }
            try {
              const receipt = await remote.report({ workspaceId, ticket: frame.ticket, requestId: frame.requestId, ...(source ? { source } : {}), ...(error ? { error } : {}) }, item.signal)
              if (receipt.ok && receipt.value) continue
              const release = peer.holds.get(frame.requestId); peer.holds.delete(frame.requestId); await release?.()
            } catch (error) {
              if (!item.signal.aborted) throw error
              await this.release(peer)
            }
          }
        }
      } catch (error) { if (!this.stopped) this.ctx.logger('editor-drag').warn('Content transfer stream failed: %s', error instanceof Error ? error.message : String(error)) }
      finally { peer.ticket = undefined; await this.release(peer); this.retireWorkspace(workspaceId); for (const ready of peer.ready) ready() }
    })()
    return peer
  }
  private async connection(workspaceId: string) {
    const peer = this.ensure(workspaceId)
    if (!peer.ticket) await new Promise<void>(resolve => {
      const ready = () => { clearTimeout(timer); peer.ready.delete(ready); resolve() }, timer = setTimeout(ready, 5000)
      peer.ready.add(ready)
    })
    if (this.stopped || !peer.ticket || !peer.signal || peer.signal.aborted) throw new Error(dragPeerUnavailable)
    return { peer, ticket: peer.ticket, workspaceId, signal: peer.signal }
  }
  private async release(peer: WorkspacePeer) {
    const held = [...peer.holds.values()]; peer.holds.clear()
    await Promise.allSettled(held.map(release => release()))
  }
  private retire(token: string) { this.sources.get(token)?.owner.retire?.(); this.sources.delete(token); const target = this.targets.get(token); if (target) target.alive = false; this.targets.delete(token) }
  private retireWorkspace(workspaceId: string) {
    for (const [token, source] of this.sources) if (source.workspaceId === workspaceId) this.retire(token)
    // Target checks also retain their original stream AbortSignal.
  }
  private offer(workspaceId: string, token: string, owner: DragSourceOwner) {
    const offered = (async () => {
      const { ticket, signal } = await this.connection(workspaceId)
      if (!this.sources.has(token)) return
      const result = await this.ctx.remote.roveEditorDrag.offer({ workspaceId, ticket, token }, signal)
      if (!result.ok) throw result.error
    })()
    this.sources.set(token, { workspaceId, owner, offered })
    void offered.catch(() => this.retire(token))
    return () => this.end(workspaceId, token, true)
  }
  private end(workspaceId: string, token: string, cancelled: boolean) {
    const offered = this.sources.get(token)
    if (cancelled) this.retire(token)
    void (async () => {
      await offered?.offered
      const { ticket, signal } = await this.connection(workspaceId)
      await this.ctx.remote.roveEditorDrag.end({ workspaceId, ticket, token }, cancelled, signal)
    })().catch(() => {})
  }
  private async resolve(workspaceId: string, token: string) {
    const { ticket, signal } = await this.connection(workspaceId), remote = this.ctx.remote.roveEditorDrag
    const result = await remote.resolve({ workspaceId, ticket, token }, signal)
    if (!result.ok) throw result.error
    const state = { alive: true }; this.targets.set(token, state)
    const check = () => { signal.throwIfAborted(); if (this.stopped || !state.alive) throw new Error(dragPeerUnavailable) }
    const origin: ExternalTransferOrigin = { token, check, validate: async () => {
      check(); const result = await remote.check({ workspaceId, ticket, token }, signal)
      if (!result.ok) throw result.error; check()
    }, release: () => { state.alive = false; this.targets.delete(token); this.end(workspaceId, token, true) } }
    const source = 'document' in result.value.source ? result.value.source : { ...result.value.source, check } as MarkdownTransferTarget
    retainExternalTransfer(source, origin)
    return { source, ids: result.value.ids }
  }
  private async transfer(workspaceId: string, scope: string, value: DragTransferValue, action: DragTransferAction, token?: string) {
    const { ticket, signal } = await this.connection(workspaceId)
    const result = await this.ctx.remote.roveEditorDrag.transfer({ workspaceId, scope, ticket, key: value.key, action, ...(token ? { token } : {}) }, signal)
    if (!result.ok) throw result.error ?? new Error(dragPeerBusy)
    return result.value
  }
  async dispose() {
    this.stopped = true; this.unsubscribe(); this.uncoordinate()
    for (const remove of this.registrations.values()) remove()
    this.registrations.clear()
    for (const token of this.sources.keys()) this.retire(token)
    for (const token of this.targets.keys()) this.retire(token)
    await Promise.all([...this.workspaces.values()].map(peer => peer.stream.dispose())); this.workspaces.clear()
  }
}
