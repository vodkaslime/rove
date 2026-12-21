import type { SharedDocument } from '../shared/document-collaboration.js'
import type { DocumentAccessResource } from '../shared/document-access.js'
import { validateDocument } from '../shared/document.js'
import type { DocumentCollaborationTransport } from './document-collaboration-transport.js'
import { DocumentResources } from './document-resources.js'
import type { Request } from './controller.js'

export const savedCopyUnavailable = 'Offline copy storage is unavailable or full. Free browser storage and try again. Your previous copy is unchanged.'
export const savedCopyChanged = 'Shared attachments changed while saving. Reopen the invitation and try again. Your previous copy is unchanged.'
export const savedCopyDamaged = 'This offline copy could not be read. Its stored data has been retained.'
export const savedCopyLimit = 'Offline copies support up to 256 MiB of shared attachments.'
export const privateFilesChanged = 'Local writing or files changed after this review. Refresh the file review before removing anything.'
const limit = 256 * 1024 * 1024
function attachmentBudget(rows: readonly { resource: DocumentAccessResource; blob: Blob }[]) {
  const sizes = new Map<string, number>()
  for (const row of rows) {
    if (!row || !row.resource || typeof row.resource.path !== 'string' || typeof row.resource.version !== 'string'
      || typeof row.resource.name !== 'string' || typeof row.resource.mediaType !== 'string'
      || !(row.blob instanceof Blob) || row.blob.size !== row.resource.bytes) throw new Error(savedCopyDamaged)
    sizes.set(row.resource.path, row.blob.size)
  }
  if (sizes.size > 256 || [...sizes.values()].reduce((sum, bytes) => sum + bytes, 0) > limit) throw new Error(savedCopyLimit)
}
function privateRows(owner: string, rows: RecipientPrivateAsset[]) {
  if (typeof owner !== 'string' || owner.length > 4096 || !Array.isArray(rows) || rows.length > 256 || rows.some(row => !row || row.owner !== owner || row.id !== owner + ':' + row.resource?.path || !(row.blob instanceof Blob) || row.blob.size !== row.resource.bytes)) throw new Error(savedCopyDamaged)
  attachmentBudget(rows)
  return rows
}
export interface RecipientSavedCopy {
  id: string; schema: 1; savedAt: number; document: SharedDocument;
  base?: SharedDocument;
  attachments: { resource: DocumentAccessResource; blob: Blob }[];
}
export interface RecipientPrivateAsset { id: string; owner: string; resource: DocumentAccessResource; blob: Blob }
export interface RecipientSavedCopySummary { id: string; savedAt: number; title: string; bytes: number; count: number }
const request = <T>(start: () => IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  // Capture synchronous request failures before a batch attaches its handlers.
  const value = start()
  value.onsuccess = () => resolve(value.result); value.onerror = () => reject(value.error)
})
/** Stop preparation immediately without cancelling other views sharing the
 * original carrier. Its one bounded in-flight request may finish; no later
 * chunks or storage publication are admitted after cancellation. */
