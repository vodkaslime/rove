import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { credentialKey, type CredentialProvider, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import { notePath } from '../shared/files.js'
import {
  documentAccessChanged, documentAccessDamaged, documentAccessDenied, documentAccessHours, documentAccessInvalid, documentAccessLimit,
  documentResourceChanged, documentResourceDenied, documentResourceLimit,
  type DocumentAccessGrant, type DocumentAccessInput, type DocumentAccessInvitation, type DocumentAccessRole, type DocumentAccessResource,
} from '../shared/document-access.js'

type StoredGrant = Omit<DocumentAccessGrant, 'version'> & { secretHash: string }
interface Ledger { format: 'rove-document-access'; schemaVersion: 1; grants: StoredGrant[] }
type Credentials = Pick<CredentialProvider, 'readRecord' | 'modifyRecord'>
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const idPattern = /^[a-f0-9-]{36}$/, hashPattern = /^[a-f0-9]{64}$/
const role = (value: unknown): value is DocumentAccessRole => value === 'read' || value === 'write'
const validName = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 80 && !/[\x00-\x1f\x7f]/.test(value)
const validTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
export const documentResourceId = (path: string, version: string) => hash(path + '\0' + version)
export function validateAccessResources(input: unknown): DocumentAccessResource[] {
  if (!Array.isArray(input) || input.length > 256) throw new Error(documentResourceLimit)
  const paths = new Set<string>()
  for (const value of input as DocumentAccessResource[]) {
    if (!value || Object.keys(value).some(key => !['id', 'path', 'version', 'bytes', 'name', 'mediaType'].includes(key))
      || typeof value.path !== 'string' || value.path.length > 2048 || typeof value.version !== 'string' || !value.version || value.version.length > 1024
      || value.id !== documentResourceId(value.path, value.version) || !Number.isSafeInteger(value.bytes) || value.bytes < 0 || value.bytes > 256 * 1024 * 1024
      || typeof value.name !== 'string' || value.name !== value.path.split('/').at(-1) || !value.name || value.name.length > 255
      || typeof value.mediaType !== 'string' || !/^[a-z]+\/[a-z0-9.+-]+$/i.test(value.mediaType) || value.mediaType.length > 128
      || paths.has(value.path)) throw new Error(documentResourceChanged)
    // Resource locations include managed assets, which notePath deliberately
    // excludes from document creation. Preserve the workspace file boundary.
    if (value.path.startsWith('/') || /[\\\x00-\x1f\x7f]/.test(value.path) || value.path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error(documentResourceChanged)
    paths.add(value.path)
  }
  return structuredClone(input)
}
function path(value: string) {
  notePath(value, true)
  if (!value.endsWith('.rove.json') && !/\.(md|markdown)$/i.test(value)) throw new Error(documentAccessInvalid)
  return value
}
function ledger(record: CredentialRecord | undefined): Ledger {
  if (!record) return { format: 'rove-document-access', schemaVersion: 1, grants: [] }
  try {
    if (record.kind !== 'grant') throw new Error()
    const value = record.payload as Ledger
    if (!value || Object.keys(value).some(key => !['format', 'schemaVersion', 'grants'].includes(key))
      || value.format !== 'rove-document-access' || value.schemaVersion !== 1 || !Array.isArray(value.grants)
      || value.grants.length > 64 || new Set(value.grants.map(row => row.id)).size !== value.grants.length) throw new Error()
    for (const row of value.grants) {
      if (!row || Object.keys(row).some(key => !['id', 'path', 'documentId', 'name', 'role', 'createdAt', 'expiresAt', 'revoked', 'secretHash', 'resources'].includes(key))
        || typeof row.id !== 'string' || !idPattern.test(row.id) || typeof row.secretHash !== 'string' || !hashPattern.test(row.secretHash) || !validName(row.name) || !role(row.role)
        || !validTime(row.createdAt) || !validTime(row.expiresAt) || row.expiresAt <= row.createdAt || typeof row.revoked !== 'boolean') throw new Error()
      path(row.path)
      if (row.path.endsWith('.rove.json') ? !row.documentId || !idPattern.test(row.documentId) : row.documentId !== undefined) throw new Error()
      if (row.resources !== undefined) validateAccessResources(row.resources)
    }
    if (Buffer.byteLength(JSON.stringify(value)) > 4 * 1024 * 1024) throw new Error(documentResourceLimit)
    return structuredClone(value)
  } catch { throw new Error(documentAccessDamaged) }
}
function publicGrant(value: StoredGrant): DocumentAccessGrant {
  const { secretHash: _, ...grant } = value
  return { ...grant, version: hash(JSON.stringify(value)) }
}

/** Original Credentials owns durable, cross-process serialized publication.
 * Only a hash is retained; invitation secrets are returned once to their owner.
 * Callers additionally use the repository queue to order revocation with writes. */
export class DocumentAccess {
  readonly key
  constructor(private readonly credentials: Credentials, root: string, private readonly now = Date.now) {
    this.key = credentialKey('rove-editor', 'document-access-' + hash(root))
  }
  async list(): Promise<DocumentAccessGrant[]> {
    return ledger(await this.credentials.readRecord(this.key)).grants.map(publicGrant)
  }
  async create(input: DocumentAccessInput, check = () => {}, documentId?: string): Promise<DocumentAccessInvitation> {
    if (!input || !validName(input.name) || !role(input.role) || !documentAccessHours.includes(input.hours as typeof documentAccessHours[number]))
      throw new Error(documentAccessInvalid)
    const target = path(input.path), id = randomUUID(), secret = randomBytes(32).toString('base64url'), now = this.now()
    if (!validTime(now) || (target.endsWith('.rove.json') ? !documentId || !idPattern.test(documentId) : documentId !== undefined)) throw new Error(documentAccessInvalid)
    const value: StoredGrant = { id, path: target, name: input.name.trim(), role: input.role, createdAt: now,
      expiresAt: now + input.hours * 3600000, revoked: false, secretHash: hash(secret), ...(documentId ? { documentId } : {}),
      ...(input.resources ? { resources: validateAccessResources(input.resources) } : {}) }
    const saved = ledger(await this.credentials.modifyRecord(this.key, async current => {
      const next = ledger(current)
      if (next.grants.length >= 64) throw new Error(documentAccessLimit)
      next.grants.push(value)
      if (Buffer.byteLength(JSON.stringify(next)) > 4 * 1024 * 1024) throw new Error(documentResourceLimit)
      check(); return { kind: 'grant', payload: ledger({ kind: 'grant', payload: next }) }
    }))
    const created = saved.grants.find(row => row.id === id)
    if (!created) throw new Error(documentAccessDamaged)
    return { grant: publicGrant(created), token: id + '.' + secret }
  }
  private async change(id: string, version: string, edit: (value: StoredGrant) => StoredGrant | undefined, check: () => void) {
    if (!idPattern.test(id) || !hashPattern.test(version)) throw new Error(documentAccessChanged)
    const saved = ledger(await this.credentials.modifyRecord(this.key, async current => {
      const next = ledger(current), index = next.grants.findIndex(row => row.id === id), value = next.grants[index]
      if (!value || publicGrant(value).version !== version) throw new Error(documentAccessChanged)
      const changed = edit(value)
      if (changed) next.grants[index] = changed
      else next.grants.splice(index, 1)
      if (Buffer.byteLength(JSON.stringify(next)) > 4 * 1024 * 1024) throw new Error(documentResourceLimit)
      check(); return { kind: 'grant', payload: ledger({ kind: 'grant', payload: next }) }
    }))
    const value = saved.grants.find(row => row.id === id)
    return value && publicGrant(value)
  }
  async update(id: string, version: string, input: { name: string; role: DocumentAccessRole; hours: number }, check = () => {}) {
    if (!input || !validName(input.name) || !role(input.role) || !documentAccessHours.includes(input.hours as typeof documentAccessHours[number]))
      throw new Error(documentAccessInvalid)
    return (await this.change(id, version, value => {
      if (value.revoked || value.expiresAt <= this.now()) throw new Error(documentAccessChanged)
      return { ...value, name: input.name.trim(), role: input.role, expiresAt: this.now() + input.hours * 3600000 }
    }, check))!
  }
  async revoke(id: string, version: string, check = () => {}) {
    return (await this.change(id, version, value => ({ ...value, revoked: true }), check))!
  }
  async remove(id: string, version: string, check = () => {}) {
    await this.change(id, version, value => { if (!value.revoked) throw new Error(documentAccessChanged); return undefined }, check)
  }
  async replaceResources(id: string, version: string, resources: DocumentAccessResource[], check = () => {}) {
    const next = validateAccessResources(resources)
    return (await this.change(id, version, value => {
      if (value.revoked || value.expiresAt <= this.now()) throw new Error(documentAccessChanged)
      return { ...value, resources: next }
    }, check))!
  }
  /** Only the repository's verified-byte publication path calls this method. */
  async publishUpload(token: string, path: string, documentId: string | undefined, resource: DocumentAccessResource, check = () => {}) {
    validateAccessResources([resource])
    await this.authorize(token, path, 'write', documentId)
    await this.credentials.modifyRecord(this.key, async current => {
      const next = ledger(current), now = this.now(), [id, secret] = token.split('.')
      const writer = next.grants.find(row => row.id === id)
      if (!writer || writer.path !== path || writer.documentId !== documentId || writer.role !== 'write' || writer.revoked || writer.createdAt > now || writer.expiresAt <= now
        || !timingSafeEqual(Buffer.from(writer.secretHash, 'hex'), Buffer.from(hash(secret!), 'hex'))) throw new Error(documentAccessDenied)
      for (const row of next.grants) if (row.path === path && row.documentId === documentId && !row.revoked && row.expiresAt > now) {
        row.resources = validateAccessResources([...(row.resources ?? []).filter(item => item.path !== resource.path), resource])
      }
      if (Buffer.byteLength(JSON.stringify(next)) > 4 * 1024 * 1024) throw new Error(documentResourceLimit)
      check(); return { kind: 'grant', payload: ledger({ kind: 'grant', payload: next }) }
    })
  }
  async resource(token: string, id: string) {
    const grant = await this.authenticate(token), resource = grant.resources?.find(row => row.id === id)
    if (!resource) throw new Error(documentResourceDenied)
    return { grant, resource }
  }
  async authenticate(token: string): Promise<DocumentAccessGrant> {
    // Do not report whether an ID exists or why admission failed to a guest.
    try {
      if (typeof token !== 'string' || !/^[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(token)) throw new Error()
      const [id, secret] = token.split('.'), now = this.now()
      const value = ledger(await this.credentials.readRecord(this.key)).grants.find(row => row.id === id)
      if (!value || value.revoked || value.createdAt > now || value.expiresAt <= now
        || !timingSafeEqual(Buffer.from(value.secretHash, 'hex'), Buffer.from(hash(secret!), 'hex'))) throw new Error()
      return publicGrant(value)
    } catch { throw new Error(documentAccessDenied) }
  }
  async authorize(token: string, target: string, requested: DocumentAccessRole, documentId?: string) {
    const value = await this.authenticate(token)
    if (value.path !== target || !role(requested) || requested === 'write' && value.role !== 'write'
      || documentId !== undefined && value.documentId !== documentId) throw new Error(documentAccessDenied)
    return { id: value.id, name: value.name }
  }
}
