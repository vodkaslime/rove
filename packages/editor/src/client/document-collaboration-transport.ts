import { documentAccessDenied, documentResourceDenied, documentUploadInvalid, type DocumentAccessResource, type DocumentAccessRole } from '../shared/document-access.js'
import { documentCollaborationErrors, sharedConnectionClosed, sharedConnectionFailed, sharedResponseInvalid, type SharedDocumentOpened, type SharedDocumentUpload } from '../shared/document-collaboration.js'
import { MAX_DOCUMENT_BYTES, validateDocument } from '../shared/document.js'
import type { LiveTextIdentity, LiveTextJoined, LiveTextRequest, LiveTextResponse } from '../shared/live-text.js'
import type { LiveBlockJoined, LiveBlockRequest, LiveBlockResponse } from '../shared/live-blocks.js'
import type { Request } from './controller.js'

const uuid = /^[a-f0-9-]{36}$/
const fail = () => new Error(sharedResponseInvalid)
const pathValid = (value: unknown): value is string => typeof value === 'string' && value.length <= 2048
  && !value.startsWith('/') && !/[\\\x00-\x1f\x7f]/.test(value) && value.split('/').every(part => !!part && part !== '.' && part !== '..')
type Fetch = typeof globalThis.fetch
interface Options { fetch?: Fetch; timeoutMs?: number }
interface Queued { media: boolean; start(): void; reject(error: Error): void }

function resourceList(input: unknown): DocumentAccessResource[] {
  if (!Array.isArray(input) || input.length > 256) throw fail()
  const paths = new Set<string>()
  for (const row of input as DocumentAccessResource[]) {
    if (!row || !pathValid(row.path) || paths.has(row.path) || !/^[a-f0-9]{64}$/.test(row.id)
      || typeof row.version !== 'string' || !row.version || row.version.length > 1024
      || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || row.bytes > 256 * 1024 * 1024
      || row.name !== row.path.split('/').at(-1) || typeof row.mediaType !== 'string'
      || row.mediaType.length > 128 || !/^[a-z]+\/[a-z0-9.+-]+$/i.test(row.mediaType)) throw fail()
    paths.add(row.path)
  }
  return input
}

/** A bounded carrier adapter. Original editor sessions own changes, retries,
 * private drafts and saved acknowledgments; this never saves or rebases text. */
