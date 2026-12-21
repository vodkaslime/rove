import type { DragSource } from '../shared/document-drag-peer.js'
import type { DocumentSession } from './documents.js'
import type { DocumentRead } from '../shared/document-edits.js'
import type { MarkdownTransferTarget } from './content-transfer-target.js'
export interface DragSourceOwner { retire?(): void; check(): void; prepare(): Promise<DragSource> }
export interface DragPeerBridge {
  offer(token: string, owner: DragSourceOwner): () => void;
  end(token: string, cancelled: boolean): void;
  resolve(token: string): Promise<{ source: DocumentRead | MarkdownTransferTarget; ids: string[] }>;
}
const bridges = new WeakMap<DocumentSession, DragPeerBridge>()
export function documentDragBridge(notes: DocumentSession) { return bridges.get(notes) }
export function registerDragBridge(notes: DocumentSession, bridge: DragPeerBridge) { bridges.set(notes, bridge); return () => { if (bridges.get(notes) === bridge) bridges.delete(notes) } }
