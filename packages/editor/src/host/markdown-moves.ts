import { createHash, randomUUID } from 'node:crypto'
import { link, rename, stat } from 'node:fs/promises'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import { DocumentFiles } from './document-files.js'
import { applyLinkEdits, markdownLocation, rewriteMarkdownLinks, rewriteNativeFileLinks, type MarkdownMovePreview, type MarkdownMoveRecovery, type MarkdownMoveResult, type MoveFilePreview } from '../shared/markdown-relocation.js'
import { libraryFileId, MARKDOWN_LIBRARY_BYTES } from '../shared/markdown-library.js'
import { MAX_DOCUMENT_BYTES, validateDocument, type NoteSummary } from '../shared/document.js'
import type { DocumentReference } from '../shared/document-links.js'
import { libraryFolders, notePath } from '../shared/files.js'
import type { AttachmentReferences } from '../shared/attachment-library.js'
import { attachmentSnapshot } from './attachment-snapshots.js'

interface Catalog {
  markdown: { summary: NoteSummary; text: string; version: string }[];
  native: { summary: NoteSummary; version: string; references: DocumentReference[] }[];
  errors: { path: string; message: string }[];
}
interface PreparedFile extends MoveFilePreview { version: string; before: string; after: string }
interface PreparedMove extends MarkdownMovePreview { content: PreparedFile[]; createdAt: string; libraryFolders: string[] }
interface JournalFile extends MoveFilePreview { version: string; before: string; after: string }
interface Journal extends MarkdownMoveRecovery {
  format: 'rove-markdown-move'; schemaVersion: 1; content: JournalFile[];
  libraryFolders?: string[];
  sourceIdentity: { dev: string; ino: string; size: string; mtime: string };
}
const directory = '.rove/documents/file-moves', keyPattern = /^[a-f\d-]{36}$/
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const identity = (info: Awaited<ReturnType<typeof diskStat>>) => ({ dev: String(info.dev), ino: String(info.ino), size: String(info.size), mtime: String(info.mtimeNs) })
const diskStat = (path: string) => stat(path, { bigint: true })
const sameIdentity = (a: Journal['sourceIdentity'], b: Journal['sourceIdentity']) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtime === b.mtime

/** Domain recovery for a reviewed multi-file move. Original filesystem guarded
 * writes own every text replacement; the existing native path/policy checks own
 * no-replace publication and capture. No filesystem or runtime is substituted. */
