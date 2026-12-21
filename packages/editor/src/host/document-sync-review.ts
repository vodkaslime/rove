import { constants } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import type { BigIntStats } from 'node:fs'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import { bundleResources } from '../shared/document-bundle.js'
import { syncChanged, syncPath, type SyncConflict, type SyncEntries, type SyncEntry, type SyncReview, type SyncReviewSide } from '../shared/document-sync.js'
import type { DocumentSyncFiles } from './document-sync-files.js'
import { DocumentWebDav, syncReference } from './document-sync-webdav.js'

const signature = (value: BigIntStats) => [value.dev, value.ino, value.size, value.mtimeNs, value.ctimeNs].join(':')
interface StoredObject { entry: SyncEntry; path?: string; version?: string }

/** A comparison owns references to verified immutable objects, never live paths.
 * Network work and ranges remain cancellable through the original sync owner.
 */
export class DocumentSyncReview {
  readonly lifetime = new AbortController()
  readonly localEntries: SyncEntries = {}
  readonly remoteEntries: SyncEntries = {}
  private readonly loaded = new Map<string, Promise<StoredObject>>()
  private readonly pending = new Set<Promise<unknown>>()
  private closed = false
  constructor(readonly value: SyncReview, private readonly store: AttachmentStore, private readonly remote: (signal: AbortSignal) => DocumentWebDav) {}
  static async capture(id: string, conflict: SyncConflict, files: DocumentSyncFiles, remote: (signal: AbortSignal) => DocumentWebDav, entries: SyncEntries, folders: readonly string[], signal: AbortSignal) {
    const value: SyncReview = { id, path: conflict.path, conflict: structuredClone(conflict) }
    const review = new DocumentSyncReview(value, files.store, remote)
    const side = async (entry: SyncEntry | undefined, other: boolean): Promise<SyncReviewSide | undefined> => {
      if (!entry) return
      if (other && entry.kind !== 'asset') await remote(signal).download(entry)
      const source = entry.kind === 'asset' ? undefined : await files.text(entry, signal)
      const resources = entry.kind === 'asset' ? [{ path: conflict.path }] : bundleResources({ path: conflict.path, kind: entry.kind, source: source! })
      const result: SyncReviewSide = { entry, ...(source === undefined ? {} : { source }), resources: [] }
      for (const resource of resources) {
        signal.throwIfAborted(); syncPath(resource.path, folders)
        try {
          const captured = other ? entries[resource.path] : resource.path === conflict.path ? entry : (await files.read(resource.path, signal, 'asset'))?.entry
          if (!captured) throw new Error('Attachment unavailable.')
          ;(other ? review.remoteEntries : review.localEntries)[resource.path] = captured
          result.resources.push({ path: resource.path, entry: captured })
        } catch (error) {
          signal.throwIfAborted()
          result.resources.push({ path: resource.path, error: error instanceof Error ? error.message : 'Attachment unavailable.' })
        }
      }
      return result
    }
    const local = await side(conflict.local, false), other = await side(conflict.remote, true)
    if (local) value.local = local
    if (other) value.remote = other
    return review
  }
  private async object(entry: SyncEntry, other: boolean, signal: AbortSignal) {
    let pending = this.loaded.get(entry.hash)
    if (!pending) {
      pending = (async () => {
        if (other) await this.remote(signal).download(entry)
        signal.throwIfAborted()
        const path = this.store.fileHostPath(syncReference(entry))
        if (!path) return { entry }
        // The provider supplies this private path; no renderer-supplied path is
        // opened. Verify its bytes through that same provider before range reads.
        const before = await stat(path, { bigint: true })
        for await (const _chunk of this.store.readFileStream(syncReference(entry), signal)) signal.throwIfAborted()
        const after = await stat(path, { bigint: true })
        if (!after.isFile() || after.size !== BigInt(entry.bytes) || signature(before) !== signature(after)) throw new Error(syncChanged)
        return { entry, path, version: signature(after) }
      })()
      this.loaded.set(entry.hash, pending)
      void pending.catch(() => { if (this.loaded.get(entry.hash) === pending) this.loaded.delete(entry.hash) })
    }
    return pending
  }
  read(side: 'local' | 'remote', path: string, offset: number, length: number, owner: AbortSignal) {
    const signal = AbortSignal.any([owner, this.lifetime.signal])
    const work = (async () => {
      signal.throwIfAborted()
      if (this.closed || !['local', 'remote'].includes(side) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error(syncChanged)
      const entry = (side === 'local' ? this.localEntries : this.remoteEntries)[path]
      if (!entry || offset > entry.bytes) throw new Error(syncChanged)
      const object = await this.object(entry, side === 'remote', signal)
      signal.throwIfAborted()
      const bytes = Buffer.alloc(Math.min(length, entry.bytes - offset))
      if (object.path) {
        const file = await open(object.path, constants.O_RDONLY | constants.O_NOFOLLOW)
        try {
          if (signature(await file.stat({ bigint: true })) !== object.version) throw new Error(syncChanged)
          let read = 0
          while (read < bytes.length) {
            signal.throwIfAborted()
            const result = await file.read(bytes, read, bytes.length - read, offset + read)
            if (!result.bytesRead) throw new Error('Attachment read ended early.')
            read += result.bytesRead
          }
          if (signature(await file.stat({ bigint: true })) !== object.version) throw new Error(syncChanged)
        } finally { await file.close() }
      } else {
        // Non-filesystem providers retain their verified streaming contract.
        let cursor = 0, written = 0
        for await (const chunk of this.store.readFileStream(syncReference(entry), signal)) {
          const from = Math.max(0, offset - cursor), to = Math.min(chunk.length, offset + bytes.length - cursor)
          if (from < to) { bytes.set(chunk.subarray(from, to), written); written += to - from }
          cursor += chunk.length
        }
        if (written !== bytes.length || cursor !== entry.bytes) throw new Error('Attachment read ended early.')
      }
      signal.throwIfAborted()
      return { data: bytes.toString('base64'), bytes: entry.bytes, version: entry.hash }
    })()
    this.pending.add(work)
    void work.finally(() => this.pending.delete(work)).catch(() => {})
    return work
  }
  async dispose() {
    this.closed = true; this.lifetime.abort(new Error('The attachment view has closed.'))
    await Promise.allSettled([...this.pending]); this.loaded.clear()
  }
}
