import type { DocumentRead } from './document-edits.js'
import type { BlockTransferPreview, BlockTransferStatus } from './document-block-transfer.js'

export type DragTransferAction = 'apply' | 'undo' | 'redo' | 'resume'
export type DragTransferValue = BlockTransferPreview | BlockTransferStatus
export type DragSource = { source: DocumentRead; ids: string[] } | {
  source: { format: 'markdown'; documentId: string; path: string; version: string; text: string; range: { from: number; to: number }; expanded?: boolean }; ids: string[];
}
export interface DragPeerIdentity { workspaceId: string; ticket: string }
export type DragPeerFrame =
  | { type: 'ready'; ticket: string }
  | { type: 'prepare' | 'check'; ticket: string; requestId: string; token: string }
  | { type: 'hold'; ticket: string; requestId: string; value: DragTransferValue; action: DragTransferAction; token?: string }
  | { type: 'release'; ticket: string; requestId: string; result?: BlockTransferStatus }
  | { type: 'retire'; ticket: string; token: string }
export interface DragPeerReport extends DragPeerIdentity { requestId: string; error?: string; source?: DragSource }
export interface DragPeerGesture extends DragPeerIdentity { token: string }
export interface DragPeerTransfer extends DragPeerIdentity { scope: string; key: string; action: DragTransferAction; token?: string }

export const dragPeerUnavailable = 'The source editor window is unavailable. Drag the content again.'
export const dragPeerChanged = 'The document changed. Preview the transfer again.'
export const dragPeerBusy = 'Other editor windows could not prepare this transfer. Finish their current edits and try again.'