export class MarkdownMoves {
  private prepared?: PreparedMove
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly catalog: () => Promise<Catalog>, private readonly remember: (path: string, version: string) => Promise<void>,
    private readonly historyMoved?: (from: string, to: string, original: string, version: string) => Promise<void>,
    private readonly libraries: () => readonly string[] = () => ['Notes']) {}
  private base(key: string) { if (!keyPattern.test(key)) throw new Error('Choose a valid file move.'); return directory + '/' + key }
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private async read(path: string, limit = MAX_DOCUMENT_BYTES) {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The file is missing. Your editor content is retained.')
    const data = await this.fs.readBytes(target, undefined, limit), text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
    if (text.includes('\0')) throw new Error('Binary files cannot be edited.')
    const after = await this.fs.stat(target)
    if (before.version !== after?.version) throw new Error('The file changed while reading. Open it again.')
    return { text, version: after.version }
  }
  private async write(path: string, text: string, version?: string) {
    return this.fs.writeText(await this.target(path, true), text, version ? { kind: 'replaceIfVersion', version: version as FsVersion } : { kind: 'createIfAbsent' })
  }
  async preview(from: string, version: string, to: string): Promise<MarkdownMovePreview> {
    const folders = libraryFolders(this.libraries())
    markdownLocation(from, folders); markdownLocation(to, folders)
    if (from === to) throw new Error('Choose a different file location.')
    const source = await this.read(from, MARKDOWN_LIBRARY_BYTES)
    if (!version || source.version !== version) throw new Error('The file changed. Refresh the move preview.')
    if (await this.fs.lstat(to, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
    await this.target(from, true); await this.target(to, true)
    const catalog = await this.catalog(), summaries = [...catalog.markdown, ...catalog.native].map(note => note.summary)
    if (!catalog.markdown.some(note => note.summary.path === from)) throw new Error('Choose a Markdown file location in the document library.')
    // Parsed metadata warnings do not exclude a document's body. Missing or
    // unreadable entries and discovery limits cannot silently omit backlinks.
    if (catalog.errors.some(error => !catalog.markdown.some(note => note.summary.path === error.path))) throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    const content: PreparedFile[] = [], unresolved: string[] = []
    for (const note of catalog.markdown) {
      const path = note.summary.path, before = path === from ? source.text : note.text
      const result = rewriteMarkdownLinks(path, before, from, to, summaries)
      if (path === from || result.edits.length) content.push({ path, kind: 'markdown', version: path === from ? version : note.version, before, after: result.text, links: result.edits.length, edits: result.edits })
      unresolved.push(...result.unresolved.map(href => path + ': ' + href))
    }
    for (const note of catalog.native) {
      if (!note.references.some(reference => reference.documentId === libraryFileId(from))) continue
      const record = await this.read(note.summary.path)
      if (record.version !== note.version) throw new Error('The file changed. Refresh the move preview.')
      const result = rewriteNativeFileLinks(validateDocument(JSON.parse(record.text)), from, to)
      if (result.changes.length) {
        result.document.updatedAt = new Date().toISOString()
        content.push({ path: note.summary.path, kind: 'document', version: record.version, before: record.text, after: JSON.stringify(result.document, null, 2) + '\n', links: result.changes.length })
      }
    }
    content.sort((a, b) => Number(b.path === from) - Number(a.path === from) || a.path.localeCompare(b.path))
    if (content.length > 10000 || content.reduce((bytes, row) => bytes + Buffer.byteLength(row.before) + Buffer.byteLength(row.after), 0) > 128 * 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
    for (const row of content) {
      if (row.kind === 'markdown') markdownLocation(row.path, folders)
      if (Buffer.byteLength(row.after) > (row.kind === 'markdown' ? MARKDOWN_LIBRARY_BYTES : MAX_DOCUMENT_BYTES)) throw new Error('The updated document would exceed its file size limit.')
      await this.target(row.path, true)
    }
    const result: MarkdownMovePreview = { key: randomUUID(), from, to, files: content.map(({ path, kind, links, edits }) => ({ path, kind, links, ...(edits ? { edits } : {}) })), unresolved: [...new Set(unresolved)] }
    if (Buffer.byteLength(JSON.stringify(result)) > 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
    if (JSON.stringify(folders) !== JSON.stringify(this.libraries())) throw new Error('The file changed. Refresh the move preview.')
    this.prepared = { ...result, content, createdAt: new Date().toISOString(), libraryFolders: folders }
    return result
  }
  private async journal(key: string) {
    const record = await this.read(this.base(key) + '/operation.json', 4 * 1024 * 1024), value = JSON.parse(record.text) as Journal
    if (value.format !== 'rove-markdown-move' || value.schemaVersion !== 1 || value.key !== key || !['pending', 'complete'].includes(value.state) || !Number.isFinite(Date.parse(value.createdAt))
      || !Array.isArray(value.content) || !value.content.length || value.content.length > 10000 || !Array.isArray(value.unresolved) || value.unresolved.some(part => typeof part !== 'string')
      || !value.sourceIdentity || ['dev', 'ino', 'size', 'mtime'].some(key => typeof value.sourceIdentity[key as keyof Journal['sourceIdentity']] !== 'string' || !/^\d+$/.test(value.sourceIdentity[key as keyof Journal['sourceIdentity']]))) throw new Error('The file move recovery record is damaged.')
    // A reviewed operation keeps its original discovery scope after settings
    // changes or restart. Containment and current write policy still apply.
    const folders = libraryFolders(value.libraryFolders)
    markdownLocation(value.from, folders); markdownLocation(value.to, folders)
    if (value.from === value.to || value.content[0]!.path !== value.from || value.content[0]!.kind !== 'markdown') throw new Error('The file move recovery record is damaged.')
    const paths = new Set<string>()
    for (const row of value.content) {
      if (!row || !['markdown', 'document'].includes(row.kind) || typeof row.path !== 'string' || typeof row.version !== 'string' || !row.version || row.path === value.to || !/^[a-f\d]{64}$/.test(row.before) || !/^[a-f\d]{64}$/.test(row.after)
        || !Number.isSafeInteger(row.links) || row.links < 0 || paths.has(row.path) || row.edits !== undefined && (!Array.isArray(row.edits) || row.edits.length !== row.links)) throw new Error('The file move recovery record is damaged.')
      if (row.kind === 'markdown') markdownLocation(row.path, folders)
      else notePath(row.path)
      await this.target(row.path); paths.add(row.path)
    }
    value.files = value.content.map(({ path, kind, links, edits }) => ({ path, kind, links, ...(edits ? { edits } : {}) }))
    return { value, version: record.version }
  }
  private async snapshot(key: string, index: number, which: 'before' | 'after', hash: string) {
    const result = await this.read(this.base(key) + '/' + index + '-' + which + '.txt')
    if (digest(result.text) !== hash) throw new Error('The file move recovery record is damaged.')
    return result.text
  }
  async apply(key: string): Promise<MarkdownMoveResult> {
    if (this.prepared?.key !== key) return this.resume(key)
    const plan = this.prepared, base = this.base(key)
    if (Date.now() - Date.parse(plan.createdAt) > 10 * 60 * 1000) throw new Error('The move preview expired. Preview the move again.')
    // Fence every reviewed file before making any user-document change.
    for (const row of plan.content) {
      const current = await this.read(row.path)
      if (current.version !== row.version || current.text !== row.before) throw new Error('The file changed. Refresh the move preview.')
      await this.target(row.path, true)
    }
    if (await this.fs.lstat(plan.to, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
    const sourceIdentity = identity(await diskStat(await this.files.local(plan.from, true)))
    const value: Journal = { ...plan, format: 'rove-markdown-move', schemaVersion: 1, state: 'pending', sourceIdentity,
      content: plan.content.map(row => ({ path: row.path, kind: row.kind, version: row.version, links: row.links, edits: row.edits, before: digest(row.before), after: digest(row.after) })) }
    const manifest = JSON.stringify(value) + '\n'
    if (Buffer.byteLength(manifest) > 4 * 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
    for (let index = 0; index < plan.content.length; index++) {
      const row = plan.content[index]!
      await this.write(base + '/' + index + '-before.txt', row.before)
      await this.write(base + '/' + index + '-after.txt', row.after)
    }
    await this.write(base + '/destination.md', plan.content[0]!.after)
    await this.write(base + '/operation.json', manifest)
    this.prepared = undefined
    return this.resume(key)
  }
  private result(value: Journal): MarkdownMoveResult { return { key: value.key, from: value.from, to: value.to, files: value.files.map(row => row.path), complete: value.state === 'complete', ...(value.error ? { error: value.error } : {}) } }
  async resume(key: string): Promise<MarkdownMoveResult> {
    const record = await this.journal(key), value = record.value, base = this.base(key)
    let version = record.version
    if (value.state === 'complete') return this.result(value)
    try {
      const source = value.content[0]!, originals: string[] = [], replacements: string[] = []
      let total = 0
      for (let index = 0; index < value.content.length; index++) {
        const row = value.content[index]!, before = await this.snapshot(key, index, 'before', row.before), after = await this.snapshot(key, index, 'after', row.after)
        if (row.edits && applyLinkEdits(before, row.edits) !== after) throw new Error('The file move recovery record is damaged.')
        total += Buffer.byteLength(before) + Buffer.byteLength(after)
        if (total > 128 * 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
        originals.push(before); replacements.push(after)
      }
      // Verify every remaining replacement before publishing or continuing. A
      // resumed write may already have committed its exact reviewed output.
      for (let index = 1; index < value.content.length; index++) {
        const row = value.content[index]!, current = await this.read(row.path)
        if (current.text !== replacements[index] && current.text !== originals[index]) throw new Error('A linked file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
        await this.target(row.path, true)
      }
      const capturedPath = base + '/original.md', captured = await this.fs.lstat(capturedPath, { cwd: this.root })
      if (!captured) {
        const current = await this.read(value.from, MARKDOWN_LIBRARY_BYTES)
        if (current.text !== originals[0]) throw new Error('The source file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
        if (current.version !== source.version) {
          source.version = current.version; value.sourceIdentity = identity(await diskStat(await this.files.local(value.from, true)))
          if ((await this.fs.stat(await this.target(value.from)))?.version !== source.version) throw new Error('The file changed. Refresh the move preview.')
          version = (await this.write(base + '/operation.json', JSON.stringify(value) + '\n', version)).version
        }
      } else if ((await this.read(capturedPath, MARKDOWN_LIBRARY_BYTES)).text !== originals[0] || !sameIdentity(identity(await diskStat(await this.files.local(capturedPath))), value.sourceIdentity)) {
        throw new Error('The original changed during capture. Both files are retained in file move recovery.')
      }
      const staged = await this.files.local(base + '/destination.md', true), destination = await this.files.local(value.to, true)
      if ((await this.read(base + '/destination.md', MARKDOWN_LIBRARY_BYTES)).text !== replacements[0]) throw new Error('The file move recovery record is damaged.')
      // Reuse native organization policy checks for destination folders. Text
      // has already been staged through the original guarded provider.
      const parent = value.to.split('/').slice(0, -1).join('/')
      if (parent && !await this.fs.lstat(parent, { cwd: this.root })) {
        const { mkdir } = await import('node:fs/promises')
        await mkdir(await this.files.local(parent, true), { recursive: true })
      }
      if (await this.files.local(value.to, true) !== destination) throw new Error('The file location changed. Preview the move again.')
      try { await link(staged, destination) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        const [left, right] = await Promise.all([diskStat(staged), diskStat(destination)])
        if (left.dev !== right.dev || left.ino !== right.ino) throw new Error('A file or folder already exists at that location.')
      }
      for (let index = 1; index < value.content.length; index++) {
        const row = value.content[index]!, current = await this.read(row.path)
        if (current.text === replacements[index]) continue
        if (current.text !== originals[index]) throw new Error('A linked file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
        await this.remember(row.path, current.version)
        await this.write(row.path, replacements[index]!, current.version)
      }
      const [published, stagedInfo] = await Promise.all([diskStat(destination), diskStat(staged)])
      if (published.dev !== stagedInfo.dev || published.ino !== stagedInfo.ino || (await this.read(value.to, MARKDOWN_LIBRARY_BYTES)).text !== replacements[0]) throw new Error('The moved file changed before the operation finished. Both files are retained.')
      for (let index = 1; index < value.content.length; index++) {
        if ((await this.read(value.content[index]!.path)).text !== replacements[index]) throw new Error('A linked file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
      }
      // Retire the original only after destination and all backlinks exist.
      // Capture rather than unlink: even a writer racing the last check cannot
      // lose bytes. The durable original remains available after completion.
      if (!captured) {
        const original = await this.files.local(value.from, true), capture = await this.files.local(capturedPath, true)
        if ((await this.fs.stat(await this.target(value.from)))?.version !== source.version) throw new Error('The source file changed. Its contents were kept. Refresh the move preview.')
        await rename(original, capture)
        if (!sameIdentity(identity(await diskStat(capture)), value.sourceIdentity) || (await this.read(capturedPath, MARKDOWN_LIBRARY_BYTES)).text !== originals[0]) throw new Error('The original changed during capture. Both files are retained in file move recovery.')
      }
      await this.historyMoved?.(value.from, value.to, originals[0]!, source.version)
      value.state = 'complete'; delete value.error
    } catch (error) { value.error = detail(error) }
    await this.write(base + '/operation.json', JSON.stringify(value) + '\n', version)
    return this.result(value)
  }
  async recoveries() {
    const entries: MarkdownMoveRecovery[] = [], errors: string[] = []
    const root = await this.target(directory)
    if (!await this.fs.stat(root)) return { entries, errors }
    for (const item of await this.fs.listDir(root)) {
      if (item.type !== 'directory' || !keyPattern.test(item.name)) continue
      try {
        if (!await this.fs.lstat(this.base(item.name) + '/operation.json', { cwd: this.root })) continue
        const { value } = await this.journal(item.name); const { content: _, sourceIdentity: __, format: ___, schemaVersion: ____, ...entry } = value; entries.push(entry)
      }
      catch (error) { errors.push(item.name + ': ' + detail(error)) }
    }
    return { entries: entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), errors }
  }
  async original(key: string, index: number) {
    const { value } = await this.journal(key)
    if (!Number.isSafeInteger(index) || index < 0 || index >= value.content.length) throw new Error('Choose a valid original file.')
    const row = value.content[index]!
    // The captured inode can contain a last outside write. Expose it separately
    // from the immutable reviewed snapshot, never silently substitute its bytes.
    return { path: row.path, text: await this.snapshot(key, index, 'before', row.before), captured: index === 0 && !!await this.fs.lstat(this.base(key) + '/original.md', { cwd: this.root }) }
  }
  async captured(key: string, offset: number, length: number) {
    await this.journal(key)
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid attachment read.')
    const target = await this.target(this.base(key) + '/original.md'), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The captured original is unavailable.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    if (before.version !== (await this.fs.stat(target))?.version) throw new Error('The captured original changed while reading. Try again.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: before.size ?? bytes.byteLength, version: before.version }
  }
  async attachments(): Promise<AttachmentReferences> {
    const result: AttachmentReferences = { references: [], errors: [] }, root = await this.target(directory)
    if (!await this.fs.stat(root)) return result
    let snapshots = 0, operations = 0
    for (const item of await this.fs.listDir(root)) {
      const base = directory + '/' + item.name
      try {
        if (++operations > 5000) throw new Error('Attachment recovery discovery exceeds its operation limit.')
        const { value } = await this.journal(item.name)
        for (let index = 0; index < value.content.length; index++) for (const which of ['before', 'after'] as const) {
          if (++snapshots > 25000) throw new Error('Attachment recovery discovery exceeds its snapshot limit.')
          const row = value.content[index]!
          await attachmentSnapshot(result, { path: base + '/' + index + '-' + which + '.txt', kind: row.kind,
            authoredPath: index === 0 && which === 'after' ? value.to : row.path,
            read: () => this.snapshot(item.name, index, which, row[which]) })
        }
        const captured = base + '/original.md'
        if (await this.fs.lstat(captured, { cwd: this.root })) await attachmentSnapshot(result, {
          path: captured, authoredPath: value.from, kind: 'markdown', read: async () => (await this.read(captured)).text,
        })
      } catch (error) { result.errors.push({ path: base, message: detail(error) }) }
      if (operations > 5000 || snapshots > 25000) break
    }
    return result
  }
}
