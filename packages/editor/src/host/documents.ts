import { DocumentPublications } from './document-publications.js'
import { PublicationServer, type PublicationListener } from './document-publication-server.js'
import { validatePublicationSettings, type PublicationSettings } from '../shared/document-publication.js'
import { DocumentSharingServer, type DocumentSharingMount } from './document-sharing-server.js'
import { validateDocumentSharingSettings, type DocumentSharingSettings } from '../shared/document-collaboration.js'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, link, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { FsVersion } from '@deepseek-ai/dsh-fs'
import type { AttachmentStore, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import { MAX_DOCUMENT_BYTES, documentText, validateDocument, type NoteAsset, type NoteDocument, type NoteRecord, type NoteSummary } from '../shared/document.js'
import { DocumentIndex } from './library-index.js'
import { MarkdownIndex } from './markdown-index.js'
import { markdownExcludedPaths } from '../shared/markdown-discovery.js'
import { searchDocuments } from '../shared/library-search.js'
import { DocumentFiles } from './document-files.js'
import { notePath, libraryFolders, insideLibrary, type TrashSelectionFile, type TrashSelectionResult } from '../shared/files.js'
import type { HistoryEntry, HistoryRevision, LibraryQuery, LibraryResult } from '../shared/library.js'
import { attachmentMediaType, documentAsset, documentAssetFolder, managedAssetPath } from '../shared/media.js'
import { mapDocumentStrings } from '../shared/document-portability.js'
import { documentLink, parseDocumentLink, type DocumentBacklink, type DocumentBacklinks } from '../shared/document-links.js'
import { libraryReference, resolveLibraryReference, validateLibraryLink, missingMarkdownDestination, type LibraryLinkRequest, type LibraryLinkPreview } from '../shared/markdown-links.js'
import type { DocumentObservation } from '../shared/document-merge.js'
import { AttachmentLibraryReader } from './attachment-library.js'
import { AttachmentRepairs, writeVerifiedAttachment } from './attachment-repair.js'
import { markdownAttachmentReferences, markdownAttachmentUse } from '../shared/markdown-resources.js'
import { MarkdownMoves } from './markdown-moves.js'
import { DocumentAgentRequests } from './document-agent.js'
import { DocumentWebScope } from './document-web.js'
import type { WebRuntime } from '@deepseek-ai/dsh-web'
import { MarkdownReuseFiles } from './markdown-reuse.js'
import type { MarkdownCapture } from '../shared/markdown-reuse.js'
import { SourceHistory } from './source-history.js'
import { FileLocations } from './file-locations.js'
import { DocumentBlockTransfers } from './document-block-transfer.js'
import { MarkdownTrash } from './markdown-trash.js'
import { TrashRetention } from './trash-retention.js'
import { trashRetentionId, type TrashRetentionPreview, type TrashRetentionScope, type RetainedTrashVariant } from '../shared/trash-retention.js'
import { LibraryMoves, type ConfigureMovedFolders } from './library-moves.js'
import { markdownSummary } from '../shared/markdown-library.js'
import { markdownLocation } from '../shared/markdown-relocation.js'
import type { BlockTransferRequest } from '../shared/document-block-transfer.js'
import { attachmentStorage, withAttachmentReferences, type AttachmentLibrary, type AttachmentReferences } from '../shared/attachment-library.js'
import { AttachmentCleanup } from './attachment-cleanup.js'
import type { AttachmentCleanupFile, AttachmentCleanupPreview, AttachmentCleanupResult } from '../shared/attachment-cleanup.js'
import type { AttachmentTrashDeletion, AttachmentTrashPreview, AttachmentTrashDeleted } from '../shared/attachment-cleanup.js'
import { DocumentBundleImports } from './document-bundles.js'
import { DocumentSyncFiles } from './document-sync-files.js'
import { DocumentSync, syncSettingsPatch, validateSyncSettings } from './document-sync.js'
import { validatePropertyDefinitions } from '../shared/property-definitions.js'
import type { SyncSettings } from '../shared/document-sync.js'
import { HistoryRetention, historyNamespace, type HistoryRetentionScope } from './history-retention.js'
import { libraryListing } from './library-scan.js'
import type { HistoryRetentionOptions, HistoryRetentionPreview, HistoryRetentionRecord } from '../shared/history-retention.js'
import type { RetainedVersions, RetainedVersionRequest, RetainedVersionPreview, RetainedVersionRestore, RetainedVersionResult } from '../shared/retained-history.js'
import { DocumentRetention } from './document-retention.js'
import { validateRetentionSettings, type RetentionSettings, type RetentionStatus } from '../shared/document-retention.js'
import { LiveTextAuthority } from './live-text.js'
import type { LiveBlockAuthority } from './live-blocks.js'
import type { CredentialProvider } from '@deepseek-ai/dsh-credentials'
import { DocumentAccess } from './document-access.js'
import { DocumentAccessResources, documentUploadBytes } from './document-access-resources.js'
import { LiveScope, type LiveAccessGuard } from './live-scope.js'
import { documentAccessChanged, documentAccessDenied, documentResourceChanged, documentResourceDenied, documentUploadInvalid, type DocumentAccessInput, type DocumentAccessRole, type DocumentAccessResource, type DocumentAccessUpload } from '../shared/document-access.js'
import type { ProactiveEventInput } from '@rove/runtime'

interface DocumentWrites { generation: number; tail: Promise<unknown>; indexes: Set<{ invalidate(): void }>; libraries: Map<DocumentIndex, () => readonly string[]>; liveText?: LiveTextAuthority; liveBlocks?: Promise<LiveBlockAuthority> }
const documentWrites = (): DocumentWrites => ({ generation: 0, tail: Promise.resolve(), indexes: new Set(), libraries: new Map() })

/** Document domain operations over the original filesystem and immutable attachment providers. */
export class DocumentRepository {
  private libraryRoots: string[] = ['Notes']
  private markdownExclusions: string[] = []
  private readonly index: DocumentIndex
  private readonly markdown: MarkdownIndex
  private readonly files: DocumentFiles
  private readonly repairs: AttachmentRepairs
  private readonly cleanup: AttachmentCleanup
  private readonly markdownMoves: MarkdownMoves
  private readonly markdownReuse: MarkdownReuseFiles
  private readonly locations: FileLocations
  private readonly sourceHistory: SourceHistory
  private readonly historyRetention: HistoryRetention
  private readonly markdownTrash: MarkdownTrash
  private readonly trashRetention: TrashRetention
  private readonly libraryMoves: LibraryMoves
  private readonly blockTransfers: DocumentBlockTransfers
  private readonly bundleImports: DocumentBundleImports
  constructor(private readonly fs: FileSystem, private readonly attachments: AttachmentStore, readonly root: string, private readonly policy?: () => SandboxExecutionPolicy, private readonly writes = documentWrites(), private readonly proactive?: (input: ProactiveEventInput) => void) {
    this.index = new DocumentIndex(fs, async path => { await this.files.local(path); return this.target(path) }, path => this.read(path), () => this.libraryRoots)
    this.writes.indexes.add(this.index)
    this.writes.libraries.set(this.index, () => this.libraryRoots)
    this.markdown = new MarkdownIndex(fs, root, () => this.libraryRoots)
    this.writes.indexes.add(this.markdown)
    this.files = new DocumentFiles(fs, root, path => this.read(path), policy)
    this.locations = new FileLocations(fs, this.files, root)
    this.bundleImports = new DocumentBundleImports(fs, this.files, attachments, root, () => this.libraryRoots)
    this.sourceHistory = new SourceHistory(fs, root, this.files, async () => {
      const [markdown, native] = await Promise.all([this.markdown.catalog(), this.index.catalog()])
      return [...markdown.notes, ...native.notes].map(note => note.summary)
    }, capturedAt => this.libraryMoves.historyLocations(capturedAt))
    this.historyRetention = new HistoryRetention(fs, root, this.files, namespace => this.retentionRecords(namespace))
    this.trashRetention = new TrashRetention(fs, root, this.files, scope => scope === 'restored' ? this.markdownTrash.list(scope) : this.trashEntries())
    this.markdownTrash = new MarkdownTrash(fs, root, this.files, () => this.libraryRoots, async () => {
      const [markdown, native] = await Promise.all([this.markdown.catalog(), this.index.catalog()])
      return [...markdown.notes, ...native.notes].map(note => note.summary)
    }, (from, archive) => this.sourceHistory.copyHistory(from, archive), async (archive, to) => {
      await this.sourceHistory.copyHistory(archive, to); await this.sourceHistory.checkpoint(to)
    })
    this.libraryMoves = new LibraryMoves(fs, root, this.files, async folders => {
      const markdownIndex = folders ? new MarkdownIndex(fs, root, () => folders) : this.markdown
      const nativeIndex = folders ? new DocumentIndex(fs, async path => { await this.files.local(path); return this.target(path) }, path => this.read(path), () => folders) : this.index
      const [markdown, native] = await Promise.all([markdownIndex.catalog(), nativeIndex.catalog()])
      return { markdown: markdown.notes, native: native.notes, errors: [...markdown.errors, ...native.errors] }
    }, () => this.libraryRoots, async (path, version) => {
      if (/\.(md|markdown)$/i.test(path)) { await this.sourceHistory.checkpoint(path, undefined, version); return }
      const record = await this.read(path)
      if (record.version !== version) throw new Error('The file changed. Refresh the move preview.')
      await this.remember(record)
    }, (from, archive) => this.sourceHistory.copyHistory(from, archive), async (archive, to) => {
      await this.sourceHistory.copyHistory(archive, to); await this.sourceHistory.checkpoint(to)
    }, () => this.referenceFolders())
    this.markdownReuse = new MarkdownReuseFiles(fs, root, this.files, async () => {
      const [markdown, native] = await Promise.all([this.markdown.catalog(), this.index.catalog()])
      return { markdown: markdown.notes, summaries: [...markdown.notes, ...native.notes].map(note => note.summary), errors: [...markdown.errors, ...native.errors] }
    }, () => this.libraryRoots)
    this.repairs = new AttachmentRepairs(fs, root, this.files, attachments, path => this.target(path))
    this.cleanup = new AttachmentCleanup(fs, root, this.files, path => this.target(path))
    this.markdownMoves = new MarkdownMoves(fs, root, this.files, async () => {
      const [markdown, native] = await Promise.all([this.markdown.catalog(), this.index.catalog()])
      return { markdown: markdown.notes, native: native.notes, errors: [...markdown.errors, ...native.errors] }
    }, async (path, version) => {
      if (/\.(md|markdown)$/i.test(path)) { await this.sourceHistory.checkpoint(path, undefined, version); return }
      const record = await this.read(path)
      if (record.version !== version) throw new Error('The file changed. Refresh the move preview.')
      await this.remember(record)
    }, (from, to, original, version) => this.sourceHistory.moved(from, to, original, version), () => this.libraryRoots)
    this.blockTransfers = new DocumentBlockTransfers(fs, root, this.files, async () => {
      const [native, markdown] = await Promise.all([this.index.catalog(), this.markdown.catalog()])
      return { native: native.notes, markdown: markdown.notes, errors: [...native.errors, ...markdown.errors] }
    }, async (path, version) => {
      if (/\.(md|markdown)$/i.test(path)) { await this.sourceHistory.checkpoint(path, undefined, version); return }
      const record = await this.read(path)
      if (record.version !== version) throw new Error('The document changed. Preview the transfer again.')
      await this.remember(record)
    })
  }
  setLibraryFolders(value: unknown) {
    const folders = libraryFolders(value)
    if (JSON.stringify(folders) === JSON.stringify(this.libraryRoots)) return
    this.libraryRoots = folders; this.index.invalidate(); this.markdown.invalidate()
  }
  setMarkdownExcludedPaths(value: unknown) {
    const paths = markdownExcludedPaths(value)
    if (JSON.stringify(paths) === JSON.stringify(this.markdownExclusions)) return
    this.markdownExclusions = paths; this.markdown.invalidate()
  }
  syncScope(settings: SyncSettings) {
    const local = new DocumentSyncFiles(this.fs, this.files, this.attachments, this.root, () => this.libraryRoots,
      (path, version, text, kind, signal) => this.serial(async () => {
        signal.throwIfAborted()
        await this.files.local(path, true)
        const target = await this.target(path), before = await this.fs.stat(target)
        if ((before?.version ?? null) !== version) throw new Error('A local file changed during synchronization. Its newer content is retained; synchronize again.')
        if (kind === 'document') {
          if (text !== undefined) validateDocument(JSON.parse(text))
          if (version) await this.remember(await this.read(path))
          signal.throwIfAborted()
          if (text === undefined) { if (version) await this.files.relocate(path, version); return }
          await this.fs.writeText(target, text, version ? { kind: 'replaceIfVersion', version: version as FsVersion } : { kind: 'createIfAbsent' }, signal)
        } else if (text === undefined) {
          if (version) { await this.sourceHistory.checkpoint(path, undefined, version); signal.throwIfAborted(); await this.markdownTrash.capture(path, version) }
        } else { signal.throwIfAborted(); await this.sourceHistory.save(path, text, version) }
      }), path => this.libraryMoves.retainedAttachment(path))
    return new DocumentSync(local, () => this.libraryRoots, settings)
  }
  async validateLibraryFolders(value: unknown) {
    const folders = libraryFolders(value)
    for (const folder of folders) {
      await this.files.local(folder)
      const info = await this.fs.stat(await this.target(folder))
      if (info && info.type !== 'directory') throw new Error('Choose a document folder.')
    }
    return folders
  }
  private creationFolder(path: string) {
    notePath(path, true)
    if (!insideLibrary(path, this.libraryRoots) || this.libraryRoots.some(root => path === root + '/assets' || path.startsWith(root + '/assets/'))) throw new Error('Choose a valid location inside the configured document library.')
    return path
  }
  publicationScope(scope: string, mount: PublicationListener) {
    const files = new DocumentPublications(this.fs, this.files, this.attachments, this.root, scope)
    const server = new PublicationServer(mount, (...args) => this.serial(() => files.read(...args), false), () => files.release())
    let active = true
    const pending = new Set<Promise<unknown>>()
    const guard = (check: () => void) => () => { if (!active) throw new Error('The editor stopped.'); check() }
    const run = <T>(work: () => Promise<T>) => {
      const result = this.serial(async () => { guard(() => {})(); return work() }, false)
      pending.add(result); void result.finally(() => pending.delete(result)).catch(() => undefined)
      return result
    }
    return {
      configure: (settings: PublicationSettings) => server.configure(settings), status: () => server.status(),
      dispose: async () => { active = false; await server.dispose(); await Promise.allSettled(pending); files.release() },
      list: () => run(() => files.list()),
      publish: (input: Parameters<DocumentPublications['publish']>[0], ref: FileAttachmentRef, check: () => void) => run(() => files.publish(input, ref, guard(check))),
      revoke: (id: string, version: string, check: () => void) => run(() => files.revoke(id, version, guard(check))),
      remove: (id: string, version: string, check: () => void) => run(() => files.remove(id, version, guard(check))),
    }
  }
  private serial<T>(work: () => Promise<T>, mutation = true): Promise<T> {
    const result = this.writes.tail.then(async () => { try { return await work() } finally { if (mutation) { this.writes.generation++; for (const index of this.writes.indexes) index.invalidate() } } })
    this.writes.tail = result.catch(() => undefined); return result
  }
  private observeFailure(operation: string, path: string, error: unknown) {
    if (!this.proactive) return
    const message = error instanceof Error ? error.message : String(error)
    if (!message || /aborted|cancelled|canceled/i.test(message)) return
    const conflict = /changed|conflict|stale|version/i.test(message)
    this.proactive({
      type: conflict ? 'editor.document-conflict' : operation === 'save' ? 'editor.save-failed' : 'editor.sync-failed',
      source: 'editor',
      summary: conflict ? 'Document changed outside Rove' : operation === 'save' ? 'Document save failed' : 'Document sync failed',
      detail: message.slice(0, 800),
      workspaceRoot: this.root,
      severity: 'error',
      context: { path: path.slice(0, 4096), operation },
      dedupKey: `editor.${operation}-failed:${path}:${message.slice(0, 240)}`,
    })
  }
  private async target(path: string) {
    if (typeof path !== 'string' || !path.trim() || path.length > 4096) throw new Error('Choose a workspace document path.')
    const root = await this.fs.resolve(this.root), file = await this.fs.resolve(path, { cwd: this.root })
    if (!this.fs.contains(root, file)) throw new Error('The document must stay inside this workspace.')
    return file
  }
  private async read(path: string): Promise<NoteRecord> {
    const file = await this.target(path), before = await this.fs.stat(file)
    if (!before || before.type !== 'file') throw new Error('The document no longer exists.')
    const bytes = await this.fs.readBytes(file, undefined, MAX_DOCUMENT_BYTES)
    const document = validateDocument(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    const after = await this.fs.stat(file)
    if (before.version !== after?.version) throw new Error('The document changed while reading. Open it again.')
    return { path, version: after.version, document }
  }
  open(path: string) { return this.read(path) }
  async observe(input: { path: string; version: string; documentId?: string; createdAt?: string }[]): Promise<DocumentObservation[]> {
    if (!Array.isArray(input) || input.length > 24 || input.some(row => !row || typeof row.path !== 'string' || typeof row.version !== 'string' || !row.version)) throw new Error('Invalid document observation.')
    return Promise.all(input.map(async row => {
      try {
        notePath(row.path)
        const info = await this.fs.stat(await this.target(row.path))
        if (!info && row.documentId && row.createdAt) {
          const candidate = await this.index.resolve(row.documentId).catch(() => undefined)
          if (candidate && candidate.path !== row.path) {
            const record = await this.read(candidate.path)
            if (record.document.id === row.documentId && record.document.createdAt === row.createdAt
              && !await this.fs.stat(await this.target(row.path))) return { ...row, record }
          }
        }
        if (!info || info.type !== 'file') return { ...row, error: 'The disk document is missing. Your version is retained.' }
        if (info.version === row.version) return row
        return { ...row, record: await this.read(row.path) }
      } catch { return { ...row, error: 'The disk document could not be read. Your version is retained.' } }
    }))
  }
  async list(includeMarkdown = false): Promise<{ notes: NoteSummary[]; libraryFolders: string[]; markdown?: NoteSummary[]; folders: string[]; errors: LibraryResult['errors'] }> {
    const roots = this.libraryRoots, exclusions = this.markdownExclusions, generation = this.writes.generation, listing = libraryListing(this.fs)
    const [result, folders, markdown] = await Promise.all([this.index.list(listing), this.files.folders(roots, listing), includeMarkdown ? this.markdown.catalog(listing, exclusions) : undefined])
    if (roots !== this.libraryRoots || exclusions !== this.markdownExclusions || generation !== this.writes.generation) return this.list(includeMarkdown)
    return { ...result, libraryFolders: [...roots], ...(markdown ? { markdown: markdown.notes.map(note => note.summary) } : {}), folders: folders.folders, errors: [...result.errors, ...folders.errors.map(message => ({ path: roots[0]!, message })), ...markdown?.errors ?? []] }
  }
  search(query: LibraryQuery) { return this.index.search(query) }
  searchMarkdownReuse(query: LibraryQuery) { return this.markdownReuse.search(query) }
  openMarkdownReuse(path: string, version?: string) { return this.markdownReuse.open(path, version) }
  createMarkdown(title: string, folder = this.libraryRoots[0]!, check = () => {}) {
    markdownLocation(folder === '.' ? 'Untitled.md' : `${notePath(folder, true)}/Untitled.md`, this.libraryRoots)
    return this.serial(() => this.markdownReuse.createNote(title, folder, check))
  }
  captureMarkdownReuse(input: MarkdownCapture) { const folder = this.libraryRoots[0]!; return this.serial(() => this.markdownReuse.capture(input, folder)) }
  instantiateMarkdownTemplate(path: string, version: string, title: string) { const folder = this.libraryRoots[0]!; return this.serial(() => this.markdownReuse.instantiate(path, version, title, folder)) }
  instantiateConvertedTemplate(source: string, version: string, text: string, title: string) {
    const folder = this.libraryRoots[0]!
    return this.serial(() => this.markdownReuse.convertedTemplate(source, text, title, folder, async () => {
      const record = await this.read(source)
      if (record.version !== version || record.document.reuse !== 'template') throw new Error('The reusable content changed. Select it again to refresh the preview.')
    }))
  }
  prepareMarkdownFragment(path: string, version: string, destination: string) { return this.markdownReuse.fragment(path, version, destination) }
  fileIdentity(path: string, version: string) { return this.locations.capture(path, version) }
  async observeSourceFiles(input: { path: string; version: string; fileIdentity?: string; follow?: boolean }[], read: (path: string) => Promise<{ path: string; text: string; version: string; fileIdentity?: string }>) {
    if (!Array.isArray(input) || input.length > 12 || input.some(row => !row || typeof row.path !== 'string' || typeof row.version !== 'string' || !row.version
      || row.fileIdentity !== undefined && (typeof row.fileIdentity !== 'string' || row.fileIdentity.length > 128))) throw new Error('Invalid file observation.')
    let catalog: ReturnType<MarkdownIndex['catalog']> | undefined
    return Promise.all(input.map(async row => {
      try {
        const info = await this.fs.stat(await this.target(row.path))
        if (!info && row.follow && row.fileIdentity) {
          const result = await (catalog ??= this.markdown.catalog())
          const candidate = await this.locations.find(row.fileIdentity, result.notes.map(note => ({ path: note.summary.path, version: note.version })))
          if (candidate && candidate.path !== row.path) {
            const file = await read(candidate.path)
            if (file.fileIdentity === row.fileIdentity && !await this.fs.stat(await this.target(row.path))) {
              let historyWarning: string | undefined
              try { await this.serial(() => this.sourceHistory.follow(row.path, file.path), false) }
              catch { historyWarning = 'The file moved, but its previous history could not be linked. The original history is retained.' }
              return { ...row, file, ...(historyWarning ? { historyWarning } : {}) }
            }
          }
        }
        if (!info || info.type !== 'file') return { ...row, error: 'The file is missing. Your editor content is retained.' }
        if (info.version === row.version) {
          const fileIdentity = row.follow && !row.fileIdentity ? await this.fileIdentity(row.path, row.version) : undefined
          return fileIdentity ? { ...row, fileIdentity } : row
        }
        return { ...row, file: await read(row.path) }
      } catch { return { ...row, error: 'The file could not be read. Your editor content is retained.' } }
    }))
  }
  saveSourceFile(path: string, text: string, version: string | null) {
    return this.serial(async () => {
      try {
        const result = await this.sourceHistory.save(path, text, version)
        const fileIdentity = await this.fileIdentity(path, result.version)
        return { ...result, ...(fileIdentity ? { fileIdentity } : {}) }
      } catch (error) { this.observeFailure('sync', path, error); throw error }
    })
  }
  private async liveSourceRecord(path: string) {
    notePath(path, true)
    if (!/\.(md|markdown)$/i.test(path)) throw new Error('Live editing supports UTF-8 Markdown up to 1 MiB.')
    await this.files.local(path)
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The file is missing. Your editor content is retained.')
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await this.fs.readBytes(target, undefined, 1024 * 1024))
    if (text.includes('\0')) throw new Error('Live editing supports UTF-8 Markdown up to 1 MiB.')
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error('The file changed while reading. Open it again.')
    return { path, text, version: before.version }
  }
  accessScope(credentials: CredentialProvider) {
    const grants = new DocumentAccess(credentials, this.root), guests = new Set<{ dispose(): Promise<void> }>()
    const resources = new DocumentAccessResources(this.fs, this.files, this.root)
    const owner = new LiveScope((work, mutation) => this.serial(work, mutation), () => {})
    const location = (path: string) => {
      notePath(path, true)
      // Ordinary Markdown can be opened and explicitly shared independently of
      // library discovery. Native documents retain their configured roots.
      if (path.endsWith('.rove.json')) this.creationFolder(documentAssetFolder(path))
    }
    const read = async (path: string) => {
      location(path); await this.files.local(path)
      return path.endsWith('.rove.json') ? { kind: 'native' as const, record: await this.read(path) }
        : { kind: 'markdown' as const, record: await this.liveSourceRecord(path) }
    }
    return {
      list: () => owner.run(() => grants.list(), false),
      previewResources: (path: string, fileVersion: string) => owner.run(async () => {
        const value = await read(path)
        if (value.record.version !== fileVersion) throw new Error(documentResourceChanged)
        const result = await resources.preview(value)
        if ((await this.fs.stat(await this.target(path)))?.version !== fileVersion) throw new Error(documentResourceChanged)
        owner.check(); return result
      }, false),
      replaceResources: (id: string, version: string, fileVersion: string, selected: DocumentAccessResource[], check = () => {}) => owner.run(async () => {
        const grant = (await grants.list()).find(row => row.id === id)
        if (!grant || grant.version !== version) throw new Error(documentAccessChanged)
        const value = await read(grant.path)
        if (value.record.version !== fileVersion || value.kind === 'native' && value.record.document.id !== grant.documentId) throw new Error(documentResourceChanged)
        const captured = await resources.capture(value, selected)
        if ((await this.fs.stat(await this.target(grant.path)))?.version !== fileVersion) throw new Error(documentResourceChanged)
        return grants.replaceResources(id, version, captured, () => { owner.check(); check() })
      }, false),
      create: (input: DocumentAccessInput & { fileVersion: string }, check = () => {}) => owner.run(async () => {
        if (!input || typeof input.fileVersion !== 'string' || !input.fileVersion) throw new Error(documentAccessChanged)
        const value = await read(input.path)
        if (value.record.version !== input.fileVersion) throw new Error(documentAccessChanged)
        if (input.role === 'write') await this.files.assertWritable(input.path)
        const captured = await resources.capture(value, input.resources ?? [])
        if ((await this.fs.stat(await this.target(input.path)))?.version !== input.fileVersion) throw new Error(documentAccessChanged)
        return grants.create({ ...input, ...(input.resources ? { resources: captured } : {}) }, () => { owner.check(); check() }, value.kind === 'native' ? value.record.document.id : undefined)
      }, false),
      update: (id: string, version: string, input: { name: string; role: DocumentAccessRole; hours: number }, check = () => {}) =>
        owner.run(() => grants.update(id, version, input, () => { owner.check(); check() }), false),
      revoke: (id: string, version: string, check = () => {}) =>
        owner.run(() => grants.revoke(id, version, () => { owner.check(); check() }), false),
      remove: (id: string, version: string, check = () => {}) =>
        owner.run(() => grants.remove(id, version, () => { owner.check(); check() }), false),
      guest: (token: string) => {
        owner.check()
        let stopped = false, native: ReturnType<DocumentRepository['liveBlockScope']> | undefined
        const uploads = new Map<Promise<unknown>, AbortController>()
        let resourceIdentity: { path: string; version: string; id: string } | undefined
        const guard: LiveAccessGuard = async (path, role, documentId) => {
          owner.check()
          if (stopped) throw new Error(documentAccessDenied)
          const identity = await grants.authorize(token, path, role, documentId)
          location(path); owner.check()
          if (stopped) throw new Error(documentAccessDenied)
          return identity
        }
        const admitted = async (role: DocumentAccessRole) => {
          if (stopped) throw new Error(documentAccessDenied)
          const grant = await grants.authenticate(token), value = await read(grant.path)
          await guard(grant.path, role, value.kind === 'native' ? value.record.document.id : undefined)
          return { grant, ...value }
        }
        const resourceAdmission = async () => {
          if (stopped) throw new Error(documentAccessDenied)
          const grant = await grants.authenticate(token)
          location(grant.path); await this.files.local(grant.path)
          const info = await this.fs.stat(await this.target(grant.path))
          if (!info || info.type !== 'file') throw new Error(documentAccessDenied)
          let id: string | undefined
          if (grant.documentId) {
            // Media range reads recheck the original file version but do not
            // parse an unchanged rich document for every 512 KiB of playback.
            if (resourceIdentity?.path !== grant.path || resourceIdentity.version !== info.version) {
              const record = await this.read(grant.path)
              resourceIdentity = { path: grant.path, version: record.version, id: record.document.id }
            }
            id = resourceIdentity.id
          }
          await guard(grant.path, 'read', id)
          return grant
        }
        const text = this.liveTextScope(guard)
        const guest = {
          open: () => owner.run(() => admitted('read'), false),
          resources: () => owner.run(async () => (await resourceAdmission()).resources ?? [], false),
          resource: (id: string, offset: number, length: number) => owner.run(async () => {
            await resourceAdmission()
            const allowed = await grants.resource(token, id)
            let result
            try { result = await resources.read(allowed.resource, offset, length) }
            catch { throw new Error(documentResourceDenied) }
            await resourceAdmission()
            await grants.resource(token, id)
            owner.check(); if (stopped) throw new Error(documentAccessDenied)
            return result
          }, false),
          upload: (input: DocumentAccessUpload, data: AsyncIterable<Uint8Array>, signal?: AbortSignal) => {
            if (stopped || uploads.size >= 4) return Promise.reject(new Error(documentAccessDenied))
            const controller = new AbortController(), cancel = () => controller.abort()
            signal?.addEventListener('abort', cancel, { once: true }); if (signal?.aborted) cancel()
            const work = (async () => {
              if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 150 || /[\\/\x00-\x1f\x7f]/.test(input.name) || ['.', '..'].includes(input.name)
                || !Number.isSafeInteger(input.bytes) || input.bytes < 0 || input.bytes > 256 * 1024 * 1024
                || typeof input.mediaType !== 'string' || input.mediaType.length > 128 || !/^[a-z]+\/[a-z0-9.+-]+$/i.test(input.mediaType)) throw new Error(documentUploadInvalid)
              const captured = await owner.run(async () => {
                const value = await admitted('write')
                await this.files.assertWritable(value.grant.path)
                await this.files.assertWritable(documentAssetFolder(value.grant.path) + '/assets')
                return value
              }, false)
              controller.signal.throwIfAborted()
              const ref = await this.attachments.saveFileStream({ name: input.name, data: documentUploadBytes(data, input.bytes, controller.signal), signal: controller.signal })
              return owner.run(async () => {
                const current = await admitted('write')
                if (current.grant.documentId !== captured.grant.documentId || current.grant.path !== captured.grant.path) throw new Error(documentAccessDenied)
                controller.signal.throwIfAborted()
                const folder = documentAssetFolder(current.grant.path)
                await this.files.assertWritable(folder + '/assets')
                const asset = await this.importAsset(ref, input.mediaType, folder), resource = await resources.inspect(asset)
                await guard(current.grant.path, 'write', current.kind === 'native' ? current.record.document.id : undefined)
                controller.signal.throwIfAborted()
                await grants.publishUpload(token, current.grant.path, current.grant.documentId, resource, () => { owner.check(); controller.signal.throwIfAborted(); if (stopped) throw new Error(documentAccessDenied) })
                await guard(current.grant.path, 'write', current.grant.documentId)
                return { asset, resource }
              }, true)
            })()
            uploads.set(work, controller)
            void work.finally(() => { uploads.delete(work); signal?.removeEventListener('abort', cancel) }).catch(() => {})
            return work
          },
          text,
          blocks: async () => {
            owner.check(); if (stopped) throw new Error(documentAccessDenied)
            return native ??= this.liveBlockScope(guard)
          },
          dispose: async () => {
            stopped = true; for (const controller of uploads.values()) controller.abort()
            await Promise.allSettled([...uploads.keys()])
            await Promise.all([text.dispose(), native?.then(access => access.dispose())]); guests.delete(guest)
          },
        }
        guests.add(guest); return guest
      },
      dispose: async () => { await owner.dispose(); await Promise.all([...guests].map(guest => guest.dispose())) },
    }
  }
  liveTextScope(guard?: LiveAccessGuard) {
    // All module instances in a workspace share the original write queue and
    // authority. Library discovery settings do not restrict open source files.
    const authority = this.writes.liveText ??= new LiveTextAuthority({
      run: (work, mutation) => this.serial(work, mutation),
      read: path => this.liveSourceRecord(path),
      version: async path => {
        await this.files.local(path)
        const info = await this.fs.stat(await this.target(path))
        if (!info || info.type !== 'file') throw new Error('The file is missing. Your editor content is retained.')
        return info.version
      },
      writable: path => this.files.assertWritable(path),
      // The authority already holds the repository queue. Re-entering
      // saveSourceFile here would deadlock that same owner.
      save: (path, text, version) => this.sourceHistory.save(path, text, version),
    })
    return authority.scope(guard)
  }
  async liveBlockScope(guard?: LiveAccessGuard) {
    // Load the maintained native schema only when native collaboration is used.
    // Ordinary application startup and Markdown editing do not construct it.
    const authority = await (this.writes.liveBlocks ??= import('./live-blocks.js').then(({ LiveBlockAuthority }) => new LiveBlockAuthority({
      run: (work, mutation) => this.serial(work, mutation),
      read: async path => { notePath(path); await this.files.local(path); return this.read(path) },
      version: async path => {
        await this.files.local(path)
        const file = await this.fs.stat(await this.target(path))
        if (!file || file.type !== 'file') throw new Error('The document no longer exists.')
        return file.version
      },
      writable: path => this.files.assertWritable(path),
      save: (path, document, version) => this.saveRecord(path, document, version),
    })))
    return authority.scope(guard)
  }
  sourceFileHistory(path: string, offset?: number) { return this.sourceHistory.list(path, offset) }
  sourceFileRevision(path: string, key: string) { return this.sourceHistory.revision(path, key) }
  checkpointSourceFile(path: string, text?: string, version?: string) { return this.serial(() => this.sourceHistory.checkpoint(path, text, version)) }
  prepareSourceRestore(input: Parameters<SourceHistory['prepareRestore']>[0]) { return this.serial(() => this.sourceHistory.prepareRestore(input)) }
  private async retentionRecords(namespace: string): Promise<HistoryRetentionRecord[]> {
    if (namespace.startsWith('.rove/documents/file-history/')) return this.sourceHistory.retentionNamespace(namespace)
    const id = /^\.rove\/documents\/history\/([a-f\d-]{36})$/.exec(namespace)?.[1]
    if (!id) throw new Error('Invalid history revision.')
    await this.files.local(namespace)
    const target = await this.target(namespace), records: HistoryRetentionRecord[] = []
    if (!await this.fs.stat(target)) return records
    for (const item of await this.fs.listDir(target)) {
      if (!/^[a-f\d]{64}\.json$/.test(item.name)) continue
      if (records.length >= 10000) throw new Error('File history exceeds 10000 snapshots. Earlier snapshots remain on disk.')
      const path = namespace + '/' + item.name
      await this.files.local(path)
      const record = await this.read(path)
      if (record.document.id !== id) throw new Error('History document identity does not match.')
      records.push({ key: item.name.slice(0, -5), title: record.document.title, capturedAt: record.document.updatedAt, files: [{ path, version: record.version }] })
    }
    return records
  }
  private async retentionScopeForPath(path: string): Promise<HistoryRetentionScope> {
    if (historyNamespace(path)) return this.historyRetention.scope(path)
    if (/\.(md|markdown)$/i.test(path)) return this.sourceHistory.retention(path)
    const record = await this.read(path), namespace = '.rove/documents/history/' + record.document.id
    return { path: record.path, namespace, records: await this.retentionRecords(namespace) }
  }
  previewHistoryRetention(path: string, options: HistoryRetentionOptions) { return this.serial(async () => this.historyRetention.preview(await this.retentionScopeForPath(path), options), false) }
  retainedHistories(offset?: number) { return this.serial(() => this.historyRetention.list(offset), false) }
  retainedHistoryVersions(namespace: string, offset = 0) { return this.serial(async (): Promise<RetainedVersions> => {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid document search page.')
    const { records } = await this.historyRetention.scope(namespace)
    records.sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt) || a.key.localeCompare(b.key))
    return { entries: records.slice(offset, offset + 50).map(({ key, title, capturedAt }) => ({ key, title, capturedAt })), total: records.length }
  }, false) }
  private retainedDestination(namespace: string, destination: string) {
    if (!historyNamespace(namespace)) throw new Error('Invalid history revision.')
    if (namespace.includes('/file-history/')) markdownLocation(destination, this.libraryRoots)
    else { notePath(destination); this.creationFolder(destination.slice(0, destination.lastIndexOf('/'))) }
  }
  private async retainedVersion(input: RetainedVersionRequest): Promise<RetainedVersionPreview> {
    this.retainedDestination(input.namespace, input.destination)
    if (!/^[a-f\d]{64}$/.test(input.key)) throw new Error('Invalid history revision.')
    const { namespace, key, destination } = input, path = namespace + '/' + key + '.json'
    await this.files.local(path)
    if (namespace.includes('/file-history/')) {
      const revision = await this.sourceHistory.retainedRevision(namespace, key, destination)
      const version = createHash('sha256').update(JSON.stringify([revision.version, destination, revision.text])).digest('hex')
      return { namespace, key, destination, version, kind: 'markdown', title: markdownSummary(destination, revision.text).title,
        capturedAt: revision.capturedAt, text: revision.text, originalText: revision.originalText, unresolved: revision.unresolved }
    }
    const revision = await this.read(path)
    if (revision.document.id !== namespace.split('/').at(-1)) throw new Error('History document identity does not match.')
    const document = await this.libraryMoves.relocateHistoricalAssets(revision.document, path)
    const originalText = new TextDecoder('utf-8', { fatal: true }).decode(await this.fs.readBytes(await this.target(path), undefined, MAX_DOCUMENT_BYTES))
    if ((await this.fs.stat(await this.target(path)))?.version !== revision.version) throw new Error('The history revision changed. Preview it again.')
    const version = createHash('sha256').update(JSON.stringify([revision.version, destination, document])).digest('hex')
    return { namespace, key, destination, version, kind: 'native', title: document.title, capturedAt: document.updatedAt, document, originalText, unresolved: [] }
  }
  previewRetainedVersion(input: RetainedVersionRequest) { return this.serial(() => this.retainedVersion(input), false) }
  restoreRetainedVersion(input: RetainedVersionRestore, check = () => {}) { return this.serial(async (): Promise<RetainedVersionResult> => {
    check()
    const preview = await this.retainedVersion(input)
    if (preview.version !== input.version) throw new Error('The history revision changed. Preview it again.')
    await this.files.local(input.destination, true)
    if (await this.fs.lstat(input.destination, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
    check()
    const record = preview.kind === 'markdown'
      ? await this.markdownReuse.createRecoveredNote(input.destination, preview.text, check)
      : await this.createRecord(preview.title, preview.document, input.destination.slice(0, input.destination.lastIndexOf('/')), input.destination, check)
    return { kind: preview.kind, path: record.path, version: record.version }
  }) }
  cleanHistory(preview: HistoryRetentionPreview, selected: string[], check: () => void = () => {}) { return this.serial(async () => this.historyRetention.apply(await this.retentionScopeForPath(preview.path), preview, selected, check)) }
  pendingHistoryCleanup() { return this.serial(() => this.historyRetention.pending(), false) }
  resumeHistoryCleanup(key: string, check: () => void = () => {}) { return this.serial(() => this.historyRetention.resume(key, check)) }
  retentionScope(settings: RetentionSettings) { return new DocumentRetention(this, settings) }
  async runRetention(settings: RetentionSettings, active: () => void,
    progress: (value: Pick<RetentionStatus, 'historyVersions' | 'trashEntries' | 'bytes' | 'protectedTrash' | 'restoredEntries' | 'protectedRestored'>) => void) {
    validateRetentionSettings(settings)
    const roots = this.libraryRoots, result = { historyVersions: 0, trashEntries: 0, restoredEntries: 0, bytes: 0, protectedTrash: 0, protectedRestored: 0, more: false, error: '' }
    const check = () => { active(); if (roots !== this.libraryRoots) throw new Error('Library folders changed. Run automatic cleanup again.') }
    if (!settings.historyEnabled && !settings.trashEnabled && !settings.restoredEnabled) return result
    const ready = async () => {
      check()
      const [history, trash] = await Promise.all([this.historyRetention.pending(), this.trashRetention.pending()])
      if (history.errors.length || trash.errors.length) throw new Error('Resolve damaged cleanup records before automatic cleanup.')
      if (history.entries.length || trash.entries.length) throw new Error('Review interrupted cleanup before automatic cleanup.')
    }
    await this.serial(ready, false)
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0))
    if (settings.historyEnabled) {
      const listing = libraryListing(this.fs)
      const [native, markdown] = await Promise.all([this.index.catalog(listing), this.markdown.catalog(listing)])
      check()
      if (native.errors.length || markdown.errors.length) throw new Error('The document library could not be fully checked. Resolve its errors before automatic cleanup.')
      const paths = settings.historyAllLocations ? await this.serial(() => this.historyRetention.namespaces(), false)
        : [...new Set([...native.notes, ...markdown.notes].map(note => note.summary.path))].sort()
      for (const path of paths) {
        let more = true
        while (more) {
          check()
          if (result.historyVersions >= 1000) { result.more = true; break }
          const batch = await this.serial(async () => {
            await ready()
            const scope = await this.retentionScopeForPath(path)
            const preview = await this.historyRetention.preview(scope, { olderThanDays: settings.historyDays, keepLatest: settings.keepLatest })
            check()
            if (!preview.entries.length) return { deleted: [], bytes: 0, more: false, error: undefined }
            const selected = preview.entries.slice(0, 1000 - result.historyVersions).map(row => row.key)
            const value = await this.historyRetention.apply(scope, preview, selected, check)
            return { ...value, more: preview.remaining > 0 || selected.length < preview.entries.length }
          })
          result.historyVersions += batch.deleted.length; result.bytes += batch.bytes; more = batch.more
          if (batch.error) { result.error = batch.error; return result }
          progress(result); await pause()
        }
        if (result.more) break
      }
    }
    for (const scope of ['trash', 'restored'] as const) {
      if (!(scope === 'trash' ? settings.trashEnabled : settings.restoredEnabled)) continue
      const count = scope === 'trash' ? 'trashEntries' : 'restoredEntries', protectedCount = scope === 'trash' ? 'protectedTrash' : 'protectedRestored'
      let more = true
      while (more) {
        check()
        if (result[count] >= 1000) { result.more = true; break }
        const batch = await this.serial(async () => {
          await ready()
          const preview = await this.trashRetention.preview(scope === 'trash' ? settings.trashDays : settings.restoredDays, true, scope)
          check()
          const selected = preview.entries.slice(0, 1000 - result[count]).map(trashRetentionId)
          const value = selected.length ? await this.trashRetention.apply(preview, selected, check, true)
            : { deleted: [], bytes: 0, error: undefined }
          return { ...value, more: preview.remaining > 0 || selected.length < preview.entries.length, protected: preview.requiresReview ?? 0 }
        })
        result[count] += batch.deleted.length; result.bytes += batch.bytes; result[protectedCount] = batch.protected; more = batch.more
        if (batch.error) { result.error = batch.error; return result }
        progress(result); await pause()
      }
    }
    check(); return result
  }
  async searchLibrary(query: LibraryQuery): Promise<LibraryResult> {
    searchDocuments({ notes: [], errors: [] }, query)
    const roots = this.libraryRoots, exclusions = this.markdownExclusions, generation = this.writes.generation, listing = libraryListing(this.fs)
    const [notes, markdown] = await Promise.all([this.index.catalog(listing), this.markdown.catalog(listing, exclusions)])
    if (roots !== this.libraryRoots || exclusions !== this.markdownExclusions || generation !== this.writes.generation) return this.searchLibrary(query)
    return searchDocuments({ notes: [...notes.notes, ...markdown.notes], errors: [...notes.errors, ...markdown.errors] }, query)
  }
  async resolveLink(id: string) {
    const summary = await this.index.resolve(id), record = await this.read(summary.path)
    if (record.document.id !== id) throw new Error('The linked document changed while opening. Try again.')
    return record
  }
  async resolveLibraryLink(input: LibraryLinkRequest) {
    validateLibraryLink(input)
    const [native, markdown] = await Promise.all([this.index.catalog(), this.markdown.catalog()])
    return resolveLibraryReference(input, [...native.notes, ...markdown.notes].map(note => note.summary))
  }
  async previewLibraryLink(input: LibraryLinkRequest): Promise<LibraryLinkPreview> {
    validateLibraryLink(input)
    const roots = this.libraryRoots
    const [native, markdown] = await Promise.all([this.index.catalog(), this.markdown.catalog()])
    const summaries = [...native.notes, ...markdown.notes].map(note => note.summary)
    // Ambiguous identities throw here; they must never become creation offers.
    const link = libraryReference(input, summaries), summary = link && summaries.find(note => note.id === link.documentId)
    if (link && summary) return { kind: 'existing', target: { ...link, summary } }
    const path = missingMarkdownDestination(input)
    if (!path) throw new Error('The linked document is unavailable or its identity is ambiguous. Check the library and Trash.')
    markdownLocation(path, roots)
    await this.files.local(path, true)
    if (await this.fs.lstat(path, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
    if (native.errors.length || markdown.errors.length) throw new Error('The library could not be fully checked. Resolve its warnings before creating a linked note.')
    const [nativeTrash, markdownTrash] = await Promise.all([this.files.trash(), this.markdownTrash.list()])
    if (nativeTrash.errors.length || markdownTrash.errors.length) throw new Error('Trash could not be fully checked. Open Trash before creating a linked note.')
    const deleted = [...nativeTrash.entries, ...markdownTrash.entries].filter(entry => !entry.completedPath).map(entry => ({ id: entry.documentId, path: entry.originalPath, title: entry.title, excerpt: '', tags: [], updatedAt: entry.deletedAt }))
    const trashed = libraryReference(input, deleted)
    if (deleted.some(note => note.path === path || note.id === trashed?.documentId)) throw new Error('This note is in Trash. Restore it from Trash instead of creating a replacement.')
    if (roots !== this.libraryRoots) throw new Error('Library folders changed. Preview the link again.')
    return { kind: 'missing', path }
  }
  createLinkedMarkdown(input: LibraryLinkRequest, path: string, check = () => {}) {
    return this.serial(async () => {
      check()
      const preview = await this.previewLibraryLink(input)
      if (preview.kind !== 'missing' || preview.path !== path) throw new Error('The linked destination changed. Open the link again.')
      return this.markdownReuse.createLinkedNote(path, check)
    })
  }
  async backlinks(id: string, offset = 0, limit = 50): Promise<DocumentBacklinks> {
    documentLink({ documentId: id })
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new Error('Invalid document links page.')
    const [native, markdown] = await Promise.all([this.index.catalog(), this.markdown.catalog()])
    const summaries = [...native.notes, ...markdown.notes].map(note => note.summary)
    const references: DocumentBacklink[] = native.notes.flatMap(note => note.references.filter(link => link.documentId === id).map(link => ({ ...link, source: note.summary })))
    const errors = [...native.errors, ...markdown.errors]
    for (const note of markdown.notes) for (const link of note.references) {
      try {
        const target = libraryReference({ from: note.summary.path, href: link.href, wiki: link.wiki }, summaries)
        if (target?.documentId === id) references.push({ ...target, source: note.summary, sourceBlockId: 'markdown:' + link.from, excerpt: link.excerpt, sourceOffset: link.from, sourceText: link.sourceText })
      } catch (error) { if (!errors.some(row => row.path === note.summary.path)) errors.push({ path: note.summary.path, message: error instanceof Error ? error.message : String(error) }) }
    }
    references.sort((a, b) => b.source.updatedAt.localeCompare(a.source.updatedAt) || a.source.path.localeCompare(b.source.path) || (a.sourceOffset ?? 0) - (b.sourceOffset ?? 0) || a.sourceBlockId.localeCompare(b.sourceBlockId))
    return { references: references.slice(offset, offset + limit), total: references.length, errors }
  }
  folders() { return this.files.folders(this.libraryRoots) }
  previewMarkdownMove(path: string, version: string, destination: string) { return this.serial(() => this.markdownMoves.preview(path, version, destination), false) }
  previewExternalFolder(from: string, to: string) { return this.serial(() => this.libraryMoves.previewExternalFolder(from, to), false) }
  previewExternalMove(from: string, to: string, version: string, rebase: boolean) { return this.serial(() => this.libraryMoves.previewExternal({ from, to, rebase }, version), false) }
  previewLibraryMove(paths: string[], folder: string) { return this.serial(() => this.libraryMoves.preview(paths, folder), false) }
  previewFolderMove(from: string, to: string) { return this.serial(() => this.libraryMoves.previewFolder(from, to), false) }
  previewAttachmentRename(path: string, version: string, name: string) { return this.serial(async () => {
    const inventory = await this.readAttachmentLibrary()
    if (!inventory.entries.some(entry => entry.path === path && entry.status === 'present' && entry.version === version)) throw new Error('The attachment changed. Refresh the attachment library.')
    return this.libraryMoves.previewAttachmentRename(path, version, name)
  }, false) }
  applyLibraryMove(key: string, configure?: ConfigureMovedFolders) { return this.serial(() => this.libraryMoves.apply(key, configure)) }
  resumeLibraryMove(key: string, configure?: ConfigureMovedFolders) { return this.serial(() => this.libraryMoves.resume(key, configure)) }
  libraryMoveRecoveries() { return this.serial(() => this.libraryMoves.recoveries(), false) }
  libraryMoveOriginal(key: string, index: number) { return this.serial(() => this.libraryMoves.original(key, index), false) }
  libraryMoveCaptured(key: string, index: number, offset: number, length: number) { return this.serial(() => this.libraryMoves.captured(key, index, offset, length), false) }
  folderMoveOriginal(key: string, index: number, captured: boolean, offset: number, length: number) { return this.serial(() => this.libraryMoves.folderOriginal(key, index, captured, offset, length), false) }
  applyMarkdownMove(key: string) { return this.serial(() => this.markdownMoves.apply(key)) }
  resumeMarkdownMove(key: string) { return this.serial(() => this.markdownMoves.resume(key)) }
  markdownMoveRecoveries() { return this.serial(() => this.markdownMoves.recoveries(), false) }
  markdownMoveOriginal(key: string, index: number) { return this.serial(() => this.markdownMoves.original(key, index), false) }
  markdownMoveCaptured(key: string, offset: number, length: number) { return this.serial(() => this.markdownMoves.captured(key, offset, length), false) }
  previewBlockTransfer(request: BlockTransferRequest) { return this.serial(() => this.blockTransfers.preview(request), false) }
  inspectBlockTransfer(key: string) { return this.serial(() => this.blockTransfers.inspect(key), false) }
  guardedBlockTransfer(key: string, action: 'apply' | 'undo' | 'redo' | 'resume', check: () => void) { return this.serial(() => this.blockTransfers.guarded(key, action, check)) }
  applyBlockTransfer(key: string) { return this.serial(() => this.blockTransfers.apply(key)) }
  resumeBlockTransfer(key: string) { return this.serial(() => this.blockTransfers.resume(key)) }
  undoBlockTransfer(key: string) { return this.serial(() => this.blockTransfers.undo(key)) }
  redoBlockTransfer(key: string) { return this.serial(() => this.blockTransfers.redo(key)) }
  blockTransferHistory() { return this.serial(() => this.blockTransfers.list(), false) }
  blockTransferOriginal(key: string, path: string) { return this.serial(() => this.blockTransfers.original(key, path), false) }
  attachmentLibrary(paths: string[] = []) { return this.serial(() => this.readAttachmentLibrary(paths), false) }
  importBundle(ref: FileAttachmentRef, folder: string, check?: () => void) {
    this.creationFolder(folder)
    return this.serial(() => this.bundleImports.start(ref, folder, check))
  }
  resumeBundleImport(key: string, check?: () => void) { return this.serial(() => this.bundleImports.resume(key, check)) }
  bundleImportRecoveries() { return this.serial(() => this.bundleImports.list(), false) }
  private referenceFolders() { return [...new Set([...this.writes.libraries.values()].flatMap(read => [...read()]))].sort() }
  private async readAttachmentLibrary(paths: string[] = []): Promise<AttachmentLibrary> {
    const folders = this.referenceFolders()
    const markdown = await new MarkdownIndex(this.fs, this.root, () => folders).catalog()
    const scan = (path: string, read: () => Promise<AttachmentReferences>) => read().catch(error => ({ references: [], errors: [{ path, message: error instanceof Error ? error.message : String(error) }] }))
    const scans = await Promise.all([
      scan('.rove/documents/file-history', () => this.sourceHistory.attachments()),
      scan('.rove/documents/markdown-trash', () => this.markdownTrash.attachments()),
      scan('.rove/documents/library-moves', () => this.libraryMoves.attachments()),
      scan('.rove/documents/file-moves', () => this.markdownMoves.attachments()),
      scan('.rove/documents/block-transfers', () => this.blockTransfers.attachments()),
    ])
    const references = [...scans.flatMap(scan => scan.references), ...markdown.notes.flatMap(note => markdownAttachmentReferences(note.summary.path, note.text).map(reference => ({ reference, use: markdownAttachmentUse(note.summary.path, note.summary.title, reference, 'document') })))]
    const recovery = await this.repairs.list()
    const trash = await this.cleanup.list()
    const imports = await this.bundleImports.list()
    for (const entry of recovery.entries) {
      const url = 'rove-asset:' + encodeURIComponent(entry.originalPath) + '#' + encodeURIComponent(entry.mediaType)
      references.push({ reference: { ...documentAsset(url)!, url, blockIds: [] }, use: {
        documentId: '', title: entry.name, path: '.rove/documents/attachment-recovery/' + entry.key, source: 'history', blockIds: [], recovery: true,
      } })
    }
    for (const entry of trash.entries) {
      const url = 'rove-asset:' + encodeURIComponent(entry.path) + '#' + encodeURIComponent(entry.mediaType)
      references.push({ reference: { ...documentAsset(url)!, url, blockIds: [] }, use: { documentId: '', title: entry.name,
        path: '.rove/documents/attachment-trash/' + entry.key, source: 'trash', blockIds: [], recovery: true } })
    }
    const library = await new AttachmentLibraryReader(this.fs, this.root, path => this.target(path), path => this.read(path), folders).scan(references, paths)
    const result = { ...library, folders, recoveries: recovery.entries, trash: trash.entries, errors: [...library.errors, ...recovery.errors, ...trash.errors, ...markdown.errors, ...scans.flatMap(scan => scan.errors),
      ...imports.errors, ...imports.entries.map(entry => ({ path: entry.folder, message: 'Resume the linked bundle import before cleaning attachments.' }))] }
    try { return await this.libraryMoves.relocateAttachmentInventory(result) }
    catch (error) { result.errors.push({ path: '.rove/documents/library-moves', message: error instanceof Error ? error.message : String(error) }); return result }
  }
  private async unusedAttachments(references: AttachmentReferences) {
    const library = withAttachmentReferences(await this.readAttachmentLibrary(), references)
    if (attachmentStorage(library).incomplete) throw new Error('The attachment review is incomplete. Resolve its warnings before cleaning files.', { cause: library.errors })
    const candidates = library.entries.filter(entry => {
      try { return entry.status === 'present' && !entry.uses.length && library.folders!.includes(managedAssetPath(entry.path).folder) }
      catch { return false }
    })
    return { candidates, folders: library.folders ?? [] }
  }
  previewAttachmentCleanup(references: AttachmentReferences, signal: AbortSignal): Promise<AttachmentCleanupPreview> { return this.serial(async () => {
    signal.throwIfAborted()
    const { candidates, folders } = await this.unusedAttachments(references), files: AttachmentCleanupFile[] = []
    let bytes = 0
    for (const entry of candidates) {
      if (files.length >= 100 || bytes + entry.bytes! > 512 * 1024 * 1024) break
      signal.throwIfAborted()
      const observed = await this.cleanup.inspect(entry.path)
      if (observed.version !== entry.version) throw new Error('The attachment changed. Review unused files again.')
      files.push({ path: entry.path, name: entry.name, mediaType: entry.mediaType, ...observed })
      bytes += observed.bytes
    }
    return { files, folders, remaining: candidates.length - files.length }
  }, false) }
  cleanAttachments(selection: AttachmentCleanupFile[], references: AttachmentReferences, signal: AbortSignal): Promise<AttachmentCleanupResult> { return this.serial(async () => {
    if (!Array.isArray(selection) || !selection.length || selection.length > 100 || new Set(selection.map(file => file.path)).size !== selection.length
      || selection.reduce((sum, file) => sum + file.bytes, 0) > 512 * 1024 * 1024) throw new Error('Choose up to 100 attachments totaling no more than 512 MiB.')
    signal.throwIfAborted()
    const { candidates } = await this.unusedAttachments(references)
    for (const file of selection) {
      if (!candidates.some(entry => entry.path === file.path && entry.version === file.version)) throw new Error('An attachment is in use or changed. Review unused files again.')
      await this.cleanup.verify(file)
    }
    const result: AttachmentCleanupResult = { moved: [] }
    for (const file of selection) {
      try {
        signal.throwIfAborted()
        const fresh = await this.unusedAttachments(references)
        if (!fresh.candidates.some(entry => entry.path === file.path && entry.version === file.version)) throw new Error('An attachment is in use or changed. Review unused files again.')
        result.moved.push(await this.cleanup.capture(file, signal))
      } catch (error) { result.error = error instanceof Error ? error.message : String(error); break }
    }
    return result
  }) }
  attachmentTrash() { return this.serial(() => this.cleanup.list(), false) }
  private async disposableAttachmentTrash(references: AttachmentReferences) {
    const library = withAttachmentReferences(await this.readAttachmentLibrary(), references)
    if (attachmentStorage(library).incomplete) throw new Error('The attachment review is incomplete. Resolve its warnings before cleaning files.', { cause: library.errors })
    const entries = library.trash ?? [], candidates = entries.filter(entry => {
      const directory = '.rove/documents/attachment-trash/' + entry.key
      return !library.entries.some(asset => (asset.path === entry.path || asset.path.startsWith(directory + '/'))
        && asset.uses.some(use => !(use.recovery && use.source === 'trash' && use.path === directory)))
    })
    return { candidates, protected: entries.length - candidates.length }
  }
  previewAttachmentTrashDeletion(olderThanDays: number, references: AttachmentReferences, signal: AbortSignal): Promise<AttachmentTrashPreview> { return this.serial(async () => {
    if (!Number.isSafeInteger(olderThanDays) || olderThanDays < 0 || olderThanDays > 36500) throw new Error('Choose a valid attachment retention age.')
    signal.throwIfAborted()
    const result = await this.disposableAttachmentTrash(references), cutoff = Date.now() - olderThanDays * 86400000
    const candidates = result.candidates.filter(entry => Date.parse(entry.createdAt) <= cutoff), entries: AttachmentTrashDeletion[] = []
    let bytes = 0
    for (const entry of candidates) {
      signal.throwIfAborted()
      const observed = await this.cleanup.deletionPreview(entry.key), size = observed.copies.reduce((sum, copy) => sum + copy.bytes, 0)
      if (entries.length >= 100 || bytes + size > 1024 * 1024 * 1024) break
      entries.push(observed); bytes += size
    }
    return { entries, protected: result.protected, remaining: candidates.length - entries.length }
  }, false) }
  deleteAttachmentTrash(selection: AttachmentTrashDeletion[], references: AttachmentReferences, signal: AbortSignal): Promise<AttachmentTrashDeleted> { return this.serial(async () => {
    if (!Array.isArray(selection) || !selection.length || selection.length > 100 || new Set(selection.map(entry => entry.key)).size !== selection.length
      || selection.some(entry => !Array.isArray(entry.copies) || entry.copies.length > 3)
      || selection.flatMap(entry => entry.copies).reduce((sum, copy) => sum + copy.bytes, 0) > 1024 * 1024 * 1024) throw new Error('Choose up to 100 Trash entries totaling no more than 1 GiB.')
    signal.throwIfAborted()
    const { candidates } = await this.disposableAttachmentTrash(references)
    for (const entry of selection) {
      if (!candidates.some(candidate => candidate.key === entry.key)) throw new Error('Retained attachments are in use. Review attachment Trash again.')
      await this.cleanup.verifyDeletion(entry)
    }
    const result: AttachmentTrashDeleted = { deleted: [], bytes: 0 }
    for (const entry of selection) {
      try {
        signal.throwIfAborted()
        if (!(await this.disposableAttachmentTrash(references)).candidates.some(candidate => candidate.key === entry.key)) throw new Error('Retained attachments are in use. Review attachment Trash again.')
        result.bytes += await this.cleanup.deleteCopies(entry, signal); result.deleted.push(entry.key)
      } catch (error) { result.error = error instanceof Error ? error.message : String(error); break }
    }
    return result
  }) }
  restoreAttachmentTrash(key: string, variant: 'reviewed' | 'captured') { return this.serial(() => this.cleanup.restore(key, variant)) }
  attachmentTrashFile(key: string, variant: 'reviewed' | 'captured', offset: number, length: number) { return this.cleanup.read(key, variant, offset, length) }
  inspectAsset(path: string) { return this.repairs.inspect(path) }
  repairAsset(path: string, version: string, digest: string, ref: FileAttachmentRef, mediaType: string) { return this.serial(() => this.repairs.repair(path, version, digest, ref, mediaType), false) }
  resumeAssetRepair(key: string) { return this.serial(() => this.repairs.resume(key), false) }
  preservedAsset(key: string, offset: number, length: number) { return this.repairs.read(key, offset, length) }
  async restoreAsset(path: string, ref: FileAttachmentRef, mediaType: string) {
    await this.assetTarget(path)
    const asset = managedAssetPath(path)
    if (ref?.attachmentId !== 'sha256:' + asset.digest || ref.name !== asset.name) throw new Error('Choose the original attachment. Its contents must match the missing file.')
    await this.files.assertWritable(path)
    // The existing verified, no-replace publication refuses occupied/corrupt files.
    return this.importAsset(ref, mediaType, asset.folder)
  }
  async createFolder(path: string) { this.creationFolder(path); return this.serial(() => this.files.createFolder(path)) }
  private async trashEntries() {
    const [native, markdown] = await Promise.all([this.files.trash(), this.markdownTrash.list()])
    return { entries: [...native.entries, ...markdown.entries].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)), errors: [...native.errors, ...markdown.errors] }
  }
  trash() { return this.serial(() => this.trashEntries(), false) }
  previewTrashRetention(olderThanDays: number, scope?: TrashRetentionScope) { return this.serial(() => this.trashRetention.preview(olderThanDays, false, scope), false) }
  cleanTrash(preview: TrashRetentionPreview, selected: string[], check: () => void = () => {}) { return this.serial(() => this.trashRetention.apply(preview, selected, check)) }
  pendingTrashCleanup() { return this.serial(() => this.trashRetention.pending(), false) }
  resumeTrashCleanup(key: string, check: () => void = () => {}) { return this.serial(() => this.trashRetention.resume(key, check)) }
  restoreMarkdownTrash(key: string, version: string, destination?: string) { return this.serial(async () => { await this.trashRetention.assertRestorable('markdown', key); return this.markdownTrash.restore(key, version, destination) }) }
  capturedMarkdownTrash(key: string, offset: number, length: number) { return this.markdownTrash.captured(key, offset, length) }
  retainedMarkdownTrash(key: string, variant: RetainedTrashVariant, offset: number, length: number, version: string) {
    if (typeof version !== 'string' || !version) throw new Error('Review retained document copies before downloading.')
    return this.markdownTrash.retained(key, variant, offset, length, version)
  }
  private async trashSelectionFiles(paths: string[]): Promise<TrashSelectionFile[]> {
    if (!Array.isArray(paths) || !paths.length || paths.length > 100 || paths.some(path => typeof path !== 'string') || new Set(paths).size !== paths.length)
      throw new Error('Select between 1 and 100 different documents.')
    const result: TrashSelectionFile[] = []
    for (const path of paths) {
      await this.files.local(path, true)
      if (/\.(md|markdown)$/i.test(path)) {
        const record = await this.markdownTrash.source(path), summary = markdownSummary(path, record.text)
        result.push({ path, version: record.version, documentId: summary.id, title: summary.title, kind: 'markdown' })
      } else {
        notePath(path); const record = await this.read(path)
        result.push({ path, version: record.version, documentId: record.document.id, title: record.document.title, kind: 'document' })
      }
    }
    return result
  }
  previewTrashSelection(paths: string[]) { return this.serial(() => this.trashSelectionFiles(paths), false) }
  trashSelection(selection: TrashSelectionFile[]) { return this.serial(async (): Promise<TrashSelectionResult> => {
    if (!Array.isArray(selection) || selection.some(file => !file || typeof file.path !== 'string')) throw new Error('Select between 1 and 100 different documents.')
    const current = await this.trashSelectionFiles(selection.map(file => file.path))
    if (current.some((file, index) => file.version !== selection[index]?.version || file.documentId !== selection[index]?.documentId || file.kind !== selection[index]?.kind))
      throw new Error('The file changed. Refresh the document selection.')
    const result: TrashSelectionResult = { removed: [], errors: [] }
    for (const file of current) {
      try {
        if (file.kind === 'markdown') { await this.sourceHistory.checkpoint(file.path, undefined, file.version); await this.markdownTrash.capture(file.path, file.version) }
        else { const record = await this.read(file.path); if (record.version !== file.version) throw new Error('The file changed. Refresh the document selection.'); await this.remember(record); await this.files.relocate(file.path, file.version) }
        result.removed.push({ path: file.path, documentId: file.documentId })
      } catch (error) { result.errors.push({ path: file.path, message: error instanceof Error ? error.message : String(error) }) }
    }
    return result
  }) }
  relocate(path: string, version: string, destination: string) { return this.serial(async () => {
    const previous = await this.read(path)
    if (previous.version !== version) throw new Error('The document changed outside this editor. Your changes are retained.')
    await this.remember(previous)
    return this.files.relocate(path, version, destination)
  }) }
  trashDocument(path: string, version: string) { return this.serial(async () => {
    const previous = await this.read(path)
    if (previous.version !== version) throw new Error('The document changed outside this editor. Your changes are retained.')
    await this.remember(previous)
    await this.files.relocate(path, version); return null
  }) }
  restoreTrash(key: string, version: string, destination?: string) { return this.serial(async () => { await this.trashRetention.assertRestorable('document', key); return this.files.restore(key, version, destination) }) }
  async create(title: string, content?: unknown, folder = this.libraryRoots[0]!): Promise<NoteRecord> {
    this.creationFolder(folder)
    return this.serial(() => this.createRecord(title, content, folder))
  }
  private async createRecord(title: string, content: unknown, folder: string, destination?: string, check = () => {}): Promise<NoteRecord> {
    notePath(folder, true)
    const now = new Date().toISOString(), id = randomUUID()
    const original = content === undefined ? undefined : structuredClone(validateDocument(content))
    const source = original && mapDocumentStrings(original, value => {
      const target = parseDocumentLink(value)
      return target?.documentId === original.id ? documentLink({ ...target, documentId: id }) : value
    })
    const document: NoteDocument = { ...source, format: 'rove-document', schemaVersion: 1, id, title: String(title || 'Untitled').slice(0, 500), createdAt: now, updatedAt: now,
      blocks: source?.blocks ?? [{ id: randomUUID(), type: 'paragraph', props: {}, content: [] }], tags: source?.tags ?? [], properties: source?.properties ?? {} }
    const slug = document.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 70) || 'Untitled'
    const path = destination ?? `${folder}/${slug}-${id.slice(0, 8)}.rove.json`
    // An explicitly supplied policy also guards this native operation; callers
    // without one retain the original filesystem provider's content-write policy.
    await this.files.local(path, this.policy !== undefined)
    const target = await this.target(path)
    check()
    const result = await this.fs.writeText(target, JSON.stringify(document, null, 2) + '\n', { kind: 'createIfAbsent' })
    return { path, version: result.version, document }
  }
  private async assetTarget(path: string) {
    const asset = managedAssetPath(path)
    await this.files.local(path)
    const target = await this.target(path), assets = await this.target(asset.folder + '/assets')
    if (!this.fs.contains(assets, target)) throw new Error('The attachment must stay inside the assets directory.')
    return target
  }
  private async verifyAsset(path: string, ref: FileAttachmentRef) {
    const target = await this.assetTarget(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || before.size !== ref.bytes) throw new Error('The local attachment has changed.')
    const hash = createHash('sha256')
    for (let offset = 0; offset < ref.bytes;) {
      const chunk = await this.fs.readByteRange(target, { offset, length: Math.min(512 * 1024, ref.bytes - offset) })
      if (!chunk.length) throw new Error('Attachment read ended early.')
      offset += chunk.length; hash.update(chunk)
    }
    if (hash.digest('hex') !== ref.attachmentId.slice(7) || before.version !== (await this.fs.stat(target))?.version) throw new Error('The local attachment has changed.')
  }
  save(path: string, value: unknown, version: string): Promise<NoteRecord> {
    return this.serial(() => this.saveRecord(path, value, version))
  }
  private async saveRecord(path: string, value: unknown, version: string): Promise<NoteRecord> {
    try {
      if (!version || typeof version !== 'string') throw new Error('Read a document version before saving.')
      const document = structuredClone(validateDocument(value)), previous = await this.read(path)
      if (previous.document.id !== document.id || previous.document.createdAt !== document.createdAt) throw new Error('Document identity cannot be replaced.')
      if (previous.version !== version) throw new Error('The document changed outside this editor. Your changes are retained.')
      // Keep a durable prior version before publication; original guarded write still owns the race.
      await this.remember(previous)
      document.updatedAt = new Date().toISOString()
      const result = await this.fs.writeText(await this.target(path), JSON.stringify(document, null, 2) + '\n', { kind: 'replaceIfVersion', version: version as FsVersion })
      return { path, version: result.version, document }
    } catch (error) { this.observeFailure('save', path, error); throw error }
  }
  private async remember(previous: NoteRecord) {
    const history = `.rove/documents/history/${previous.document.id}/${createHash('sha256').update(previous.version).digest('hex')}.json`
    const target = await this.target(history)
    if (!await this.fs.stat(target)) await this.fs.writeText(target, JSON.stringify(previous.document, null, 2) + '\n', { kind: 'createIfAbsent' })
  }
  private historyPath(id: string, key: string) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid history revision.')
    return `.rove/documents/history/${id}/${key}.json`
  }
  async history(path: string): Promise<{ entries: HistoryEntry[]; errors: string[] }> {
    const current = await this.read(path), directory = await this.target(`.rove/documents/history/${current.document.id}`)
    if (!await this.fs.stat(directory)) return { entries: [], errors: [] }
    const entries: HistoryEntry[] = [], errors: string[] = []
    for (const item of await this.fs.listDir(directory)) {
      if (item.type !== 'file' || !/^[a-f0-9]{64}\.json$/.test(item.name)) continue
      const key = item.name.slice(0, -5)
      try {
        const revision = await this.read(this.historyPath(current.document.id, key))
        if (revision.document.id !== current.document.id) throw new Error('History document identity does not match.')
        entries.push({ key, version: revision.version, title: revision.document.title, updatedAt: revision.document.updatedAt, excerpt: documentText(revision.document.blocks).slice(0, 160) })
      } catch (error) { errors.push(key + ': ' + String(error)) }
    }
    return { entries: entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.key.localeCompare(b.key)), errors }
  }
  async historyRevision(path: string, key: string): Promise<HistoryRevision> {
    const current = await this.read(path), revision = await this.read(this.historyPath(current.document.id, key)), document = await this.libraryMoves.relocateHistoricalAssets(revision.document, this.historyPath(current.document.id, key))
    if (document.id !== current.document.id || document.createdAt !== current.document.createdAt) throw new Error('History document identity does not match.')
    return { key, version: revision.version, title: document.title, updatedAt: document.updatedAt, excerpt: documentText(document.blocks).slice(0, 160), document }
  }
  restoreRevision(path: string, key: string, historyVersion: string, version: string) {
    return this.serial(async () => {
      const previous = await this.historyRevision(path, key)
      if (previous.version !== historyVersion) throw new Error('The history revision changed. Preview it again.')
      // Restore is an ordinary guarded save, so the displaced current version is retained.
      return this.saveRecord(path, previous.document, version)
    })
  }
  /** Assets are immutable local files, streamed from the original verified attachment store. */
  async importAsset(ref: FileAttachmentRef, mediaType: string, folder = this.libraryRoots[0]!): Promise<NoteAsset> {
    notePath(folder, true)
    if (!ref || !/^sha256:[a-f0-9]{64}$/.test(ref.attachmentId) || !Number.isSafeInteger(ref.bytes) || ref.bytes < 0 || ref.bytes > 256 * 1024 * 1024) throw new Error('Choose an attachment up to 256 MiB.')
    const name = (String(ref.name || 'attachment').replace(/[\\/\x00-\x1f]/g, '_').slice(0, 150) || 'attachment').replace(/^\.{1,2}$/, 'attachment')
    const path = `${folder}/assets/${ref.attachmentId.slice(7)}/${name}`, target = await this.assetTarget(path)
    const existing = await this.fs.stat(target)
    if (!existing) {
      await this.files.assertWritable(path)
      const diskPath = this.fs.processPath(target)
      if (this.fs.processPathFromHostPath(diskPath) !== diskPath) throw new Error('This filesystem does not expose local attachment publication.')
      await mkdir(dirname(diskPath), { recursive: true })
      const verified = await this.assetTarget(path)
      if (verified.targetKey !== target.targetKey) throw new Error('The attachment directory changed.')
      const staging = join(dirname(diskPath), '.' + randomUUID() + '.upload')
      try {
        await writeVerifiedAttachment(this.attachments, ref, staging)
        try { await link(staging, diskPath) } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error }
      } finally { await unlink(staging).catch(() => undefined) }
    }
    // Deduplication must never trust an existing file solely because its name is a digest.
    await this.verifyAsset(path, ref)
    const mime = attachmentMediaType(name, typeof mediaType === 'string' ? mediaType : '')
    return { path, name, mediaType: mime, bytes: ref.bytes }
  }
  async asset(path: string, offset: number, length: number) {
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid attachment read.')
    const target = await this.retainedAssetTarget(path, true), info = await this.fs.stat(target)
    if (!info || info.type !== 'file' || (info.size ?? 0) > 256 * 1024 * 1024) throw new Error('Attachment unavailable.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    if (info.version !== (await this.fs.stat(target))?.version) throw new Error('The local attachment has changed.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: info.size ?? bytes.byteLength, version: info.version }
  }
  async sourceAsset(path: string, offset: number, length: number) {
    if (typeof path !== 'string' || !attachmentMediaType(path, '').startsWith('image/') || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid workspace image read.')
    const target = await this.retainedAssetTarget(path), info = await this.fs.stat(target)
    if (!info || info.type !== 'file' || (info.size ?? 0) > 32 * 1024 * 1024) throw new Error('Choose a workspace image up to 32 MiB.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    if (info.version !== (await this.fs.stat(target))?.version) throw new Error('The local attachment has changed.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: info.size ?? bytes.byteLength, version: info.version }
  }
  async sourceResource(path: string, offset: number, length: number) {
    if (typeof path !== 'string' || path.startsWith('/') || /[\\\x00-\x1f]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')
      || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error('Invalid workspace attachment read.')
    const target = await this.retainedAssetTarget(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || (before.size ?? 0) > 256 * 1024 * 1024) throw new Error('Attachment unavailable.')
    if (attachmentMediaType(path, '').startsWith('image/') && (before.size ?? 0) > 32 * 1024 * 1024) throw new Error('Choose a workspace image up to 32 MiB.')
    const bytes = await this.fs.readByteRange(target, { offset, length })
    if (before.version !== (await this.fs.stat(target))?.version) throw new Error('The local attachment has changed.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: before.size ?? bytes.byteLength, version: before.version }
  }
  private async retainedAssetTarget(path: string, managed = false) {
    const target = await (managed ? this.assetTarget(path) : this.target(path))
    if (await this.fs.stat(target)) return target
    const retained = await this.libraryMoves.retainedAttachment(path)
    return retained ? this.target(retained) : target
  }
}

export class DocumentService {
  readonly selectionRequests = new DocumentAgentRequests()
  agentScope(root: string) { return this.selectionRequests.scope(root) }
  private readonly repositories = new Map<string, { writes: DocumentWrites; scopes: Map<string, DocumentRepository> }>()
  constructor(private readonly fs: FileSystem, private readonly attachments: AttachmentStore, private readonly policy: () => SandboxExecutionPolicy, private readonly web: () => Pick<WebRuntime, 'fetch'> | undefined = () => undefined, private readonly publicationMount?: PublicationListener, private readonly credentials?: CredentialProvider, private readonly sharingMount?: DocumentSharingMount, private readonly proactive?: (input: ProactiveEventInput) => void) {}
  sharingScope(access: ReturnType<DocumentRepository['accessScope']>) {
    return new DocumentSharingServer(access, this.sharingMount ?? (async () => { throw new Error('Document sharing could not start. Check the port and try again.') }))
  }
  validateSharingSettings(value: DocumentSharingSettings) { validateDocumentSharingSettings(value) }
  accessScope(root: string, scope: string) {
    if (!this.credentials) throw new Error(documentAccessDenied)
    return this.forWorkspace(root, scope).accessScope(this.credentials)
  }
  publicationScope(root: string, scope: string) {
    return this.forWorkspace(root, scope).publicationScope(scope, this.publicationMount ?? (async () => { throw new Error('The reading-link server is unavailable.') }))
  }
  validatePublicationSettings(value: PublicationSettings) { validatePublicationSettings(value) }
  webScope() { return new DocumentWebScope(this.web, this.attachments) }
  validateSyncSettings(value: SyncSettings) { validateSyncSettings(value) }
  validateRetentionSettings(value: RetentionSettings) { validateRetentionSettings(value) }
  validatePropertyDefinitions(value: unknown) { validatePropertyDefinitions(value) }
  validateMarkdownExcludedPaths(value: unknown) { markdownExcludedPaths(value) }
  syncSettingsPatch(previous: SyncSettings, value: Partial<SyncSettings>) { return syncSettingsPatch(previous, value) }
  forWorkspace(root: string, scope = '') {
    let workspace = this.repositories.get(root)
    if (!workspace) { workspace = { writes: documentWrites(), scopes: new Map() }; this.repositories.set(root, workspace) }
    let repository = workspace.scopes.get(scope)
    if (!repository) { repository = new DocumentRepository(this.fs, this.attachments, root, this.policy, workspace.writes, this.proactive); workspace.scopes.set(scope, repository) }
    return repository
  }
  blockTransferScope(root: string, scope: string) {
    const repository = this.repositories.get(root)?.scopes.get(scope)
    if (!repository) throw new Error('The document changed. Preview the transfer again.')
    return repository
  }
}
