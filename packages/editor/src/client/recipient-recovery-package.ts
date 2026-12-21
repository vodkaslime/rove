import { strToU8, zipSync } from 'fflate'
import { MAX_TRANSFER_BYTES, portablePath, readDocumentArchive } from '../shared/document-portability.js'
import type { DocumentAccessResource } from '../shared/document-access.js'
import { RecipientCopyStorage, type RecipientSavedCopy } from './recipient-saved-copy.js'
import { recipientLocalCopies, recipientLocalDownload, recipientRecoveryChanged, type RecipientRecoveryRecord } from './recipient-recovery.js'
import { validateRecipientRecovery } from './recipient-offline-editor.js'
import { acquireRecipientOwnership } from './recipient-ownership.js'

export const recoveryPackageInvalid = 'This recovery package is damaged or unsupported. Its file has not been changed.'
export const recoveryPackageOrigin = 'Open this recovery package at its original sharing address. It cannot grant access to another owner.'
export const recoveryPackageConflict = 'Different writing or attachments already exist for this invitation. Nothing was replaced. Keep both recovery files.'
export const recoveryPackageLimit = 'Recovery packages support up to 64 MiB including locally available attachments.'
export const recoveryPackageStorage = 'The recovery could not be saved. Existing writing is unchanged. Free browser storage and retry.'
export const recoveryPackageRaw = 'This is an original recovery record without an invitation identity. Export a recovery package from its original browser to restore it here.'
type Asset = RecipientSavedCopy['attachments'][number]
interface Manifest {
  format: 'rove-recipient-recovery'; version: 1; origin: string; key: string;
  recoverySha256: string;
  attachments: { file: string; sha256: string; resource: DocumentAccessResource }[];
}
export interface RecipientRecoveryPackage { origin: string; identity: string; record: RecipientRecoveryRecord; attachments: Asset[] }
const digest = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map(byte => byte.toString(16).padStart(2, '0')).join('')
const exactKeys = (value: object, keys: string[]) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key))
const resourceKey = (row: DocumentAccessResource) => JSON.stringify([row.id, row.path, row.version, row.bytes, row.name, row.mediaType])
function recordFor(key: string, raw: string, origin: string) {
  validateRecipientRecovery(key, raw, origin)
  const record = recipientLocalCopies(origin, { length: 1, key: () => key, getItem: () => raw }).records[0]
  if (!record) throw new Error(recoveryPackageInvalid)
  return record
}
function validateAsset(row: DocumentAccessResource) {
  if (!exactKeys(row, ['id', 'path', 'version', 'bytes', 'name', 'mediaType']) || typeof row.id !== 'string' || row.id.length > 4096
    || typeof row.path !== 'string' || !portablePath(row.path) || typeof row.version !== 'string' || row.version.length > 4096
    || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || typeof row.name !== 'string' || row.name.length > 4096
    || typeof row.mediaType !== 'string' || !/^[\w.+-]+\/[\w.+-]+$/.test(row.mediaType)) throw new Error(recoveryPackageInvalid)
}

/** One original Store record, with all available binary companions. No grants,
 * workspace authority, alternate recovery store or network reads are included. */
export async function exportRecipientRecovery(record: RecipientRecoveryRecord, origin: string, signal?: AbortSignal) {
  const identity = validateRecipientRecovery(record.key, record.raw, origin)
  const owner = await acquireRecipientOwnership(identity, signal)
  try {
    recipientLocalDownload(localStorage, record)
    const storage = new RecipientCopyStorage(), saved = await storage.find(identity), privateAssets = await storage.privateAssets(identity)
    const assets = new Map<string, Asset>()
    for (const row of [...saved?.attachments ?? [], ...privateAssets]) assets.set(row.resource.path, row)
    const bytes = await encodeRecipientRecovery(record, origin, [...assets.values()], signal)
    recipientLocalDownload(localStorage, record)
    return bytes
  } finally { await owner.release() }
}

