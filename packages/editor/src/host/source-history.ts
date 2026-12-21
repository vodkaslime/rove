import { createHash } from 'node:crypto'
import { relative, sep } from 'node:path'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { libraryFileId, markdownFile, markdownSummary, MARKDOWN_LIBRARY_BYTES } from '../shared/markdown-library.js'
import { rewriteMarkdownLinks, rewriteLibraryMarkdown } from '../shared/markdown-relocation.js'
import type { NoteSummary } from '../shared/document.js'
import type { AttachmentReference, AttachmentUse } from '../shared/attachment-library.js'
import { markdownAttachmentReferences } from '../shared/markdown-resources.js'
import type { SourceHistoryEntry, SourceHistoryList, SourceHistoryReason, SourceHistoryRevision } from '../shared/source-history.js'
import type { HistoryRetentionRecord } from '../shared/history-retention.js'

interface Snapshot { format: 'rove-source-history'; schemaVersion: 1; path: string; text: string; sourceVersion: string; capturedAt: string; reason: SourceHistoryReason }
interface LocationContext { format: 'rove-source-history-location'; schemaVersion: 1; key: string; path: string; text?: string; capturedAt: string; checksum: string }
const directory = '.rove/documents/file-history', hash = (text: string) => createHash('sha256').update(text).digest('hex'), keyPattern = /^[a-f\d]{64}$/
const keyOf = (record: Pick<Snapshot, 'path' | 'text'>) => hash(record.path + '\0' + record.text)
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const stale = 'The file history comparison changed. Select the version again.'
function textLimit(text: string) { if (typeof text !== 'string' || Buffer.byteLength(text) > MARKDOWN_LIBRARY_BYTES || text.includes('\0')) throw new Error('Expected UTF-8 text up to 1 MiB.') }
const validPath = (path: unknown): path is string => typeof path === 'string' && !!path && path.length <= 4096 && !path.startsWith('/')
  && !path.split('/').some(part => !part || part === '.' || part === '..') && !/[\\\x00-\x1f]/.test(path)
const contextChecksum = (context: Omit<LocationContext, 'checksum'>) => hash(JSON.stringify([context.key, context.path, context.text ?? null, context.capturedAt]))

/** Immutable local content snapshots over the original guarded filesystem.
 * History never replaces file versions, save policy, conflict handling or undo. */
