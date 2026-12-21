import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, unlink, rmdir } from 'node:fs/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { AttachmentStore, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { DocumentFiles } from './document-files.js'
import { writeVerifiedAttachment } from './attachment-repair.js'
import { publicationArchive } from './document-publication-archive.js'
import { MAX_TRANSFER_BYTES } from '../shared/document-portability.js'
import { notePath } from '../shared/files.js'
import { publicationChanged, publicationHours, type PublicationInput, type PublicationList, type ReadingPublication } from '../shared/document-publication.js'

interface RecordData extends Omit<ReadingPublication, 'version' | 'linkPath'> { format: 'rove-reading-publication'; token: string }
const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)
const validHash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const invalid = 'The reading publication is unavailable.'
const limit = 'Reading publications are limited to 32 links and 512 MiB. Remove revoked links to free space.'

/** Static snapshots only. Callers use the original per-workspace repository queue.
 * No source-file paths from HTTP requests are ever resolved or extracted. */
export class DocumentPublications {
  private readonly base: string
  private cache?: { path: string; version: string; archive: ReturnType<typeof publicationArchive> }
  constructor(private readonly fs: FileSystem, private readonly files: DocumentFiles, private readonly attachments: AttachmentStore,
    private readonly root: string, scope: string, private readonly now = Date.now) {
    this.base = '.rove/documents/publications/' + digest(scope).slice(0, 24)
  }
  private path(id: string) { if (!validId(id)) throw new Error(invalid); return this.base + '/' + id }
  private async target(path: string, mutation = false) { await this.files.local(path, mutation); return this.fs.resolve(path, { cwd: this.root }) }
  private async record(id: string) {
    const path = this.path(id) + '/entry.json', target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error(invalid)
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(target, undefined, 16384))) as RecordData
    if (value.format !== 'rove-reading-publication' || value.id !== id || typeof value.token !== 'string' || !/^[\w-]{43}$/.test(value.token)
      || !validHash(value.revision) || typeof value.revoked !== 'boolean' || typeof value.title !== 'string' || value.title.length > 500
      || !Number.isFinite(Date.parse(value.createdAt)) || !Number.isFinite(Date.parse(value.updatedAt)) || value.expiresAt !== undefined && !Number.isFinite(Date.parse(value.expiresAt))
      || !Number.isSafeInteger(value.pages) || value.pages < 1 || value.pages > 256 || !Number.isSafeInteger(value.assets) || value.assets < 0 || value.assets > 2048
      || !Number.isSafeInteger(value.bytes) || value.bytes < 1 || value.bytes > MAX_TRANSFER_BYTES) throw new Error(invalid)
    notePath(value.source, true)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(publicationChanged)
    return { value, version: before.version }
  }
  private public(record: { value: RecordData; version: string }): ReadingPublication {
    const { format: _, token, ...value } = record.value
    return { ...value, version: record.version, linkPath: `/read/${value.id}/${token}/` }
  }
  async list(): Promise<PublicationList> {
    const entries: ReadingPublication[] = [], errors: PublicationList['errors'] = []
    const target = await this.target(this.base)
    if (!await this.fs.stat(target)) return { entries, errors }
    const rows = await this.fs.listDir(target)
    if (rows.length > 32) throw new Error(limit)
    for (const row of rows) {
      try {
        if (row.type !== 'directory' || !validId(row.name)) throw new Error(invalid)
        entries.push(this.public(await this.record(row.name)))
      } catch (error) { errors.push({ path: this.base + '/' + row.name, message: error instanceof Error ? error.message : String(error) }) }
    }
    return { entries: entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), errors }
  }
  /** Remove only hash-verified, unreferenced snapshots. Changed/unrecognized files
   * are retained and prevent further accumulation instead of being overwritten. */
  private async cleanup(id: string, retained?: string) {
    const directory = this.path(id), target = await this.target(directory)
    for (const row of await this.fs.listDir(target)) {
      if (row.name === 'entry.json' || row.name === retained + '.zip') continue
      if (row.type !== 'file' || !/^[a-f0-9]{64}\.zip$/.test(row.name)) throw new Error('A publication contains changed or unfinished files. Review its local folder before publishing again.')
      const path = directory + '/' + row.name, file = await this.target(path, true), before = await this.fs.stat(file)
      const bytes = await this.fs.readBytes(file, undefined, MAX_TRANSFER_BYTES)
      if (digest(bytes) !== row.name.slice(0, -4) || !before || (await this.fs.stat(file))?.version !== before.version) throw new Error(publicationChanged)
      await unlink(await this.files.local(path, true))
    }
    this.cache = undefined
  }
  async publish(input: PublicationInput, ref: FileAttachmentRef, check: () => void) {
    if (!input || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 500
      || !publicationHours.includes(input.hours as typeof publicationHours[number]) || !ref || !/^sha256:[a-f0-9]{64}$/.test(ref.attachmentId)
      || !Number.isSafeInteger(ref.bytes) || ref.bytes < 1 || ref.bytes > MAX_TRANSFER_BYTES) throw new Error('Choose a valid reading publication.')
    notePath(input.source, true); check()
    const previous = input.id ? await this.record(input.id) : undefined
    if (previous && (previous.version !== input.version || previous.value.revoked || previous.value.source !== input.source)) throw new Error(publicationChanged)
    if (!previous && input.version !== undefined) throw new Error(publicationChanged)
    const listed = await this.list()
    if (listed.errors.length) throw new Error('Review unavailable reading publications before adding another link.')
    if (!previous && listed.entries.length >= 32 || listed.entries.reduce((size, row) => size + row.bytes, ref.bytes) > 512 * 1024 * 1024) throw new Error(limit)
    // Reject malformed uploads before creating any publication directory.
    const chunks: Uint8Array[] = []; let received = 0
    for await (const chunk of this.attachments.readFileStream(ref)) {
      check(); received += chunk.length
      if (received > ref.bytes) throw new Error('Attachment size changed.')
      chunks.push(chunk)
    }
    const uploaded = Buffer.concat(chunks)
    if (received !== ref.bytes || digest(uploaded) !== ref.attachmentId.slice(7)) throw new Error('Attachment verification failed.')
    const archive = publicationArchive(uploaded)
    check()
    const id = previous?.value.id ?? randomUUID(), revision = ref.attachmentId.slice(7), directory = this.path(id)
    await mkdir(await this.files.local(directory, true), { recursive: true, mode: 0o700 })
    try {
    await this.cleanup(id, previous?.value.revision)
    const path = directory + '/' + revision + '.zip', target = await this.target(path, true)
    // Immutable upload is staged before the metadata pointer changes. A failed
    // operation leaves an identifiable bounded snapshot for the next review.
    if (!await this.fs.stat(target)) await writeVerifiedAttachment(this.attachments, ref, await this.files.local(path, true))
    const before = await this.fs.stat(target), bytes = await this.fs.readBytes(target, undefined, MAX_TRANSFER_BYTES)
    if (bytes.length !== ref.bytes || digest(bytes) !== revision || before?.version !== (await this.fs.stat(target))?.version) throw new Error(publicationChanged)
    const time = new Date(this.now()).toISOString()
    const value: RecordData = { format: 'rove-reading-publication', id, source: input.source, title: input.title.trim(), token: previous?.value.token ?? randomBytes(32).toString('base64url'),
      createdAt: previous?.value.createdAt ?? time, updatedAt: time, ...(input.hours ? { expiresAt: new Date(this.now() + input.hours * 3600000).toISOString() } : {}),
      revoked: false, revision, pages: archive.pages, assets: archive.assets, bytes: bytes.length }
    check()
    const recordTarget = await this.target(directory + '/entry.json', true)
    await this.fs.writeText(recordTarget, JSON.stringify(value, null, 2) + '\n', previous ? { kind: 'replaceIfVersion', version: previous.version } : { kind: 'createIfAbsent' })
    // The committed pointer is authoritative even if a changed old file needs
    // manual cleanup. A subsequent operation reports that local inconsistency.
    try { await this.cleanup(id, revision) } catch { this.cache = undefined }
    return this.public(await this.record(id))
    } catch (error) {
      if (!previous && !await this.fs.stat(await this.target(directory + '/entry.json'))) {
        try { await this.cleanup(id); await rmdir(await this.files.local(directory, true)) } catch { /* Preserve an interrupted or externally changed file for review. */ }
      }
      throw error
    }
  }
  async revoke(id: string, version: string, check: () => void) {
    const record = await this.record(id)
    if (record.version !== version) throw new Error(publicationChanged)
    check()
    await this.fs.writeText(await this.target(this.path(id) + '/entry.json', true), JSON.stringify({ ...record.value, revoked: true, updatedAt: new Date(this.now()).toISOString() }, null, 2) + '\n', { kind: 'replaceIfVersion', version: record.version })
    this.cache = undefined
    return this.public(await this.record(id))
  }
  async remove(id: string, version: string, check: () => void) {
    const record = await this.record(id)
    if (record.version !== version || !record.value.revoked) throw new Error(publicationChanged)
    check(); await this.cleanup(id)
    const path = this.path(id) + '/entry.json', current = await this.record(id)
    if (current.version !== version) throw new Error(publicationChanged)
    check(); await unlink(await this.files.local(path, true)); await rmdir(await this.files.local(this.path(id), true))
    return null
  }
  async read(id: string, token: string, revision?: string, name?: string) {
    const record = await this.record(id), value = record.value
    if (value.token !== token || value.revoked || value.expiresAt && Date.parse(value.expiresAt) <= this.now()) throw new Error(invalid)
    if (!revision) return { redirect: `/read/${id}/${token}/${value.revision}/index.html` }
    if (revision !== value.revision || !name) throw new Error(invalid)
    const path = this.path(id) + '/' + revision + '.zip', target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || before.size !== value.bytes) throw new Error(invalid)
    if (this.cache?.path !== path || this.cache.version !== before.version) {
      const bytes = await this.fs.readBytes(target, undefined, MAX_TRANSFER_BYTES)
      if (digest(bytes) !== revision || before.version !== (await this.fs.stat(target))?.version) throw new Error(invalid)
      this.cache = { path, version: before.version, archive: publicationArchive(bytes) }
    }
    const bytes = this.cache.archive.files[name]
    if (!bytes) throw new Error(invalid)
    // Recheck the revocation/expiry fence after archive I/O and decompression.
    if ((await this.record(id)).version !== record.version || value.expiresAt && Date.parse(value.expiresAt) <= this.now()) throw new Error(invalid)
    return { bytes }
  }
  release() { this.cache = undefined }
}
