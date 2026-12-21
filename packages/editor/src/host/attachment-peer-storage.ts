import { z } from 'zod'
import { defineDomain } from '@deepseek-ai/dsh-storage-domain'
import type { AttachmentReferences } from '../shared/attachment-library.js'

export const MAX_PEER_REFERENCES = 4 * 1024 * 1024
export const MAX_RETAINED_REFERENCES = 16 * 1024 * 1024
export interface StoredAttachmentPeer {
  workspaceId: string; pageId: string; recoveryId?: string; recoveryLock?: boolean; closed: boolean;
  references: AttachmentReferences;
}
export interface AttachmentPeerStorage {
  read(): StoredAttachmentPeer[];
  write(peers: StoredAttachmentPeer[]): Promise<void>;
}

const text = z.string().max(MAX_PEER_REFERENCES)
const identity = z.string().uuid()
const passage = z.object({ offset: z.number().int().nonnegative(), text })
const references: z.ZodType<AttachmentReferences> = z.object({
  references: z.array(z.object({
    reference: z.object({ path: text, url: text, name: text, mediaType: text, blockIds: z.array(text).max(100000), passage: passage.optional() }),
    use: z.object({ documentId: text, title: text, path: text, source: z.enum(['document', 'history', 'trash', 'draft', 'session']), blockIds: z.array(text).max(100000),
      passage: passage.optional(), recovery: z.boolean().optional(), owner: text.optional(), window: text.optional(), windowClosed: z.boolean().optional() }),
  })).max(10000),
  errors: z.array(z.object({ path: text, message: text })).max(1000),
}).refine(value => JSON.stringify(value).length <= MAX_PEER_REFERENCES)
const record: z.ZodType<StoredAttachmentPeer> = z.object({
  workspaceId: z.string().min(1).max(1024), pageId: identity, recoveryId: identity.optional(), recoveryLock: z.boolean().optional(), closed: z.boolean(), references,
})
const state = z.object({ peers: z.array(record).max(128) })
  .refine(value => value.peers.reduce((sum, peer) => sum + JSON.stringify(peer.references).length, 0) <= MAX_RETAINED_REFERENCES)
  .refine(value => new Set(value.peers.map(peer => peer.workspaceId + ':' + peer.pageId)).size === value.peers.length)

/** Authoritative data: original storage must reject corruption, never skip it. */
export const attachmentPeerDomain = defineDomain({
  name: 'rove_editor_attachment_owners', version: 1, layout: 'single',
  global: { schema: state, initial: { peers: [] as StoredAttachmentPeer[] } }, tables: {},
})
