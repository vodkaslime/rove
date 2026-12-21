import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { validateDraft, type Draft, type Request } from './controller.js'
import type { DocumentRecovery } from './documents.js'
import { RecipientCopyStorage, validateSavedCopy, type RecipientSavedCopy, type RecipientPrivateAsset } from './recipient-saved-copy.js'
import { validateDocument } from '../shared/document.js'
import type { SharedDocument, SharedDocumentUpload } from '../shared/document-collaboration.js'
import { documentResourceDenied, documentUploadInvalid, type DocumentAccessResource } from '../shared/document-access.js'
import { attachmentMediaType, documentAssetFolder } from '../shared/media.js'
import { recipientRecoveryFields, recipientRecoveryIdentity, type RecipientRecoveryRecord } from './recipient-recovery.js'
import { validateSourceDraft } from '../shared/document-source.js'
import { commentDraftKey, validateCommentDraft } from '../shared/document-comment-drafts.js'

export const recipientPrivateDraft = 'This is a private draft saved on this device. Reopen the invitation to review and publish changes.'
export const recipientPrivateConnection = 'Reopen the invitation to review this private draft before publishing.'
export const recipientRecoveryInvalid = 'This recovery cannot be opened safely. Download its original record before making changes.'
const prefix = (kind: SharedDocument['kind']) => kind === 'native' ? 'rove.documents.pending.v2.' : 'rove.editor.draft.v1.'
const keyFor = (kind: SharedDocument['kind'], identity: string) => prefix(kind) + identity + ':recipient'
export const validRecipientIdentity = (id: string, origin: string) => id.startsWith('document-invitation:' + origin + ':') && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id.slice(('document-invitation:' + origin + ':').length))
const knownKeys = (value: object, keys: string[]) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw new Error(recipientRecoveryInvalid)
}
function sourceRecovery(value: Draft): Draft {
  validateDraft(value)
  knownKeys(value, recipientRecoveryFields.source)
  value.others?.forEach(sourceRecovery)
  return value
}
function nativeRecovery(value: DocumentRecovery): DocumentRecovery {
  knownKeys(value, recipientRecoveryFields.native)
  if (typeof value.dirty !== 'boolean' || value.documents !== undefined && (!Array.isArray(value.documents) || value.documents.length > 256)) throw new Error(recipientRecoveryInvalid)
  const record = (row: NonNullable<DocumentRecovery['current']>) => {
    knownKeys(row, ['path', 'version', 'document'])
    if (typeof row.path !== 'string' || !row.path || row.path.length > 4096 || typeof row.version !== 'string') throw new Error(recipientRecoveryInvalid)
    validateDocument(row.document)
  }
  if (value.current) record(value.current)
  value.documents?.forEach(record)
  const documents = value.documents ?? (value.dirty && value.current ? [value.current] : [])
  if (new Set(documents.map(row => row.document.id)).size !== documents.length
    || value.current && value.documents?.length && !value.documents.some(row => JSON.stringify(row) === JSON.stringify(value.current))) throw new Error(recipientRecoveryInvalid)
  for (const field of ['bases', 'sources', 'commentDrafts'] as const) {
    if (value[field] !== undefined && (!value[field] || typeof value[field] !== 'object' || Array.isArray(value[field]))) throw new Error(recipientRecoveryInvalid)
  }
  for (const [id, row] of Object.entries(value.bases ?? {})) {
    record(row)
    const current = documents.find(row => row.document.id === id) ?? value.sources?.[id]?.record
    if (!current || row.document.id !== id || row.path !== current.path || row.version !== current.version || row.document.createdAt !== current.document.createdAt) throw new Error(recipientRecoveryInvalid)
  }
  for (const [id, row] of Object.entries(value.sources ?? {})) { validateSourceDraft(row); if (row.record.document.id !== id) throw new Error(recipientRecoveryInvalid) }
  for (const [key, row] of Object.entries(value.commentDrafts ?? {})) { validateCommentDraft(row); if (key !== commentDraftKey(row.documentId, row.slot)) throw new Error(recipientRecoveryInvalid) }
  return value
}

