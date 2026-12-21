import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, rename, stat } from 'node:fs/promises'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { libraryFolders, type DocumentTrash, type DocumentTrashEntry } from '../shared/files.js'
import { libraryFileId, markdownSummary, MARKDOWN_LIBRARY_BYTES } from '../shared/markdown-library.js'
import { markdownLocation, rewriteMarkdownLinks } from '../shared/markdown-relocation.js'
import type { NoteSummary } from '../shared/document.js'
import type { AttachmentReferences } from '../shared/attachment-library.js'
import { attachmentSnapshot } from './attachment-snapshots.js'
import type { RetainedTrashVariant, TrashRetentionScope } from '../shared/trash-retention.js'

interface Manifest {
  format: 'rove-markdown-trash'; schemaVersion: 1; key: string; path: string; title: string; deletedAt: string;
  libraryFolders: string[]; digest: string; sourceVersion: string; state: 'capturing' | 'trashed' | 'restoring' | 'restored';
  restore?: { destination: string; digest: string; completedAt?: string };
}
const directory = '.rove/documents/markdown-trash', keyPattern = /^[a-f\d-]{36}$/
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
export interface MarkdownTrashFile { path: string; text: string; version: string }

/** Markdown custody over the existing guarded filesystem and native policy owner.
 * Original bytes and restoration receipts survive interruption; publication never
 * replaces another file. This is document storage, not a second filesystem. */
