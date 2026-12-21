import { createHash, randomUUID } from 'node:crypto'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { MAX_DOCUMENT_BYTES, validateDocument, type NoteSummary } from '../shared/document.js'
import { planBlockTransfer, type BlockTransferFile, type BlockTransferPlan, type BlockTransferPreview, type BlockTransferRequest, type BlockTransferStatus, type NativeTransferFile, type MarkdownTransferFile } from '../shared/document-block-transfer.js'
import { notePath } from '../shared/files.js'
import { blockTransferPath } from '../shared/document-content-transfer.js'
import { markdownFile } from '../shared/markdown-library.js'
import type { AttachmentReferences } from '../shared/attachment-library.js'
import { attachmentSnapshot } from './attachment-snapshots.js'
import { sameDocumentContent } from '../shared/document-source.js'

interface TransferCatalog { native: { summary: NoteSummary; version: string }[]; markdown: MarkdownTransferFile[]; errors: { path: string; message: string }[] }
interface TransferResource { path: string; hash: string }
interface PreparedTransfer { key: string; createdAt: string; plan: BlockTransferPlan; catalog: string; source: { path: string; version: string; text: string }; resources: TransferResource[] }
interface Journal extends BlockTransferStatus {
  format: 'rove-block-transfer'; schemaVersion: 1;
  content: Omit<BlockTransferFile, 'edits'>[];
  resources?: TransferResource[];
  replay?: boolean;
}
const directory = '.rove/documents/block-transfers'
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)
const signature = (catalog: TransferCatalog) => JSON.stringify([...catalog.native, ...catalog.markdown].map(file => [file.summary.path, file.version]).sort(([a], [b]) => a!.localeCompare(b!)))

/** Recoverable document-domain writes over the original filesystem. The journal
 * contains checksummed before/after files, not another document database. */