function preparing<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const done = () => signal.removeEventListener('abort', abort)
    const abort = () => { done(); reject(signal.reason) }
    signal.addEventListener('abort', abort, { once: true })
    void work.then(value => { done(); resolve(value) }, error => { done(); reject(error) })
    if (signal.aborted) abort()
  })
}
export function validateSavedCopy(value: RecipientSavedCopy): RecipientSavedCopy {
  if (!value || value.schema !== 1 || typeof value.id !== 'string' || value.id.length > 4096
    || !value.id.startsWith('document-invitation:') || !Number.isSafeInteger(value.savedAt)
    || !value.document || !Array.isArray(value.attachments) || value.attachments.length > 256) throw new Error(savedCopyDamaged)
  const doc = value.document
  if (!doc.record || typeof doc.record.path !== 'string' || doc.record.path.length > 2048
    || typeof doc.record.version !== 'string') throw new Error(savedCopyDamaged)
  if (doc.kind === 'native') validateDocument(doc.record.document)
  else if (doc.kind !== 'markdown' || typeof doc.record.text !== 'string' || new TextEncoder().encode(doc.record.text).length > 1048576) throw new Error(savedCopyDamaged)
  if (value.base) {
    validateSavedCopy({ ...value, document: value.base, base: undefined, attachments: [] })
    if (value.base.kind !== doc.kind || value.base.record.path !== doc.record.path || value.base.record.version !== doc.record.version
      || value.base.kind === 'native' && doc.kind === 'native' && (value.base.record.document.id !== doc.record.document.id || value.base.record.document.createdAt !== doc.record.document.createdAt)) throw new Error(savedCopyDamaged)
  }
  const paths = new Set<string>(); let bytes = 0
  for (const item of value.attachments) {
    if (!item) throw new Error(savedCopyDamaged)
    const { resource: row, blob } = item
    if (!row || typeof row.path !== 'string' || paths.has(row.path) || typeof row.version !== 'string'
      || typeof row.name !== 'string' || typeof row.mediaType !== 'string' || !(blob instanceof Blob)
      || blob.size !== row.bytes || (bytes += blob.size) > limit) throw new Error(savedCopyDamaged)
    paths.add(row.path)
  }
  return value
}