export class SourceHistory {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles, private readonly catalog: () => Promise<NoteSummary[]>,
    private readonly movedLocations?: (capturedAt: string) => Promise<ReadonlyMap<string, string>>) {}
  private async source(path: string) {
    if (typeof path !== 'string' || !path.trim() || path.length > 4096) throw new Error('Choose a workspace file path.')
    const base = await this.fs.resolve(this.root), target = await this.fs.resolve(path, { cwd: this.root })
    if (!this.fs.contains(base, target)) throw new Error('Choose a file inside this workspace.')
    const canonical = relative(this.fs.processPath(base), this.fs.processPath(target)).split(sep).join('/')
    if (!canonical || canonical.startsWith('../') || canonical.startsWith('/')) throw new Error('Choose a file inside this workspace.')
    return { target, path: canonical }
  }
  private async location(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private base(path: string) { return directory + '/' + hash(path) }
  private snapshotPath(path: string, key: string) { if (!keyPattern.test(key)) throw new Error('Invalid history revision.'); return this.base(path) + '/' + key + '.json' }
  private contextPath(snapshot: string) { return snapshot.slice(0, -5) + '.location.json' }
  private async context(snapshot: string, key: string) {
    const target = await this.location(this.contextPath(snapshot)), before = await this.fs.stat(target)
    if (!before) return undefined
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(target, undefined, 8 * 1024 * 1024))) as LocationContext
    if (!value || value.format !== 'rove-source-history-location' || value.schemaVersion !== 1 || value.key !== key || !validPath(value.path)
      || typeof value.capturedAt !== 'string' || !Number.isFinite(Date.parse(value.capturedAt)) || value.checksum !== contextChecksum(value)) throw new Error('The file history snapshot is damaged or changed.')
    if (value.text !== undefined) textLimit(value.text)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
    return { value, version: before.version }
  }
  private async keepContext(snapshot: string, key: string, value: LocationContext | undefined) {
    const previous = await this.context(snapshot, key)
    if (!value || previous && JSON.stringify(previous.value) === JSON.stringify(value)) return
    await this.fs.writeText(await this.location(this.contextPath(snapshot), true), JSON.stringify(value) + '\n',
      previous ? { kind: 'replaceIfVersion', version: previous.version } : { kind: 'createIfAbsent' })
  }
  private locationContext(key: string, path: string, text: string, record: Snapshot, capturedAt: string): LocationContext {
    const value = { format: 'rove-source-history-location' as const, schemaVersion: 1 as const, key, path, ...(text !== record.text ? { text } : {}), capturedAt }
    return { ...value, checksum: contextChecksum(value) }
  }
  private async current(path: string) {
    const source = await this.source(path), before = await this.fs.stat(source.target)
    if (!before || before.type !== 'file') throw new Error('The file is missing. Your editor content is retained.')
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await this.fs.readBytes(source.target, undefined, MARKDOWN_LIBRARY_BYTES))
    textLimit(text)
    if ((await this.fs.stat(source.target))?.version !== before.version) throw new Error(stale)
    return { ...source, text, version: before.version }
  }
  private async read(path: string, key: string): Promise<{ record: Snapshot; entry: SourceHistoryEntry; context?: LocationContext; files: HistoryRetentionRecord['files'] }> {
    const target = await this.location(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The file history snapshot is unavailable.')
    const bytes = await this.fs.readBytes(target, undefined, 8 * 1024 * 1024), record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Snapshot
    textLimit(record.text)
    if (record.format !== 'rove-source-history' || record.schemaVersion !== 1 || !validPath(record.path)
      || typeof record.sourceVersion !== 'string' || !record.sourceVersion || record.sourceVersion.length > 8192
      || !['save', 'before-save', 'draft', 'move'].includes(record.reason) || typeof record.capturedAt !== 'string' || !Number.isFinite(Date.parse(record.capturedAt))
      || keyOf(record) !== key || (await this.fs.stat(target))?.version !== before.version) throw new Error('The file history snapshot is damaged or changed.')
    const context = await this.context(path, key)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
    const version = context ? 'history-location-v1:' + hash(before.version + '\0' + context.version) : before.version
    const files = [{ path, version: before.version }, ...(context ? [{ path: this.contextPath(path), version: context.version }] : [])]
    return { record, ...(context ? { context: context.value } : {}), files, entry: { key, version, path: record.path, capturedAt: record.capturedAt, reason: record.reason, bytes: Buffer.byteLength(record.text), excerpt: record.text.replace(/^\ufeff/, '').slice(0, 180) } }
  }
  private async remember(path: string, text: string, version: string, reason: SourceHistoryReason) {
    textLimit(text)
    const record: Snapshot = { format: 'rove-source-history', schemaVersion: 1, path, text, sourceVersion: version, capturedAt: new Date().toISOString(), reason }, key = keyOf(record), location = this.snapshotPath(path, key)
    const reuse = async () => {
      const previous = await this.read(location, key)
      // A file can return to an earlier path and save the same original bytes.
      // Content deduplication must not keep an earlier translated interpretation
      // in place of those newly authored bytes. The original snapshot stays intact.
      if (previous.context && (previous.context.path !== path || (previous.context.text ?? previous.record.text) !== text)) {
        await this.keepContext(location, key, this.locationContext(key, path, text, previous.record, record.capturedAt))
      }
    }
    if (await this.fs.stat(await this.location(location))) { await reuse(); return }
    try { await this.fs.writeText(await this.location(location, true), JSON.stringify(record) + '\n', { kind: 'createIfAbsent' }) }
    catch (error) { if (await this.fs.stat(await this.location(location))) { await reuse(); return }; throw error }
  }
  async save(path: string, text: string, version: string | null) {
    textLimit(text)
    if (version !== null && (typeof version !== 'string' || !version)) throw new Error('Open the file before saving.')
    const source = await this.source(path), tracked = markdownFile(source.path) && !source.path.startsWith('.rove/')
    if (tracked && version !== null) {
      const before = await this.current(path)
      if (before.version !== version) throw new Error('The file changed. Reload or compare its current version before saving.')
      await this.remember(before.path, before.text, before.version, 'before-save')
    }
    const result = await this.fs.writeText(source.target, text, version === null ? { kind: 'createIfAbsent' } : { kind: 'replaceIfVersion', version: version as FsVersion })
    if (tracked) {
      try { await this.remember(source.path, text, result.version, 'save') }
      catch { return { version: result.version, historyWarning: 'File saved, but its latest history snapshot could not be kept. Open version history to keep it again.' } }
    }
    return { version: result.version }
  }
  async checkpoint(path: string, text?: string, version?: string) {
    const current = await this.current(path)
    if (!markdownFile(current.path)) throw new Error('Choose a Markdown file to view its history.')
    if (version !== undefined && version !== current.version) throw new Error(stale)
    await this.remember(current.path, text ?? current.text, current.version, text !== undefined && text !== current.text ? 'draft' : 'save')
    if ((await this.fs.stat(current.target))?.version !== current.version) throw new Error(stale)
    return null
  }
  async list(path: string, offset = 0): Promise<SourceHistoryList> {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid document search page.')
    const source = await this.source(path)
    if (!markdownFile(source.path)) throw new Error('Choose a Markdown file to view its history.')
    const location = await this.location(this.base(source.path)), entries: SourceHistoryEntry[] = [], errors: string[] = []
    if (await this.fs.stat(location)) for (const item of await this.fs.listDir(location)) {
      if (!/^[a-f\d]{64}\.json$/.test(item.name)) continue
      if (entries.length + errors.length >= 10000) { errors.push('File history exceeds 10000 snapshots. Earlier snapshots remain on disk.'); break }
      try { entries.push((await this.read(this.base(source.path) + '/' + item.name, item.name.slice(0, -5))).entry) }
      catch (error) { errors.push(detail(error)) }
    }
    entries.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || a.key.localeCompare(b.key))
    return { entries: entries.slice(offset, offset + 50), errors, total: entries.length }
  }
  async retentionNamespace(namespace: string): Promise<HistoryRetentionRecord[]> {
    if (!/^\.rove\/documents\/file-history\/[a-f\d]{64}$/.test(namespace)) throw new Error('Invalid history revision.')
    const target = await this.location(namespace), records: HistoryRetentionRecord[] = []
    if (!await this.fs.stat(target)) return records
    for (const item of await this.fs.listDir(target)) {
      if (!/^[a-f\d]{64}\.json$/.test(item.name)) continue
      if (records.length >= 10000) throw new Error('File history exceeds 10000 snapshots. Earlier snapshots remain on disk.')
      const key = item.name.slice(0, -5), { record, entry, files, context } = await this.read(namespace + '/' + item.name, key)
      records.push({ key, title: markdownSummary(record.path, record.text).title, capturedAt: entry.capturedAt, files,
        sourcePaths: [...new Set([record.path, ...(context ? [context.path] : [])])] })
    }
    return records
  }
  async retention(path: string) {
    const source = await this.source(path), namespace = this.base(source.path)
    if (!markdownFile(source.path)) throw new Error('Choose a Markdown file to view its history.')
    return { path: source.path, namespace, records: await this.retentionNamespace(namespace) }
  }
  async revision(path: string, key: string): Promise<SourceHistoryRevision> {
    const source = await this.source(path)
    return this.retainedRevision(this.base(source.path), key, source.path)
  }
  async retainedRevision(namespace: string, key: string, destination: string): Promise<SourceHistoryRevision> {
    if (!/^\.rove\/documents\/file-history\/[a-f\d]{64}$/.test(namespace) || !keyPattern.test(key)) throw new Error('Invalid history revision.')
    const source = await this.source(destination), { record, entry, context } = await this.read(namespace + '/' + key + '.json', key)
    const origin = context?.path ?? record.path, text = context?.text ?? record.text
    const moves = new Map(await this.movedLocations?.(context?.capturedAt ?? record.capturedAt))
    const summaries = origin === source.path && !moves.size ? [] : await this.catalog()
    for (const [before, after] of moves) {
      const summary = summaries.find(note => note.path === after)
      if (summary && !summaries.some(note => note.path === before)) summaries.push({ ...summary, path: before, id: markdownFile(before) ? libraryFileId(before) : summary.id })
    }
    // A moved source no longer appears in discovery; its saved identity still
    // determines self-links when an old version is restored at the new path.
    if (origin !== source.path && !summaries.some(note => note.path === origin)) summaries.push(markdownSummary(origin, text))
    const relocated = moves.size > 0
    moves.set(origin, source.path)
    const rewritten = relocated ? rewriteLibraryMarkdown(origin, text, moves, summaries)
      : origin === source.path ? { text, unresolved: [] } : rewriteMarkdownLinks(origin, text, origin, source.path, summaries)
    return { ...entry, text: rewritten.text, originalText: record.text, unresolved: rewritten.unresolved }
  }
  async prepareRestore(input: { path: string; key: string; historyVersion: string; version: string; text: string; expectedText: string }) {
    textLimit(input.text); textLimit(input.expectedText)
    const current = await this.current(input.path), revision = await this.revision(input.path, input.key)
    if (current.version !== input.version || revision.version !== input.historyVersion || revision.text !== input.expectedText) throw new Error(stale)
    await this.remember(current.path, current.text, current.version, 'before-save')
    if (input.text !== current.text) await this.remember(current.path, input.text, current.version, 'draft')
    const latest = await this.revision(input.path, input.key)
    if ((await this.fs.stat(current.target))?.version !== current.version || latest.version !== revision.version || latest.text !== revision.text) throw new Error(stale)
    return { text: revision.text }
  }
  async moved(from: string, to: string, original: string, version: string) {
    await this.remember(from, original, version, 'move')
    await this.copyHistory(from, to)
    await this.checkpoint(to)
  }
  /** An observed outside move retains authored relative URLs, just like the live
   * file. Keep its interpretation separately from immutable originals. Reviewed
   * moves still translate URLs through their existing resource journal. */
  follow(from: string, to: string) { return this.copyHistory(from, to, true) }
  async copyHistory(from: string, to: string, external = false) {
    if (from === to) return
    const base = this.base(from)
    if (!await this.fs.stat(await this.location(base))) return
    for (const item of await this.fs.listDir(await this.location(base))) {
      if (!/^[a-f\d]{64}\.json$/.test(item.name)) continue
      const key = item.name.slice(0, -5), { record, context } = await this.read(base + '/' + item.name, key), destination = this.snapshotPath(to, key)
      const interpreted = external ? await this.revision(from, key) : undefined
      const next = interpreted ? this.locationContext(key, to, interpreted.text, record, new Date().toISOString()) : context
      // Publish interpretation first. An interrupted copy keeps its original;
      // attachment discovery reports orphan contexts and refuses unsafe cleanup.
      await this.keepContext(destination, key, next ?? ((await this.context(destination, key)) ? this.locationContext(key, record.path, record.text, record, record.capturedAt) : undefined))
      if (await this.fs.stat(await this.location(destination))) { await this.read(destination, key); continue }
      await this.fs.writeText(await this.location(destination, true), JSON.stringify(record) + '\n', { kind: 'createIfAbsent' })
    }
  }
  async attachments() {
    const references: { reference: AttachmentReference; use: AttachmentUse }[] = [], errors: { path: string; message: string }[] = [], target = await this.location(directory)
    if (!await this.fs.stat(target)) return { references, errors }
    let count = 0
    for (const folder of await this.fs.listDir(target)) {
      if (!keyPattern.test(folder.name)) continue
      const path = directory + '/' + folder.name
      try {
        for (const file of await this.fs.listDir(await this.location(path))) {
          if (/^[a-f\d]{64}\.location\.json$/.test(file.name)) {
            const snapshot = path + '/' + file.name.replace('.location.json', '.json')
            if (!await this.fs.stat(await this.location(snapshot))) errors.push({ path: snapshot, message: 'The file history snapshot is unavailable.' })
            continue
          }
          if (!/^[a-f\d]{64}\.json$/.test(file.name)) continue
          if (++count > 25000) { errors.push({ path, message: 'File history attachment discovery exceeds 25000 snapshots.' }); return { references, errors } }
          const location = path + '/' + file.name
          try {
            const { record, context } = await this.read(location, file.name.slice(0, -5))
            for (const reference of markdownAttachmentReferences(record.path, record.text)) references.push({ reference, use: { documentId: libraryFileId(record.path), title: record.path, path: location, source: 'history', blockIds: reference.blockIds } })
            if (context) for (const reference of markdownAttachmentReferences(context.path, context.text ?? record.text)) references.push({ reference, use: { documentId: libraryFileId(context.path), title: context.path, path: location, source: 'history', blockIds: reference.blockIds } })
          } catch (error) { errors.push({ path: location, message: detail(error) }) }
        }
      } catch (error) { errors.push({ path, message: detail(error) }) }
    }
    return { references, errors }
  }
}
