import type { NoteDocument, NoteRecord } from './document.js'
import type { LiveTextIdentity } from './live-text.js'
import type { LivePeer, LivePresenceUpdate } from './live-presence.js'

export type LiveBlockMetadata = Omit<NoteDocument, 'blocks'>
export const liveBlockMetadata = (document: NoteDocument): LiveBlockMetadata => {
  const { blocks, ...metadata } = document
  // Match the canonical file boundary: optional editor fields can be undefined,
  // whereas original Harness RPC accepts lossless JSON objects only.
  return JSON.parse(JSON.stringify(metadata)) as LiveBlockMetadata
}
/** Anchor positions are derived from collaborative marks, never merged as
 * independently edited properties when text shifts underneath a discussion. */
export function editableLiveBlockMetadata(document: LiveBlockMetadata): LiveBlockMetadata {
  return { ...document, ...(document.comments ? { comments: Object.fromEntries(Object.entries(document.comments)
    .map(([id, thread]) => [id, { ...thread, anchors: [] }])) } : {}) }
}
export interface LiveBlockJoined extends LiveTextIdentity {
  record: NoteRecord; node: unknown; version: number; role: 'read' | 'write'; peers?: LivePeer[]; sourceEpoch?: number;
}
export interface LiveBlockMetadataUpdate { id: string; base: LiveBlockMetadata; value: LiveBlockMetadata }
export interface LiveBlockProposal { id: string; before: NoteDocument; after: NoteDocument }
export interface LiveBlockRequest extends LiveTextIdentity {
  version: number; steps: unknown[]; metadata?: LiveBlockMetadataUpdate; presence?: LivePresenceUpdate; proposal?: LiveBlockProposal; sourceEpoch?: number;
}
export interface LiveBlockResponse {
  room: string; from: number; version: number; headVersion: number; fileVersion: string;
  updates: { clientID: string; step: unknown }[]; metadata: LiveBlockMetadata; metadataAccepted: boolean; peers?: LivePeer[]; proposalAccepted?: boolean;
  source?: { epoch: number; document: NoteDocument };
}
export interface LiveBlockAccess {
  join(path: string, fileVersion: string, role: 'read' | 'write'): Promise<LiveBlockJoined>;
  exchange(request: LiveBlockRequest): Promise<LiveBlockResponse>;
  leave(identity: LiveTextIdentity): Promise<void>;
  dispose(): Promise<void>;
}
