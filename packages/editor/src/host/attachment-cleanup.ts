import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, mkdir, open, rename, stat, link, unlink, rmdir } from 'node:fs/promises'
import type { FileSystem, FsTarget, FsVersion } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { managedAssetPath } from '../shared/media.js'
import type { AttachmentCleanupFile, AttachmentTrashList, AttachmentTrashDeletion, AttachmentTrashCopy } from '../shared/attachment-cleanup.js'

const base = '.rove/documents/attachment-trash', maxBytes = 256 * 1024 * 1024
const changed = 'The attachment changed. Review unused files again.'
const deletionChanged = 'The retained copies changed. Review attachment Trash again.'
const payloads = ['restored-reviewed', 'captured', 'reviewed'] as const
interface Manifest { format: 'rove-attachment-trash'; file: AttachmentCleanupFile; createdAt: string; deleting?: true }

/** Recoverable custody of managed workspace copies; never deletes shared provider objects. */
export class AttachmentCleanup {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles, private readonly target: (path: string) => Promise<FsTarget>) {}
  private directory(key: string) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(key)) throw new Error('Invalid attachment Trash record.')
    return base + '/' + key
  }
  async inspect(path: string) {
    await this.files.local(path)
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || !Number.isSafeInteger(before.size) || before.size! < 0 || before.size! > maxBytes) throw new Error('Attachment unavailable.')
    const hash = createHash('sha256'); let offset = 0
    while (offset < before.size!) {
      const chunk = await this.fs.readByteRange(target, { offset, length: Math.min(512 * 1024, before.size! - offset) })
      if (!chunk.length || chunk.length > before.size! - offset) throw new Error('Attachment read ended early.')
      hash.update(chunk); offset += chunk.length
    }
    await this.files.local(path)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(changed)
    return { version: before.version, bytes: offset, digest: hash.digest('hex') }
  }
  async verify(file: AttachmentCleanupFile) {
    const asset = managedAssetPath(file.path)
    if (asset.name !== file.name || typeof file.mediaType !== 'string') throw new Error('Invalid attachment cleanup selection.')
    await this.files.local(file.path, true)
    const observed = await this.inspect(file.path)
    if (file.version !== observed.version || file.digest !== observed.digest || file.bytes !== observed.bytes) throw new Error(changed)
  }
  private async manifest(key: string): Promise<Manifest> {
    const path = this.directory(key) + '/entry.json'
    await this.files.local(path)
    const record = JSON.parse(new TextDecoder().decode(await this.fs.readBytes(await this.target(path), undefined, 16384))) as Manifest
    const file = record.file
    if (record.format !== 'rove-attachment-trash' || !Number.isFinite(Date.parse(record.createdAt)) || !file || typeof file.path !== 'string'
      || managedAssetPath(file.path).name !== file.name || typeof file.mediaType !== 'string' || typeof file.version !== 'string'
      || !/^[a-f0-9]{64}$/.test(file.digest) || !Number.isSafeInteger(file.bytes) || file.bytes < 0 || file.bytes > maxBytes
      || record.deleting !== undefined && record.deleting !== true) throw new Error('Invalid attachment Trash record.')
    return record
  }
  async list(): Promise<AttachmentTrashList> {
    const result: AttachmentTrashList = { entries: [], errors: [] }
    try {
      await this.files.local(base)
      const target = await this.target(base)
      if (!await this.fs.stat(target)) return result
      let count = 0
      for (const row of await this.fs.listDir(target)) {
        if (++count > 5000) throw new Error('Attachment Trash exceeds 5000 entries.')
        try {
          const directoryPath = this.directory(row.name)
          await this.files.local(directoryPath)
          // An interruption after unlinking the manifest can leave an empty
          // owned directory. There is no content or reference left to retain.
          if (!(await this.fs.listDir(await this.target(directoryPath))).length) continue
          const record = await this.manifest(row.name), directory = this.directory(row.name)
          await this.files.local(directory + '/reviewed'); await this.files.local(directory + '/captured')
          const reviewed = await this.fs.stat(await this.target(directory + '/reviewed')), captured = await this.fs.stat(await this.target(directory + '/captured'))
          if (!reviewed && !captured && !record.deleting) continue
          if ((!reviewed && !record.deleting) || reviewed && reviewed.type !== 'file' || captured && captured.type !== 'file') throw new Error('Invalid attachment Trash record.')
          let restored = false
          await this.files.local(record.file.path)
          if (await this.fs.stat(await this.target(record.file.path))) {
            const existing = await stat(await this.files.local(record.file.path), { bigint: true })
            const leaves = captured ? ['captured'] : []
            await this.files.local(directory + '/restored-reviewed')
            if (await this.fs.stat(await this.target(directory + '/restored-reviewed'))) leaves.push('restored-reviewed')
            for (const leaf of leaves) {
              const retained = await stat(await this.files.local(directory + '/' + leaf), { bigint: true })
              restored ||= retained.dev === existing.dev && retained.ino === existing.ino
            }
          }
          result.entries.push({ key: row.name, path: record.file.path, name: record.file.name, mediaType: record.file.mediaType, createdAt: record.createdAt,
            ...(reviewed ? { reviewed: { bytes: reviewed.size!, version: reviewed.version } } : {}), ...(captured ? { captured: { bytes: captured.size!, version: captured.version } } : {}), restored,
            ...(record.deleting ? { deleting: true } : {}) })
        } catch (error) { result.errors.push({ path: base + '/' + row.name, message: error instanceof Error ? error.message : String(error) }) }
      }
    } catch (error) { result.errors.push({ path: base, message: error instanceof Error ? error.message : String(error) }) }
    result.entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return result
  }
  async deletionPreview(key: string): Promise<AttachmentTrashDeletion> {
    const directory = this.directory(key), manifestPath = directory + '/entry.json'
    await this.files.local(directory)
    const before = await this.fs.stat(await this.target(manifestPath)), record = await this.manifest(key)
    const rows = await this.fs.listDir(await this.target(directory))
    if (rows.some(row => row.type !== 'file' || !['entry.json', ...payloads].includes(row.name))) throw new Error('Attachment Trash contains an unexpected file. Inspect it before deleting copies.')
    const copies: AttachmentTrashCopy[] = []
    for (const leaf of payloads) if (rows.some(row => row.name === leaf)) copies.push({ leaf, ...await this.inspect(directory + '/' + leaf) })
    if (!before || (await this.fs.stat(await this.target(manifestPath)))?.version !== before.version) throw new Error(deletionChanged)
    return { key, path: record.file.path, name: record.file.name, createdAt: record.createdAt, version: before.version, copies }
  }
  async verifyDeletion(entry: AttachmentTrashDeletion) {
    const fresh = await this.deletionPreview(entry.key)
    if (fresh.path !== entry.path || fresh.name !== entry.name || fresh.createdAt !== entry.createdAt || fresh.version !== entry.version
      || !Array.isArray(entry.copies) || fresh.copies.length !== entry.copies.length || fresh.copies.some((copy, index) => {
        const selected = entry.copies[index]
        return !selected || copy.leaf !== selected.leaf || copy.version !== selected.version || copy.digest !== selected.digest || copy.bytes !== selected.bytes
      })) throw new Error(deletionChanged)
    for (const leaf of ['entry.json', ...entry.copies.map(copy => copy.leaf)]) await this.files.local(this.directory(entry.key) + '/' + leaf, true)
  }
  async deleteCopies(entry: AttachmentTrashDeletion, signal: AbortSignal) {
    signal.throwIfAborted(); await this.verifyDeletion(entry)
    const directory = this.directory(entry.key), manifestPath = directory + '/entry.json', record = await this.manifest(entry.key)
    // The existing record owns admission and partial recovery. Restart never
    // resumes irreversible work without another complete review and selection.
    const admitted = await this.fs.writeText(await this.target(manifestPath), JSON.stringify({ ...record, deleting: true }) + '\n',
      { kind: 'replaceIfVersion', version: entry.version as FsVersion }, signal)
    for (const copy of entry.copies) {
      signal.throwIfAborted()
      const path = directory + '/' + copy.leaf, observed = await this.inspect(path)
      if (observed.version !== copy.version || observed.digest !== copy.digest || observed.bytes !== copy.bytes) throw new Error(deletionChanged)
      const disk = await this.files.local(path, true)
      if ((await this.fs.stat(await this.target(path)))?.version !== copy.version) throw new Error(deletionChanged)
      signal.throwIfAborted(); await unlink(disk)
    }
    signal.throwIfAborted()
    const remaining = await this.fs.listDir(await this.target(directory))
    if (remaining.length !== 1 || remaining[0]!.name !== 'entry.json' || (await this.fs.stat(await this.target(manifestPath)))?.version !== admitted.version) throw new Error(deletionChanged)
    const manifestDisk = await this.files.local(manifestPath, true)
    if ((await this.fs.stat(await this.target(manifestPath)))?.version !== admitted.version) throw new Error(deletionChanged)
    signal.throwIfAborted(); await unlink(manifestDisk)
    await rmdir(await this.files.local(directory, true))
    return entry.copies.reduce((sum, copy) => sum + copy.bytes, 0)
  }
  async capture(file: AttachmentCleanupFile, signal: AbortSignal) {
    signal.throwIfAborted(); await this.verify(file)
    const key = randomUUID(), directory = this.directory(key), source = await this.files.local(file.path, true)
    await mkdir(await this.files.local(base, true), { recursive: true }); await mkdir(await this.files.local(directory, true))
    const record: Manifest = { format: 'rove-attachment-trash', file, createdAt: new Date().toISOString() }
    await this.fs.writeText(await this.target(directory + '/entry.json'), JSON.stringify(record) + '\n', { kind: 'createIfAbsent' })
    const reviewed = await this.files.local(directory + '/reviewed', true)
    await copyFile(source, reviewed, constants.COPYFILE_EXCL)
    const handle = await open(reviewed, 'r'); try { await handle.sync() } finally { await handle.close() }
    const snapshot = await this.inspect(directory + '/reviewed')
    if (snapshot.digest !== file.digest || snapshot.bytes !== file.bytes) throw new Error(changed)
    await this.verify(file); signal.throwIfAborted()
    const before = await stat(source, { bigint: true }), captured = await this.files.local(directory + '/captured', true)
    if (await this.files.local(file.path, true) !== source || (await this.fs.stat(await this.target(file.path)))?.version !== file.version) throw new Error(changed)
    signal.throwIfAborted(); await rename(source, captured)
    // Capture retains the inode, including writes by an outside open descriptor.
    // A stale capture can be restored only if its original name is still free.
    try {
      const after = await stat(captured, { bigint: true }), observed = await this.inspect(directory + '/captured')
      if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeNs !== after.mtimeNs
        || observed.digest !== file.digest || observed.bytes !== file.bytes) throw new Error(changed)
      signal.throwIfAborted()
    } catch (error) {
      try { await this.restore(key, 'captured') } catch { /* Both reviewed bytes and the captured inode remain in visible Trash. */ }
      throw error
    }
    return key
  }
  async restore(key: string, variant: 'reviewed' | 'captured') {
    if (!['reviewed', 'captured'].includes(variant)) throw new Error('Invalid attachment Trash record.')
    const record = await this.manifest(key), path = this.directory(key) + '/' + variant
    let source = await this.files.local(path, true)
    const destination = await this.files.local(record.file.path, true)
    const observed = await this.inspect(path)
    if (variant === 'reviewed' && (observed.digest !== record.file.digest || observed.bytes !== record.file.bytes)) throw new Error('The reviewed attachment copy is damaged. The captured file is retained.')
    if (variant === 'reviewed') {
      const staged = this.directory(key) + '/restored-reviewed', disk = await this.files.local(staged, true)
      try { await copyFile(source, disk, constants.COPYFILE_EXCL) }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
      const copy = await this.inspect(staged)
      if (copy.digest !== record.file.digest || copy.bytes !== record.file.bytes) throw new Error('The restoration copy changed. Download the reviewed copy to keep its original contents.')
      source = disk
    }
    await mkdir(await this.files.local(record.file.path.slice(0, record.file.path.lastIndexOf('/')), true), { recursive: true })
    await this.files.local(path, true); await this.files.local(record.file.path, true)
    try { await link(source, destination) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const [a, b] = await Promise.all([stat(source, { bigint: true }), stat(destination, { bigint: true })])
      if (a.dev !== b.dev || a.ino !== b.ino) throw new Error('The attachment location is occupied. The retained files have not been replaced.')
    }
    return record.file.path
  }
  async read(key: string, variant: 'reviewed' | 'captured', offset: number, length: number) {
    await this.manifest(key)
    if (!['reviewed', 'captured'].includes(variant) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid attachment read.')
    const path = this.directory(key) + '/' + variant
    await this.files.local(path)
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || before.size! > maxBytes) throw new Error('Attachment unavailable.')
    const data = await this.fs.readByteRange(target, { offset, length })
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(changed)
    return { data: Buffer.from(data).toString('base64'), bytes: before.size!, version: before.version }
  }
}