export class MarkdownTrash {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly folders: () => readonly string[], private readonly catalog: () => Promise<NoteSummary[]>,
    private readonly historyCaptured: (from: string, archive: string) => Promise<void>,
    private readonly historyRestored: (archive: string, to: string) => Promise<void>) {}
  private base(key: string) { if (!keyPattern.test(key)) throw new Error('Choose a valid trash entry.'); return directory + '/' + key }
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private async read(path: string, limit = MARKDOWN_LIBRARY_BYTES): Promise<MarkdownTrashFile> {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The file is missing. Your editor content is retained.')
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await this.fs.readBytes(target, undefined, limit))
    if (text.includes('\0')) throw new Error('Binary files cannot be edited.')
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error('The file changed while reading. Open it again.')
    return { path, text, version: before.version }
  }
  private write(path: string, text: string, version?: string) {
    return this.target(path, true).then(target => this.fs.writeText(target, text, version ? { kind: 'replaceIfVersion', version: version as FsVersion } : { kind: 'createIfAbsent' }))
  }
  private async manifest(key: string) {
    const record = await this.read(this.base(key) + '/entry.json', 65536), value = JSON.parse(record.text) as Manifest
    if (value.format !== 'rove-markdown-trash' || value.schemaVersion !== 1 || value.key !== key || typeof value.title !== 'string' || value.title.length > 500
      || !Number.isFinite(Date.parse(value.deletedAt)) || !/^[a-f\d]{64}$/.test(value.digest) || typeof value.sourceVersion !== 'string' || !value.sourceVersion
      || !['capturing', 'trashed', 'restoring', 'restored'].includes(value.state)) throw new Error('The trash entry is damaged.')
    const roots = libraryFolders(value.libraryFolders)
    markdownLocation(value.path, roots)
    if (value.restore) {
      markdownLocation(value.restore.destination, roots)
      if (!/^[a-f\d]{64}$/.test(value.restore.digest)) throw new Error('The trash entry is damaged.')
      if (value.restore.completedAt !== undefined && (typeof value.restore.completedAt !== 'string' || !Number.isFinite(Date.parse(value.restore.completedAt)))) throw new Error('The trash entry is damaged.')
    } else if (value.state === 'restoring' || value.state === 'restored') throw new Error('The trash entry is damaged.')
    return { value, version: record.version }
  }
  private entry(value: Manifest, original: MarkdownTrashFile): DocumentTrashEntry {
    return { kind: 'markdown', key: value.key, title: value.title, originalPath: value.path, deletedAt: value.deletedAt,
      documentId: libraryFileId(value.path), version: original.version, interrupted: value.state !== 'trashed' && value.state !== 'restored', ...(value.restore ? { completedPath: value.restore.destination } : {}),
      ...(value.state === 'restored' ? { restoredPath: value.restore!.destination, ...(value.restore!.completedAt ? { restoredAt: value.restore!.completedAt } : {}) } : {}) }
  }
  async source(path: string) { markdownLocation(path, this.folders()); return this.read(path) }
  async capture(path: string, version: string): Promise<DocumentTrashEntry> {
    const previous = await this.source(path)
    if (previous.version !== version) throw new Error('The file changed. Refresh the document selection.')
    const source = await this.files.local(path, true), key = randomUUID(), base = this.base(key)
    const value: Manifest = { format: 'rove-markdown-trash', schemaVersion: 1, key, path, title: markdownSummary(path, previous.text).title,
      deletedAt: new Date().toISOString(), libraryFolders: libraryFolders(this.folders()), digest: digest(previous.text), sourceVersion: version, state: 'capturing' }
    await this.write(base + '/entry.json', JSON.stringify(value) + '\n')
    await this.write(base + '/original.md', previous.text)
    await this.historyCaptured(path, base + '/original.md')
    const before = await stat(source, { bigint: true }), captured = await this.files.local(base + '/captured.md', true)
    if ((await this.fs.stat(await this.target(path)))?.version !== version) throw new Error('The file changed. Refresh the document selection.')
    await rename(source, captured)
    const after = await stat(captured, { bigint: true }), original = await this.read(base + '/original.md'), observed = await this.read(base + '/captured.md')
    if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeNs !== after.mtimeNs || digest(observed.text) !== value.digest)
      throw new Error('The file changed during removal. Its captured original is retained in Trash.')
    const stored = await this.manifest(key)
    value.state = 'trashed'; await this.write(base + '/entry.json', JSON.stringify(value) + '\n', stored.version)
    return this.entry(value, original)
  }
  async list(scope: TrashRetentionScope = 'trash'): Promise<DocumentTrash> {
    const entries: DocumentTrashEntry[] = [], errors: string[] = [], root = await this.target(directory)
    if (!await this.fs.stat(root)) return { entries, errors }
    for (const item of await this.fs.listDir(root)) {
      if (item.type !== 'directory' || !keyPattern.test(item.name)) continue
      try {
        const { value } = await this.manifest(item.name)
        if ((value.state === 'restored') !== (scope === 'restored')) continue
        if (scope !== 'restored' && !await this.fs.stat(await this.target(this.base(item.name) + '/captured.md'))) continue
        const original = await this.read(this.base(item.name) + '/original.md'), entry = this.entry(value, original)
        entry.capturedChanged = await this.read(this.base(item.name) + '/captured.md').then(record => digest(record.text) !== value.digest).catch(() => true)
        if (value.state === 'restored') entry.restoredChanged = digest(original.text) !== value.digest || await this.read(this.base(item.name) + '/restored.md').then(record => digest(record.text) !== value.restore!.digest).catch(() => true)
        entries.push(entry)
      } catch (error) { errors.push(item.name + ': ' + detail(error)) }
    }
    return { entries: entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)), errors }
  }
  async restore(key: string, version: string, destination?: string): Promise<MarkdownTrashFile> {
    const stored = await this.manifest(key), value = stored.value, base = this.base(key), original = await this.read(base + '/original.md')
    if (original.version !== version) throw new Error('The trash entry changed. Refresh Trash before restoring.')
    if (digest(original.text) !== value.digest) throw new Error('The trash entry is damaged.')
    const selected = destination || value.restore?.destination || value.path
    const roots = [...new Set([...value.libraryFolders, ...this.folders()])]
    markdownLocation(selected, roots)
    if (value.restore && value.restore.destination !== selected) throw new Error('Continue restoring to the recorded destination before choosing another location.')
    const target = await this.files.local(selected, true), staged = await this.files.local(base + '/restored.md', true)
    if (!value.restore) {
      if (await this.fs.lstat(selected, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
      const summaries = (await this.catalog()).filter(note => note.path !== value.path)
      summaries.push(markdownSummary(value.path, original.text))
      const rewritten = selected === value.path ? { text: original.text, unresolved: [] } : rewriteMarkdownLinks(value.path, original.text, value.path, selected, summaries)
      if (rewritten.unresolved.length) throw new Error('Some references are ambiguous. Restore to the original location first.')
      if (Buffer.byteLength(rewritten.text) > MARKDOWN_LIBRARY_BYTES) throw new Error('The restored document would exceed its file size limit.')
      // Stage before recording the destination; no user file changes yet. An
      // orphan stage from a pre-receipt interruption can be replaced guardedly.
      const stageInfo = await this.fs.stat(await this.target(base + '/restored.md'))
      await this.write(base + '/restored.md', rewritten.text, stageInfo?.version)
      value.restore = { destination: selected, digest: digest(rewritten.text) }; value.state = 'restoring'
      value.libraryFolders = [...new Set([value.path, selected].map(path => roots.filter(folder => path.startsWith(folder + '/')).sort((a, b) => b.length - a.length)[0]).filter((folder): folder is string => !!folder))]
      if (!value.libraryFolders.length) value.libraryFolders = ['Notes']
      await this.write(base + '/entry.json', JSON.stringify(value) + '\n', stored.version)
    }
    const content = await this.read(base + '/restored.md')
    if (digest(content.text) !== value.restore.digest) throw new Error('The restored file changed. Its original is retained in Trash.')
    const parent = selected.split('/').slice(0, -1).join('/')
    if (parent) await mkdir(await this.files.local(parent, true), { recursive: true })
    if (await this.files.local(selected, true) !== target) throw new Error('The document location changed. Try again.')
    try { await link(staged, target) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const [a, b] = await Promise.all([stat(staged, { bigint: true }), stat(target, { bigint: true })])
      if (a.dev !== b.dev || a.ino !== b.ino) throw new Error('A file or folder already exists at that location.')
    }
    const result = await this.read(selected)
    if (digest(result.text) !== value.restore.digest) throw new Error('The restored file changed. Its original is retained in Trash.')
    await this.historyRestored(base + '/original.md', selected)
    const latest = await this.manifest(key)
    value.state = 'restored'; value.restore.completedAt ??= new Date().toISOString()
    await this.write(base + '/entry.json', JSON.stringify(value) + '\n', latest.version)
    return this.read(selected)
  }
  async attachments() {
    const result: AttachmentReferences = { references: [], errors: [] }, root = await this.target(directory)
    if (!await this.fs.stat(root)) return result
    let count = 0
    for (const item of await this.fs.listDir(root)) {
      const base = directory + '/' + item.name
      try {
        if (++count > 5000) throw new Error('Attachment recovery discovery exceeds its operation limit.')
        const { value } = await this.manifest(item.name)
        for (const leaf of ['original.md', 'captured.md', 'restored.md']) {
          const path = base + '/' + leaf
          if (leaf !== 'original.md' && !await this.fs.lstat(path, { cwd: this.root })) continue
          await attachmentSnapshot(result, { path, authoredPath: leaf === 'restored.md' ? value.restore?.destination ?? value.path : value.path,
            kind: 'markdown', source: value.state === 'restored' ? 'history' : 'trash', title: value.title, read: async () => (await this.read(path)).text })
        }
      } catch (error) { result.errors.push({ path: base, message: detail(error) }) }
      if (count > 5000) break
    }
    return result
  }
  async captured(key: string, offset: number, length: number) {
    return this.retained(key, 'captured', offset, length)
  }
  async retained(key: string, variant: RetainedTrashVariant, offset: number, length: number, version?: string) {
    await this.manifest(key)
    if (!['original', 'captured', 'restored'].includes(variant)) throw new Error('Choose a retained document copy.')
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid attachment read.')
    const target = await this.target(this.base(key) + '/' + variant + '.md'), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The captured original is unavailable.')
    if (version !== undefined && before.version !== version) throw new Error('The retained document copy changed. Review it again before downloading.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    if (before.version !== (await this.fs.stat(target))?.version) throw new Error('The captured original changed while reading. Try again.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: before.size ?? bytes.byteLength, version: before.version }
  }
}
