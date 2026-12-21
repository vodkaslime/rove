import type { Context } from '@deepseek-ai/cordis'
import { RemoteStreamCarrierError, type RemoteStream } from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@rove/editor/remote'
import type { AttachmentPeerFrame, AttachmentPeerReview } from '../types.js'
import type { EditorService } from './service.js'
import type { AttachmentWindowOwnership } from './attachment-window-ownership.js'
import type { AttachmentCleanupFile } from '../shared/attachment-cleanup.js'
import type { AttachmentTrashDeletion } from '../shared/attachment-cleanup.js'

interface WorkspacePeer { stream: RemoteStream<AttachmentPeerFrame>; ticket?: string; signal?: AbortSignal; failure?: string; ready: Set<() => void>; hold?: { id: string; release(): void }; released: Set<() => void> }

/** One page owner, using Harness's stream generations rather than another socket. */
export class AttachmentPeerClient {
  get pageId() { return this.ownership.pageId }
  private readonly workspaces = new Map<string, WorkspacePeer>()
  private readonly unsubscribe: () => void
  private stopped = false
  private closing = false
  constructor(private readonly ctx: Context, private readonly editors: EditorService, private readonly ownership: AttachmentWindowOwnership) {
    const update = () => { for (const editor of editors.getSnapshot()) this.ensure(editor.workspaceId) }
    this.unsubscribe = editors.subscribe(update); update()
  }
  private ensure(workspaceId: string) {
    const existing = this.workspaces.get(workspaceId)
    if (existing) return existing
    if (this.stopped) throw new Error('The editor attachment review has stopped.')
    const remote = this.ctx.remote.roveEditorAttachments, ownership = this.ownership
    const stream = this.ctx.remote.$stream<AttachmentPeerFrame>({
      name: 'Editor attachment references',
      open: async function* (signal) {
        await ownership.ready; signal.throwIfAborted()
        yield* remote.follow({ workspaceId, pageId: ownership.pageId, ...(ownership.recoveryId ? { recoveryId: ownership.recoveryId } : {}),
          ...(ownership.proven ? { recoveryLock: true } : {}) }, signal)
      },
      ended: () => new RemoteStreamCarrierError('Editor attachment stream ended.'),
    })
    const peer: WorkspacePeer = { stream, ready: new Set(), released: new Set() }
    this.workspaces.set(workspaceId, peer)
    void (async () => {
      try {
        for await (const item of stream) {
          const frame = item.value
          if (frame.type === 'ready') {
            peer.ticket = frame.ticket; peer.signal = item.signal; peer.failure = undefined
            item.signal.addEventListener('abort', () => { if (peer.signal === item.signal) { peer.ticket = undefined; this.release(peer) } }, { once: true })
            item.accept(); for (const ready of peer.ready) ready()
          } else if (frame.ticket === peer.ticket && !item.signal.aborted) {
            if (frame.type === 'release') {
              if (peer.hold?.id === frame.requestId) this.release(peer)
              continue
            }
            let references
            try {
              if (frame.type === 'hold') {
                if (peer.hold) throw new Error('Wait for the attachment operation to finish.')
                const release = await this.editors.acquireAttachmentHold(workspaceId, item.signal)
                if (item.signal.aborted) { release(); item.signal.throwIfAborted() }
                peer.hold = { id: frame.requestId, release }
              }
              references = this.editors.editingAttachments(workspaceId)
            } catch (error) { references = { references: [], errors: [{ path: '', message: error instanceof Error ? error.message : 'Some editing-session attachments could not be inspected.' }] } }
            // A rejected receipt makes that review incomplete. It must not
            // permanently poison a still-live stream and prevent the next retry.
            if (item.signal.aborted) { this.release(peer); continue }
            try {
              const receipt = await remote.report({ workspaceId, ticket: frame.ticket, requestId: frame.requestId, references }, item.signal)
              if ((!receipt.ok || !receipt.value) && peer.hold?.id === frame.requestId) this.release(peer)
            } catch (error) {
              if (!item.signal.aborted) throw error
              this.release(peer)
            }
          }
        }
      } catch (error) { if (!this.stopped && !this.closing) {
        peer.failure = error instanceof Error ? error.message : String(error)
        this.ctx.logger('editor-attachments').warn('Attachment reference stream failed: %s', peer.failure)
      } }
      finally { peer.ticket = undefined; this.release(peer); for (const ready of peer.ready) ready() }
    })()
    return peer
  }
  private release(peer: WorkspacePeer) { peer.hold?.release(); peer.hold = undefined; for (const released of peer.released) released() }
  private async recover(workspaceId: string, peer: WorkspacePeer, requested?: AbortSignal) {
    if (!this.ownership.proven || !peer.ticket || !peer.signal || peer.signal.aborted) return
    const ticket = peer.ticket, signal = requested ? AbortSignal.any([requested, peer.signal]) : peer.signal, remote = this.ctx.remote.roveEditorAttachments
    const candidates = await remote.recoveryCandidates(workspaceId, ticket, signal)
    if (!candidates.ok) throw candidates.error
    await this.ownership.withAbsent(candidates.value, signal, async owners => {
      const references = this.editors.editingAttachments(workspaceId)
      if (references.errors.length) return
      const result = await remote.recover({ workspaceId, ticket, owners, references }, signal)
      if (!result.ok) throw result.error
    })
  }
  private async afterRelease(peer: WorkspacePeer) {
    if (!peer.hold) return
    await new Promise<void>((resolve, reject) => {
      const done = () => { clearTimeout(timer); peer.released.delete(done); resolve() }
      const timer = setTimeout(() => { peer.released.delete(done); reject(new Error('Wait for the attachment operation to finish.')) }, 5000)
      peer.released.add(done)
      if (!peer.hold) done()
    })
  }
  async previewCleanup(workspaceId: string, signal: AbortSignal) {
    const peer = this.ensure(workspaceId)
    if (!peer.ticket || peer.signal?.aborted || peer.failure) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.')
    const ticket = peer.ticket, lifetime = AbortSignal.any([signal, peer.signal!])
    try {
      await this.recover(workspaceId, peer, lifetime); lifetime.throwIfAborted()
      const result = await this.ctx.remote.roveEditorAttachments.previewCleanup(workspaceId, ticket, lifetime)
      if (!result.ok) throw result.error
      return result.value
    } finally { await this.afterRelease(peer) }
  }
  async cleanup(workspaceId: string, files: AttachmentCleanupFile[], signal: AbortSignal) {
    const peer = this.ensure(workspaceId)
    if (!peer.ticket || peer.signal?.aborted || peer.failure) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.')
    try {
      const result = await this.ctx.remote.roveEditorAttachments.cleanup(workspaceId, peer.ticket, files, AbortSignal.any([signal, peer.signal!]))
      if (!result.ok) throw result.error
      return result.value
    } finally { await this.afterRelease(peer) }
  }
  async previewTrashDeletion(workspaceId: string, olderThanDays: number, signal: AbortSignal) {
    const peer = this.ensure(workspaceId)
    if (!peer.ticket || peer.signal?.aborted || peer.failure) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.')
    const ticket = peer.ticket, lifetime = AbortSignal.any([signal, peer.signal!])
    try {
      await this.recover(workspaceId, peer, lifetime); lifetime.throwIfAborted()
      const result = await this.ctx.remote.roveEditorAttachments.previewTrashDeletion(workspaceId, ticket, olderThanDays, lifetime)
      if (!result.ok) throw result.error
      return result.value
    } finally { await this.afterRelease(peer) }
  }
  async deleteTrash(workspaceId: string, entries: AttachmentTrashDeletion[], signal: AbortSignal) {
    const peer = this.ensure(workspaceId)
    if (!peer.ticket || peer.signal?.aborted || peer.failure) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.')
    try {
      const result = await this.ctx.remote.roveEditorAttachments.deleteTrash(workspaceId, peer.ticket, entries, AbortSignal.any([signal, peer.signal!]))
      if (!result.ok) throw result.error
      return result.value
    } finally { await this.afterRelease(peer) }
  }
  /** Called after editor disposal, while the original native drain retains RPC. */
  async close() {
    this.closing = true; this.unsubscribe()
    await Promise.all([...this.workspaces].map(async ([workspaceId, peer]) => {
      if (!peer.ticket || peer.signal?.aborted) return
      try {
        await this.ctx.remote.roveEditorAttachments.close({ workspaceId, ticket: peer.ticket, references: this.editors.editingAttachments(workspaceId) }, AbortSignal.any([peer.signal!, AbortSignal.timeout(5000)]))
      } catch { /* A failed final receipt leaves the durable owner disconnected. */ }
      finally { await peer.stream.dispose() }
    }))
  }
  async review(workspaceId: string): Promise<AttachmentPeerReview> {
    const peer = this.ensure(workspaceId)
    if (!peer.ticket && !peer.failure && !peer.stream.signal.aborted) await new Promise<void>(resolve => {
      const done = () => { clearTimeout(timer); peer.ready.delete(done); resolve() }
      const timer = setTimeout(done, 5000); peer.ready.add(done)
    })
    if (!peer.ticket || peer.signal?.aborted || peer.failure) throw new Error('Other editor windows could not be inspected. Reconnect and refresh the attachment review.')
    const ticket = peer.ticket, signal = peer.signal!
    await this.recover(workspaceId, peer); signal.throwIfAborted()
    const result = await this.ctx.remote.roveEditorAttachments.review(workspaceId, ticket, signal)
    if (!result.ok) throw result.error
    return { ...result.value, references: result.value.references.map(row => {
      if (row.use.window !== this.pageId) return row
      const { window: _window, ...use } = row.use
      return { ...row, use }
    }) }
  }
  async dispose() { this.stopped = true; this.unsubscribe(); await Promise.all([...this.workspaces.values()].map(peer => peer.stream.dispose())); this.workspaces.clear() }
}
