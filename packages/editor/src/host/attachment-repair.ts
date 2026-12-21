import { createHash, randomUUID } from 'node:crypto'
import { open, mkdir, rename, stat, link, unlink, rmdir } from 'node:fs/promises'
import type { AttachmentStore, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { FileSystem, FsTarget } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { documentAsset, attachmentMediaType } from '../shared/media.js'
import type { AttachmentInspection, AttachmentRepairList } from '../shared/attachment-repair.js'

const base = '.rove/documents/attachment-recovery', maxBytes = 256 * 1024 * 1024
const changed = 'The attachment changed after inspection. Check it again before repairing.'
const interrupted = 'Repair was interrupted. The preserved file is available in Document attachments.'
interface Manifest {
  format: 'rove-attachment-repair'; originalPath: string; createdAt: string; mediaType: string;
  observed: { version: string; digest: string; bytes: number }; replacement: FileAttachmentRef
}

/** Stage bytes from the original verified upload provider; publication is owned by the caller. */
export async function writeVerifiedAttachment(store: AttachmentStore, ref: FileAttachmentRef, destination: string) {
  if (!ref || !/^sha256:[a-f0-9]{64}$/.test(ref.attachmentId) || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || ref.bytes > maxBytes) throw new Error('Choose an attachment up to 256 MiB.')
  const file = await open(destination, 'wx', 0o600)
  try {
    const hash = createHash('sha256'); let bytes = 0
    for await (const chunk of store.readFileStream(ref)) {
      bytes += chunk.byteLength
      if (bytes > ref.bytes) throw new Error('Attachment size changed.')
      hash.update(chunk); await file.writeFile(chunk)
    }
    if (bytes !== ref.bytes || hash.digest('hex') !== ref.attachmentId.slice(7)) throw new Error('Attachment verification failed.')
    await file.sync()
  } finally { await file.close() }
}

/** Recoverable domain file operations using the existing filesystem/policy owner.
 * Durable staging precedes capture. Publication never replaces an occupied path.
 */
export class AttachmentRepairs {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly store: AttachmentStore, private readonly target: (path: string) => Promise<FsTarget>) {}
  private directory(key: string) {
    if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid attachment repair record.')
    return base + '/' + key
  }
  private reference(path: string) {
    return documentAsset('rove-asset:' + encodeURIComponent(path))!
  }
  private async digest(path: string) {
    await this.files.local(path)
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || !Number.isSafeInteger(before.size) || before.size! > maxBytes) throw new Error('Attachment unavailable.')
    const hash = createHash('sha256'); let offset = 0
    while (offset < before.size!) {
      const chunk = await this.fs.readByteRange(target, { offset, length: Math.min(512 * 1024, before.size! - offset) })
      if (!chunk.length || chunk.length > before.size! - offset) throw new Error('Attachment read ended early.')
      hash.update(chunk); offset += chunk.length
    }
    await this.files.local(path)
    if (before.version !== (await this.fs.stat(target))?.version) throw new Error(changed)
    return { version: before.version, bytes: offset, digest: hash.digest('hex') }
  }
  async inspect(path: string): Promise<AttachmentInspection> {
    this.reference(path); await this.files.local(path)
    if (!await this.fs.stat(await this.target(path))) return { path, status: 'missing' }
    const observed = await this.digest(path)
    return { path, ...observed, status: observed.digest === path.split('/').at(-2) ? 'verified' : 'corrupt' }
  }
  private async manifest(key: string): Promise<Manifest> {
    const path = this.directory(key) + '/entry.json'
    await this.files.local(path)
    const value = JSON.parse(new TextDecoder().decode(await this.fs.readBytes(await this.target(path), undefined, 16384))) as Manifest
    const ref = value.replacement
    if (value.format !== 'rove-attachment-repair' || !Number.isFinite(Date.parse(value.createdAt)) || typeof value.mediaType !== 'string'
      || !value.observed || typeof value.observed.version !== 'string' || !/^[a-f0-9]{64}$/.test(value.observed.digest)
      || !Number.isSafeInteger(value.observed.bytes) || value.observed.bytes < 0 || value.observed.bytes > maxBytes
      || !ref || !/^sha256:[a-f0-9]{64}$/.test(ref.attachmentId) || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || ref.bytes > maxBytes) throw new Error('Invalid attachment repair record.')
    const asset = this.reference(value.originalPath)
    if (ref.attachmentId.slice(7) !== asset.path.split('/').at(-2) || ref.name !== asset.name) throw new Error('Invalid attachment repair record.')
    return value
  }
  async list(): Promise<AttachmentRepairList> {
    const entries: AttachmentRepairList['entries'] = [], errors: AttachmentRepairList['errors'] = []
    try {
      await this.files.local(base)
      const target = await this.target(base)
      if (!await this.fs.stat(target)) return { entries, errors }
      let visited = 0
      for (const item of await this.fs.listDir(target)) {
        if (++visited > 5000) throw new Error('Attachment repair history exceeds 5000 entries.')
        const path = base + '/' + item.name
        try {
          const record = await this.manifest(item.name)
          await this.files.local(path + '/original'); await this.files.local(path + '/replacement')
          const original = await this.fs.stat(await this.target(path + '/original')), replacement = await this.fs.stat(await this.target(path + '/replacement'))
          if (original && original.type !== 'file' || replacement && replacement.type !== 'file') throw new Error('Invalid attachment repair record.')
          if (!original && !replacement) continue
          entries.push({ key: item.name, originalPath: record.originalPath, name: record.replacement.name, mediaType: record.mediaType, createdAt: record.createdAt,
            preserved: original ? { bytes: original.size ?? 0, version: original.version } : undefined, resumable: !!replacement })
        } catch (error) { errors.push({ path, message: error instanceof Error ? error.message : String(error) }) }
      }
    } catch (error) { errors.push({ path: base, message: error instanceof Error ? error.message : String(error) }) }
    return { entries: entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), errors }
  }
  private async cleanUncaptured(key: string) {
    const path = this.directory(key)
    if (await this.fs.lstat(path + '/original', { cwd: this.root })) return
    for (const leaf of ['replacement', 'entry.json']) await unlink(await this.files.local(path + '/' + leaf, true)).catch(() => undefined)
    await rmdir(await this.files.local(path, true)).catch(() => undefined)
  }
  async repair(path: string, version: string, digest: string, ref: FileAttachmentRef, mediaType: string) {
    const asset = this.reference(path)
    if (ref?.attachmentId !== 'sha256:' + path.split('/').at(-2) || ref.name !== asset.name) throw new Error('Choose the original attachment. Its contents must match the original reference.')
    await this.files.local(path, true)
    const before = await this.inspect(path)
    if (before.status !== 'corrupt' || before.version !== version || before.digest !== digest) throw new Error(changed)
    const key = randomUUID(), directory = this.directory(key)
    const record: Manifest = { format: 'rove-attachment-repair', originalPath: path, createdAt: new Date().toISOString(), mediaType: attachmentMediaType(asset.name, mediaType),
      observed: { version, digest, bytes: before.bytes! }, replacement: ref }
    let owned = false
    try {
      const destination = await this.files.local(directory, true)
      await mkdir(await this.files.local(base, true), { recursive: true })
      await mkdir(destination); owned = true
      await this.fs.writeText(await this.target(directory + '/entry.json'), JSON.stringify(record) + '\n', { kind: 'createIfAbsent' })
      await writeVerifiedAttachment(this.store, ref, await this.files.local(directory + '/replacement', true))
      await this.resume(key)
      return { key, path }
    } catch (error) {
      if (owned) await this.cleanUncaptured(key).catch(() => undefined)
      throw error
    }
  }
  async resume(key: string) {
    const record = await this.manifest(key), directory = this.directory(key), path = record.originalPath
    const source = await this.files.local(directory + '/replacement', true), original = await this.files.local(directory + '/original', true), destination = await this.files.local(path, true)
    if (!await this.fs.stat(await this.target(directory + '/replacement'))) {
      const current = await this.inspect(path)
      if (await this.fs.stat(await this.target(directory + '/original')) && current.status === 'verified' && current.bytes === record.replacement.bytes) return { path }
      throw new Error('The staged replacement changed. Choose the original attachment again.')
    }
    const replacement = await this.digest(directory + '/replacement')
    if (replacement.digest !== record.replacement.attachmentId.slice(7) || replacement.bytes !== record.replacement.bytes) throw new Error('The staged replacement changed. Choose the original attachment again.')
    let captured = !!await this.fs.lstat(directory + '/original', { cwd: this.root })
    try {
      if (!captured) {
        const observed = await this.inspect(path)
        if (observed.version !== record.observed.version || observed.digest !== record.observed.digest) throw new Error(changed)
        const before = await stat(destination, { bigint: true })
        if ((await this.fs.stat(await this.target(path)))?.version !== record.observed.version) throw new Error(changed)
        if (await this.files.local(path, true) !== destination || await this.files.local(directory + '/original', true) !== original) throw new Error(changed)
        await rename(destination, original); captured = true
        const after = await stat(original, { bigint: true })
        if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeNs !== after.mtimeNs) throw new Error(changed)
      }
      const preserved = await this.digest(directory + '/original')
      if (preserved.digest !== record.observed.digest || preserved.bytes !== record.observed.bytes) throw new Error(changed)
      await this.files.local(path, true); await this.files.local(directory + '/replacement', true)
      try { await link(source, destination) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        const current = await this.inspect(path)
        if (current.status !== 'verified') throw new Error('The attachment location is occupied. The preserved file has not been replaced.')
      }
      const current = await this.inspect(path)
      if (current.status !== 'verified' || current.bytes !== record.replacement.bytes) throw new Error(changed)
      await unlink(source).catch(error => { if (error.code !== 'ENOENT') throw error })
      return { path }
    } catch (error) {
      if (captured) {
        // Retain both the captured inode and verified replacement. A vacant
        // original can be republished on retry; competing writers stay untouched.
        throw new Error(interrupted, { cause: error })
      }
      throw error
    }
  }
  async read(key: string, offset: number, length: number) {
    await this.manifest(key)
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid attachment read.')
    const path = this.directory(key) + '/original'
    await this.files.local(path)
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || (before.size ?? 0) > maxBytes) throw new Error('Attachment unavailable.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    if (before.version !== (await this.fs.stat(target))?.version) throw new Error(changed)
    return { data: Buffer.from(bytes).toString('base64'), bytes: before.size ?? bytes.byteLength, version: before.version }
  }
}