export async function encodeRecipientRecovery(record: Pick<RecipientRecoveryRecord, 'key' | 'raw'>, origin: string, attachments: Asset[], signal?: AbortSignal) {
  recordFor(record.key, record.raw, origin)
  const raw = strToU8(record.raw), files: Record<string, Uint8Array> = { 'recovery.json': raw }
  const manifest: Manifest = { format: 'rove-recipient-recovery', version: 1, origin, key: record.key, recoverySha256: await digest(raw), attachments: [] }
  let size = raw.length; const paths = new Set<string>()
  if (attachments.length > 256) throw new Error(recoveryPackageLimit)
  for (const [index, row] of attachments.entries()) {
    signal?.throwIfAborted(); validateAsset(row.resource)
    if (paths.has(row.resource.path) || !(row.blob instanceof Blob) || row.blob.size !== row.resource.bytes) throw new Error(recoveryPackageInvalid)
    if ((size += row.blob.size) > MAX_TRANSFER_BYTES) throw new Error(recoveryPackageLimit)
    paths.add(row.resource.path)
    const file = 'assets/' + index, data = new Uint8Array(await row.blob.arrayBuffer())
    files[file] = data; manifest.attachments.push({ file, resource: row.resource, sha256: await digest(data) })
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  if (size + files['manifest.json'].length > MAX_TRANSFER_BYTES) throw new Error(recoveryPackageLimit)
  signal?.throwIfAborted()
  return zipSync(files, { level: 0 })
}

export async function decodeRecipientRecovery(bytes: Uint8Array, origin: string, signal?: AbortSignal): Promise<RecipientRecoveryPackage> {
  if (bytes.length > MAX_TRANSFER_BYTES + 1024 * 1024) throw new Error(recoveryPackageLimit)
  if (new TextDecoder().decode(bytes.subarray(0, 100)).trimStart().startsWith('{')) throw new Error(recoveryPackageRaw)
  try {
    signal?.throwIfAborted()
    const files = readDocumentArchive(bytes), decode = (data: Uint8Array) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
    if (!files['manifest.json'] || !files['recovery.json']) throw new Error(recoveryPackageInvalid)
    const manifest = JSON.parse(decode(files['manifest.json'])) as Manifest
    if (!exactKeys(manifest, ['format', 'version', 'origin', 'key', 'recoverySha256', 'attachments']) || manifest.format !== 'rove-recipient-recovery'
      || manifest.version !== 1 || typeof manifest.key !== 'string' || typeof manifest.origin !== 'string'
      || !Array.isArray(manifest.attachments) || manifest.attachments.length > 256) throw new Error(recoveryPackageInvalid)
    if (manifest.origin !== origin) throw new Error(recoveryPackageOrigin)
    if (await digest(files['recovery.json']) !== manifest.recoverySha256) throw new Error(recoveryPackageInvalid)
    const raw = decode(files['recovery.json']), record = recordFor(manifest.key, raw, origin), identity = validateRecipientRecovery(record.key, raw, origin)
    const paths = new Set<string>(), used = new Set(['manifest.json', 'recovery.json']), attachments: Asset[] = []
    for (const item of manifest.attachments) {
      signal?.throwIfAborted()
      if (!exactKeys(item, ['file', 'sha256', 'resource']) || typeof item.file !== 'string' || !/^assets\/\d+$/.test(item.file) || used.has(item.file)) throw new Error(recoveryPackageInvalid)
      validateAsset(item.resource)
      const data = files[item.file]
      if (!data || paths.has(item.resource.path) || data.length !== item.resource.bytes || await digest(data) !== item.sha256) throw new Error(recoveryPackageInvalid)
      paths.add(item.resource.path); used.add(item.file)
      attachments.push({ resource: item.resource, blob: new Blob([new Uint8Array(data)], { type: item.resource.mediaType }) })
    }
    if (Object.keys(files).some(key => !used.has(key))) throw new Error(recoveryPackageInvalid)
    return { origin, identity, record, attachments }
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof Error && error.message === recoveryPackageOrigin) throw error
    throw new Error(recoveryPackageInvalid)
  }
}

export function checkRecipientRecoveryTarget(value: RecipientRecoveryPackage, storage: Pick<Storage, 'getItem'>) {
  const { record, identity, origin } = value
  if (validateRecipientRecovery(record.key, record.raw, origin) !== identity) throw new Error(recoveryPackageInvalid)
  for (const prefix of ['rove.documents.pending.v2.', 'rove.documents.pending.v1.', 'rove.editor.draft.v1.']) {
    const key = prefix + identity + ':recipient', raw = storage.getItem(key)
    if (raw === null) continue
    validateRecipientRecovery(key, raw, origin)
    if (key === record.key && raw !== record.raw || key !== record.key && key.startsWith('rove.documents.pending.') && record.key.startsWith('rove.documents.pending.')) throw new Error(recoveryPackageConflict)
  }
}

export async function importRecipientRecovery(value: RecipientRecoveryPackage, origin: string, signal?: AbortSignal) {
  if (value.origin !== origin) throw new Error(recoveryPackageOrigin)
  const owner = await acquireRecipientOwnership(value.identity, signal)
  try {
    checkRecipientRecoveryTarget(value, localStorage)
    const storage = new RecipientCopyStorage(), saved = await storage.find(value.identity), existing = await storage.privateAssets(value.identity)
    // All authors of these private files hold the original invitation lock.
    // Check bytes as well as version labels; imported labels are not authority.
    for (const row of value.attachments) for (const previous of [...saved?.attachments ?? [], ...existing].filter(item => item.resource.path === row.resource.path)) {
      if (resourceKey(previous.resource) !== resourceKey(row.resource) || await digest(new Uint8Array(await previous.blob.arrayBuffer())) !== await digest(new Uint8Array(await row.blob.arrayBuffer()))) throw new Error(recoveryPackageConflict)
    }
    signal?.throwIfAborted()
    await storage.retainPrivateAssets(value.identity, value.attachments)
    signal?.throwIfAborted(); checkRecipientRecoveryTarget(value, localStorage)
    // A single original record is the commit point. Quota failure is atomic in
    // localStorage; already retained binary companions are safe to retry.
    try {
      localStorage.setItem(value.record.key, value.record.raw)
      if (localStorage.getItem(value.record.key) !== value.record.raw) throw new Error(recipientRecoveryChanged)
    } catch { throw new Error(recoveryPackageStorage) }
  } finally { await owner.release() }
}
