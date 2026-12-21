import { createHash, randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { historyRetentionOptions, retainedHistory, type HistoryRetentionEntry, type HistoryRetentionFile, type HistoryRetentionList,
  type HistoryRetentionOptions, type HistoryRetentionPreview, type HistoryRetentionRecord, type HistoryRetentionResult, type PendingHistoryCleanup, type RetainedHistoryList } from '../shared/history-retention.js'

const directory = '.rove/documents/history-cleanup', limit = 8 * 1024 * 1024
const keyPattern = /^[a-f\d]{64}$/, operationPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/
const stale = 'The history selection changed. Review old versions again.'
const damaged = 'The history cleanup record is damaged. Its remaining files are retained.'
interface Journal extends PendingHistoryCleanup { format: 'rove-history-cleanup'; schemaVersion: 1; options: HistoryRetentionOptions }
export interface HistoryRetentionScope { path: string; namespace: string; records: HistoryRetentionRecord[] }
export const historyNamespace = (value: string) => /^\.rove\/documents\/(?:file-history\/[a-f\d]{64}|history\/[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/.test(value)
const sameFile = (a: HistoryRetentionFile, b: HistoryRetentionFile) => a.path === b.path && a.version === b.version && a.bytes === b.bytes && a.digest === b.digest

/** Explicit disposal of owned history copies through the original local-path
 * and filesystem guards. Attachment files and shared provider bytes are untouched. */
export class HistoryRetention {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly records: (namespace: string) => Promise<HistoryRetentionRecord[]>) {}
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private namespace(value: string) {
    if (!historyNamespace(value)) throw new Error(damaged)
    return value
  }
  async namespaces() {
    const namespaces: string[] = []
    for (const base of ['.rove/documents/history', '.rove/documents/file-history']) {
      const target = await this.target(base)
      if (!await this.fs.stat(target)) continue
      const items = await this.fs.listDir(target)
      if (items.length + namespaces.length > 10000) throw new Error('Retained history discovery exceeds 10000 locations. Files remain on disk.')
      for (const item of items) if (historyNamespace(base + '/' + item.name)) namespaces.push(base + '/' + item.name)
    }
    return namespaces.sort()
  }
  async scope(namespace: string): Promise<HistoryRetentionScope> {
    this.namespace(namespace)
    const target = await this.target(namespace)
    if (await this.fs.stat(target)) {
      const items = await this.fs.listDir(target), names = new Set(items.map(item => item.name))
      // Snapshot-first interrupted deletion can leave a context alone. Only the
      // original pending journal may finish that operation.
      if (items.some(item => /^[a-f\d]{64}\.location\.json$/.test(item.name) && !names.has(item.name.replace('.location.json', '.json'))))
        throw new Error('A retained history location has an incomplete snapshot. Review interrupted cleanup first.')
    }
    return { path: namespace, namespace, records: await this.records(namespace) }
  }
  async list(offset = 0): Promise<RetainedHistoryList> {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid document search page.')
    const namespaces = await this.namespaces(), result: RetainedHistoryList = { entries: [], errors: [], total: namespaces.length }
    for (const namespace of namespaces.slice(offset, offset + 50)) {
      try {
        const { records } = await this.scope(namespace)
        const sorted = [...records].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt) || a.key.localeCompare(b.key))
        result.entries.push({ namespace, kind: namespace.includes('/file-history/') ? 'markdown' : 'native',
          title: sorted[0]?.title ?? '', versions: records.length, latest: sorted[0]?.capturedAt,
          sourcePaths: [...new Set(records.flatMap(row => row.sourcePaths ?? []))].sort() })
      } catch (error) { result.errors.push({ path: namespace, message: error instanceof Error ? error.message : String(error) }) }
    }
    return result
  }
  private path(key: string) { if (!operationPattern.test(key)) throw new Error(damaged); return directory + '/' + key + '.json' }
  private validate(entry: HistoryRetentionEntry, namespace: string) {
    this.namespace(namespace)
    if (!entry || !keyPattern.test(entry.key) || typeof entry.title !== 'string' || entry.title.length > 4096 || typeof entry.capturedAt !== 'string'
      || !Number.isFinite(Date.parse(entry.capturedAt)) || !Array.isArray(entry.files) || entry.files.length < 1 || entry.files.length > 2) throw new Error(damaged)
    const paths = [namespace + '/' + entry.key + '.json', namespace + '/' + entry.key + '.location.json']
    if (entry.files[0]?.path !== paths[0] || entry.files.length === 2 && entry.files[1]?.path !== paths[1]) throw new Error(damaged)
    if (new Set(entry.files.map(row => row.path)).size !== entry.files.length || entry.files.some(row => !row || !paths.includes(row.path)
      || typeof row.version !== 'string' || !row.version || row.version.length > 8192 || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || row.bytes > limit
      || !/^[a-f\d]{64}$/.test(row.digest))) throw new Error(damaged)
    if (namespace.includes('/history/') && entry.files.some(row => row.path.endsWith('.location.json'))) throw new Error(damaged)
  }
  private async inspect(path: string): Promise<HistoryRetentionFile> {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || !Number.isSafeInteger(before.size) || before.size! < 0 || before.size! > limit) throw new Error(stale)
    const data = await this.fs.readBytes(target, undefined, limit)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
    return { path, version: before.version, bytes: data.byteLength, digest: createHash('sha256').update(data).digest('hex') }
  }
  async preview(scope: HistoryRetentionScope, options: HistoryRetentionOptions): Promise<HistoryRetentionPreview> {
    this.namespace(scope.namespace); options = historyRetentionOptions(options)
    const selection = retainedHistory(scope.records, options), entries: HistoryRetentionEntry[] = []
    let bytes = 0
    for (const row of selection.eligible) {
      if (entries.length >= 100) break
      const files = await Promise.all(row.files.map(file => this.inspect(file.path)))
      if (files.some((file, index) => file.version !== row.files[index]!.version)) throw new Error(stale)
      const entry = { key: row.key, title: row.title, capturedAt: row.capturedAt, files }
      this.validate(entry, scope.namespace)
      const size = files.reduce((sum, file) => sum + file.bytes, 0)
      if (bytes + size > 256 * 1024 * 1024) break
      entries.push(entry); bytes += size
    }
    return { path: scope.path, namespace: scope.namespace, options, entries, protected: selection.protected, remaining: selection.eligible.length - entries.length }
  }
  private async journal(key: string) {
    const target = await this.target(this.path(key)), before = await this.fs.stat(target)
    if (!before) throw new Error(damaged)
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(target, undefined, 4 * 1024 * 1024))) as Journal
    if (!value || value.format !== 'rove-history-cleanup' || value.schemaVersion !== 1 || value.key !== key || typeof value.namespace !== 'string' || typeof value.path !== 'string'
      || !value.path || value.path.length > 4096 || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) || !Array.isArray(value.entries) || !value.entries.length || value.entries.length > 100
      || new Set(value.entries.map(row => row?.key)).size !== value.entries.length) throw new Error(damaged)
    for (const row of value.entries) this.validate(row, value.namespace)
    historyRetentionOptions(value.options)
    if (value.entries.reduce((sum, row) => sum + row.files.reduce((sum, file) => sum + file.bytes, 0), 0) > 256 * 1024 * 1024) throw new Error(damaged)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
    return { value, version: before.version }
  }
  async pending(): Promise<HistoryRetentionList> {
    const entries: PendingHistoryCleanup[] = [], errors: string[] = [], target = await this.target(directory)
    if (!await this.fs.stat(target)) return { entries, errors }
    const names = await this.fs.listDir(target)
    if (names.length > 1000) throw new Error('History cleanup exceeds 1000 unfinished operations.')
    for (const item of names) {
      try {
        const key = item.name.slice(0, -5)
        if (!item.name.endsWith('.json') || !operationPattern.test(key)) throw new Error(damaged)
        const { value } = await this.journal(key)
        entries.push({ key, path: value.path, namespace: value.namespace, createdAt: value.createdAt, entries: value.entries })
      } catch (error) { errors.push(error instanceof Error ? error.message : String(error)) }
    }
    return { entries, errors }
  }
  async apply(scope: HistoryRetentionScope, preview: HistoryRetentionPreview, selected: string[], check: () => void): Promise<HistoryRetentionResult> {
    if (!preview || scope.path !== preview.path || scope.namespace !== preview.namespace || !Array.isArray(selected) || !selected.length || selected.length > 100
      || new Set(selected).size !== selected.length || !Array.isArray(preview.entries) || preview.entries.length > 100) throw new Error(stale)
    const fresh = await this.preview(scope, preview.options), entries: HistoryRetentionEntry[] = []
    for (const key of selected) {
      const old = preview.entries.find(row => row?.key === key), next = fresh.entries.find(row => row.key === key)
      if (!old || !next || old.capturedAt !== next.capturedAt || !Array.isArray(old.files) || old.files.length !== next.files.length || old.files.some((file, index) => !file || !sameFile(file, next.files[index]!))) throw new Error(stale)
      entries.push(next)
    }
    check()
    const key = randomUUID(), value: Journal = { format: 'rove-history-cleanup', schemaVersion: 1, key, path: scope.path, namespace: scope.namespace, createdAt: new Date().toISOString(), options: fresh.options, entries }
    for (const entry of entries) for (const file of entry.files) await this.target(file.path, true)
    const journal = await this.target(this.path(key), true)
    check(); await this.fs.writeText(journal, JSON.stringify(value) + '\n', { kind: 'createIfAbsent' })
    return this.resume(key, check)
  }
  async resume(key: string, check: () => void): Promise<HistoryRetentionResult> {
    const { value, version } = await this.journal(key), result: HistoryRetentionResult = { deleted: [], bytes: 0 }
    try {
      const eligible = new Map(retainedHistory(await this.records(value.namespace), value.options).eligible.map(row => [row.key, row]))
      const journalUnchanged = async () => {
        if ((await this.fs.stat(await this.target(this.path(key))))?.version !== version) throw new Error(stale)
      }
      // Admit the complete remaining set before deleting any more payloads.
      for (const entry of value.entries) for (const file of entry.files) {
        check()
        if (await this.fs.stat(await this.target(file.path))) {
          if (file.path.endsWith('/' + entry.key + '.json')) {
            const record = eligible.get(entry.key)
            if (!record || record.files.length !== entry.files.length || record.files.some((row, index) => row.path !== entry.files[index]!.path || row.version !== entry.files[index]!.version)) throw new Error(stale)
          }
          if (!sameFile(file, await this.inspect(file.path))) throw new Error(stale)
          await this.target(file.path, true)
        }
      }
      for (const entry of value.entries) {
        for (const file of entry.files) {
          check()
          if (!await this.fs.stat(await this.target(file.path))) continue
          if (!sameFile(file, await this.inspect(file.path))) throw new Error(stale)
          const disk = await this.files.local(file.path, true)
          if ((await this.fs.stat(await this.target(file.path)))?.version !== file.version) throw new Error(stale)
          await journalUnchanged(); check(); await unlink(disk); result.bytes += file.bytes
        }
        result.deleted.push(entry.key)
      }
      check()
      if ((await this.fs.stat(await this.target(this.path(key))))?.version !== version) throw new Error(stale)
      await unlink(await this.files.local(this.path(key), true))
    } catch (error) { result.pending = key; result.error = error instanceof Error ? error.message : String(error) }
    return result
  }
}
