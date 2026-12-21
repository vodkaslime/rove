import { createHash, randomUUID } from 'node:crypto'
import { mkdir, link, unlink, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import type { AttachmentStore, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { DocumentFiles } from './document-files.js'
import { writeVerifiedAttachment } from './attachment-repair.js'
import { readDocumentArchive, MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { bundleSummary, decodeDocumentBundle, relocateDocumentBundle, type BundleImportResult, type DocumentBundle } from '../shared/document-bundle.js'
import { notePath } from '../shared/files.js'
import { markdownLocation } from '../shared/markdown-relocation.js'

const base = '.rove/documents/bundle-imports'
const damaged = 'The linked bundle recovery record is damaged.'
const occupied = 'An imported file or folder changed. Its contents were preserved; resolve the conflict before resuming.'
interface Journal {
  format: 'rove-bundle-import'; key: string; folder: string; archive: FileAttachmentRef;
  identities: [string, string][]; directory?: { dev: string; ino: string }; complete: boolean;
}
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const message = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Recoverable new-file publication under the original filesystem, upload and
 * policy owners. The verified archive precedes publication and is never moved
 * into an existing document. No archive entry is extracted as an arbitrary path. */
export class DocumentBundleImports {
  constructor(private readonly fs: FileSystem, private readonly files: DocumentFiles, private readonly attachments: AttachmentStore,
    private readonly root: string, private readonly roots: () => readonly string[]) {}
  private directory(key: string) {
    if (typeof key !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/.test(key)) throw new Error(damaged)
    return base + '/' + key
  }
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private async journal(key: string) {
    const target = await this.target(this.directory(key) + '/entry.json'), before = await this.fs.stat(target)
    const value = JSON.parse(new TextDecoder().decode(await this.fs.readBytes(target, undefined, 131072))) as Journal
    if (!before || (await this.fs.stat(target))?.version !== before.version || value.format !== 'rove-bundle-import' || value.key !== key
      || typeof value.folder !== 'string' || !Array.isArray(value.identities) || value.identities.length > 256 || typeof value.complete !== 'boolean'
      || value.identities.some(pair => !Array.isArray(pair) || pair.length !== 2 || pair.some(id => typeof id !== 'string' || !/^[a-f\d-]{36}$/.test(id)))
      || value.directory && (typeof value.directory.dev !== 'string' || typeof value.directory.ino !== 'string')) throw new Error(damaged)
    notePath(value.folder, true)
    return { value, version: before.version }
  }
  private async save(value: Journal, version?: FsVersion) {
    return this.fs.writeText(await this.target(this.directory(value.key) + '/entry.json', true), JSON.stringify(value, null, 2) + '\n', version
      ? { kind: 'replaceIfVersion', version } : { kind: 'createIfAbsent' })
  }
  private async reserve(value: Journal, version: FsVersion, check: () => void) {
    if (value.directory) return version
    // No content is published before the reservation is checkpointed. If the
    // Host died between mkdir and that checkpoint, preserve the unowned folder
    // and choose another destination instead of guessing its ownership.
    for (let attempt = 0; attempt < 8; attempt++) {
      check()
      if (await this.fs.lstat(value.folder, { cwd: this.root })) {
        value.folder += '-' + randomUUID().slice(0, 8); notePath(value.folder, true)
        version = (await this.save(value, version)).version
      }
      const disk = await this.files.local(value.folder, true)
      await mkdir(dirname(disk), { recursive: true }); await this.files.local(value.folder, true); check()
      try { await mkdir(disk) } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue; throw error }
      const identity = await stat(disk, { bigint: true })
      value.directory = { dev: String(identity.dev), ino: String(identity.ino) }
      return (await this.save(value, version)).version
    }
    throw new Error(occupied)
  }
  private async decode(bytes: Uint8Array, ref: FileAttachmentRef) {
    if (!ref || !/^sha256:[a-f\d]{64}$/.test(ref.attachmentId) || bytes.length !== ref.bytes || bytes.length > MAX_TRANSFER_BYTES + 1024 * 1024
      || hash(bytes) !== ref.attachmentId.slice(7)) throw new Error('Invalid linked document bundle.')
    const bundle = await decodeDocumentBundle(readDocumentArchive(bytes))
    if (!bundle) throw new Error('Invalid linked document bundle.')
    return bundle
  }
  private plan(bundle: DocumentBundle, journal: Journal) {
    const relocated = relocateDocumentBundle(bundle, journal.folder, new Map(journal.identities))
    for (const note of relocated.notes) {
      if (note.kind === 'document') notePath(note.path)
      else markdownLocation(note.path, this.roots())
    }
    // Apply the same portable filename rules to binary files, while allowing
    // managed assets/<digest>/name paths which notePath intentionally excludes.
    for (const path of relocated.assets.keys()) notePath(path.replace(/\/assets\/(?=[a-f\d]{64}\/)/g, '/resources/'), true)
    return relocated
  }
  async start(ref: FileAttachmentRef, folder: string, check = () => {}) {
    check()
    if (!ref || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || ref.bytes > MAX_TRANSFER_BYTES + 1024 * 1024) throw new Error('Invalid linked document bundle.')
    const chunks: Uint8Array[] = []; let length = 0
    for await (const chunk of this.attachments.readFileStream(ref)) {
      check(); length += chunk.length
      if (length > ref.bytes) throw new Error('Invalid linked document bundle.')
      chunks.push(chunk)
    }
    const original = await this.decode(Buffer.concat(chunks), ref), key = randomUUID()
    const value: Journal = { format: 'rove-bundle-import', key, folder: folder + '/Imported-' + key, archive: ref, complete: false,
      identities: original.notes.filter(note => note.kind === 'document').map(note => [bundleSummary(note).id, randomUUID()]) }
    this.plan(original, value); await this.files.local(folder, true); check()
    const directory = this.directory(key)
    await mkdir(await this.files.local(directory, true), { recursive: true })
    await writeVerifiedAttachment(this.attachments, ref, await this.files.local(directory + '/source.zip', true))
    await this.save(value)
    return this.resume(key, check)
  }
  async resume(key: string, check = () => {}): Promise<BundleImportResult> {
    const captured = await this.journal(key), value = captured.value
    let version = captured.version
    const bytes = await this.fs.readBytes(await this.target(this.directory(key) + '/source.zip'), undefined, MAX_TRANSFER_BYTES + 1024 * 1024)
    const original = await this.decode(bytes, value.archive)
    if (!value.complete) version = await this.reserve(value, version, check)
    const bundle = this.plan(original, value)
    const result: BundleImportResult = { key, folder: value.folder, root: bundle.root, files: bundle.notes.map(note => note.path), complete: value.complete }
    if (value.complete) return result
    try {
      const checkDirectory = async () => {
        check()
        const identity = await stat(await this.files.local(value.folder, true), { bigint: true })
        if (!value.directory || String(identity.dev) !== value.directory.dev || String(identity.ino) !== value.directory.ino) throw new Error(occupied)
      }
      await checkDirectory()
      const ordered = [...bundle.notes].sort((a, b) => Number(a.path === bundle.root) - Number(b.path === bundle.root))
      const entries = [...bundle.assets, ...ordered.map(note => [note.path, new TextEncoder().encode(note.source)] as const)]
      for (const [path, content] of entries) {
        await checkDirectory()
        const disk = await this.files.local(path, true), target = await this.target(path, true), existing = await this.fs.stat(target)
        if (existing) {
          if (existing.type !== 'file' || existing.size !== content.length || hash(await this.fs.readBytes(target, undefined, MAX_TRANSFER_BYTES)) !== hash(content)
            || (await this.fs.stat(target))?.version !== existing.version) throw new Error(occupied)
          continue
        }
        await mkdir(dirname(disk), { recursive: true }); await this.files.local(path, true); await checkDirectory()
        const note = bundle.notes.find(note => note.path === path)
        if (note) await this.fs.writeText(target, note.source, { kind: 'createIfAbsent' })
        else {
          const ref = await this.attachments.saveFile({ data: content, name: path.split('/').at(-1)! })
          const temporary = dirname(disk) + '/.' + randomUUID() + '.bundle'
          try {
            await writeVerifiedAttachment(this.attachments, ref, temporary); await checkDirectory(); await this.files.local(path, true)
            await link(temporary, disk)
          } finally { await unlink(temporary).catch(() => {}) }
        }
      }
      for (const [path, content] of entries) {
        await checkDirectory()
        const target = await this.target(path), before = await this.fs.stat(target)
        if (!before || before.type !== 'file' || before.size !== content.length || hash(await this.fs.readBytes(target, undefined, MAX_TRANSFER_BYTES)) !== hash(content)
          || (await this.fs.stat(target))?.version !== before.version) throw new Error(occupied)
      }
      await checkDirectory(); await this.save({ ...value, complete: true }, version)
      result.complete = true; return result
    } catch (error) { return { ...result, complete: false, error: message(error) } }
  }
  async list(): Promise<{ entries: { key: string; folder: string }[]; errors: { path: string; message: string }[] }> {
    const result = { entries: [] as { key: string; folder: string }[], errors: [] as { path: string; message: string }[] }
    const target = await this.target(base)
    if (!await this.fs.stat(target)) return result
    for (const item of await this.fs.listDir(target)) {
      if (item.type !== 'directory') continue
      try {
        // An archive staged before the first journal has never published files.
        if (!await this.fs.stat(await this.target(this.directory(item.name) + '/entry.json'))) continue
        const { value } = await this.journal(item.name); if (!value.complete) result.entries.push({ key: value.key, folder: value.folder })
      }
      catch { result.errors.push({ path: base + '/' + item.name, message: damaged }) }
    }
    return result
  }
}
