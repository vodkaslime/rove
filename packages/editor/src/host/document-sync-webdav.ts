import { createHash, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { DOMParser } from '@xmldom/xmldom'
import type { AttachmentStore, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { SYNC_MANIFEST_BYTES, syncEndpoint, validateSyncManifest, type SyncEntry, type SyncManifest, type SyncSettings } from '../shared/document-sync.js'

export class SyncRemoteChanged extends Error {
  constructor() { super('Another device synchronized first. Refresh and retry.') }
}
const strongTag = (tag: string | null) => tag !== null && /^"[^"\r\n]+"$/.test(tag)
const lockInvalid = 'The WebDAV server returned an invalid synchronization lock. Local files are retained.'
const lockExpired = 'The WebDAV synchronization lock expired or could not be renewed. Local changes are retained; retry when connected.'
const lockSeconds = 300
const lockToken = (header: string | null) => {
  const value = header?.startsWith('<') && header.endsWith('>') ? header.slice(1, -1) : header
  return value && value.length <= 4096 && /^[a-z][a-z\d+.-]*:[^\s<>]+$/i.test(value) ? '<' + value + '>' : undefined
}
export const syncReference = (entry: SyncEntry): FileAttachmentRef => ({ attachmentId: ('sha256:' + entry.hash) as FileAttachmentRef['attachmentId'], name: 'sync-object', bytes: entry.bytes })

/** Standard conditional WebDAV storage. No credentials or response bodies enter errors. */
export class DocumentWebDav {
  private readonly root: string
  private readonly authorization: string
  constructor(settings: SyncSettings, private readonly store: AttachmentStore, private readonly signal: AbortSignal) {
    this.root = syncEndpoint(settings.endpoint) + 'rove-notes-sync-v1/'
    this.authorization = settings.username || settings.password ? 'Basic ' + Buffer.from(settings.username + ':' + settings.password).toString('base64') : ''
  }
  private async request(path: string, options: RequestInit & { duplex?: 'half' } = {}, signal = this.signal) {
    signal.throwIfAborted()
    const headers = new Headers(options.headers)
    if (this.authorization) headers.set('Authorization', this.authorization)
    try {
      const response = await fetch(this.root + path, { ...options, headers, redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]) })
      if (response.status === 401 || response.status === 403) { await response.body?.cancel(); throw new Error('WebDAV access was refused. Check the account and folder permissions.') }
      if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); throw new Error('WebDAV redirects are not followed. Enter the final folder URL.') }
      return response
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof TypeError || error instanceof DOMException) throw new Error('Cannot reach WebDAV. Local writing remains available; retry when connected.')
      throw error
    }
  }
  private async discard(response: Response, accepted: number[]) {
    await response.body?.cancel()
    if (!accepted.includes(response.status)) throw new Error('The WebDAV server rejected the synchronization request.')
  }
  async prepare() {
    for (const path of ['', 'objects/', 'history/']) {
      let response = await this.request(path, { method: 'MKCOL' })
      // A filesystem-backed server can race between exists() and mkdir().
      // Only repeat this idempotent operation; the final result must succeed.
      if (response.status === 409 || response.status === 500) {
        await response.body?.cancel(); response = await this.request(path, { method: 'MKCOL' })
      }
      await this.discard(response, [201, 405])
    }
  }
  async verifyConditions() {
    const path = 'probe-' + randomUUID()
    try {
      await this.discard(await this.request(path, { method: 'PUT', headers: { 'If-None-Match': '*' }, body: 'conditional-write-probe' }), [201])
      const duplicate = await this.request(path, { method: 'PUT', headers: { 'If-None-Match': '*' }, body: 'must-not-replace' })
      const stale = await this.request(path, { method: 'PUT', headers: { 'If-Match': '"rove-nonexistent-' + randomUUID() + '"' }, body: 'must-not-replace' })
      await duplicate.body?.cancel(); await stale.body?.cancel()
      if (duplicate.status !== 412 || stale.status !== 412) throw new Error('This WebDAV server must enforce conditional writes for safe synchronization.')
    } finally {
      const cleanup = await this.request(path, { method: 'DELETE' }).catch(() => undefined)
      await cleanup?.body?.cancel()
    }
  }
  private async text(response: Response, limit: number, error: string) {
    if (!response.body) throw new Error(error)
    const chunks: Buffer[] = []; let size = 0
    const reader = response.body.getReader()
    try {
      while (true) {
        const next = await reader.read(); if (next.done) break
        size += next.value.length
        if (size > limit) throw new Error(error)
        chunks.push(Buffer.from(next.value))
      }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
    return Buffer.concat(chunks).toString('utf8')
  }
  private async leaseDuration(response: Response, token: string) {
    const text = await this.text(response, 64 * 1024, lockInvalid)
    let invalid = /<!DOCTYPE|<!ENTITY/i.test(text)
    const reject = () => { invalid = true }
    let xml: ReturnType<DOMParser['parseFromString']>
    try { xml = new DOMParser({ errorHandler: { warning: reject, error: reject, fatalError: reject } }).parseFromString(text, 'application/xml') }
    catch { throw new Error(lockInvalid) }
    if (invalid) throw new Error(lockInvalid)
    const locks = xml.getElementsByTagNameNS('DAV:', 'activelock')
    if (locks.length !== 1) throw new Error(lockInvalid)
    const active = locks.item(0)!
    const value = (name: string) => {
      const nodes = active.getElementsByTagNameNS('DAV:', name)
      if (nodes.length !== 1) throw new Error(lockInvalid)
      return nodes.item(0)!
    }
    if (value('lockscope').getElementsByTagNameNS('DAV:', 'exclusive').length !== 1
      || value('locktype').getElementsByTagNameNS('DAV:', 'write').length !== 1
      || value('depth').textContent?.trim() !== '0'
      || lockToken(value('locktoken').getElementsByTagNameNS('DAV:', 'href').item(0)?.textContent?.trim() ?? null) !== token)
      throw new Error(lockInvalid)
    const timeout = value('timeout').textContent?.trim() ?? ''
    if (!/^Second-[1-9]\d*$/.test(timeout)) throw new Error(lockInvalid)
    const seconds = Number(timeout.slice(7))
    if (seconds > lockSeconds) throw new Error(lockInvalid)
    return seconds * 1000
  }
  async read(signal = this.signal): Promise<{ manifest?: SyncManifest; etag?: string }> {
    const response = await this.request('index.json', {}, signal)
    if (response.status === 404) { await response.body?.cancel(); return {} }
    if (response.status !== 200) { await response.body?.cancel(); throw new Error('The WebDAV manifest could not be read.') }
    const etag = response.headers.get('etag')
    if (!strongTag(etag)) { await response.body?.cancel(); throw new Error('This WebDAV server must provide strong ETags for safe synchronization.') }
    const text = await this.text(response, SYNC_MANIFEST_BYTES, 'The synchronization manifest exceeds its size limit.')
    // WebDAV may create an empty resource when locking the first manifest.
    // Established libraries still refuse it through their library-ID guard.
    return { manifest: text === '' ? undefined : validateSyncManifest(JSON.parse(text)), etag: etag! }
  }
  async download(entry: SyncEntry): Promise<FileAttachmentRef> {
    const response = await this.request('objects/' + entry.hash)
    if (response.status !== 200 || !response.body) { await response.body?.cancel(); throw new Error('A synchronized file is unavailable on WebDAV. Your local files are retained.') }
    const reader = response.body.getReader(), signal = this.signal
    async function* content() {
      let size = 0
      try {
        while (true) {
          signal.throwIfAborted()
          const next = await reader.read(); if (next.done) break
          size += next.value.length
          if (size > entry.bytes) throw new Error('Synchronized file verification failed.')
          yield next.value
        }
        if (size !== entry.bytes) throw new Error('Synchronized file verification failed.')
      } finally { await reader.cancel(); reader.releaseLock() }
    }
    const saved = await this.store.saveFileStream({ data: content(), name: 'sync-object', signal })
    if (saved.attachmentId !== 'sha256:' + entry.hash || saved.bytes !== entry.bytes) throw new Error('Synchronized file verification failed.')
    return saved
  }
  async upload(entry: SyncEntry) {
    const body = Readable.from(this.store.readFileStream(syncReference(entry), this.signal))
    try {
      const response = await this.request('objects/' + entry.hash, { method: 'PUT', headers: { 'If-None-Match': '*', 'Content-Type': 'application/octet-stream', 'Content-Length': String(entry.bytes) }, body: body as unknown as BodyInit, duplex: 'half' })
      if (response.status === 412) { await response.body?.cancel(); await this.download(entry); return }
      await this.discard(response, [201, 204])
    } finally { body.destroy() }
  }
  async publish(manifest: SyncManifest, previous: { manifest?: SyncManifest; etag?: string }) {
    const text = JSON.stringify(validateSyncManifest(manifest)) + '\n'
    if (Buffer.byteLength(text) > SYNC_MANIFEST_BYTES) throw new Error('The synchronization manifest exceeds its size limit.')
    // Lock the resource being written so the server enforces the token on PUT.
    // Use the granted duration, including response time, rather than assuming
    // the requested lifetime. Renewal never outlives this publication attempt.
    let token: string | undefined
    let expires = Infinity, refreshAt = Infinity, timer: ReturnType<typeof setTimeout> | undefined, renewal: Promise<void> | undefined
    const expired = new AbortController(), stopped = new AbortController()
    const signal = AbortSignal.any([this.signal, expired.signal])
    const assertHeld = () => {
      if (performance.now() >= expires) expired.abort(new Error(lockExpired))
      signal.throwIfAborted()
    }
    const granted = (started: number, duration: number) => {
      assertHeld()
      expires = started + duration; refreshAt = started + duration / 3
      assertHeld(); clearTimeout(timer)
      timer = setTimeout(() => expired.abort(new Error(lockExpired)), Math.max(1, expires - performance.now()))
    }
    try {
      for (let attempt = 0; attempt < 30; attempt++) {
        const started = performance.now()
        const response = await this.request('index.json', { method: 'LOCK', headers: { 'Content-Type': 'application/xml', Depth: '0', Timeout: 'Second-' + lockSeconds },
          body: '<?xml version="1.0"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>' })
        if (response.status === 423) { await response.body?.cancel(); await delay(100, undefined, { signal: this.signal }); continue }
        token = lockToken(response.headers.get('lock-token'))
        if (![200, 201].includes(response.status) || !token) { await response.body?.cancel(); throw new Error(lockInvalid) }
        granted(started, await this.leaseDuration(response, token))
        break
      }
      if (!token) throw new SyncRemoteChanged()
      const refreshSignal = AbortSignal.any([signal, stopped.signal])
      renewal = (async () => {
        while (true) {
          await delay(Math.max(0, refreshAt - performance.now()), undefined, { signal: refreshSignal })
          assertHeld()
          const started = performance.now()
          const response = await this.request('index.json', { method: 'LOCK', headers: { If: '(' + token + ')', Timeout: 'Second-' + lockSeconds } }, refreshSignal)
          if (response.status !== 200) { await response.body?.cancel(); throw new Error(lockExpired) }
          granted(started, await this.leaseDuration(response, token!))
        }
      })().catch(error => { if (!stopped.signal.aborted) expired.abort(error) })
      const latest = await this.read(signal)
      assertHeld()
      if (latest.manifest?.libraryId !== previous.manifest?.libraryId || previous.manifest && latest.etag !== previous.etag) throw new SyncRemoteChanged()
      if (previous.manifest) {
        const original = JSON.stringify(previous.manifest) + '\n', key = createHash('sha256').update(original).digest('hex')
        await this.discard(await this.request('history/' + key + '.json', { method: 'PUT', headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' }, body: original }, signal), [201, 204, 412])
      }
      assertHeld()
      const response = await this.request('index.json', { method: 'PUT', headers: { 'Content-Type': 'application/json', If: '(' + token + ')',
        ...(latest.etag ? { 'If-Match': latest.etag } : { 'If-None-Match': '*' }) }, body: text }, signal)
      if (response.status === 412 || response.status === 423) { await response.body?.cancel(); throw new SyncRemoteChanged() }
      await this.discard(response, [201, 204]); assertHeld()
    } finally {
      stopped.abort(); await renewal; clearTimeout(timer)
      if (token) {
        const released = await this.request('index.json', { method: 'UNLOCK', headers: { 'Lock-Token': token } }, AbortSignal.timeout(5000)).catch(() => undefined)
        await released?.body?.cancel().catch(() => {})
      }
    }
  }
}