/** Explicit reading snapshots only. Original Store recovery remains untouched. */
export class RecipientCopyStorage {
  private async transaction<T>(mode: IDBTransactionMode, operation: (copies: IDBObjectStore, summaries: IDBObjectStore, assets: IDBObjectStore) => Promise<T>, signal?: AbortSignal): Promise<T> {
    let database: IDBDatabase | undefined
    try {
      signal?.throwIfAborted()
      const opening = indexedDB.open('rove.recipient.reading-copies', 2)
      let failed = false
      database = await new Promise<IDBDatabase>((resolve, reject) => {
        opening.onupgradeneeded = () => {
          if (!opening.result.objectStoreNames.contains('copies')) opening.result.createObjectStore('copies', { keyPath: 'id' })
          if (!opening.result.objectStoreNames.contains('summaries')) opening.result.createObjectStore('summaries', { keyPath: 'id' })
          if (!opening.result.objectStoreNames.contains('privateAssets')) opening.result.createObjectStore('privateAssets', { keyPath: 'id' }).createIndex('owner', 'owner')
        }
        opening.onsuccess = () => { if (failed) opening.result.close(); else resolve(opening.result) }
        opening.onerror = opening.onblocked = () => { failed = true; reject(new Error(savedCopyUnavailable)) }
      })
      signal?.throwIfAborted()
      database.onversionchange = () => database?.close()
      return await new Promise<T>((resolve, reject) => {
        const tx = database!.transaction(['copies', 'summaries', 'privateAssets'], mode)
        let result: T, failure: unknown
        const abort = () => { try { tx.abort() } catch { /* Already completed. */ } }
        signal?.addEventListener('abort', abort, { once: true })
        const done = () => signal?.removeEventListener('abort', abort)
        tx.oncomplete = () => { done(); resolve(result) }
        tx.onabort = () => { done(); reject(failure ?? tx.error ?? new Error(savedCopyUnavailable)) }
        tx.onerror = () => { failure ??= tx.error }
        void operation(tx.objectStore('copies'), tx.objectStore('summaries'), tx.objectStore('privateAssets')).then(value => { result = value }, error => { failure = error; abort() })
      })
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof Error && [savedCopyDamaged, savedCopyLimit, privateFilesChanged].includes(error.message)) throw error
      throw new Error(savedCopyUnavailable)
    } finally { database?.close() }
  }
  list(): Promise<RecipientSavedCopySummary[]> {
    return this.transaction('readonly', async (_copies, summaries) => (await request(() => summaries.getAll()) as RecipientSavedCopySummary[]).sort((a, b) => b.savedAt - a.savedAt))
  }
  get(id: string): Promise<RecipientSavedCopy> {
    return this.transaction('readonly', async copies => {
      const copy = validateSavedCopy(await request(() => copies.get(id)))
      if (copy.id !== id) throw new Error(savedCopyDamaged)
      return copy
    })
  }
  find(id: string): Promise<RecipientSavedCopy | undefined> {
    return this.transaction('readonly', async copies => {
      const value = await request(() => copies.get(id))
      if (value === undefined) return
      const copy = validateSavedCopy(value)
      if (copy.id !== id) throw new Error(savedCopyDamaged)
      return copy
    })
  }
  privateAssets(owner: string): Promise<RecipientPrivateAsset[]> {
    return this.transaction('readonly', async (_copies, _summaries, assets) => {
      const rows = await request(() => assets.index('owner').getAll(owner)) as RecipientPrivateAsset[]
      return privateRows(owner, rows)
    })
  }
  privateOwners(): Promise<{ id: string; count: number; bytes: number }[]> {
    return this.transaction('readonly', async (_copies, _summaries, assets) => {
      const owners = new Map<string, { id: string; count: number; bytes: number }>()
      await new Promise<void>((resolve, reject) => {
        const cursor = assets.openCursor(); let count = 0
        cursor.onerror = () => reject(cursor.error)
        cursor.onsuccess = () => {
          try {
            const row = cursor.result
            if (!row) { resolve(); return }
            if (++count > 10000) throw new Error(savedCopyLimit)
            const value = row.value as RecipientPrivateAsset; privateRows(value?.owner, [value])
            const owner = owners.get(value.owner) ?? { id: value.owner, count: 0, bytes: 0 }
            owner.count++; owner.bytes += value.blob.size
            if (owner.count > 256 || owner.bytes > limit) throw new Error(savedCopyDamaged)
            owners.set(value.owner, owner); row.continue()
          } catch (error) { reject(error) }
        }
      })
      return [...owners.values()].sort((a, b) => a.id.localeCompare(b.id))
    })
  }
  inspectPrivateFiles<T>(owner: string, inspect: (copy: RecipientSavedCopy | undefined, rows: RecipientPrivateAsset[]) => T): Promise<T> {
    return this.transaction('readonly', async (copies, _summaries, assets) => {
      const [copy, rows] = await Promise.all([request(() => copies.get(owner)), request(() => assets.index('owner').getAll(owner))])
      return inspect(copy === undefined ? undefined : validateSavedCopy(copy), privateRows(owner, rows))
    })
  }
  removePrivateFiles(owner: string, select: (copy: RecipientSavedCopy | undefined, rows: RecipientPrivateAsset[]) => string[], recheck: () => void, signal?: AbortSignal): Promise<number> {
    return this.transaction('readwrite', async (copies, _summaries, assets) => {
      const [copy, values] = await Promise.all([request(() => copies.get(owner)), request(() => assets.index('owner').getAll(owner))])
      const rows = privateRows(owner, values), paths = select(copy === undefined ? undefined : validateSavedCopy(copy), rows)
      if (!paths.length || new Set(paths).size !== paths.length || paths.some(path => !rows.some(row => row.resource.path === path))) throw new Error(privateFilesChanged)
      await Promise.all(paths.map(path => request(() => assets.delete(owner + ':' + path))))
      recheck()
      return rows.filter(row => paths.includes(row.resource.path)).reduce((sum, row) => sum + row.blob.size, 0)
    }, signal)
  }
  putPrivateAsset(owner: string, resource: DocumentAccessResource, blob: Blob): Promise<void> {
    if (!(blob instanceof Blob) || blob.size !== resource.bytes || blob.size > limit) throw new Error(savedCopyLimit)
    return this.transaction('readwrite', async (copies, _summaries, assets) => {
      const snapshot = await request(() => copies.get(owner)) as RecipientSavedCopy | undefined
      const existing = await request(() => assets.index('owner').getAll(owner)) as RecipientPrivateAsset[]
      attachmentBudget([...snapshot?.attachments ?? [], ...existing, { resource, blob }])
      await request(() => assets.put({ id: owner + ':' + resource.path, owner, resource, blob } satisfies RecipientPrivateAsset))
    })
  }
  retainPrivateAssets(owner: string, rows: RecipientSavedCopy['attachments']): Promise<void> {
    return this.transaction('readwrite', async (copies, _summaries, assets) => {
      const existing = await request(() => assets.index('owner').getAll(owner)) as RecipientPrivateAsset[]
      const snapshot = await request(() => copies.get(owner)) as RecipientSavedCopy | undefined
      // Existing private files belong to retained writing. A later reading
      // snapshot must not replace those bytes at the same authored path.
      const paths = new Set(existing.map(row => row.resource.path)), added = rows.filter(row => !paths.has(row.resource.path))
      attachmentBudget([...snapshot?.attachments ?? [], ...added, ...existing])
      await Promise.all(added.map(({ resource, blob }) => request(() => assets.put({ id: owner + ':' + resource.path, owner, resource, blob } satisfies RecipientPrivateAsset))))
    })
  }
  put(value: RecipientSavedCopy, signal?: AbortSignal): Promise<void> {
    validateSavedCopy(value)
    const summary: RecipientSavedCopySummary = { id: value.id, savedAt: value.savedAt,
      title: value.document.kind === 'native' ? value.document.record.document.title : value.document.record.path.split('/').at(-1)!,
      bytes: value.attachments.reduce((sum, row) => sum + row.blob.size, 0), count: value.attachments.length }
    return this.transaction('readwrite', async (copies, summaries, assets) => {
      attachmentBudget([...value.attachments, ...await request(() => assets.index('owner').getAll(value.id)) as RecipientPrivateAsset[]])
      await Promise.all([request(() => copies.put(value)), request(() => summaries.put(summary))])
    }, signal)
  }
  remove(id: string): Promise<void> {
    return this.transaction('readwrite', async (copies, summaries) => { await Promise.all([request(() => copies.delete(id)), request(() => summaries.delete(id))]) })
  }
}

