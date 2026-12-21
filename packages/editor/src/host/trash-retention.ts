import { createHash, randomUUID } from 'node:crypto'
import { unlink, rmdir } from 'node:fs/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import type { DocumentTrash } from '../shared/files.js'
import { trashRetentionId, type TrashRetentionEntry, type TrashRetentionFile, type TrashRetentionPreview,
  type PendingTrashCleanup, type TrashCleanupList, type TrashRetentionResult, type TrashRetentionScope } from '../shared/trash-retention.js'

const directory = '.rove/documents/trash-cleanup', limit = 16 * 1024 * 1024, batchLimit = 256 * 1024 * 1024
const keyPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/
const stale = 'The document Trash selection changed. Review its copies again.'
const damaged = 'The document Trash cleanup record is damaged. Its remaining files are retained.'
const unfinished = 'This Trash entry has unfinished deletion. Review document Trash cleanup before restoring it.'
interface Journal extends PendingTrashCleanup { format: 'rove-trash-cleanup'; schemaVersion: 1 }
const sameFile = (a: TrashRetentionFile, b: TrashRetentionFile) => a.path === b.path && a.version === b.version && a.bytes === b.bytes && a.digest === b.digest
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Disposal of original document Trash copies. No attachment, saved-file or
 * history ownership changes; the existing filesystem policy fences every leaf. */
