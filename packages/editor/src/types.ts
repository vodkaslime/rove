/** Public wire types consumed by the original Typert generator. */
import type { AttachmentReferences } from './shared/attachment-library.js'
export type { AttachmentReference, AttachmentUse, AttachmentReferences } from './shared/attachment-library.js'
export type { AttachmentCleanupFile, AttachmentCleanupPreview, AttachmentCleanupResult } from './shared/attachment-cleanup.js'
export type { AttachmentTrashDeletion, AttachmentTrashPreview, AttachmentTrashDeleted } from './shared/attachment-cleanup.js'
export interface AttachmentPeerRequest { workspaceId: string; pageId: string; recoveryId?: string; recoveryLock?: boolean }
export interface AttachmentPeerFrame { type: 'ready' | 'inspect' | 'hold' | 'release'; ticket: string; requestId: string }
export interface AttachmentPeerReport {
  workspaceId: string; ticket: string; requestId: string;
  references: AttachmentReferences;
}
export interface AttachmentPeerClose { workspaceId: string; ticket: string; references: AttachmentReferences }
export interface AttachmentPeerRecoveryCandidate { pageId: string; generation: string }
export interface AttachmentPeerRecovery {
  workspaceId: string; ticket: string; owners: AttachmentPeerRecoveryCandidate[]; references: AttachmentReferences;
}
export interface AttachmentPeerReview extends AttachmentReferences { windows: number; responding: number; recoveryWindows?: number }
export type { DragPeerFrame, DragPeerGesture, DragPeerReport, DragPeerTransfer, DragSource } from './shared/document-drag-peer.js'
export type { BlockTransferStatus } from './shared/document-block-transfer.js'