export async function prepareRecipientCopy(transport: Pick<DocumentCollaborationTransport, 'recoveryIdentity' | 'resources' | 'resourceRequest'>, document: SharedDocument, signal: AbortSignal,
  progress: (value: { completed: number; total: number; bytes: number }) => void, base?: SharedDocument): Promise<RecipientSavedCopy> {
  signal.throwIfAborted()
  const id = transport.recoveryIdentity, selected = await preparing(transport.resources(), signal)
  if (selected.reduce((sum, row) => sum + row.bytes, 0) > limit) throw new Error(savedCopyLimit)
  const expected = new Map(selected.map(row => [row.path, row]))
  const read: Request = async <T>(method: string, args?: Record<string, unknown>): Promise<T> => {
    signal.throwIfAborted()
    const row = expected.get(String(args?.path))
    if (!row) throw new Error(savedCopyChanged)
    const result = await preparing(transport.resourceRequest<{ bytes: number; version: string; data: string }>(method, args), signal)
    signal.throwIfAborted()
    if (result.bytes !== row.bytes || result.version !== row.version) throw new Error(savedCopyChanged)
    return result as T
  }
  const resources = new DocumentResources(read, url => expected.get(url), 'files.resource'), abort = () => resources.dispose()
  signal.addEventListener('abort', abort, { once: true })
  const attachments: RecipientSavedCopy['attachments'] = []; let bytes = 0
  try {
    progress({ completed: 0, total: selected.length, bytes })
    for (const resource of selected) {
      signal.throwIfAborted()
      const lease = resources.acquireBlob(resource.path)
      try { const blob = await lease.blob; attachments.push({ resource, blob }); bytes += blob.size }
      finally { lease.release() }
      progress({ completed: attachments.length, total: selected.length, bytes })
    }
    const current = await preparing(transport.resources(), signal)
    if (selected.some(row => !current.some(next => next.path === row.path && next.version === row.version && next.bytes === row.bytes))) throw new Error(savedCopyChanged)
    signal.throwIfAborted()
    return validateSavedCopy({ schema: 1, id, savedAt: Date.now(), document: structuredClone(document), ...(base ? { base: structuredClone(base) } : {}), attachments })
  } finally { signal.removeEventListener('abort', abort); resources.dispose() }
}