/** Reuse editor admission checks before restoring an original recovery record. */
export function validateRecipientRecovery(key: string, raw: string, origin: string): string {
  const identity = recipientRecoveryIdentity(key, origin)
  if (!identity || raw.length > 32 * 1024 * 1024) throw new Error(recipientRecoveryInvalid)
  try {
    if (key.startsWith('rove.editor.draft.v1.')) sourceRecovery(JSON.parse(raw))
    else nativeRecovery(JSON.parse(raw))
  } catch { throw new Error(recipientRecoveryInvalid) }
  return identity
}

/** Admission into the existing Store under its existing exclusive owner lock.
 * Existing writing wins. This never installs a second recovery owner. */
export function seedRecipientPrivateCopy(copy: RecipientSavedCopy, origin: string, storage: Pick<Storage, 'getItem'> = localStorage) {
  validateSavedCopy(copy)
  if (!validRecipientIdentity(copy.id, origin)) throw new Error(recipientRecoveryInvalid)
  const key = keyFor(copy.document.kind, copy.id)
  let value: Draft | DocumentRecovery
  try {
    // Both original editors are constructed together. Validate both records
    // before either Store can normalize or replace unsupported recovery.
    const sourceRaw = storage.getItem(keyFor('markdown', copy.id))
    const nativeRaw = storage.getItem(keyFor('native', copy.id)) ?? storage.getItem('rove.documents.pending.v1.' + copy.id + ':recipient')
    const source = sourceRaw === null ? undefined : sourceRecovery(JSON.parse(sourceRaw))
    const native = nativeRaw === null ? undefined : nativeRecovery(JSON.parse(nativeRaw))
    if (copy.document.kind === 'native') {
      const previous = native ?? { dirty: false }
      const documents = previous.documents ?? (previous.dirty && previous.current ? [previous.current] : [])
      const selected = copy.document.record
      if (documents.some(record => record.document.id === selected.document.id && record.path === selected.path && record.document.createdAt === selected.document.createdAt)) return
      if (documents.length) throw new Error(recipientRecoveryInvalid)
      const record = previous.sources?.[selected.document.id]?.record ?? selected
      if (record.path !== selected.path || record.document.createdAt !== selected.document.createdAt) throw new Error(recipientRecoveryInvalid)
      value = { ...previous, dirty: true, documents: [record], ...(record === selected && copy.base?.kind === 'native' ? { bases: { ...previous.bases, [record.document.id]: copy.base.record } } : {}) }
    } else {
      const previous = source
      if (previous && [previous, ...previous.others ?? []].some(row => row.path === copy.document.record.path)) return
      if (previous && (previous.path || previous.text || previous.base || previous.attachments?.length || previous.others?.length || Object.keys(previous.commentDrafts ?? {}).length)) throw new Error(recipientRecoveryInvalid)
      const record = copy.document.record, base = copy.base?.kind === 'markdown' ? copy.base.record : undefined
      value = validateDraft({ ...previous, path: record.path, text: record.text, base: base?.text ?? '', version: record.version,
        unbased: !base, anchor: 0, head: 0, reading: false, eol: record.text.includes('\r\n') ? '\r\n' : '\n' })
    }
  } catch { throw new Error(recipientRecoveryInvalid) }
  const store = createSnapshotStore<typeof value | undefined>(undefined, { persist: { name: key } })
  store.set(value)
  if (storage.getItem(key) !== JSON.stringify(value)) throw new Error('Draft recovery is unavailable. Save your file before closing or disabling this module.')
}

export function recipientRecoverySnapshot(record: RecipientRecoveryRecord, index: number, origin: string): RecipientSavedCopy {
  const copy = record.copies[index], start = record.key.indexOf('document-invitation:')
  const id = record.key.slice(start, -':recipient'.length)
  if (!copy || start < 0 || !validRecipientIdentity(id, origin) || !copy.path) throw new Error(recipientRecoveryInvalid)
  const raw = JSON.parse(record.raw), savedAt = Date.now()
  if (record.key.startsWith('rove.editor.draft.v1.')) {
    const draft = sourceRecovery(raw), row = [draft, ...draft.others ?? []].find(row => row.path === copy.path)
    if (!row || !row.version || row.text !== copy.text) throw new Error(recipientRecoveryInvalid)
    return { id, schema: 1, savedAt, attachments: [], document: { kind: 'markdown', record: { path: row.path, text: row.text, version: row.version } },
      ...(!row.unbased ? { base: { kind: 'markdown' as const, record: { path: row.path, text: row.base, version: row.version } } } : {}) }
  }
  const recovery = nativeRecovery(raw), row = (recovery.documents ?? (recovery.current ? [recovery.current] : [])).find(row => row.path === copy.path)
  if (!row || typeof row.version !== 'string') throw new Error(recipientRecoveryInvalid)
  validateDocument(row.document)
  const base = recovery.bases?.[row.document.id]
  return validateSavedCopy({ id, schema: 1, savedAt, attachments: [], document: { kind: 'native', record: row }, ...(base ? { base: { kind: 'native', record: base } } : {}) })
}

