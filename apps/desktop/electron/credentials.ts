import { Context } from '@deepseek-ai/cordis'
import { CredentialProvider, credentialRef, parseCredentialKey, type CredentialRef, type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'
import { isJsonValue } from '@deepseek-ai/dsh-util-values'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** Electron's native encryption capability, injected to keep storage tests headless. */
export interface SecretEncryption {
  isEncryptionAvailable(): boolean
  getSelectedStorageBackend(): string
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}
interface Document { refs: Record<string, string>; records: Record<string, CredentialRecord> }
interface Envelope { version: 1; refs: string[]; records: Record<string, CredentialRecord['kind']>; ciphertext: string }

/** OS encryption behind Harness's credential service; never a plaintext fallback. */
export class DesktopCredentials extends CredentialProvider {
  private readonly environment: Record<string, string | undefined>
  constructor(ctx: Context, private readonly config: { path: string; encryption: SecretEncryption; platform?: string; environment?: NodeJS.ProcessEnv }) {
    super(ctx)
    this.environment = Object.assign(Object.create(null), config.environment ?? process.env)
  }

  availability() {
    const backend = (this.config.platform ?? process.platform) === 'linux' ? this.config.encryption.getSelectedStorageBackend() : 'system'
    const available = this.config.encryption.isEncryptionAvailable() && !['basic_text', 'unknown'].includes(backend)
    return { available, backend, ...(!available ? { message: 'System credential storage is unavailable. Unlock your keyring, or use the key for this app run only.' } : {}) }
  }
  private requireEncryption() {
    const state = this.availability()
    if (!state.available) throw new Error(state.message)
  }
  private async envelope(): Promise<Envelope | undefined> {
    let text: string
    try { text = await readFile(this.config.path, 'utf8') }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw new Error('Could not read the credential store') }
    try {
      const value = JSON.parse(text) as Envelope
      if (value.version !== 1 || !Array.isArray(value.refs) || !value.records || typeof value.records !== 'object' || Array.isArray(value.records)
        || typeof value.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.ciphertext)) throw new Error()
      for (const ref of value.refs) { if (typeof ref !== 'string') throw new Error(); credentialRef(ref) }
      for (const [key, kind] of Object.entries(value.records)) { parseCredentialKey(key); if (!['api-key', 'grant'].includes(kind)) throw new Error() }
      return value
    } catch { throw new Error('The encrypted credential store is damaged. Its existing contents were kept.') }
  }
  private validateRecord(record: CredentialRecord) {
    if (!isJsonValue(record) || !record || typeof record !== 'object') throw new Error('Credential records must be JSON values')
    if (record.kind === 'grant') {
      if (!('payload' in record)) throw new Error('A grant requires a payload')
    } else if (record.kind === 'api-key') {
      if (record.key !== undefined && (typeof record.key !== 'string' || !record.key)) throw new Error('An API key cannot be empty')
      if (record.env !== undefined) {
        if (!record.env || typeof record.env !== 'object' || Array.isArray(record.env)) throw new Error('Invalid credential environment')
        for (const [key, value] of Object.entries(record.env)) { credentialRef(key); if (typeof value !== 'string') throw new Error('Invalid credential environment value') }
      }
    } else throw new Error('Unknown credential record kind')
  }
  private async read(): Promise<Document> {
    const envelope = await this.envelope()
    if (!envelope) return { refs: {}, records: {} }
    this.requireEncryption()
    try {
      const value = JSON.parse(this.config.encryption.decryptString(Buffer.from(envelope.ciphertext, 'base64'))) as Document
      if (!value.refs || typeof value.refs !== 'object' || Array.isArray(value.refs) || !value.records || typeof value.records !== 'object' || Array.isArray(value.records)) throw new Error()
      for (const [ref, secret] of Object.entries(value.refs)) { credentialRef(ref); if (typeof secret !== 'string' || !secret) throw new Error() }
      for (const [key, record] of Object.entries(value.records)) { parseCredentialKey(key); this.validateRecord(record) }
      if (JSON.stringify(Object.keys(value.refs).sort()) !== JSON.stringify([...envelope.refs].sort())
        || JSON.stringify(Object.entries(value.records).map(([key, value]) => [key, value.kind]).sort()) !== JSON.stringify(Object.entries(envelope.records).sort())) throw new Error()
      return value
    } catch { throw new Error('Could not unlock the saved credentials. Unlock your system keyring or enter the key again for this app run.') }
  }
  private async change<T>(operation: (document: Document) => Promise<{ changed: boolean; value: T }>): Promise<T> {
    this.requireEncryption()
    await mkdir(dirname(this.config.path), { recursive: true, mode: 0o700 })
    return withFileLock(this.config.path, async () => {
      const document = await this.read()
      const result = await operation(document)
      if (result.changed) {
        let ciphertext: string
        try { ciphertext = this.config.encryption.encryptString(JSON.stringify(document)).toString('base64') }
        catch { throw new Error('System credential encryption failed. No credentials were saved.') }
        const envelope: Envelope = { version: 1, refs: Object.keys(document.refs), records: Object.fromEntries(Object.entries(document.records).map(([key, value]) => [key, value.kind])), ciphertext }
        await writeFileAtomic(this.config.path, JSON.stringify(envelope) + '\n', { mode: 0o600, dirMode: 0o700 })
      }
      return result.value
    }, { waitMs: 30000 })
  }
  private writable(ref: CredentialRef) {
    credentialRef(ref)
    if (this.environment[ref]) throw new Error('This credential is supplied by the launch environment and is read-only')
  }
  async resolve(ref: CredentialRef) {
    credentialRef(ref)
    const ambient = this.environment[ref]
    if (ambient) return { value: ambient, source: 'env' }
    const refs = (await this.read()).refs
    const value = Object.hasOwn(refs, ref) ? refs[ref] : undefined
    return value ? { value, source: 'os' } : undefined
  }
  async describe(ref: CredentialRef) {
    credentialRef(ref)
    if (this.environment[ref]) return { configured: true, source: 'env', writable: false }
    const configured = (await this.envelope())?.refs.includes(ref) ?? false
    return { configured, ...(configured ? { source: 'os' } : {}), writable: this.availability().available }
  }
  async set(ref: CredentialRef, value: string) {
    this.writable(ref)
    if (typeof value !== 'string' || !value) throw new Error('A credential cannot be empty; remove it instead')
    const changed = await this.change(async doc => { const changed = !Object.hasOwn(doc.refs, ref) || doc.refs[ref] !== value; Object.defineProperty(doc.refs, ref, { value, enumerable: true, configurable: true, writable: true }); return { changed, value: changed } })
    if (changed) this.notifyUpdated(ref)
  }
  async unset(ref: CredentialRef) {
    this.writable(ref)
    if (!(await this.envelope())?.refs.includes(ref)) return
    const changed = await this.change(async doc => { const changed = Object.hasOwn(doc.refs, ref); delete doc.refs[ref]; return { changed, value: changed } })
    if (changed) this.notifyUpdated(ref)
  }
  async readRecord(key: CredentialKey) { parseCredentialKey(key); return (await this.read()).records[key] }
  async describeRecord(key: CredentialKey) {
    parseCredentialKey(key)
    const kind = (await this.envelope())?.records[key]
    return { configured: kind !== undefined, ...(kind ? { kind } : {}), writable: this.availability().available }
  }
  async listRecords() {
    return Object.entries((await this.envelope())?.records ?? {}).map(([key, kind]) => ({ key: parseCredentialKey(key), kind }))
  }
  async modifyRecord(key: CredentialKey, mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>) {
    parseCredentialKey(key)
    const result = await this.change(async doc => {
      const replacement = await mutate(structuredClone(doc.records[key]))
      if (replacement === undefined) return { changed: false, value: { changed: false, record: doc.records[key] } }
      this.validateRecord(replacement)
      doc.records[key] = structuredClone(replacement)
      return { changed: true, value: { changed: true, record: doc.records[key] } }
    })
    if (result.changed) this.notifyRecordUpdated(key)
    return result.record
  }
  async deleteRecord(key: CredentialKey) {
    parseCredentialKey(key)
    if (!(await this.envelope())?.records[key]) return
    const changed = await this.change(async doc => { const changed = Object.hasOwn(doc.records, key); delete doc.records[key]; return { changed, value: changed } })
    if (changed) this.notifyRecordUpdated(key)
  }
}