export class TrashRetention {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly list: (scope: TrashRetentionScope) => Promise<DocumentTrash>) {}
  private base(kind: string, key: string) {
    if (!['document', 'markdown'].includes(kind) || !keyPattern.test(key)) throw new Error(damaged)
    return '.rove/documents/' + (kind === 'document' ? 'trash' : 'markdown-trash') + '/' + key
  }
  private path(key: string) { if (!keyPattern.test(key)) throw new Error(damaged); return directory + '/' + key + '.json' }
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private leaves(kind: string) { return kind === 'document' ? ['document.rove.json', 'entry.json'] : ['original.md', 'captured.md', 'restored.md', 'entry.json'] }
  private async inspect(path: string): Promise<TrashRetentionFile> {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || !Number.isSafeInteger(before.size) || before.size! < 0 || before.size! > limit) throw new Error(stale)
    const bytes = await this.fs.readBytes(target, undefined, limit)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
    return { path, version: before.version, bytes: bytes.byteLength, digest: createHash('sha256').update(bytes).digest('hex') }
  }
  private validate(entry: TrashRetentionEntry) {
    if (!entry || typeof entry.title !== 'string' || entry.title.length > 4096 || typeof entry.originalPath !== 'string'
      || !entry.originalPath || entry.originalPath.length > 4096 || typeof entry.deletedAt !== 'string' || !Number.isFinite(Date.parse(entry.deletedAt))
      || entry.capturedChanged !== undefined && typeof entry.capturedChanged !== 'boolean'
      || entry.restoredChanged !== undefined && typeof entry.restoredChanged !== 'boolean'
      || entry.restoredPath !== undefined && (entry.kind !== 'markdown' || typeof entry.restoredPath !== 'string' || !entry.restoredPath || entry.restoredPath.length > 4096)
      || entry.restoredAt !== undefined && (!entry.restoredPath || typeof entry.restoredAt !== 'string' || !Number.isFinite(Date.parse(entry.restoredAt)))
      || !Array.isArray(entry.files) || entry.files.length < 2 || entry.files.length > 4) throw new Error(damaged)
    const base = this.base(entry.kind, entry.key), allowed = this.leaves(entry.kind).map(leaf => base + '/' + leaf)
    if (entry.files.at(-1)?.path !== base + '/entry.json' || new Set(entry.files.map(file => file?.path)).size !== entry.files.length
      || entry.files.some(file => !file || !allowed.includes(file.path) || typeof file.version !== 'string' || !file.version || file.version.length > 8192
        || !Number.isSafeInteger(file.bytes) || file.bytes < 0 || file.bytes > limit || !/^[a-f\d]{64}$/.test(file.digest))) throw new Error(damaged)
  }
  private async checkLeaves(entry: TrashRetentionEntry, allowMissing = false) {
    const base = this.base(entry.kind, entry.key), target = await this.target(base), info = await this.fs.stat(target)
    if (!info && allowMissing) return
    if (!info || info.type !== 'directory') throw new Error(stale)
    const rows = await this.fs.listDir(target), names = new Set(entry.files.map(file => file.path.slice(base.length + 1)))
    if (rows.some(row => row.type !== 'file' || !names.has(row.name)) || !allowMissing && rows.length !== names.size) throw new Error('Document Trash contains an unexpected file. Inspect it before deleting copies.')
    if (rows.length && !rows.some(row => row.name === 'entry.json')) throw new Error(stale)
    for (const row of rows) await this.target(base + '/' + row.name)
  }
  private async reviewed(kind: 'document' | 'markdown', key: string) {
    const base = this.base(kind, key), target = await this.target(base)
    const rows = await this.fs.listDir(target), allowed = this.leaves(kind), files: TrashRetentionFile[] = []
    if (rows.some(row => row.type !== 'file' || !allowed.includes(row.name))) throw new Error('Document Trash contains an unexpected file. Inspect it before deleting copies.')
    for (const leaf of allowed) if (rows.some(row => row.name === leaf)) files.push(await this.inspect(base + '/' + leaf))
    const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(await this.target(base + '/entry.json'), undefined, 65536)))
    if (!sameFile(files.at(-1)!, await this.inspect(base + '/entry.json'))) throw new Error(stale)
    if (kind === 'markdown' && manifest.state === 'restoring') throw new Error('Finish restoring this document before deleting its Trash copies.')
    return files
  }
  private async automatic(entry: TrashRetentionEntry) {
    const manifestFile = entry.files.at(-1)!
    const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(await this.target(manifestFile.path), undefined, 65536)))
    if (!sameFile(manifestFile, await this.inspect(manifestFile.path))) throw new Error(stale)
    if (entry.kind === 'document') return manifest.operation === 'trash' && /^[a-f\d]{64}$/.test(manifest.originalDigest)
      && entry.files.find(file => file.path.endsWith('/document.rove.json'))?.digest === manifest.originalDigest
    const completed = entry.restoredPath !== undefined
    return manifest.state === (completed ? 'restored' : 'trashed') && /^[a-f\d]{64}$/.test(manifest.digest)
      && entry.files.filter(file => /\/(original|captured)\.md$/.test(file.path)).length === 2
      && entry.files.filter(file => /\/(original|captured)\.md$/.test(file.path)).every(file => file.digest === manifest.digest)
      && (!completed || !!entry.restoredAt && manifest.restore?.completedAt === entry.restoredAt
        && entry.files.find(file => file.path.endsWith('/restored.md'))?.digest === manifest.restore?.digest)
  }
  async preview(olderThanDays: number, automatic = false, scope: TrashRetentionScope = 'trash'): Promise<TrashRetentionPreview> {
    if (!Number.isSafeInteger(olderThanDays) || olderThanDays < 0 || olderThanDays > 36500) throw new Error('Choose a valid document Trash age.')
    if (!['trash', 'restored'].includes(scope)) throw new Error('Choose document Trash or completed restorations.')
    const pending = await this.pending()
    if (pending.errors.length) throw new Error(damaged)
    const owned = new Set(pending.entries.flatMap(operation => operation.entries.map(trashRetentionId)))
    const trash = await this.list(scope)
    if (trash.errors.length) throw new Error('Document Trash could not be fully checked. Resolve its errors before deleting copies.')
    const age = (entry: DocumentTrash['entries'][number]) => scope === 'restored' ? entry.restoredAt : entry.deletedAt
    const cutoff = Date.now() - olderThanDays * 86400000, eligible = trash.entries.filter(entry => !owned.has(trashRetentionId({ ...entry, kind: entry.kind ?? 'document' }))
      && (olderThanDays === 0 || age(entry) !== undefined && Date.parse(age(entry)!) <= cutoff || automatic && scope === 'restored' && !entry.restoredAt))
      .sort((a, b) => (age(a) ?? '').localeCompare(age(b) ?? '') || a.key.localeCompare(b.key))
    const entries: TrashRetentionEntry[] = []; let bytes = 0, skipped = 0
    for (const row of eligible) {
      if (entries.length >= 100) break
      if (automatic && (row.interrupted || row.capturedChanged || row.restoredChanged || scope === 'restored' && !row.restoredAt)) { skipped++; continue }
      const kind = row.kind ?? 'document', files = await this.reviewed(kind, row.key)
      if (files.find(file => file.path.endsWith(kind === 'document' ? '/document.rove.json' : '/original.md'))?.version !== row.version) throw new Error(stale)
      const entry = { kind, key: row.key, title: row.title, originalPath: row.originalPath, deletedAt: row.deletedAt, files,
        ...(row.capturedChanged ? { capturedChanged: true } : {}), ...(row.restoredPath ? { restoredPath: row.restoredPath } : {}),
        ...(row.restoredAt ? { restoredAt: row.restoredAt } : {}), ...(row.restoredChanged ? { restoredChanged: true } : {}) }
      this.validate(entry)
      if (automatic && !await this.automatic(entry)) { skipped++; continue }
      const size = files.reduce((sum, file) => sum + file.bytes, 0)
      if (bytes + size > batchLimit) break
      entries.push(entry); bytes += size
    }
    return { olderThanDays, entries, remaining: eligible.length - entries.length - skipped, protected: trash.entries.length - eligible.length + skipped,
      ...(scope === 'restored' ? { scope } : {}), ...(automatic ? { requiresReview: skipped } : {}) }
  }
  private async journal(key: string) {
    const path = this.path(key), info = await this.inspect(path)
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(await this.target(path), undefined, 4 * 1024 * 1024))) as Journal
    if (!value || value.format !== 'rove-trash-cleanup' || value.schemaVersion !== 1 || value.key !== key || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))
      || !Array.isArray(value.entries) || !value.entries.length || value.entries.length > 100) throw new Error(damaged)
    for (const entry of value.entries) this.validate(entry)
    if (new Set(value.entries.map(trashRetentionId)).size !== value.entries.length || value.entries.flatMap(entry => entry.files).reduce((sum, file) => sum + file.bytes, 0) > batchLimit) throw new Error(damaged)
    if (!sameFile(info, await this.inspect(path))) throw new Error(stale)
    return { value, info }
  }
  async pending(): Promise<TrashCleanupList> {
    const entries: PendingTrashCleanup[] = [], errors: string[] = [], target = await this.target(directory)
    if (!await this.fs.stat(target)) return { entries, errors }
    const rows = await this.fs.listDir(target)
    if (rows.length > 1000) throw new Error('Document Trash cleanup exceeds 1000 unfinished operations.')
    for (const row of rows) try {
      if (row.type !== 'file' || !row.name.endsWith('.json')) throw new Error(damaged)
      const { value } = await this.journal(row.name.slice(0, -5))
      entries.push({ key: value.key, createdAt: value.createdAt, entries: value.entries })
    } catch (error) { errors.push(detail(error)) }
    return { entries, errors }
  }
  async assertRestorable(kind: 'document' | 'markdown', key: string) {
    this.base(kind, key)
    const pending = await this.pending()
    if (pending.errors.length) throw new Error(damaged)
    if (pending.entries.some(operation => operation.entries.some(entry => entry.kind === kind && entry.key === key))) throw new Error(unfinished)
  }
  async apply(preview: TrashRetentionPreview, selected: string[], check: () => void, automatic = false): Promise<TrashRetentionResult> {
    if (!preview || !Array.isArray(preview.entries) || preview.entries.length > 100 || !Array.isArray(selected) || !selected.length || selected.length > 100
      || new Set(selected).size !== selected.length) throw new Error(stale)
    const fresh = await this.preview(preview.olderThanDays, automatic, preview.scope), entries: TrashRetentionEntry[] = []
    for (const id of selected) {
      const old = preview.entries.find(entry => entry && trashRetentionId(entry) === id), next = fresh.entries.find(entry => trashRetentionId(entry) === id)
      if (!old || !next || old.deletedAt !== next.deletedAt || old.originalPath !== next.originalPath || old.capturedChanged !== next.capturedChanged
        || old.restoredPath !== next.restoredPath || old.restoredAt !== next.restoredAt || old.restoredChanged !== next.restoredChanged || !Array.isArray(old.files)
        || old.files.length !== next.files.length || old.files.some((file, index) => !file || !sameFile(file, next.files[index]!))) throw new Error(stale)
      entries.push(next)
    }
    for (const entry of entries) for (const file of entry.files) await this.target(file.path, true)
    const key = randomUUID(), value: Journal = { format: 'rove-trash-cleanup', schemaVersion: 1, key, createdAt: new Date().toISOString(), entries }
    check(); await this.fs.writeText(await this.target(this.path(key), true), JSON.stringify(value) + '\n', { kind: 'createIfAbsent' })
    return this.resume(key, check)
  }
  async resume(key: string, check: () => void): Promise<TrashRetentionResult> {
    const { value, info } = await this.journal(key), result: TrashRetentionResult = { deleted: [], bytes: 0 }
    const unchanged = async () => { if (!sameFile(info, await this.inspect(this.path(key)))) throw new Error(stale) }
    try {
      // Verify the complete remaining selection before any additional removal.
      for (const entry of value.entries) {
        await this.checkLeaves(entry, true)
        for (const file of entry.files) {
          check()
          if (await this.fs.stat(await this.target(file.path))) {
            if (!sameFile(file, await this.inspect(file.path))) throw new Error(stale)
            await this.target(file.path, true)
          }
        }
      }
      for (const entry of value.entries) {
        for (const file of entry.files) {
          check(); await unchanged(); await this.checkLeaves(entry, true)
          if (!await this.fs.stat(await this.target(file.path))) continue
          const manifest = entry.files.at(-1)!
          if (!sameFile(manifest, await this.inspect(manifest.path))) throw new Error(stale)
          if (!sameFile(file, await this.inspect(file.path))) throw new Error(stale)
          const disk = await this.files.local(file.path, true)
          if ((await this.fs.stat(await this.target(file.path)))?.version !== file.version) throw new Error(stale)
          check(); await unlink(disk); result.bytes += file.bytes
        }
        const base = this.base(entry.kind, entry.key)
        if (await this.fs.stat(await this.target(base))) await rmdir(await this.files.local(base, true))
        result.deleted.push(trashRetentionId(entry))
      }
      check(); await unchanged(); await unlink(await this.files.local(this.path(key), true))
    } catch (error) { result.pending = key; result.error = detail(error) }
    return result
  }
}
