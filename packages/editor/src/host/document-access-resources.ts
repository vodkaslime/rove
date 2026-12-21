import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { NoteRecord } from '../shared/document.js'
import { attachmentReferences, type AttachmentReference } from '../shared/attachment-library.js'
import { markdownAttachmentReferences } from '../shared/markdown-resources.js'
import { attachmentMediaType } from '../shared/media.js'
import { documentResourceChanged, documentResourceDenied, documentUploadInvalid, type DocumentAccessResource } from '../shared/document-access.js'
import { documentResourceId, validateAccessResources } from './document-access.js'
import type { DocumentFiles } from './document-files.js'

export type AccessDocument = { kind: 'native'; record: NoteRecord } | { kind: 'markdown'; record: { path: string; text: string; version: string } }

/** Admission adapter for the original streamed AttachmentStore. Abort must
 * also release a pending network read, not only check between delivered chunks. */
export async function* documentUploadBytes(data: AsyncIterable<Uint8Array>, bytes: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const iterator = data[Symbol.asyncIterator](); let size = 0, done = false
  let cancel!: () => void
  const aborted = new Promise<never>((_resolve, reject) => { cancel = () => reject(signal.reason ?? new Error(documentUploadInvalid)) })
  signal.addEventListener('abort', cancel, { once: true })
  try {
    while (true) {
      const next = await Promise.race([iterator.next(), aborted])
      if (next.done) { done = true; break }
      signal.throwIfAborted()
      const chunk = next.value
      if (!(chunk instanceof Uint8Array) || chunk.byteLength > 512 * 1024) throw new Error(documentUploadInvalid)
      size += chunk.byteLength; if (size > bytes) throw new Error(documentUploadInvalid)
      yield chunk
    }
    if (size !== bytes) throw new Error(documentUploadInvalid)
  } finally {
    signal.removeEventListener('abort', cancel)
    // An arbitrary source can have an unresolved next(); its owner receives the
    // same signal. Never make original storage cleanup wait for another byte.
    if (!done) void iterator.return?.().catch(() => {})
  }
}

/** Resource permissions capture the original filesystem identity. References
 * enumerate owner choices; they never authorize guest reads by themselves. */
export class DocumentAccessResources {
  constructor(private readonly fs: FileSystem, private readonly files: DocumentFiles, private readonly root: string) {}
  private async target(path: string) {
    await this.files.local(path)
    const root = await this.fs.resolve(this.root), target = await this.fs.resolve(path, { cwd: this.root })
    if (!this.fs.contains(root, target)) throw new Error(documentResourceDenied)
    return target
  }
  async inspect(reference: Pick<AttachmentReference, 'path' | 'mediaType'>): Promise<DocumentAccessResource> {
    const target = await this.target(reference.path), info = await this.fs.stat(target), name = reference.path.split('/').at(-1)!
    if (!info || info.type !== 'file' || info.size === undefined || info.size > 256 * 1024 * 1024) throw new Error(documentResourceDenied)
    return validateAccessResources([{ id: documentResourceId(reference.path, info.version), path: reference.path, version: info.version,
      bytes: info.size, name, mediaType: attachmentMediaType(name, reference.mediaType) }])[0]!
  }
  async preview(value: AccessDocument) {
    const references = value.kind === 'native' ? attachmentReferences(value.record.document) : markdownAttachmentReferences(value.record.path, value.record.text)
    const resources: DocumentAccessResource[] = [], errors: { path: string; message: string }[] = []
    for (const ref of references) {
      try { resources.push(await this.inspect(ref)) }
      catch { errors.push({ path: ref.path, message: documentResourceDenied }) }
    }
    validateAccessResources(resources)
    return { path: value.record.path, fileVersion: value.record.version, resources, errors }
  }
  async capture(value: AccessDocument, selected: DocumentAccessResource[]) {
    const expected = validateAccessResources(selected)
    if (!expected.length) return []
    const preview = await this.preview(value), entries = new Map(preview.resources.map(row => [row.id, row]))
    for (const entry of expected) {
      const current = entries.get(entry.id)
      if (!current || ['path', 'version', 'bytes', 'name', 'mediaType'].some(key => current[key as keyof DocumentAccessResource] !== entry[key as keyof DocumentAccessResource])) throw new Error(documentResourceChanged)
    }
    return expected
  }
  async read(resource: DocumentAccessResource, offset: number, length: number) {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > resource.bytes || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024)
      throw new Error(documentResourceDenied)
    const target = await this.target(resource.path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || before.version !== resource.version || before.size !== resource.bytes) throw new Error(documentResourceDenied)
    const bytes = offset === resource.bytes ? new Uint8Array() : await this.fs.readByteRange(target, { offset, length: Math.min(length, resource.bytes - offset) })
    await this.files.local(resource.path)
    const after = await this.fs.stat(target)
    if (after?.version !== resource.version || after?.size !== resource.bytes || bytes.length !== Math.min(length, resource.bytes - offset)) throw new Error(documentResourceDenied)
    return { data: Buffer.from(bytes).toString('base64'), bytes: resource.bytes, version: resource.version, mediaType: resource.mediaType, name: resource.name }
  }
}
