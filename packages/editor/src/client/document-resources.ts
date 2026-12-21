import type { Request } from './controller.js'
import { documentAsset } from '../shared/media.js'

interface Resource { source: string; promise: Promise<string>; references: number; pinned: boolean; cancelled: boolean; pending: boolean; version?: string; url?: string; blob?: Blob; image?: HTMLImageElement }
/** Media players lease shared URLs. Unmounted players release bytes; the legacy
 * image resolver pins its URLs until the document session stops. A small image
 * working set avoids decoding a new resource on every virtualized remount.
 */
export class DocumentResources {
  private readonly entries = new Map<string, Resource>()
  private readonly owned = new Set<Resource>()
  private readonly revisions = new Map<string, number>()
  private readonly listeners = new Map<string, Set<() => void>>()
  private readonly idleImages = new Map<Resource, number>()
  private idleImageBytes = 0
  private closed = false
  constructor(private readonly request: Request, private readonly identify = documentAsset, private readonly method = 'notes.asset') {}
  private path(url: string) {
    try { return this.identify(url)?.path } catch { return undefined }
  }
  revision(url: string) { const path = this.path(url); return path ? this.revisions.get(path) ?? 0 : 0 }
  refresh(url: string) { const path = this.path(url); if (path) this.invalidate(path) }
  subscribe(url: string, listener: () => void) {
    const path = this.path(url)
    if (!path || this.closed) return () => {}
    let listeners = this.listeners.get(path)
    if (!listeners) this.listeners.set(path, listeners = new Set())
    listeners.add(listener)
    return () => { listeners.delete(listener); if (!listeners.size && this.listeners.get(path) === listeners) this.listeners.delete(path) }
  }
  /** Refresh every presentation of this original, including differently typed
   * references. Existing leases retain their bytes until their owners release.
   */
  invalidate(path: string) {
    if (this.closed) return
    for (const [url, entry] of this.entries) if (this.path(url) === path) {
      this.entries.delete(url)
      if (!entry.references && !entry.pinned) this.disposeEntry(entry)
    }
    this.revisions.set(path, (this.revisions.get(path) ?? 0) + 1)
    for (const listener of [...this.listeners.get(path) ?? []]) listener()
  }
  private resource(url: string, refresh = false) {
    if (this.closed) throw new Error('The editor has stopped.')
    const asset = this.identify(url)
    if (!asset) {
      if (!url || url.startsWith('blob:') || /^https?:\/\//i.test(url)) return { promise: Promise.resolve(url), release() {} }
      throw new Error('Unsupported document resource URL.')
    }
    if (refresh) {
      const previous = this.entries.get(url)
      this.entries.delete(url)
      if (previous && !previous.references && !previous.pinned) this.disposeEntry(previous)
    }
    let entry = this.entries.get(url)
    if (!entry) {
      entry = { source: url, promise: Promise.resolve(''), references: 0, pinned: false, cancelled: false, pending: false }
      const current = entry
      this.owned.add(current)
      this.entries.set(url, current)
      this.read(current, asset, false)
    } else if (this.idleImages.has(entry)) {
      // Validate the original file before reusing idle pixels. Ordinary local
      // images can be changed by another application while their view is closed.
      this.forgetIdle(entry); this.read(entry, asset, true)
    }
    const current = entry
    this.forgetIdle(current)
    return { promise: current.promise, entry: current, release: () => {
      if (current.references || current.pinned) return
      const picture = current.image
      const size = picture?.complete && picture.naturalWidth && picture.naturalHeight
        ? picture.naturalWidth * picture.naturalHeight * 4 + (current.blob?.size ?? 0) : 0
      // Count decoded pixels as well as original bytes, not just compressed
      // file size. Active and pinned requests keep their existing ownership.
      if (!current.cancelled && !current.pending && this.entries.get(url) === current && size > 0 && size <= 32 * 1024 * 1024) {
        this.forgetIdle(current); this.idleImages.set(current, size); this.idleImageBytes += size
        while (this.idleImageBytes > 32 * 1024 * 1024 || this.idleImages.size > 32) this.disposeEntry(this.idleImages.keys().next().value!)
        return
      }
      this.disposeEntry(current)
    } }
  }
  private read(current: Resource, asset: NonNullable<ReturnType<typeof documentAsset>>, reuse: boolean) {
    current.pending = true
    current.promise = (async () => {
      if (reuse) {
        const metadata = await this.request<{ bytes: number; version: string }>(this.method, { path: asset.path, offset: 0, length: 1 })
        if (current.cancelled || this.closed) throw new Error('The attachment view has closed.')
        if (metadata.version === current.version && metadata.bytes === current.blob?.size) return current.url!
        this.clearBytes(current)
      }
      const chunks: Uint8Array<ArrayBuffer>[] = []; let offset = 0, total = 0, version: string | undefined
      do {
        if (current.cancelled || this.closed) throw new Error('The attachment view has closed.')
        const result = await this.request<{ data: string; bytes: number; version: string }>(this.method, { path: asset.path, offset, length: 512 * 1024 })
        if (current.cancelled || this.closed) throw new Error('The attachment view has closed.')
        if (offset && (result.bytes !== total || result.version !== version)) throw new Error('The local attachment has changed.')
        const chunk = Uint8Array.from(atob(result.data), char => char.charCodeAt(0))
        if (typeof result.version !== 'string' || !Number.isSafeInteger(result.bytes) || result.bytes < 0 || result.bytes > 256 * 1024 * 1024 || chunk.byteLength > 512 * 1024 || offset + chunk.byteLength > result.bytes || !chunk.length && result.bytes > offset) throw new Error('Attachment read ended early.')
        version = result.version; total = result.bytes
        chunks.push(chunk); offset += chunk.byteLength
      } while (offset < total)
      current.version = version
      current.blob = new Blob(chunks, { type: asset.mediaType })
      current.url = URL.createObjectURL(current.blob)
      if (asset.mediaType.startsWith('image/') && typeof Image !== 'undefined') {
        current.image = new Image(); current.image.decoding = 'async'; current.image.src = current.url
      }
      return current.url
    })().catch(error => { this.disposeEntry(current); throw error }).finally(() => { current.pending = false })
    void current.promise.catch(() => {})
  }
  private clearBytes(entry: Resource) {
    entry.image?.removeAttribute('src'); entry.image = undefined
    entry.blob = undefined
    if (entry.url) URL.revokeObjectURL(entry.url)
    entry.url = undefined
  }
  private forgetIdle(entry: Resource) {
    this.idleImageBytes -= this.idleImages.get(entry) ?? 0
    this.idleImages.delete(entry)
  }
  private disposeEntry(entry: Resource) {
    if (entry.cancelled) return
    entry.cancelled = true
    this.forgetIdle(entry)
    if (this.entries.get(entry.source) === entry) this.entries.delete(entry.source)
    this.owned.delete(entry)
    this.clearBytes(entry)
  }
  resolve = async (url: string) => {
    const resource = this.resource(url)
    if (resource.entry) resource.entry.pinned = true
    return resource.promise
  }
  acquire(url: string, refresh = false): { url: Promise<string>; release(): void } {
    try {
      const resource = this.resource(url, refresh)
      if (resource.entry) resource.entry.references++
      let released = false
      return { url: resource.promise, release() {
        if (released) return
        released = true
        if (resource.entry) resource.entry.references--
        resource.release()
      } }
    } catch (error) { return { url: Promise.reject(error), release() {} } }
  }
  acquireBlob(url: string, refresh = true): { blob: Promise<Blob>; release(): void } {
    try {
      const resource = this.resource(url, refresh), entry = resource.entry
      if (!entry) throw new Error('Only local attachments can be packaged.')
      entry.references++
      let released = false
      return { blob: resource.promise.then(() => {
        if (!entry.blob) throw new Error('The attachment view has closed.')
        return entry.blob
      }), release() { if (released) return; released = true; entry.references--; resource.release() } }
    } catch (error) { return { blob: Promise.reject(error), release() {} } }
  }
  dispose() {
    this.closed = true
    for (const entry of this.owned) this.disposeEntry(entry)
    this.entries.clear()
    this.listeners.clear(); this.revisions.clear()
  }
}
