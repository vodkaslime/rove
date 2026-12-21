import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-workspace'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { DragPeerFrame, DragPeerGesture, DragPeerReport, DragPeerTransfer, DragSource, BlockTransferStatus } from '../types.js'
import { DocumentDragPeers } from './document-drag-peers.js'
import type {} from '../index.js'

declare module '@deepseek-ai/cordis' { interface Context { roveEditorDrag: EditorDragService } }

export class EditorDragService extends TypertRemoteService {
  static inject = ['workspaceRegistry', 'roveDocuments']
  private readonly peers: DocumentDragPeers
  constructor(ctx: Context) {
    super(ctx, 'roveEditorDrag')
    this.peers = new DocumentDragPeers(id => ctx.workspaceRegistry.list().some(workspace => workspace.id === id), (id, scope) => {
      const workspace = ctx.workspaceRegistry.list().find(workspace => workspace.id === id)
      if (!workspace) throw new Error('The workspace is not registered.')
      const documents = ctx.roveDocuments.blockTransferScope(workspace.path, scope)
      return { inspect: key => documents.inspectBlockTransfer(key), execute: (request, check) => documents.guardedBlockTransfer(request.key, request.action, check) }
    })
    ctx.effect(() => () => this.peers.dispose())
  }
  @Remote({ mode: 'stream' })
  follow(request: { workspaceId: string; pageId: string }, signal: AbortSignal): AsyncIterable<DragPeerFrame> { return this.peers.follow(request, signal) }
  @Remote
  offer(request: DragPeerGesture, signal: AbortSignal): boolean { signal.throwIfAborted(); return this.peers.offer(request) }
  @Remote
  end(request: DragPeerGesture, cancelled: boolean, signal: AbortSignal): boolean { signal.throwIfAborted(); return this.peers.end(request, cancelled) }
  @Remote
  report(request: DragPeerReport, signal: AbortSignal): boolean { signal.throwIfAborted(); return this.peers.report(request) }
  @Remote
  resolve(request: DragPeerGesture, signal: AbortSignal): Promise<DragSource> { return this.peers.resolve(request, signal) }
  @Remote
  check(request: DragPeerGesture, signal: AbortSignal): Promise<boolean> { return this.peers.check(request, signal) }
  @Remote
  transfer(request: DragPeerTransfer, signal: AbortSignal): Promise<BlockTransferStatus> { return this.peers.transfer(request, signal) }
}