export class DocumentBlockTransfers {
  private prepared?: PreparedTransfer
  private checkPeer?: () => void
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly catalog: () => Promise<TransferCatalog>, private readonly remember: (path: string, version: string) => Promise<void>) {}
  private base(key: string) {
    if (!/^[a-f\d-]{36}$/.test(key)) throw new Error('Choose a valid block transfer.')
    return directory + '/' + key
  }
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private async read(path: string, limit = MAX_DOCUMENT_BYTES) {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('A document in this transfer is unavailable.')
    const bytes = await this.fs.readBytes(target, undefined, limit)
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), after = await this.fs.stat(target)
    if (after?.version !== before.version) throw new Error('The document changed. Preview the transfer again.')
    return { text, version: after.version }
  }
  private async write(path: string, text: string, version?: string) {
    const target = await this.target(path, true)
    this.checkPeer?.()
    return this.fs.writeText(target, text, version ? { kind: 'replaceIfVersion', version: version as FsVersion } : { kind: 'createIfAbsent' })
  }
  async inspect(key: string): Promise<BlockTransferPreview | BlockTransferStatus> {
    if (this.prepared?.key !== key) return this.status((await this.journal(key)).value)
    const { plan } = this.prepared
    return { key, kind: plan.kind, source: plan.source, destination: plan.destination, blockIds: [...plan.blockIds],
      files: plan.files.map(({ path, kind, links }) => ({ path, kind, links })), documents: [] }
  }
  /** The repository queue owns exclusivity; the original journal owns partial writes. */
  async guarded(key: string, action: 'apply' | 'undo' | 'redo' | 'resume', check: () => void) {
    check(); this.checkPeer = check
    try { return await this[action](key) } finally { this.checkPeer = undefined }
  }
  private async resource(path: string) {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('A transferred attachment is unavailable. Restore it before transferring content.')
    const bytes = await this.fs.readBytes(target, undefined, 64 * 1024 * 1024)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error('The local attachment has changed.')
    const hash = createHash('sha256').update(bytes).digest('hex'), address = /(?:^|\/)assets\/([a-f\d]{64})\//.exec(path)?.[1]
    if (address && address !== hash) throw new Error('The local attachment has changed.')
    return { hash, bytes: bytes.byteLength }
  }
  private async checkResources(resources: readonly TransferResource[] = []) {
    let bytes = 0
    for (const resource of resources) {
      const current = await this.resource(resource.path)
      if (current.hash !== resource.hash) throw new Error('The local attachment has changed.')
      if ((bytes += current.bytes) > 64 * 1024 * 1024) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    }
  }
  async preview(request: BlockTransferRequest): Promise<BlockTransferPreview> {
    // The shared planner validates the complete contract. Check this boundary
    // before using untrusted fields to narrow the catalog or inspect files.
    if (!request || typeof request.source !== 'string' || typeof request.destination !== 'string') throw new Error('Choose the blocks to transfer.')
    const mixed = markdownFile(request.source) || markdownFile(request.destination)
    const catalog = await this.catalog()
    if ((request.kind === 'move' || mixed) && catalog.errors.some(error => !catalog.markdown.some(note => note.summary.path === error.path)))
      throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    const native: NativeTransferFile[] = []
    let bytes = 0
    for (const note of catalog.native) {
      if (request.kind === 'copy' && !mixed && ![request.source, request.destination].includes(note.summary.path)) continue
      const current = await this.read(note.summary.path)
      if (current.version !== note.version) throw new Error('The document changed. Preview the transfer again.')
      bytes += Buffer.byteLength(current.text)
      if (bytes > 128 * 1024 * 1024) throw new Error('This block transfer exceeds the document library operation limit.')
      native.push({ record: { path: note.summary.path, version: current.version, document: validateDocument(JSON.parse(current.text)) }, text: current.text })
    }
    const plan = planBlockTransfer(request, native, catalog.markdown), createdAt = new Date().toISOString(), key = randomUUID()
    for (const file of plan.files) {
      await this.target(file.path, true)
      if (file.kind === 'document') { const document = validateDocument(JSON.parse(file.after)); document.updatedAt = createdAt; file.after = JSON.stringify(document, null, 2) + '\n' }
    }
    const source = native.find(file => file.record.path === request.source), markdownSource = catalog.markdown.find(file => file.summary.path === request.source)
    const resources: TransferResource[] = []; let resourceBytes = 0
    for (const path of plan.resources ?? []) {
      const current = await this.resource(path)
      if ((resourceBytes += current.bytes) > 64 * 1024 * 1024) throw new Error('Document transfers are limited to 64 MiB including attachments.')
      resources.push({ path, hash: current.hash })
    }
    this.prepared = { key, createdAt, plan, catalog: signature(catalog), resources,
      source: source ? { path: source.record.path, version: source.record.version, text: source.text }
        : { path: markdownSource!.summary.path, version: markdownSource!.version, text: markdownSource!.text } }
    const markdownDestination = plan.files.find(file => file.path === plan.destination && file.kind === 'markdown')
    return { key, kind: plan.kind, source: plan.source, destination: plan.destination, blockIds: plan.blockIds,
      ...(markdownDestination ? { markdown: { path: markdownDestination.path, version: markdownDestination.version, text: markdownDestination.after } } : {}),
      ...(plan.markdownInsertion ? { markdownInsertion: plan.markdownInsertion } : {}),
      ...(plan.warnings?.length ? { warnings: plan.warnings } : {}),
      files: plan.files.map(({ path, kind, links }) => ({ path, kind, links })),
      documents: plan.files.filter(file => file.kind === 'document').map(file => ({ path: file.path, version: file.version, document: validateDocument(JSON.parse(file.after)) })) }
  }
  private status(value: Journal): BlockTransferStatus {
    const { key, kind, source, destination, blockIds, files, createdAt, state, error, warnings } = value
    return { key, kind, source, destination, blockIds, files, createdAt, state, ...(error ? { error } : {}), ...(warnings?.length ? { warnings } : {}) }
  }
  private async journal(key: string) {
    const record = await this.read(this.base(key) + '/operation.json', 4 * 1024 * 1024), value = JSON.parse(record.text) as Journal
    if (!value || value.format !== 'rove-block-transfer' || value.schemaVersion !== 1 || value.key !== key || !['copy', 'move'].includes(value.kind)
      || !['pending', 'complete', 'undoing', 'undone'].includes(value.state) || !Number.isFinite(Date.parse(value.createdAt))
      || value.replay !== undefined && typeof value.replay !== 'boolean'
      || !Array.isArray(value.content) || !value.content.length || value.content.length > 10000 || !Array.isArray(value.blockIds)
      || value.blockIds.some(id => typeof id !== 'string' || !id || id.length > 200)) throw new Error('The block transfer recovery record is damaged.')
    blockTransferPath(value.source); blockTransferPath(value.destination)
    const mixed = markdownFile(value.source) || markdownFile(value.destination)
    if (value.content[0]!.path !== value.destination
      || value.content[0]!.kind !== (markdownFile(value.destination) ? 'markdown' : 'document')
      || value.source !== value.destination && value.kind === 'move' && value.content.at(-1)!.path !== value.source
      || (value.kind === 'copy' || value.source === value.destination) && !mixed && value.content.length !== 1
      || value.warnings !== undefined && (!Array.isArray(value.warnings) || value.warnings.length > 100 || value.warnings.some(warning => typeof warning !== 'string' || warning.length > 2000))
      || value.resources !== undefined && (!Array.isArray(value.resources) || value.resources.length > 10000 || value.resources.some(resource => !resource || typeof resource.path !== 'string' || !/^[a-f\d]{64}$/.test(resource.hash)))) throw new Error('The block transfer recovery record is damaged.')
    const paths = new Set<string>()
    for (const row of value.content) {
      if (!row || !['document', 'markdown'].includes(row.kind) || !row.version || !/^[a-f\d]{64}$/.test(row.before) || !/^[a-f\d]{64}$/.test(row.after)
        || paths.has(row.path) || !Number.isSafeInteger(row.links) || row.links < 0) throw new Error('The block transfer recovery record is damaged.')
      if (row.kind === 'document') notePath(row.path); else blockTransferPath(row.path)
      paths.add(row.path)
    }
    value.files = value.content.map(({ path, kind, links }) => ({ path, kind, links }))
    return { value, version: record.version }
  }
  private async snapshot(key: string, index: number, which: 'before' | 'after', hash: string, kind: BlockTransferFile['kind']) {
    const value = await this.read(this.base(key) + '/' + index + '-' + which + '.txt')
    if (digest(value.text) !== hash) throw new Error('The block transfer recovery record is damaged.')
    if (kind === 'document') validateDocument(JSON.parse(value.text))
    return value.text
  }
  async apply(key: string) {
    if (this.prepared?.key !== key) return this.resume(key)
    const { plan, createdAt, source } = this.prepared, base = this.base(key)
    if (Date.now() - Date.parse(createdAt) > 10 * 60 * 1000) throw new Error('The transfer preview expired. Preview the transfer again.')
    const sourceNow = await this.read(source.path)
    if (sourceNow.version !== source.version || sourceNow.text !== source.text) throw new Error('The document changed. Preview the transfer again.')
    if ((plan.kind === 'move' || plan.resources !== undefined) && signature(await this.catalog()) !== this.prepared.catalog) throw new Error('The document library changed. Preview the transfer again.')
    await this.checkResources(this.prepared.resources)
    for (const file of plan.files) {
      const current = await this.read(file.path)
      if (current.version !== file.version || current.text !== file.before) throw new Error('The document changed. Preview the transfer again.')
      await this.target(file.path, true)
    }
    if (!plan.files.length) {
      // An unchanged placement still checks the captured source and catalog,
      // but cannot create an empty recovery journal or a fake save version.
      this.checkPeer?.(); this.prepared = undefined
      return { key, kind: plan.kind, source: plan.source, destination: plan.destination, blockIds: plan.blockIds,
        files: [], createdAt, state: 'complete' as const }
    }
    const value: Journal = { format: 'rove-block-transfer', schemaVersion: 1, key, kind: plan.kind, source: plan.source, destination: plan.destination,
      ...(plan.warnings?.length ? { warnings: plan.warnings } : {}), ...(this.prepared.resources.length ? { resources: this.prepared.resources } : {}),
      blockIds: plan.blockIds, files: plan.files.map(({ path, kind, links }) => ({ path, kind, links })), createdAt, state: 'pending',
      content: plan.files.map(({ path, kind, version, before, after, links }) => ({ path, kind, version, before: digest(before), after: digest(after), links })) }
    const manifest = JSON.stringify(value) + '\n'
    if (Buffer.byteLength(manifest) > 4 * 1024 * 1024) throw new Error('This block transfer exceeds the document library operation limit.')
    for (let index = 0; index < plan.files.length; index++) {
      await this.write(base + '/' + index + '-before.txt', plan.files[index]!.before)
      await this.write(base + '/' + index + '-after.txt', plan.files[index]!.after)
    }
    await this.write(base + '/operation.json', manifest)
    this.prepared = undefined
    return this.resume(key)
  }
  async undo(key: string) {
    const record = await this.journal(key), value = record.value
    if (value.state === 'undone' || value.state === 'undoing') return this.resume(key)
    if (value.state !== 'complete') throw new Error('Finish this block transfer before undoing it.')
    for (const [index, file] of value.content.entries()) {
      const after = await this.snapshot(key, index, 'after', file.after, file.kind)
      if (!this.matches((await this.read(file.path)).text, file.after, after, file.kind, true)) throw new Error('A transferred document changed. Use version history to review earlier content.')
      await this.target(file.path, true)
    }
    value.state = 'undoing'; delete value.error
    await this.write(this.base(key) + '/operation.json', JSON.stringify(value) + '\n', record.version)
    return this.resume(key)
  }
  async redo(key: string) {
    const record = await this.journal(key), value = record.value
    if (value.state === 'pending' && value.replay) return this.resume(key)
    if (value.state !== 'undone') throw new Error('Undo this block transfer before redoing it.')
    await this.checkResources(value.resources)
    for (const [index, file] of value.content.entries()) {
      const before = await this.snapshot(key, index, 'before', file.before, file.kind)
      if (!this.matches((await this.read(file.path)).text, file.before, before, file.kind, true)) throw new Error('A transferred document changed. Use version history to review earlier content.')
      await this.target(file.path, true)
    }
    value.state = 'pending'; value.replay = true; delete value.error
    await this.write(this.base(key) + '/operation.json', JSON.stringify(value) + '\n', record.version)
    return this.resume(key)
  }
  private matches(text: string, hash: string, snapshot: string, kind: BlockTransferFile['kind'], replay: boolean) {
    if (digest(text) === hash) return true
    // Native undo restores content while autosave advances updatedAt. Replaying
    // a journal may accept that same content; initial application and Markdown
    // remain byte-exact. The original history keeps each replaced file's bytes.
    if (!replay || kind !== 'document') return false
    try { return sameDocumentContent(validateDocument(JSON.parse(text)), validateDocument(JSON.parse(snapshot))) }
    catch { return false }
  }
  async resume(key: string): Promise<BlockTransferStatus> {
    const record = await this.journal(key), value = record.value
    if (value.state === 'complete' || value.state === 'undone') return this.status(value)
    const undo = value.state === 'undoing', order = value.content.map((_, index) => index)
    if (undo) order.reverse()
    try {
      if (!undo) await this.checkResources(value.resources)
      // Verify every surviving file and snapshot before advancing a partial edit.
      const snapshots = new Map<number, { before: string; after: string }>()
      for (const index of order) {
        const file = value.content[index]!, current = await this.read(file.path)
        const before = await this.snapshot(key, index, 'before', file.before, file.kind), after = await this.snapshot(key, index, 'after', file.after, file.kind)
        if (!this.matches(current.text, file.before, before, file.kind, undo || value.replay === true) && !this.matches(current.text, file.after, after, file.kind, undo || value.replay === true)) throw new Error('A transferred document changed. Its current content and the transfer originals are retained.')
        if (file.kind === 'document' && validateDocument(JSON.parse(before)).id !== validateDocument(JSON.parse(after)).id) throw new Error('The block transfer recovery record is damaged.')
        await this.target(file.path, true); snapshots.set(index, { before, after })
      }
      for (const index of order) {
        const file = value.content[index]!, current = await this.read(file.path)
        const wanted = undo ? 'before' : 'after', previous = undo ? 'after' : 'before', snapshot = snapshots.get(index)!
        if (this.matches(current.text, file[wanted], snapshot[wanted], file.kind, undo || value.replay === true)) continue
        if (!this.matches(current.text, file[previous], snapshot[previous], file.kind, undo || value.replay === true)) throw new Error('A transferred document changed. Its current content and the transfer originals are retained.')
        await this.remember(file.path, current.version)
        if (!undo) await this.checkResources(value.resources)
        // Recheck published content immediately before the last destructive
        // replacement. A late destination/backlink edit must retain the source.
        if (index === order.at(-1) && order.length > 1) for (const prior of order.slice(0, -1)) {
          const completed = value.content[prior]!
          if (!this.matches((await this.read(completed.path)).text, completed[wanted], snapshots.get(prior)![wanted], completed.kind, undo || value.replay === true))
            throw new Error('A transferred document changed. Its current content and the transfer originals are retained.')
        }
        await this.write(file.path, snapshots.get(index)![undo ? 'before' : 'after'], current.version)
      }
      value.state = undo ? 'undone' : 'complete'; delete value.error
    } catch (error) { value.error = detail(error) }
    try { await this.write(this.base(key) + '/operation.json', JSON.stringify(value) + '\n', record.version) }
    catch (error) { return { ...this.status(value), state: undo ? 'undoing' : 'pending', error: detail(error) } }
    return this.status(value)
  }
  async list(): Promise<{ entries: BlockTransferStatus[]; errors: { path: string; message: string }[] }> {
    const entries: BlockTransferStatus[] = [], errors: { path: string; message: string }[] = []
    const target = await this.target(directory)
    if (!await this.fs.stat(target)) return { entries, errors }
    for (const item of await this.fs.listDir(target)) {
      if (item.type !== 'directory' || !/^[a-f\d-]{36}$/.test(item.name)) continue
      try { entries.push(this.status((await this.journal(item.name)).value)) }
      catch (error) { errors.push({ path: directory + '/' + item.name, message: detail(error) }) }
    }
    return { entries: entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), errors }
  }
  async original(key: string, path: string) {
    const { value } = await this.journal(key), index = value.content.findIndex(file => file.path === path)
    if (index < 0) throw new Error('Choose a document from this block transfer.')
    const file = value.content[index]!
    return { path, text: await this.snapshot(key, index, 'before', file.before, file.kind) }
  }
  async attachments(): Promise<AttachmentReferences> {
    const result: AttachmentReferences = { references: [], errors: [] }
    const target = await this.target(directory)
    if (!await this.fs.stat(target)) return result
    let snapshots = 0, operations = 0
    for (const item of await this.fs.listDir(target)) {
      const base = directory + '/' + item.name
      try {
        if (++operations > 5000) throw new Error('Attachment recovery discovery exceeds its operation limit.')
        const { value } = await this.journal(item.name)
        for (let index = 0; index < value.content.length; index++) for (const which of ['before', 'after'] as const) {
          if (++snapshots > 25000) throw new Error('Attachment recovery discovery exceeds its snapshot limit.')
          const row = value.content[index]!
          await attachmentSnapshot(result, { path: base + '/' + index + '-' + which + '.txt', authoredPath: row.path, kind: row.kind,
            read: () => this.snapshot(item.name, index, which, row[which], row.kind) })
        }
      } catch (error) { result.errors.push({ path: base, message: detail(error) }) }
      if (operations > 5000 || snapshots > 25000) break
    }
    return result
  }
}