export class DocumentCollaborationTransport {
  #token: string
  #session = ''
  #opened?: SharedDocumentOpened
  #fetch: Fetch
  #timeout: number
  #closed = false
  #stopping?: Promise<void>
  #active = new Set<AbortController>()
  #queue: Queued[] = []
  #media = 0
  #listing?: Promise<DocumentAccessResource[]>
  #resources = new Map<string, DocumentAccessResource>()
  private constructor(readonly origin: string, token: string, options: Options) {
    this.#token = token; this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.#timeout = options.timeoutMs ?? 30000
    if (!Number.isFinite(this.#timeout) || this.#timeout < 1 || this.#timeout > 60000) throw fail()
  }
  static async connect(origin: string, token: string, options: Options = {}) {
    let url: URL
    try { url = new URL(origin) } catch { throw new Error(documentAccessDenied) }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password
      || !/^[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(token)) throw new Error(documentAccessDenied)
    const client = new DocumentCollaborationTransport(origin, token, options)
    try {
      const value = await client.send<SharedDocumentOpened & { session: string }>('/collaborate/open', {})
      if (!value || !uuid.test(value.session)) throw fail()
      client.#session = value.session
      client.accept(value)
      return client
    } catch (error) { await client.dispose(); throw error }
  }
  get opened(): SharedDocumentOpened {
    this.check(); return structuredClone(this.#opened!)
  }
  /** This partitions existing recovery stores without persisting the bearer. */
  get recoveryIdentity() { this.check(); return 'document-invitation:' + this.origin + ':' + this.#opened!.grant.id }
  private check() { if (this.#closed) throw new Error(sharedConnectionClosed) }
  private accept(value: SharedDocumentOpened) {
    const grant = value?.grant, record = value?.record
    if (!grant || !record || !uuid.test(grant.id) || grant.id !== this.#token.split('.')[0]
      || !['read', 'write'].includes(grant.role) || grant.revoked || !Number.isSafeInteger(grant.expiresAt)
      || !pathValid(record.path) || record.path !== grant.path || typeof record.version !== 'string' || !record.version
      || this.#opened && (grant.path !== this.#opened.grant.path || grant.documentId !== this.#opened.grant.documentId || value.kind !== this.#opened.kind)) throw fail()
    if (value.kind === 'native') {
      if (!record.path.endsWith('.rove.json') || validateDocument(value.record.document).id !== grant.documentId) throw fail()
    } else if (value.kind !== 'markdown' || !/\.(md|markdown)$/i.test(record.path) || grant.documentId !== undefined
      || typeof value.record.text !== 'string' || new TextEncoder().encode(value.record.text).length > 1024 * 1024) throw fail()
    const resources = resourceList(grant.resources ?? [])
    this.#resources = new Map(resources.map(row => [row.path, row]))
    this.#opened = structuredClone({ kind: value.kind, record: value.record, grant } as SharedDocumentOpened)
    return this.opened
  }
  private async wire<T>(path: string, input: Record<string, unknown> | File, controller: AbortController, timeout: number): Promise<T> {
    const uploading = input instanceof Blob, timer = setTimeout(() => controller.abort(), timeout)
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    try {
      const body = uploading ? input : JSON.stringify(input)
      if (!uploading && new TextEncoder().encode(body as string).length > 2 * 1024 * 1024 + 65536) throw fail()
      const response = await this.#fetch(this.origin + path, {
        method: 'POST', body, signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { Authorization: 'Bearer ' + this.#token,
          'Content-Type': uploading ? 'application/octet-stream' : 'application/json',
          ...(uploading ? { 'X-Rove-File-Name': encodeURIComponent((input as File).name), 'X-Rove-Media-Type': (input as File).type || 'application/octet-stream' } : {}),
        },
      })
      if (controller.signal.aborted) throw new Error(sharedConnectionFailed)
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type') ?? '') || !response.body) {
        await response.body?.cancel()
        throw new Error(response.status === 401 || response.status === 403 ? documentAccessDenied : sharedResponseInvalid)
      }
      // Native joins contain both canonical document and editor nodes. Retain
      // their original 16 MiB document contract without unbounded network reads.
      const limit = path.endsWith('/resources/read') ? 1024 * 1024 : path.endsWith('/resources/list') ? 4 * 1024 * 1024
        : /\/(?:open|(?:text|blocks)\/(?:join|exchange))$/.test(path) ? 4 * MAX_DOCUMENT_BYTES : 65536
      if (Number(response.headers.get('Content-Length')) > limit) { await response.body.cancel(); throw fail() }
      reader = response.body.getReader()
      const chunks: Uint8Array[] = []; let size = 0
      for (;;) {
        const next = await reader.read()
        if (controller.signal.aborted) throw new Error(sharedConnectionFailed)
        if (next.done) break
        size += next.value.byteLength
        if (size > limit) throw fail()
        chunks.push(next.value)
      }
      const bytes = new Uint8Array(size); let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
      let result
      try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { throw fail() }
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw fail()
      if (response.status === 401 || response.status === 403 && result?.message !== documentResourceDenied) throw new Error(documentAccessDenied)
      if (!response.ok || result?.ok !== true) throw new Error(documentCollaborationErrors.has(result?.message) ? result.message : sharedResponseInvalid)
      if (!Object.hasOwn(result, 'value')) throw fail()
      return result.value as T
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (documentCollaborationErrors.has(message) || message === sharedResponseInvalid) throw error
      throw new Error(this.#closed ? sharedConnectionClosed : sharedConnectionFailed)
    } finally { clearTimeout(timer); await reader?.cancel().catch(() => {}); reader?.releaseLock() }
  }
  private pump() {
    while (!this.#closed && this.#active.size < 4 && this.#queue.length) {
      let index = this.#queue.findIndex(row => !row.media)
      if (index < 0) { if (this.#media >= 3) return; index = 0 }
      this.#queue.splice(index, 1)[0]!.start()
    }
  }
  private send<T>(path: string, input: Record<string, unknown> | File, media = false): Promise<T> {
    this.check()
    if (this.#queue.length >= 512) return Promise.reject(new Error(sharedConnectionFailed))
    return new Promise<T>((resolve, reject) => {
      this.#queue.push({ media, reject, start: () => {
        const controller = new AbortController(); this.#active.add(controller); if (media) this.#media++
        void this.wire<T>(path, input, controller, input instanceof Blob ? 10 * 60000 : this.#timeout).then(value => {
          this.check(); resolve(value)
        }).catch(reject).finally(() => { this.#active.delete(controller); if (media) this.#media--; this.pump() })
      } }); this.pump()
    })
  }
  private route(suffix: string) { this.check(); return '/collaborate/' + this.#session + '/' + suffix }
  async refresh() { return this.accept(await this.send<SharedDocumentOpened>(this.route('open'), {})) }
  /** A new carrier session after explicit draft review; the bearer stays private. */
  reconnect() { this.check(); return DocumentCollaborationTransport.connect(this.origin, this.#token, { fetch: this.#fetch, timeoutMs: this.#timeout }) }
  async resources() {
    this.check()
    if (!this.#listing) {
      const work = this.send<unknown>(this.route('resources/list'), {}, true).then(value => {
        const rows = resourceList(value); this.#resources = new Map(rows.map(row => [row.path, row])); return rows
      })
      this.#listing = work
      void work.finally(() => { if (this.#listing === work) this.#listing = undefined }).catch(() => {})
    }
    return structuredClone(await this.#listing)
  }
  /** Plug into original DocumentResources; authored paths never reach HTTP. */
  readonly resourceRequest: Request = async <T>(method: string, args?: Record<string, unknown>) => {
    this.check()
    if (!['notes.asset', 'files.resource'].includes(method) || !args || !pathValid(args.path)
      || !Number.isSafeInteger(args.offset) || (args.offset as number) < 0 || !Number.isSafeInteger(args.length)
      || (args.length as number) < 1 || (args.length as number) > 512 * 1024) throw new Error(documentResourceDenied)
    if (args.offset === 0 || !this.#resources.has(args.path)) await this.resources()
    const resource = this.#resources.get(args.path)
    if (!resource) throw new Error(documentResourceDenied)
    return this.send<T>(this.route('resources/read'), { id: resource.id, offset: args.offset, length: args.length }, true)
  }
  private kind(kind: SharedDocumentOpened['kind']) { this.check(); if (this.#opened!.kind !== kind) throw new Error(documentAccessDenied) }
  joinText(fileVersion: string, role: DocumentAccessRole) { this.kind('markdown'); return this.send<LiveTextJoined>(this.route('text/join'), { fileVersion, role }) }
  exchangeText(request: LiveTextRequest) { this.kind('markdown'); return this.send<LiveTextResponse>(this.route('text/exchange'), { ...request }) }
  leaveText(identity: LiveTextIdentity) { this.kind('markdown'); return this.send<null>(this.route('text/leave'), { ...identity }) }
  joinBlocks(fileVersion: string, role: DocumentAccessRole) { this.kind('native'); return this.send<LiveBlockJoined>(this.route('blocks/join'), { fileVersion, role }) }
  exchangeBlocks(request: LiveBlockRequest) { this.kind('native'); return this.send<LiveBlockResponse>(this.route('blocks/exchange'), { ...request }) }
  leaveBlocks(identity: LiveTextIdentity) { this.kind('native'); return this.send<null>(this.route('blocks/leave'), { ...identity }) }
  async upload(file: File): Promise<SharedDocumentUpload> {
    this.check()
    if (this.#opened!.grant.role !== 'write') throw new Error(documentAccessDenied)
    if (!(file instanceof Blob) || !file.name?.trim() || file.name.length > 150 || /[\\/\x00-\x1f\x7f]/.test(file.name)
      || ['.', '..'].includes(file.name) || file.size > 256 * 1024 * 1024 || file.type.length > 128
      || file.type && !/^[a-z]+\/[a-z0-9.+-]+$/i.test(file.type)) throw new Error(documentUploadInvalid)
    const result = await this.send<SharedDocumentUpload>(this.route('resources/upload'), file, true)
    const resource = resourceList([result?.resource])[0]!, asset = result?.asset
    if (!asset || asset.path !== resource.path || asset.bytes !== file.size || asset.bytes !== resource.bytes
      || asset.name !== resource.name || asset.mediaType !== resource.mediaType) throw fail()
    this.#resources.set(resource.path, resource)
    return result
  }
  dispose(): Promise<void> {
    if (this.#stopping) return this.#stopping
    this.#closed = true
    for (const row of this.#queue.splice(0)) row.reject(new Error(sharedConnectionClosed))
    for (const controller of this.#active) controller.abort()
    this.#resources.clear()
    this.#stopping = (async () => {
      try { if (this.#session) await this.wire('/collaborate/' + this.#session + '/close', {}, new AbortController(), 2000) }
      catch { /* Original server expiry retires a session when close is lost. */ }
      finally { this.#token = ''; this.#opened = undefined }
    })()
    return this.#stopping
  }
}
