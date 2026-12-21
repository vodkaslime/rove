import { Service, type Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-workspace'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { AttachmentPeers } from './attachment-peers.js'
import { attachmentPeerDomain } from './attachment-peer-storage.js'
import type { AttachmentPeerClose, AttachmentPeerFrame, AttachmentPeerReport, AttachmentPeerRequest, AttachmentPeerReview } from '../types.js'
import type { AttachmentCleanupFile, AttachmentCleanupPreview, AttachmentCleanupResult } from '../types.js'
import type { AttachmentPeerRecovery, AttachmentPeerRecoveryCandidate } from '../types.js'
import type { AttachmentTrashDeletion, AttachmentTrashPreview, AttachmentTrashDeleted } from '../types.js'
import type {} from '../index.js'

declare module '@deepseek-ai/cordis' { interface Context { roveEditorAttachments: EditorAttachmentService } }

/** Attachment coordination over the original authenticated Remote carrier. */
export class EditorAttachmentService extends TypertRemoteService {
  static inject = ['workspaceRegistry', 'storageDomain', 'roveDocuments']
  private peers!: AttachmentPeers
  constructor(ctx: Context) {
    super(ctx, 'roveEditorAttachments')
  }
  protected async [Service.init]() {
    const domain = await this.ctx.storageDomain.open(attachmentPeerDomain)
    this.peers = new AttachmentPeers(id => this.ctx.workspaceRegistry.list().some(workspace => workspace.id === id), 5000, {
      read: () => domain.global.get().peers,
      write: peers => domain.global.set({ peers }),
    })
    this.ctx.effect(() => async () => { await this.peers.dispose(); await domain.close() })
  }
  @Remote({ mode: 'stream' })
  follow(request: AttachmentPeerRequest, signal: AbortSignal): AsyncIterable<AttachmentPeerFrame> { return this.peers.follow(request, signal) }
  @Remote
  report(request: AttachmentPeerReport, signal: AbortSignal): Promise<boolean> { signal.throwIfAborted(); return this.peers.report(request) }
  @Remote
  close(request: AttachmentPeerClose, signal: AbortSignal): Promise<boolean> { signal.throwIfAborted(); return this.peers.close(request) }
  @Remote
  review(workspaceId: string, ticket: string, signal: AbortSignal): Promise<AttachmentPeerReview> { return this.peers.review(workspaceId, ticket, signal) }
  @Remote
  recoveryCandidates(workspaceId: string, ticket: string, signal: AbortSignal): Promise<AttachmentPeerRecoveryCandidate[]> {
    signal.throwIfAborted(); return this.peers.recoveryCandidates(workspaceId, ticket)
  }
  @Remote
  recover(request: AttachmentPeerRecovery, signal: AbortSignal): Promise<boolean> { return this.peers.recover(request, signal) }
  private documents(workspaceId: string) {
    const workspace = this.ctx.workspaceRegistry.list().find(value => value.id === workspaceId)
    if (!workspace) throw new Error('The workspace is not registered.')
    return this.ctx.roveDocuments.forWorkspace(workspace.path)
  }
  @Remote
  previewCleanup(workspaceId: string, ticket: string, signal: AbortSignal): Promise<AttachmentCleanupPreview> {
    return this.peers.guard(workspaceId, ticket, signal, (references, lifetime) => this.documents(workspaceId).previewAttachmentCleanup(references, lifetime))
  }
  @Remote
  cleanup(workspaceId: string, ticket: string, files: AttachmentCleanupFile[], signal: AbortSignal): Promise<AttachmentCleanupResult> {
    return this.peers.guard(workspaceId, ticket, signal, (references, lifetime) => this.documents(workspaceId).cleanAttachments(files, references, lifetime))
  }
  @Remote
  previewTrashDeletion(workspaceId: string, ticket: string, olderThanDays: number, signal: AbortSignal): Promise<AttachmentTrashPreview> {
    return this.peers.guard(workspaceId, ticket, signal, (references, lifetime) => this.documents(workspaceId).previewAttachmentTrashDeletion(olderThanDays, references, lifetime))
  }
  @Remote
  deleteTrash(workspaceId: string, ticket: string, entries: AttachmentTrashDeletion[], signal: AbortSignal): Promise<AttachmentTrashDeleted> {
    return this.peers.guard(workspaceId, ticket, signal, (references, lifetime) => this.documents(workspaceId).deleteAttachmentTrash(entries, references, lifetime))
  }
}
