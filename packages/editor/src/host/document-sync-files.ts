import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, rename, stat, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import { MAX_DOCUMENT_BYTES, validateDocument } from '../shared/document.js'
import { MARKDOWN_LIBRARY_BYTES, markdownFile } from '../shared/markdown-library.js'
import { bundleResources, type BundleNote } from '../shared/document-bundle.js'
import { SYNC_MANIFEST_BYTES, SYNC_MAX_BYTES, SYNC_MAX_FILES, syncCopyPath, syncEqual, syncInvalid, syncPath, validateSyncEntries, type SyncEntries, type SyncEntry, type SyncOriginal } from '../shared/document-sync.js'
import { insideLibrary, libraryFolders } from '../shared/files.js'
import { DocumentFiles } from './document-files.js'
import { writeVerifiedAttachment } from './attachment-repair.js'
import { syncReference } from './document-sync-webdav.js'

// A null version means the authored path is absent. Its resource bytes may
// still be owned by an immutable move snapshot; it is not a filesystem version.
export interface SyncLocalFile { entry: SyncEntry; version: string | null }
export interface SyncCheckpoint { format: 'rove-sync-checkpoint'; version: 1; libraryId?: string; folders: string[]; files: SyncEntries; completedAt?: string }
const localRoot = '.rove/documents/sync'
const stale = 'A local file changed during synchronization. Its newer content is retained; synchronize again.'
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** Local files and immutable bytes remain owned by the original providers. */
export class DocumentSyncFiles {
  constructor(private readonly fs: FileSystem, private readonly files: DocumentFiles, readonly store: AttachmentStore,
    private readonly root: string, private readonly folders: () => readonly string[],
    private readonly publishDocument: (path: string, version: string | null, text: string | undefined, kind: 'document' | 'markdown', signal: AbortSignal) => Promise<void>,
    private readonly retainedAsset?: (path: string) => Promise<string | undefined>) {}
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  async copyPath(path: string, occupied: ReadonlySet<string>, kind: 'conflict' | 'restored') {
    for (let index = 1; index <= 1000; index++) {
      const candidate = syncPath(syncCopyPath(path, index, kind), this.folders()), lower = candidate.toLowerCase()
      if ([...occupied].some(other => other === lower || other.startsWith(lower + '/') || lower.startsWith(other + '/'))) continue
      if (!await this.fs.stat(await this.target(candidate))) return candidate
    }
    throw new Error('Choose a different name for the synchronized copy.')
  }
  async storeText(text: string, kind: 'document' | 'markdown', signal: AbortSignal): Promise<SyncEntry> {
    async function* content() { yield Buffer.from(text) }
    const ref = await this.store.saveFileStream({ data: content(), name: 'sync-object', signal })
    return { hash: ref.attachmentId.slice(7), bytes: ref.bytes, kind }
  }
  async read(path: string, signal: AbortSignal, kind: SyncEntry['kind']): Promise<SyncLocalFile | undefined> {
    syncPath(path, this.folders())
    const current = await this.readFile(path, signal, kind)
    if (current || kind !== 'asset') return current
    signal.throwIfAborted()
    const retained = await this.retainedAsset?.(path)
    if (!retained) return
    const file = await this.readFile(retained, signal, 'asset')
    if (!file || await this.fs.stat(await this.target(path))) throw new Error(stale)
    this.verifyManagedAsset(path, file.entry)
    return { entry: file.entry, version: null }
  }
  private verifyManagedAsset(path: string, entry: SyncEntry) {
    if (entry.kind === 'asset' && /\/assets\/[a-f0-9]{64}\//.test(path) && path.split('/').at(-2) !== entry.hash)
      throw new Error('A managed attachment is damaged. Repair it before synchronizing.')
  }
  private async readFile(path: string, signal: AbortSignal, kind: SyncEntry['kind']): Promise<SyncLocalFile | undefined> {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before) return
    if (before.type !== 'file' || before.size === undefined || before.size > SYNC_MAX_BYTES) throw new Error('Synchronize regular files up to 256 MiB.')
    const fs = this.fs
    async function* chunks() {
      let offset = 0
      while (offset < before!.size!) {
        signal.throwIfAborted()
        const bytes = await fs.readByteRange(target, { offset, length: Math.min(512 * 1024, before!.size! - offset) })
        if (!bytes.length || bytes.length > before!.size! - offset) throw new Error(stale)
        offset += bytes.length; yield bytes
      }
    }
    const ref = await this.store.saveFileStream({ data: chunks(), name: 'sync-object', signal })
    await this.files.local(path)
    if ((await this.fs.stat(target))?.version !== before.version || ref.bytes !== before.size) throw new Error(stale)
    const entry: SyncEntry = { hash: ref.attachmentId.slice(7), bytes: ref.bytes, kind }
    this.verifyManagedAsset(path, entry)
    return { entry, version: before.version }
  }
  async text(entry: SyncEntry, signal: AbortSignal) {
    const limit = entry.kind === 'document' ? MAX_DOCUMENT_BYTES : MARKDOWN_LIBRARY_BYTES
    if (entry.bytes > limit) throw new Error('The synchronized document exceeds its editor size limit.')
    const chunks: Uint8Array[] = []
    for await (const chunk of this.store.readFileStream(syncReference(entry), signal)) chunks.push(chunk)
    const text = decoder.decode(Buffer.concat(chunks))
    if (entry.kind === 'document') validateDocument(JSON.parse(text))
    else if (text.includes('\u0000')) throw new Error('Binary files cannot be edited.')
    return text
  }
  async snapshot(signal: AbortSignal) {
    const result = new Map<string, SyncLocalFile>(), notes: BundleNote[] = [], directories = new Set<string>()
    let visited = 0
    const walk = async (path: string) => {
      signal.throwIfAborted()
      if (directories.has(path)) return
      if (directories.size >= 2000 || path.split('/').length > 64) throw new Error('The synchronized library contains too many folders.')
      const target = await this.target(path), info = await this.fs.stat(target)
      if (!info) return
      if (info.type !== 'directory') throw new Error('Choose a document folder.')
      directories.add(path)
      for (const item of await this.fs.listDir(target)) {
        if (++visited > 50000) throw new Error('The synchronized library contains too many files.')
        if (item.name.startsWith('.') || item.name === 'assets') continue
        const child = path + '/' + item.name
        await this.files.local(child)
        if (item.type === 'directory') { await walk(child); continue }
        if (!child.endsWith('.rove.json') && !markdownFile(child)) continue
        const kind = child.endsWith('.rove.json') ? 'document' : 'markdown', file = await this.read(child, signal, kind)
        if (!file) throw new Error(stale)
        if (result.size >= SYNC_MAX_FILES) throw new Error('The synchronized library contains too many files.')
        result.set(child, file); notes.push({ path: child, kind, source: await this.text(file.entry, signal) })
      }
    }
    for (const folder of this.folders()) await walk(folder)
    for (const note of notes) for (const asset of bundleResources(note)) {
      try { syncPath(asset.path, this.folders()) } catch { throw new Error('A document attachment is outside the synchronized library folders. Move it into the library before synchronizing.') }
      if (result.has(asset.path)) continue
      if (result.size >= SYNC_MAX_FILES) throw new Error('The synchronized library contains too many files.')
      const file = await this.read(asset.path, signal, 'asset')
      if (!file) throw new Error('A document attachment is missing. Repair it before synchronizing.')
      result.set(asset.path, file)
    }
    validateSyncEntries(Object.fromEntries([...result].map(([path, file]) => [path, file.entry])), this.folders())
    return result
  }
  private checkpointPath(connection: string) {
    if (!/^[a-f0-9]{64}$/.test(connection)) throw new Error(syncInvalid)
    return `${localRoot}/${connection}/state.json`
  }
  async checkpoint(connection: string): Promise<{ value: SyncCheckpoint; version: string | null }> {
    const target = await this.target(this.checkpointPath(connection)), before = await this.fs.stat(target)
    if (!before) return { value: { format: 'rove-sync-checkpoint', version: 1, folders: [...this.folders()].sort(), files: {} }, version: null }
    const bytes = await this.fs.readBytes(target, undefined, SYNC_MANIFEST_BYTES)
    const value = JSON.parse(decoder.decode(bytes)) as SyncCheckpoint
    if (value.format !== 'rove-sync-checkpoint' || value.version !== 1 || JSON.stringify(value.folders) !== JSON.stringify([...this.folders()].sort())
      || value.libraryId !== undefined && !/^[a-f0-9-]{36}$/.test(value.libraryId) || before.version !== (await this.fs.stat(target))?.version) throw new Error('The synchronization checkpoint or library folders changed. Restore the connection settings before continuing.')
    validateSyncEntries(value.files, this.folders())
    return { value, version: before.version }
  }
  async saveCheckpoint(connection: string, value: SyncCheckpoint, version: string | null, signal: AbortSignal) {
    signal.throwIfAborted()
    validateSyncEntries(value.files, this.folders())
    const target = await this.target(this.checkpointPath(connection), true)
    const saved = await this.fs.writeText(target, JSON.stringify(value) + '\n', version ? { kind: 'replaceIfVersion', version: version as FsVersion } : { kind: 'createIfAbsent' }, signal)
    return saved.version
  }
  async apply(path: string, before: SyncLocalFile | undefined, entry: SyncEntry | undefined, signal: AbortSignal, connection: string) {
    signal.throwIfAborted(); syncPath(path, this.folders())
    const kind = entry?.kind ?? before?.entry.kind
    if (!kind) return
    const target = await this.target(path, true), current = await this.fs.stat(target)
    if ((current?.version ?? null) !== (before?.version ?? null)) throw new Error(stale)
    if (kind !== 'asset') {
      const text = entry ? await this.text(entry, signal) : undefined
      signal.throwIfAborted()
      await this.publishDocument(path, before?.version ?? null, text, kind, signal)
      return
    }
    await this.verifyAssetBefore(path, before, signal)
    // An unreferenced remote asset can disappear from the index without erasing
    // local bytes that existing history, recovery or undo may still need.
    if (!entry) return
    const key = randomUUID(), directory = `${localRoot}/originals/${key}`
    const receipt = { format: 'rove-sync-original', key, connection, path, folders: [...this.folders()], createdAt: new Date().toISOString(), original: before?.entry, replacement: entry }
    const disk = await this.files.local(directory, true)
    await mkdir(disk, { recursive: true })
    await this.fs.writeText(await this.target(directory + '/entry.json', true), JSON.stringify(receipt) + '\n', { kind: 'createIfAbsent' }, signal)
    if (before?.version === null) {
      // Preserve a retained original before staging incoming bytes. Recovery
      // must never interpret a half-written copy as a captured outside edit.
      const original = await this.files.local(directory + '/original', true), staging = await this.files.local(directory + '/retained-original', true)
      await writeVerifiedAttachment(this.store, syncReference(before.entry), staging)
      signal.throwIfAborted(); await link(staging, original); await unlink(staging)
    }
    const staged = await this.files.local(directory + '/incoming', true)
    await writeVerifiedAttachment(this.store, syncReference(entry), staged)
    signal.throwIfAborted()
    const destination = await this.files.local(path, true)
    await this.verifyAssetBefore(path, before, signal)
    await mkdir(dirname(destination), { recursive: true })
    if (before?.version) {
      const observed = await stat(destination, { bigint: true })
      signal.throwIfAborted()
      if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
      const captured = await this.files.local(directory + '/original', true)
      await rename(destination, captured)
      const actual = await stat(captured, { bigint: true })
      if (actual.ino !== observed.ino || actual.dev !== observed.dev || actual.size !== observed.size || actual.mtimeNs !== observed.mtimeNs) throw new Error(stale)
    }
    signal.throwIfAborted()
    await this.files.local(path, true)
    await link(staged, destination)
    await unlink(staged)
  }
  private async verifyAssetBefore(path: string, before: SyncLocalFile | undefined, signal: AbortSignal) {
    signal.throwIfAborted()
    const current = await this.fs.stat(await this.target(path))
    if ((current?.version ?? null) !== (before?.version ?? null)) throw new Error(stale)
    if (!current) {
      const retained = await this.read(path, signal, 'asset')
      if (retained?.version !== before?.version || !syncEqual(retained?.entry, before?.entry)) throw new Error(stale)
    }
  }
  async recover(connection: string, signal: AbortSignal) {
    this.checkpointPath(connection)
    const directory = localRoot + '/originals', target = await this.target(directory)
    if (!await this.fs.stat(target)) return
    let count = 0
    for (const item of await this.fs.listDir(target)) {
      signal.throwIfAborted()
      if (!/^[a-f0-9-]{36}$/.test(item.name)) continue
      if (++count > 10000) throw new Error('Synchronization history exceeds its review limit.')
      const base = directory + '/' + item.name
      if (!await this.fs.stat(await this.target(base + '/entry.json'))) {
        if (await this.fs.stat(await this.target(base + '/original'))) throw new Error(syncInvalid)
        continue
      }
      const record = await this.originalRecord(item.name)
      if (record.connection !== connection) continue
      syncPath(record.path, this.folders()); validateSyncEntries({ [record.path]: record.replacement }, this.folders())
      const incoming = await this.target(base + '/incoming'), staged = await this.fs.stat(incoming)
      if (!staged) continue
      const destination = await this.target(record.path, true)
      if (await this.fs.stat(destination)) continue
      const captured = await this.readFile(base + '/original', signal, 'asset')
      if (captured && (!record.original || captured.entry.hash !== record.original.hash || captured.entry.bytes !== record.original.bytes)) {
        // A writer can retain the captured inode. Preserve its actual newer
        // contents at the original path so the next plan exposes the conflict.
        const restored = await this.files.local(base + '/restoring-' + randomUUID(), true)
        await writeVerifiedAttachment(this.store, syncReference(captured.entry), restored)
        signal.throwIfAborted()
        const path = await this.files.local(record.path, true)
        await mkdir(dirname(path), { recursive: true }); await link(restored, path); await unlink(restored)
        continue
      }
      if (staged.type !== 'file' || staged.size !== record.replacement.bytes) {
        if (!captured) continue
        throw new Error('Synchronized file verification failed.')
      }
      const hash = createHash('sha256')
      for (let offset = 0; offset < staged.size!;) {
        signal.throwIfAborted()
        const chunk = await this.fs.readByteRange(incoming, { offset, length: Math.min(512 * 1024, staged.size! - offset) })
        if (!chunk.length) throw new Error('Synchronized file verification failed.')
        hash.update(chunk); offset += chunk.length
      }
      if (hash.digest('hex') !== record.replacement.hash || (await this.fs.stat(incoming))?.version !== staged.version) {
        if (!captured) continue
        throw new Error('Synchronized file verification failed.')
      }
      const path = await this.files.local(record.path, true)
      await mkdir(dirname(path), { recursive: true }); signal.throwIfAborted()
      await link(await this.files.local(base + '/incoming', true), path)
      await unlink(await this.files.local(base + '/incoming', true))
    }
  }
  async originals(): Promise<SyncOriginal[]> {
    const directory = localRoot + '/originals', target = await this.target(directory)
    if (!await this.fs.stat(target)) return []
    const result: SyncOriginal[] = []
    let count = 0
    for (const item of await this.fs.listDir(target)) {
      if (!/^[a-f0-9-]{36}$/.test(item.name)) continue
      if (++count > 10000) throw new Error('Synchronization history exceeds its review limit.')
      if (!await this.fs.stat(await this.target(directory + '/' + item.name + '/entry.json'))) {
        if (await this.fs.stat(await this.target(directory + '/' + item.name + '/original'))) throw new Error(syncInvalid)
        continue
      }
      const record = await this.originalRecord(item.name)
      const preserved = await this.fs.stat(await this.target(directory + '/' + item.name + '/original'))
      if (preserved && (preserved.type !== 'file' || preserved.size === undefined || preserved.size > SYNC_MAX_BYTES)) throw new Error(syncInvalid)
      if (record.original) result.push({ key: record.key, path: record.path, createdAt: record.createdAt, original: record.original, replacement: record.replacement,
        captured: !!preserved, preserved: preserved ? { bytes: preserved.size!, version: preserved.version } : undefined })
    }
    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  private async originalRecord(key: string) {
    if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key)) throw new Error(syncInvalid)
    const record = JSON.parse(decoder.decode(await this.fs.readBytes(await this.target(`${localRoot}/originals/${key}/entry.json`), undefined, 16384)))
    if (record.format !== 'rove-sync-original' || record.key !== key || !Number.isFinite(Date.parse(record.createdAt))) throw new Error(syncInvalid)
    const folders = record.folders === undefined ? this.folders() : libraryFolders(record.folders)
    syncPath(record.path, folders); validateSyncEntries({ [record.path]: record.replacement }, folders)
    if (record.original) validateSyncEntries({ [record.path]: record.original }, folders)
    return record as { key: string; path: string; createdAt: string; connection: string; original?: SyncEntry; replacement: SyncEntry }
  }
  async originalFile(key: string, version: string, offset: number, length: number, signal: AbortSignal) {
    signal.throwIfAborted(); await this.originalRecord(key)
    if (typeof version !== 'string' || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid attachment read.')
    const target = await this.target(`${localRoot}/originals/${key}/original`), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || before.size === undefined || before.size > SYNC_MAX_BYTES) throw new Error('Attachment unavailable.')
    if (before.version !== version) throw new Error('The preserved attachment changed. Reload before recovering it.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    signal.throwIfAborted()
    if ((await this.fs.stat(target))?.version !== version) throw new Error('The preserved attachment changed. Reload before recovering it.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: before.size, version }
  }
  async restoreOriginal(key: string, version: string, signal: AbortSignal) {
    const record = await this.originalRecord(key), self = this
    let readFailure: unknown
    async function* chunks() {
      try {
      let offset = 0
      while (true) {
        const value = await self.originalFile(key, version, offset, 512 * 1024, signal), bytes = Buffer.from(value.data, 'base64')
        if (bytes.length) yield bytes
        offset += bytes.length
        if (offset >= value.bytes) break
        if (!bytes.length) throw new Error('Attachment read ended early.')
      }
      } catch (error) { readFailure = error; throw error }
    }
    const ref = await this.store.saveFileStream({ data: chunks(), name: 'sync-object', signal }).catch(error => { throw readFailure ?? error })
    const originalPath = insideLibrary(record.path, this.folders()) && !/\/assets\/[a-f0-9]{64}\//.test(record.path) ? record.path : this.folders()[0] + '/' + record.path.split('/').at(-1)
    const path = await this.copyPath(originalPath, new Set(), 'restored')
    await this.apply(path, undefined, { hash: ref.attachmentId.slice(7), bytes: ref.bytes, kind: 'asset' }, signal, record.connection)
    return { path }
  }
}