/** Local data adapter for the original editors. It has no network or grant. */
export class RecipientOfflineTransport {
  private closed = false
  private readonly assets = new Map<string, { resource: DocumentAccessResource; blob: Blob }>()
  private readonly privatePaths = new Set<string>()
  private constructor(readonly recoveryIdentity: string, private readonly document: SharedDocument, private readonly storage: RecipientCopyStorage) {}
  static async load(identity: string, document: SharedDocument, copy?: RecipientSavedCopy) {
    const storage = new RecipientCopyStorage(), local = new RecipientOfflineTransport(identity, structuredClone({ kind: document.kind, record: document.record } as SharedDocument), storage)
    const saved = await storage.find(identity)
    for (const row of [...saved?.attachments ?? [], ...copy?.attachments ?? []]) local.assets.set(row.resource.path, row)
    for (const row of await storage.privateAssets(identity)) { local.assets.set(row.resource.path, row); if (row.resource.version.startsWith('private:')) local.privatePaths.add(row.resource.path) }
    return local
  }
  async retain() { this.check(); await this.storage.retainPrivateAssets(this.recoveryIdentity, [...this.assets.values()]); this.check() }
  get opened() { this.check(); return structuredClone(this.document) }
  async refresh() { return this.opened }
  async resources() { this.check(); return [...this.assets.values()].map(row => ({ ...row.resource })) }
  has(path: string) { return this.assets.has(path) }
  private check() { if (this.closed) throw new Error('The editor has stopped.') }
  readonly resourceRequest: Request = async <T>(method: string, args?: Record<string, unknown>) => {
    this.check()
    const row = this.assets.get(String(args?.path))
    if (!['notes.asset', 'files.resource'].includes(method) || !row || !Number.isSafeInteger(args?.offset) || Number(args?.offset) < 0
      || !Number.isSafeInteger(args?.length) || Number(args?.length) < 1 || Number(args?.length) > 512 * 1024) throw new Error(documentResourceDenied)
    const bytes = new Uint8Array(await row.blob.slice(Number(args?.offset), Number(args?.offset) + Number(args?.length)).arrayBuffer())
    this.check(); let data = ''
    for (let index = 0; index < bytes.length; index += 8192) data += String.fromCharCode(...bytes.subarray(index, index + 8192))
    return { data: btoa(data), bytes: row.blob.size, version: row.resource.version } as T
  }
  async upload(file: File): Promise<SharedDocumentUpload> {
    this.check()
    if (!(file instanceof File) || !file.name.trim() || file.name.length > 150 || /[\\/\x00-\x1f\x7f]/.test(file.name) || ['.', '..'].includes(file.name) || file.size > 256 * 1024 * 1024) throw new Error(documentUploadInvalid)
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('')
    const folder = documentAssetFolder(this.document.record.path)
    const path = folder + '/assets/' + digest + '/' + file.name, mediaType = attachmentMediaType(file.name, file.type)
    const resource = { id: digest, path, version: 'private:' + digest, bytes: file.size, name: file.name, mediaType }
    const existing = this.assets.get(path)
    if (!existing) {
      this.check(); await this.storage.putPrivateAsset(this.recoveryIdentity, resource, file); this.check()
      this.assets.set(path, { resource, blob: file }); this.privatePaths.add(path)
    }
    return { asset: { path, name: file.name, bytes: file.size, mediaType }, resource: existing?.resource ?? resource }
  }
  unpublished(paths: ReadonlySet<string>): RecipientPrivateAsset[] {
    this.check()
    return [...this.privatePaths].filter(path => paths.has(path)).map(path => ({ ...this.assets.get(path)!, id: this.recoveryIdentity + ':' + path, owner: this.recoveryIdentity }))
  }
  async dispose() { this.closed = true; this.assets.clear(); this.privatePaths.clear() }
}
