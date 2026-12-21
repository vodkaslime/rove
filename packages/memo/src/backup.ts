import { createHash } from 'node:crypto'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { z } from 'zod'
import type { MemoService } from './service.js'
import { attachmentSchema, memoSchema } from './schema.js'
import { memoFields } from './types.js'
import type { Memo, MemoAttachment } from './types.js'

const limit = 32 * 1024 * 1024
const assetKey = (asset: MemoAttachment) => `assets/${asset.file.attachmentId.slice(7)}/${encodeURIComponent(asset.file.name)}`
export const importSignature = (memo: Memo) => JSON.stringify({ ...memoFields(memo), remindAt: null, repeat: null, repeatAnchor: null, deletedAt: !!memo.deletedAt, archivedAt: !!memo.archivedAt })
export function importCopyId(id: string, signature: string, attempt: number) {
  const hash = createHash('sha256').update('rove-memo-import\0' + id + '\0' + signature + '\0' + attempt).digest()
  hash[6] = (hash[6]! & 15) | 0x50; hash[8] = (hash[8]! & 63) | 0x80
  const hex = hash.subarray(0, 16).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
export async function exportMemos(service: MemoService, lease: string, ids?: string[]) {
  const snapshot = service.snapshot(lease)
  if (ids?.some(id => !snapshot.items.some(memo => memo.id === id))) throw new Error('A memo selected for export is no longer available.')
  const items = snapshot.items.filter(memo => !ids || ids.includes(memo.id))
  const files: Record<string, Uint8Array> = { 'memos.json': strToU8(JSON.stringify({ format: 'rove-memos', version: 1, items }, null, 2)) }
  let bytes = files['memos.json']!.length
  for (const memo of items) {
    files[`notes/${memo.id}.md`] = strToU8((memo.title ? '# ' + memo.title + '\n\n' : '') + memo.text + '\n')
    bytes += files[`notes/${memo.id}.md`]!.length
    for (const asset of memo.attachments) if (!files[assetKey(asset)]) {
      files[assetKey(asset)] = await service.readAttachment(lease, asset)
      bytes += files[assetKey(asset)]!.length
      if (bytes > limit) throw new Error('This backup exceeds 32 MiB. Export fewer memos at a time.')
    }
    if (bytes > limit) throw new Error('This backup exceeds 32 MiB. Export fewer memos at a time.')
  }
  return service.storeAttachment(lease, zipSync(files, { level: 1 }), 'rove-memos-' + new Date().toISOString().slice(0, 10) + '.zip')
}
export async function importMemos(service: MemoService, lease: string, input: unknown) {
  const file = attachmentSchema.parse(input), raw = await service.readAttachment(lease, file)
  let total = 0
  const files = unzipSync(raw, { filter: info => {
    total += info.originalSize
    if (total > limit) throw new Error('This backup exceeds 32 MiB when expanded.')
    return info.name === 'memos.json' || info.name.startsWith('assets/')
  } })
  if (!files['memos.json']) throw new Error('Choose a Rove Memos backup ZIP.')
  const manifest = z.object({ format: z.literal('rove-memos'), version: z.literal(1), items: z.array(memoSchema).max(10000) }).strict().parse(JSON.parse(strFromU8(files['memos.json'])))
  if (new Set(manifest.items.map(memo => memo.id)).size !== manifest.items.length) throw new Error('The backup contains duplicate memo identities.')
  const assets = new Map<string, MemoAttachment>()
  for (const memo of manifest.items) for (const attachment of memo.attachments) {
    const key = assetKey(attachment), data = files[key]
    if (!data || data.length !== attachment.file.bytes || 'sha256:' + createHash('sha256').update(data).digest('hex') !== attachment.file.attachmentId) throw new Error('A backup attachment is missing or damaged.')
    assets.set(key, attachment)
  }
  // Validate the whole bundle before publishing any memo. Retrying after a storage
  // failure preserves existing notes and skips identical already-imported content.
  for (const [key, asset] of assets) {
    const stored = await service.storeAttachment(lease, files[key]!, asset.file.name)
    if (stored.attachmentId !== asset.file.attachmentId || stored.name !== asset.file.name) throw new Error('The attachment could not be restored exactly.')
  }
  return service.restoreBackup(lease, manifest.items)
}
