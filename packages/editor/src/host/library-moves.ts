import { createHash, randomUUID } from 'node:crypto'
import { chmod, link, mkdir, rename, stat } from 'node:fs/promises'
import type { FileSystem, FsVersion } from '@deepseek-ai/dsh-fs'
import { DocumentFiles } from './document-files.js'
import { insideLibrary, libraryFolders, notePath } from '../shared/files.js'
import { MAX_DOCUMENT_BYTES, validateDocument, documentText, type NoteSummary, type NoteDocument } from '../shared/document.js'
import { markdownFile, markdownSummary, MARKDOWN_LIBRARY_BYTES } from '../shared/markdown-library.js'
import { applyLinkEdits, markdownLocation, rewriteLibraryMarkdown, rewriteLibraryNative, rewriteFolderNative } from '../shared/markdown-relocation.js'
import type { LibraryMoveFile, LibraryMoveLocation, LibraryMovePreview, LibraryMoveRecovery, LibraryMoveResult, ExternalMarkdownMove } from '../shared/library-moves.js'
import type { AttachmentLibrary, AttachmentReferences } from '../shared/attachment-library.js'
import { resourceUrl } from '../shared/markdown-resources.js'
import { attachmentSnapshot } from './attachment-snapshots.js'
import { FolderMoveTree, type FolderTree } from './folder-move-tree.js'
import { documentAsset, managedAssetPath } from '../shared/media.js'

interface Catalog { markdown: { summary: NoteSummary; text: string; version: string }[]; native: { summary: NoteSummary; version: string }[]; errors: { path: string; message: string }[] }
interface Identity { dev: string; ino: string; size: string; mtime: string }
interface FileRow extends LibraryMoveFile { version: string; before: string; after: string; identity?: Identity }
interface Journal extends LibraryMoveRecovery { format: 'rove-library-move'; schemaVersion: 1; content: FileRow[]; libraryFolders: string[]; referenceFolders?: string[]; referenceCatalog?: string; tree?: FolderTree; nextLibraryFolders?: string[]; effectiveAt?: string; externalCatalog?: string; externalTree?: FolderTree }
export type ConfigureMovedFolders = (before: readonly string[], after: readonly string[], commit: boolean) => Promise<void>
const directory = '.rove/documents/library-moves', limit = Math.max(MAX_DOCUMENT_BYTES, MARKDOWN_LIBRARY_BYTES)
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)
const diskStat = (path: string) => stat(path, { bigint: true })
const identity = (value: Awaited<ReturnType<typeof diskStat>>): Identity => ({ dev: String(value.dev), ino: String(value.ino), size: String(value.size), mtime: String(value.mtimeNs) })
const sameIdentity = (a: Identity, b: Identity) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtime === b.mtime
const occupied = 'A file or folder already exists at that location.'
const changed = 'The file changed. Refresh the move preview.'
const damaged = 'The library move recovery record is damaged.'
// Each editor retains its own 16-root settings contract. Shared attachment
// references may span more roots, each validated by that original contract.
function referenceFolders(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length) throw new Error(damaged)
  return [...new Set(value.map(folder => libraryFolders([folder])[0]!))].sort()
}
const catalogVersion = (catalog: Catalog) => hash(JSON.stringify([...catalog.native, ...catalog.markdown].map(note => [note.summary.path, note.version]).sort((a, b) => a[0]!.localeCompare(b[0]!))))

/** Reviewed mixed-document organization through the original file and policy
 * owners. Each published destination and captured source remains recoverable. */
export class LibraryMoves {
  private prepared?: Journal
  private readonly verifiedAttachments = new Map<string, string>()
  private readonly trees: FolderMoveTree
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles,
    private readonly catalog: (folders?: readonly string[]) => Promise<Catalog>, private readonly libraries: () => readonly string[],
    private readonly remember: (path: string, version: string) => Promise<void>,
    private readonly archive: (from: string, to: string) => Promise<void>, private readonly restoreHistory: (from: string, to: string) => Promise<void>,
    private readonly referenceLibraries: () => readonly string[] = libraries) { this.trees = new FolderMoveTree(fs, root, files) }
  private base(key: string) { if (typeof key !== 'string' || !/^[a-f\d-]{36}$/.test(key)) throw new Error(damaged); return directory + '/' + key }
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private async read(path: string, maxBytes = limit) {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The file is missing. Your editor content is retained.')
    const bytes = await this.fs.readBytes(target, undefined, maxBytes), text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (text.includes('\0')) throw new Error('Binary files cannot be edited.')
    const after = await this.fs.stat(target)
    if (before.version !== after?.version) throw new Error(changed)
    return { text, version: after.version }
  }
  private async write(path: string, text: string, version?: string) {
    return this.fs.writeText(await this.target(path, true), text, version ? { kind: 'replaceIfVersion', version: version as FsVersion } : { kind: 'createIfAbsent' })
  }
  private location(path: string, kind: string, roots: readonly string[]) {
    if (kind === 'markdown') markdownLocation(path, roots)
    else if (kind === 'document') notePath(path)
    else throw new Error(damaged)
  }
  private previewValue(value: LibraryMoveRecovery): LibraryMovePreview {
    return { key: value.key, locations: value.locations, files: value.files, unresolved: value.unresolved, ...(value.folder ? { folder: value.folder } : {}), ...(value.attachment ? { attachment: value.attachment } : {}), ...(value.external ? { external: value.external } : {}) }
  }
  private async externalAvailable(external: ExternalMarkdownMove) {
    if (external.folder) { notePath(external.from, true); notePath(external.to, true) }
    else { markdownLocation(external.from, this.libraries()); markdownLocation(external.to, this.libraries()) }
    if (external.from === external.to || typeof external.rebase !== 'boolean') throw new Error('Choose the missing former Markdown location.')
    await this.target(external.from); await this.target(external.to, true)
    if (await this.fs.lstat(external.from, { cwd: this.root })) throw new Error('The former file location is occupied. Its links were kept unchanged.')
    if ((await this.fs.lstat(external.to, { cwd: this.root }))?.type !== (external.folder ? 'directory' : 'file')) throw new Error(changed)
  }
  async previewExternal(external: ExternalMarkdownMove, version: string): Promise<LibraryMovePreview> {
    await this.externalAvailable(external)
    const roots = libraryFolders(this.libraries()), catalog = await this.catalog(), source = catalog.markdown.find(note => note.summary.path === external.to)
    if (!source || !version || source.version !== version) throw new Error(changed)
    if (catalog.errors.some(error => !catalog.markdown.some(note => note.summary.path === error.path))) throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    return this.prepare([], catalog, roots, undefined, undefined, undefined, external)
  }
  private externalFolder(tree: FolderTree): ExternalMarkdownMove {
    return { from: tree.to, to: tree.from, rebase: true, folder: { bytes: tree.bytes,
      entries: tree.entries.map(row => ({ from: row.destination, to: row.path, kind: row.kind })) } }
  }
  private async repairCatalog(tree?: FolderTree) {
    const catalog = await this.catalog()
    if (tree) for (const entry of tree.entries) {
      if (entry.kind !== 'file' || /(?:^|\/)assets\/[a-f\d]{64}\//.test(entry.path)) continue
      if (markdownFile(entry.path) && !catalog.markdown.some(note => note.summary.path === entry.path)) {
        const value = await this.read(entry.path, MARKDOWN_LIBRARY_BYTES)
        catalog.markdown.push({ summary: markdownSummary(entry.path, value.text), ...value })
      } else if (entry.path.endsWith('.rove.json') && !catalog.native.some(note => note.summary.path === entry.path)) {
        const value = await this.read(entry.path), document = validateDocument(JSON.parse(value.text))
        catalog.native.push({ summary: { id: document.id, path: entry.path, title: document.title, updatedAt: document.updatedAt, tags: document.tags, excerpt: documentText(document.blocks).slice(0, 180) }, version: value.version })
      }
    }
    return catalog
  }
  async previewExternalFolder(from: string, to: string): Promise<LibraryMovePreview> {
    // Inspect the already-moved tree in reverse; its former location is read-only.
    const tree = await this.trees.preview(to, from, 'directory', false), external = this.externalFolder(tree)
    await this.externalAvailable(external)
    const catalog = await this.repairCatalog(tree)
    if (catalog.errors.length) throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    return this.prepare([], catalog, libraryFolders(this.libraries()), undefined, undefined, undefined, external, tree)
  }
  async previewAttachmentRename(path: string, version: string, name: string): Promise<LibraryMovePreview> {
    if (typeof name !== 'string' || !name || name.includes('/') || name.length > 150) throw new Error('Choose a valid attachment file name.')
    notePath(name, true)
    const roots = libraryFolders(this.libraries()), parent = path.slice(0, path.lastIndexOf('/') + 1), tree = await this.trees.preview(path, parent + name, 'file')
    if (!version || tree.entries[0]!.version !== version) throw new Error(changed)
    const references = referenceFolders(this.referenceLibraries()), catalog = await this.catalog(references)
    if (catalog.errors.length) throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    if ([...catalog.native, ...catalog.markdown].some(note => note.summary.path === path)) throw new Error('Use document organization to rename a document.')
    if (/(?:^|\/)assets\/[a-f\d]{64}\//.test(path) && tree.entries[0]!.digest !== managedAssetPath(path).digest) throw new Error('Repair the attachment before renaming its file.')
    return this.prepare([], catalog, roots, tree, roots, references)
  }
  async preview(paths: string[], folder: string): Promise<LibraryMovePreview> {
    if (!Array.isArray(paths) || !paths.length || paths.length > 100 || paths.some(path => typeof path !== 'string') || new Set(paths).size !== paths.length)
      throw new Error('Select between 1 and 100 different documents.')
    const roots = libraryFolders(this.libraries())
    notePath(folder, true); await this.target(folder, true)
    const folderInfo = await this.fs.lstat(folder, { cwd: this.root })
    if (folderInfo && folderInfo.type !== 'directory') throw new Error('Choose a document folder.')
    const catalog = await this.catalog(), summaries = [...catalog.markdown, ...catalog.native].map(note => note.summary)
    if (catalog.errors.some(error => !catalog.markdown.some(note => note.summary.path === error.path))) throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    const locations: LibraryMoveLocation[] = []
    for (const from of paths) {
      const summary = summaries.find(note => note.path === from)
      if (!summary) throw new Error('The file changed. Refresh the document selection.')
      const kind = markdownFile(from) ? 'markdown' : 'document', to = folder + '/' + from.split('/').at(-1)!
      this.location(from, kind, roots); this.location(to, kind, roots)
      if (kind === 'document' && !insideLibrary(to, roots)) throw new Error('Choose a valid location inside the configured document library.')
      if (from === to) continue
      if (locations.some(row => row.to.toLowerCase() === to.toLowerCase())) throw new Error('Selected documents have the same file name. Choose separate destinations.')
      if (await this.fs.lstat(to, { cwd: this.root })) throw new Error(occupied)
      await this.target(from, true); await this.target(to, true)
      locations.push({ from, to, kind, documentId: summary.id, title: summary.title })
    }
    if (!locations.length) throw new Error('Choose a different file location.')
    return this.prepare(locations, catalog, roots)
  }
  async previewFolder(from: string, to: string): Promise<LibraryMovePreview> {
    const roots = libraryFolders(this.libraries()), tree = await this.trees.preview(from, to), catalog = await this.catalog()
    if (catalog.errors.length) throw new Error('Some documents could not be read. Resolve the library errors before moving with link updates.')
    const mapped = (path: string) => path === from || path.startsWith(from + '/') ? to + path.slice(from.length) : path
    let nextRoots = roots.map(mapped)
    // Explicit directory operations include documents omitted from default
    // discovery (for example a hidden note); managed asset payloads remain opaque.
    for (const entry of tree.entries) {
      if (entry.kind !== 'file' || /(?:^|\/)assets\/[a-f\d]{64}\//.test(entry.path)) continue
      if (markdownFile(entry.path) && !catalog.markdown.some(note => note.summary.path === entry.path)) {
        const value = await this.read(entry.path, MARKDOWN_LIBRARY_BYTES)
        catalog.markdown.push({ summary: markdownSummary(entry.path, value.text), ...value })
      } else if (entry.path.endsWith('.rove.json') && !catalog.native.some(note => note.summary.path === entry.path)) {
        const value = await this.read(entry.path), document = validateDocument(JSON.parse(value.text))
        catalog.native.push({ summary: { id: document.id, path: entry.path, title: document.title, updatedAt: document.updatedAt, tags: document.tags, excerpt: documentText(document.blocks).slice(0, 180) }, version: value.version })
      }
    }
    const summaries = [...catalog.markdown, ...catalog.native].map(note => note.summary), locations: LibraryMoveLocation[] = []
    for (const entry of tree.entries) {
      const summary = summaries.find(note => note.path === entry.path)
      if (!summary) continue
      const kind = markdownFile(entry.path) ? 'markdown' : 'document'
      if (kind === 'document' && !insideLibrary(entry.destination, nextRoots)) nextRoots = [...nextRoots, to]
      locations.push({ from: entry.path, to: entry.destination, kind, documentId: summary.id, title: summary.title })
    }
    nextRoots = libraryFolders([...new Set(nextRoots)])
    return this.prepare(locations, catalog, roots, tree, nextRoots)
  }
  private async prepare(locations: LibraryMoveLocation[], catalog: Catalog, roots: string[], tree?: FolderTree, nextRoots?: string[], references?: string[], external?: ExternalMarkdownMove, externalTree?: FolderTree) {
    const formerPaths = new Map(externalTree?.entries.map(row => [row.path, row.destination]) ?? (external ? [[external.to, external.from]] : []))
    const summaries = [...catalog.markdown.map(note => formerPaths.has(note.summary.path) ? markdownSummary(formerPaths.get(note.summary.path)!, note.text) : note.summary), ...catalog.native.map(note => ({ ...note.summary, path: formerPaths.get(note.summary.path) ?? note.summary.path }))]
    if (new Set(summaries.map(note => note.id)).size !== summaries.length) throw new Error('The folder contains duplicate document identities. Resolve them before moving.')
    const map = new Map(externalTree ? externalTree.entries.map(row => [row.destination, row.path]) : tree ? tree.entries.map(row => [row.path, row.destination]) : external ? [[external.from, external.to]] : locations.map(row => [row.from, row.to])), content: FileRow[] = [], unresolved: string[] = []
    for (const note of catalog.markdown) {
      const path = note.summary.path, moved = formerPaths.has(path)
      const result = rewriteLibraryMarkdown(moved && external!.rebase ? formerPaths.get(path)! : path, note.text, map, summaries)
      if (moved || map.has(path) || result.edits.length) content.push({ path, destination: external ? path : map.get(path) ?? path, kind: 'markdown', version: note.version, before: note.text, after: result.text, links: result.edits.length, edits: result.edits })
      unresolved.push(...result.unresolved.map(href => path + ': ' + href))
    }
    for (const note of catalog.native) {
      const path = note.summary.path, record = await this.read(path)
      if (record.version !== note.version) throw new Error(changed)
      const result = tree || externalTree ? rewriteFolderNative(validateDocument(JSON.parse(record.text)), map) : { ...rewriteLibraryNative(validateDocument(JSON.parse(record.text)), map), assets: 0, assetChanges: [] }
      const count = result.changes.length + result.assets
      if (formerPaths.has(path) || map.has(path) || count) {
        if (count) result.document.updatedAt = new Date().toISOString()
        content.push({ path, destination: map.get(path) ?? path, kind: 'document', version: record.version, before: record.text,
          after: count ? JSON.stringify(result.document, null, 2) + '\n' : record.text, links: count, ...(external ? { references: result.changes, ...(externalTree ? { assets: result.assetChanges } : {}) } : {}) })
      }
    }
    if (external && !content.some(row => row.links)) throw new Error('No links need updating for this former location.')
    if (content.length > 10000 || content.reduce((bytes, row) => bytes + Buffer.byteLength(row.before) + Buffer.byteLength(row.after), 0) > 128 * 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
    for (const row of content) {
      if (!(tree ?? externalTree)?.entries.some(entry => entry.path === row.path)) this.location(row.path, row.kind, references ?? roots)
      await this.target(row.path, true)
      if (Buffer.byteLength(row.after) > (row.kind === 'markdown' ? MARKDOWN_LIBRARY_BYTES : MAX_DOCUMENT_BYTES)) throw new Error('The updated document would exceed its file size limit.')
    }
    if (JSON.stringify(roots) !== JSON.stringify(this.libraries())) throw new Error(changed)
    if (references && JSON.stringify(references) !== JSON.stringify(referenceFolders(this.referenceLibraries()))) throw new Error(changed)
    const attachment = tree?.entries.length === 1 && tree.entries[0]?.kind === 'file'
    const value: Journal = { format: 'rove-library-move', schemaVersion: 1, key: randomUUID(), locations,
      files: content.map(({ path, destination, kind, links, edits, references, assets }) => ({ path, destination, kind, links, ...(edits ? { edits } : {}), ...(references ? { references } : {}), ...(assets ? { assets } : {}) })),
      unresolved: [...new Set(unresolved)], content, ...(external ? { external, externalCatalog: catalogVersion(catalog), ...(externalTree ? { externalTree } : {}) } : {}), libraryFolders: roots, createdAt: new Date().toISOString(), state: 'pending',
      ...(references ? { referenceFolders: references, referenceCatalog: catalogVersion(catalog) } : {}),
      ...(tree ? { tree, nextLibraryFolders: nextRoots, ...(attachment ? { attachment: { from: tree.from, to: tree.to, bytes: tree.bytes } } : { folder: { from: tree.from, to: tree.to, bytes: tree.bytes, libraryFolders: nextRoots!, entries: tree.entries.map(row => ({ path: row.path, destination: row.destination, kind: row.kind, bytes: row.kind === 'file' ? Number(row.identity.size) : 0 })) } }) } : {}) }
    if (Buffer.byteLength(JSON.stringify(this.previewValue(value))) > 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
    this.prepared = value
    return structuredClone(this.previewValue(value))
  }
  private async journal(key: string) {
    const record = await this.read(this.base(key) + '/operation.json', 4 * 1024 * 1024), value = JSON.parse(record.text) as Journal
    if (value.format !== 'rove-library-move' || value.schemaVersion !== 1 || value.key !== key || !['pending', 'complete'].includes(value.state) || !Number.isFinite(Date.parse(value.createdAt))
      || !Array.isArray(value.locations) || !value.tree && !value.external && !value.locations.length || value.locations.length > (value.tree ? 10000 : 100) || !Array.isArray(value.content) || !value.tree && !value.content.length || value.content.length > 10000
      || !Array.isArray(value.unresolved) || value.unresolved.some(part => typeof part !== 'string')) throw new Error(damaged)
    const roots = libraryFolders(value.libraryFolders), paths = new Set<string>(), destinations = new Set<string>()
    if (value.externalTree) FolderMoveTree.validate(value.externalTree)
    if (value.tree) {
      FolderMoveTree.validate(value.tree)
      if (!Number.isFinite(Date.parse(value.effectiveAt!))) throw new Error(damaged)
      const next = libraryFolders(value.nextLibraryFolders)
      if (value.tree.entries.length === 1 && value.tree.entries[0]?.kind === 'file') {
        if (value.locations.length || value.content.some(row => row.path === value.tree!.from) || JSON.stringify(next) !== JSON.stringify(roots)) throw new Error(damaged)
        value.attachment = { from: value.tree.from, to: value.tree.to, bytes: value.tree.bytes }; delete value.folder
      } else {
        value.folder = { from: value.tree.from, to: value.tree.to, bytes: value.tree.bytes, libraryFolders: next, entries: value.tree.entries.map(row => ({ path: row.path, destination: row.destination, kind: row.kind, bytes: row.kind === 'file' ? Number(row.identity.size) : 0 })) }
        delete value.attachment
      }
    } else { delete value.folder; delete value.attachment; delete value.nextLibraryFolders }
    const references = value.referenceFolders === undefined ? roots : referenceFolders(value.referenceFolders)
    if (value.referenceFolders !== undefined && (!value.attachment || !/^[a-f\d]{64}$/.test(value.referenceCatalog ?? '')
      || JSON.stringify(references) !== JSON.stringify(value.referenceFolders) || roots.some(root => !references.includes(root)))
      || value.referenceFolders === undefined && value.referenceCatalog !== undefined) throw new Error(damaged)
    for (const row of value.content) {
      if (!row || typeof row.version !== 'string' || !row.version || !/^[a-f\d]{64}$/.test(row.before) || !/^[a-f\d]{64}$/.test(row.after)
        || !Number.isSafeInteger(row.links) || row.links < 0 || row.edits !== undefined && (!Array.isArray(row.edits) || row.edits.length !== row.links) || paths.has(row.path) || destinations.has(row.destination)) throw new Error(damaged)
      if (!value.tree?.entries.some(entry => entry.path === row.path && entry.destination === row.destination && entry.kind === 'file') && !value.externalTree?.entries.some(entry => entry.path === row.path && row.path === row.destination && entry.kind === 'file')) { this.location(row.path, row.kind, references); this.location(row.destination, row.kind, references) }
      else if (!['document', 'markdown'].includes(row.kind)) throw new Error(damaged)
      if (row.references !== undefined && (row.kind !== 'document' || !Array.isArray(row.references) || row.references.length + (row.assets?.length ?? 0) !== row.links
        || row.references.some(link => !link || typeof link.blockId !== 'string' || typeof link.before !== 'string' || typeof link.after !== 'string'))) throw new Error(damaged)
      if (row.assets !== undefined && (row.kind !== 'document' || !value.externalTree || !Array.isArray(row.assets) || row.assets.some(link => !link || typeof link.before !== 'string' || typeof link.after !== 'string'))) throw new Error(damaged)
      paths.add(row.path); destinations.add(row.destination)
      if (row.path !== row.destination && (!row.identity || ['dev', 'ino', 'size', 'mtime'].some(key => !/^\d+$/.test(row.identity![key as keyof Identity])))) throw new Error(damaged)
    }
    if (value.external) {
      if (value.external.folder) {
        if (!value.externalTree || !Number.isFinite(Date.parse(value.effectiveAt!))) throw new Error(damaged)
        FolderMoveTree.validate(value.externalTree)
        if (JSON.stringify(value.external) !== JSON.stringify(this.externalFolder(value.externalTree))) throw new Error(damaged)
      } else {
        markdownLocation(value.external.from, roots); markdownLocation(value.external.to, roots)
        if (value.externalTree || !value.content.some(row => row.path === value.external!.to && row.kind === 'markdown')) throw new Error(damaged)
      }
      if (value.tree || value.locations.length || value.external.from === value.external.to || typeof value.external.rebase !== 'boolean'
        || !/^[a-f\d]{64}$/.test(value.externalCatalog ?? '') || paths.has(value.external.from)
        || value.content.some(row => row.path !== row.destination)) throw new Error(damaged)
    } else if (value.externalCatalog !== undefined || value.externalTree !== undefined) throw new Error(damaged)
    const sources = new Set<string>()
    for (const move of value.locations) {
      const row = value.content.find(row => row.path === move.from)
      if (!row || row.destination !== move.to || row.path === row.destination || row.kind !== move.kind || typeof move.documentId !== 'string' || typeof move.title !== 'string' || sources.has(move.from) || paths.has(move.to)) throw new Error(damaged)
      sources.add(move.from)
    }
    if (value.content.filter(row => row.path !== row.destination).length !== sources.size) throw new Error(damaged)
    value.files = value.content.map(({ path, destination, kind, links, edits, references, assets }) => ({ path, destination, kind, links, ...(edits ? { edits } : {}), ...(references ? { references } : {}), ...(assets ? { assets } : {}) }))
    return { value, version: record.version }
  }
  private async snapshot(key: string, index: number, which: 'before' | 'after', digest: string) {
    const result = await this.read(this.base(key) + '/' + index + '-' + which + '.txt')
    if (hash(result.text) !== digest) throw new Error(damaged)
    return result.text
  }
  async apply(key: string, configure?: ConfigureMovedFolders): Promise<LibraryMoveResult> {
    if (this.prepared?.key !== key) return this.resume(key, configure)
    const plan = this.prepared, base = this.base(key)
    if (Date.now() - Date.parse(plan.createdAt) > 10 * 60 * 1000) throw new Error('The move preview expired. Preview the move again.')
    if (JSON.stringify(plan.libraryFolders) !== JSON.stringify(this.libraries())) throw new Error(changed)
    if (plan.external) {
      await this.externalAvailable(plan.external)
      if (plan.externalTree) await this.trees.verifyRepair(plan.externalTree, new Map())
      const catalog = await this.repairCatalog(plan.externalTree)
      if (catalog.errors.length || catalogVersion(catalog) !== plan.externalCatalog) throw new Error(changed)
    }
    if (plan.referenceFolders) {
      const references = referenceFolders(this.referenceLibraries())
      if (JSON.stringify(plan.referenceFolders) !== JSON.stringify(references)) throw new Error(changed)
      const catalog = await this.catalog(references)
      if (catalog.errors.length || catalogVersion(catalog) !== plan.referenceCatalog) throw new Error(changed)
    }
    if (plan.tree) {
      if (!configure && JSON.stringify(plan.nextLibraryFolders) !== JSON.stringify(plan.libraryFolders)) throw new Error('Library folder settings must be updated as part of this move.')
      await this.trees.verify(plan.tree)
      if (configure) await configure(plan.libraryFolders, plan.nextLibraryFolders!, false)
    }
    for (const row of plan.content) {
      const current = await this.read(row.path)
      if (current.version !== row.version || current.text !== row.before) throw new Error(changed)
      await this.target(row.path, true)
      if (row.destination !== row.path) {
        if (await this.fs.lstat(row.destination, { cwd: this.root })) throw new Error(occupied)
        await this.target(row.destination, true); row.identity = identity(await diskStat(await this.files.local(row.path)))
      }
    }
    const value: Journal = { ...plan, content: plan.content.map(row => ({ ...row, before: hash(row.before), after: hash(row.after) })) }
    const manifest = JSON.stringify(value) + '\n'
    if (Buffer.byteLength(manifest) > 4 * 1024 * 1024) throw new Error('This file move exceeds the document library operation limit.')
    for (let index = 0; index < plan.content.length; index++) {
      const row = plan.content[index]!
      await this.write(base + '/' + index + '-before.txt', row.before); await this.write(base + '/' + index + '-after.txt', row.after)
      // Archive linked originals before the relocation cutoff as well as moved
      // documents. A version created only during resume would otherwise look
      // newly authored at the former resource path when restored later.
      await this.remember(row.path, row.version)
      if (row.path !== row.destination) {
        await this.write(base + '/' + index + '-destination.txt', row.after)
        const mode = plan.tree?.entries.find(entry => entry.path === row.path)?.identity.mode
        if (mode !== undefined) await chmod(await this.files.local(base + '/' + index + '-destination.txt', true), mode)
        if (row.kind === 'markdown') await this.archive(row.path, base + '/history-' + index + '.md')
      }
    }
    if (plan.tree) await this.trees.stage(plan.tree, base, new Set(plan.content.map(row => row.path)))
    if (plan.referenceFolders && JSON.stringify(plan.referenceFolders) !== JSON.stringify(referenceFolders(this.referenceLibraries()))) throw new Error(changed)
    if (plan.tree || plan.externalTree) value.effectiveAt = new Date().toISOString()
    await this.write(base + '/operation.json', JSON.stringify(value) + '\n')
    this.prepared = undefined
    return this.resume(key, configure)
  }
  async resume(key: string, configure?: ConfigureMovedFolders): Promise<LibraryMoveResult> {
    const record = await this.journal(key), value = record.value, base = this.base(key)
    let version = record.version
    const treeFiles = value.tree?.entries.filter(row => row.kind === 'file').map(row => ({ from: row.path, to: row.destination }))
    if (value.state === 'complete') return { key, complete: true, moved: value.locations, ...(treeFiles ? { relocatedFiles: treeFiles } : {}) }
    const originals: string[] = [], replacements: string[] = []
    try {
      if (value.external) await this.externalAvailable(value.external)
      if (value.externalTree) await this.trees.verifyRepair(value.externalTree, new Map(value.content.map(row => [row.path, new Set([row.before, row.after])])))
      if (value.tree && configure) await configure(value.libraryFolders, value.nextLibraryFolders!, false)
      let bytes = 0
      for (let index = 0; index < value.content.length; index++) {
        const row = value.content[index]!, before = await this.snapshot(key, index, 'before', row.before), after = await this.snapshot(key, index, 'after', row.after)
        bytes += Buffer.byteLength(before) + Buffer.byteLength(after)
        if (bytes > 128 * 1024 * 1024 || row.edits && applyLinkEdits(before, row.edits) !== after) throw new Error(damaged)
        originals.push(before); replacements.push(after)
        await this.target(row.path, true); await this.target(row.destination, true)
        if (row.path === row.destination) {
          const current = await this.read(row.path)
          if (current.text !== before && current.text !== after) throw new Error('A linked file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
        } else {
          const capture = base + '/' + index + '-captured', captured = await this.fs.lstat(capture, { cwd: this.root })
          const current = await this.read(captured ? capture : row.path)
          const observed = identity(await diskStat(await this.files.local(captured ? capture : row.path)))
          if (captured && (current.text !== before || !sameIdentity(observed, row.identity!))) throw new Error('The original changed during capture. Both files are retained in file move recovery.')
          if (!captured) {
            if (current.text !== before) throw new Error('The source file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
            if (current.version !== row.version || !sameIdentity(observed, row.identity!)) {
              row.version = current.version; row.identity = observed
              version = (await this.write(base + '/operation.json', JSON.stringify(value) + '\n', version)).version
            }
          }
          if ((await this.read(base + '/' + index + '-destination.txt')).text !== after) throw new Error(damaged)
          if (await this.fs.lstat(row.destination, { cwd: this.root })) {
            const [staged, published] = await Promise.all([diskStat(await this.files.local(base + '/' + index + '-destination.txt')), diskStat(await this.files.local(row.destination))])
            if (staged.dev !== published.dev || staged.ino !== published.ino) throw new Error(occupied)
          }
        }
      }
      const checkpoint = async () => { version = (await this.write(base + '/operation.json', JSON.stringify(value) + '\n', version)).version }
      if (value.tree) await this.trees.publish(value.tree, base, new Set(value.content.map(row => row.path)), checkpoint)
      // Publish every reviewed destination before updating backlinks or retiring
      // any source. A retained staged inode identifies interrupted publication.
      for (let index = 0; index < value.content.length; index++) {
        const row = value.content[index]!
        if (row.path === row.destination) continue
        const parent = row.destination.split('/').slice(0, -1).join('/')
        if (parent) await mkdir(await this.files.local(parent, true), { recursive: true })
        const staged = await this.files.local(base + '/' + index + '-destination.txt', true), destination = await this.files.local(row.destination, true)
        try { await link(staged, destination) }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          const [a, b] = await Promise.all([diskStat(staged), diskStat(destination)])
          if (a.dev !== b.dev || a.ino !== b.ino) throw new Error(occupied)
        }
      }
      for (let index = 0; index < value.content.length; index++) {
        const row = value.content[index]!
        if (row.path !== row.destination) continue
        const current = await this.read(row.path)
        if (current.text === replacements[index]) continue
        if (current.text !== originals[index]) throw new Error('A linked file changed. Its contents were kept. Restore its reviewed version before resuming this move.')
        if (value.external) await this.externalAvailable(value.external)
        await this.remember(row.path, current.version); await this.write(row.path, replacements[index]!, current.version)
      }
      for (let index = 0; index < value.content.length; index++) if ((await this.read(value.content[index]!.destination)).text !== replacements[index]) throw new Error('The moved file changed before the operation finished. Both files are retained.')
      for (let index = 0; index < value.content.length; index++) {
        const row = value.content[index]!
        if (row.path === row.destination) continue
        const capture = base + '/' + index + '-captured'
        if (!await this.fs.lstat(capture, { cwd: this.root })) {
          const current = await this.read(row.path), source = await this.files.local(row.path, true)
          if (current.text !== originals[index] || !sameIdentity(identity(await diskStat(source)), row.identity!)) throw new Error(changed)
          await rename(source, await this.files.local(capture, true))
          if (!sameIdentity(identity(await diskStat(await this.files.local(capture))), row.identity!) || (await this.read(capture)).text !== originals[index]) throw new Error('The original changed during capture. Both files are retained in file move recovery.')
        }
        if (row.kind === 'markdown') await this.restoreHistory(base + '/history-' + index + '.md', row.destination)
      }
      for (let index = 0; index < value.content.length; index++) if ((await this.read(value.content[index]!.destination)).text !== replacements[index]) throw new Error('The moved file changed before the operation finished. Both files are retained.')
      if (value.tree) {
        if (JSON.stringify(value.nextLibraryFolders) !== JSON.stringify(value.libraryFolders)) {
          if (!configure) throw new Error('Library folder settings must be updated as part of this move.')
          await configure(value.libraryFolders, value.nextLibraryFolders!, true)
        }
        await this.trees.capture(value.tree, base, new Set(value.content.map(row => row.path)))
        await this.trees.finishPermissions(value.tree)
      }
      if (value.externalTree) await this.trees.verifyRepair(value.externalTree, new Map(value.content.map(row => [row.path, new Set([row.before, row.after])])))
      value.state = 'complete'; delete value.error
    } catch (error) { value.error = errorText(error) }
    await this.write(base + '/operation.json', JSON.stringify(value) + '\n', version)
    const moved: LibraryMoveLocation[] = []
    for (const location of value.locations) {
      const index = value.content.findIndex(row => row.path === location.from)
      if (await this.fs.lstat(base + '/' + index + '-captured', { cwd: this.root })) {
        try {
          const [staged, published] = await Promise.all([diskStat(await this.files.local(base + '/' + index + '-destination.txt')), diskStat(await this.files.local(location.to))])
          if (staged.dev === published.dev && staged.ino === published.ino && hash((await this.read(location.to)).text) === value.content[index]!.after) moved.push(location)
        } catch { /* An outside replacement must not be adopted as the moved document. */ }
      }
    }
    const relocatedFiles = value.tree ? [...moved.map(row => ({ from: row.from, to: row.to })), ...await this.trees.relocated(value.tree, base, new Set(value.content.map(row => row.path)))] : undefined
    return { key, complete: value.state === 'complete', moved, ...(relocatedFiles ? { relocatedFiles } : {}), ...(value.error ? { error: value.error } : {}) }
  }
  async folderOriginal(key: string, index: number, captured: boolean, offset: number, length: number) {
    const { value } = await this.journal(key)
    if (!value.tree || value.content.some(row => row.path === value.tree!.entries[index]?.path)) throw new Error(damaged)
    return this.trees.original(value.tree, this.base(key), index, captured, offset, length)
  }
  async relocateHistoricalAssets(document: NoteDocument, path: string) {
    if (!(await this.historyLocations()).size) return document
    const locations = await this.historyLocations(new Date(Number((await diskStat(await this.files.local(path))).mtimeMs)).toISOString())
    return locations.size ? rewriteFolderNative(document, locations).document : document
  }
  async historyLocations(capturedAt?: string) {
    const result = new Map<string, string>()
    const records = await Promise.all((await this.recoveries()).entries.filter(row => row.folder || row.attachment || row.external?.folder).map(row => this.journal(row.key)))
    for (const { value } of records.sort((a, b) => a.value.effectiveAt!.localeCompare(b.value.effectiveAt!))) {
      if (capturedAt && value.effectiveAt! < capturedAt) continue
      for (const row of value.externalTree ? value.externalTree.entries.map(entry => ({ ...entry, path: entry.destination, destination: entry.path })) : value.tree!.entries) if (row.kind === 'file') {
        // Keep chains even when the intermediate destination moved again.
        // Existence is checked at the final location by the original reader.
        if (value.state !== 'complete' && !await this.fs.lstat(row.destination, { cwd: this.root })) continue
        for (const [original, current] of result) if (current === row.path) result.set(original, row.destination)
        if (!result.has(row.path)) result.set(row.path, row.destination)
      }
    }
    return result
  }
  /** Retained drafts and undo may still contain the former name. Read the
   * reviewed immutable bytes, never the captured inode an outside writer owns.
   * Callers use this only when the authored path is absent. */
  async retainedAttachment(path: string) {
    const record = (await this.recoveries()).entries.find(row => row.attachment?.from === path)
    if (!record) return
    const { value } = await this.journal(record.key), entry = value.tree!.entries[0]!, before = this.base(record.key) + '/tree-0-before'
    // The journal owns this snapshot after staging, including interrupted moves.
    const target = await this.target(before), info = await this.fs.stat(target)
    if (!info || info.type !== 'file' || info.size !== Number(entry.identity.size)) throw new Error(damaged)
    if (this.verifiedAttachments.get(before) !== info.version) {
      const digest = createHash('sha256')
      for (let offset = 0; offset < info.size;) {
        const chunk = await this.fs.readByteRange(target, { offset, length: Math.min(512 * 1024, info.size - offset) })
        if (!chunk.length) throw new Error(damaged)
        offset += chunk.length; digest.update(chunk)
      }
      if (digest.digest('hex') !== entry.digest || (await this.fs.stat(target))?.version !== info.version) throw new Error(damaged)
      if (this.verifiedAttachments.size >= 100) this.verifiedAttachments.clear()
      this.verifiedAttachments.set(before, info.version)
    }
    return before
  }
  async relocateAttachmentInventory(library: AttachmentLibrary): Promise<AttachmentLibrary> {
    const locations = await this.historyLocations()
    if (!locations.size) return library
    const entries = new Map<string, AttachmentLibrary['entries'][number]>()
    const add = (item: AttachmentLibrary['entries'][number]) => {
      const previous = entries.get(item.path)
      if (previous) {
        previous.uses.push(...item.uses)
        if (item.status === 'present') { previous.status = item.status; previous.bytes = item.bytes; previous.version = item.version }
      }
      else entries.set(item.path, item)
    }
    for (const source of library.entries) {
      const destination = locations.get(source.path), item = structuredClone(source)
      // A new active resource at an old location is independent. Historical
      // references still retain their original source documents in `uses`.
      if (destination && source.status === 'missing') {
        item.path = destination; item.name = destination.split('/').at(-1)!; item.url = documentAsset(source.url) ? 'rove-asset:' + encodeURIComponent(destination) + '#' + encodeURIComponent(source.mediaType) : resourceUrl(destination)
        try {
          const info = await this.fs.stat(await this.target(destination))
          if (info?.type === 'file') { item.status = 'present'; item.bytes = info.size; item.version = info.version }
        } catch (error) { item.status = 'unavailable'; library.errors.push({ path: destination, message: errorText(error) }) }
      }
      add(item)
      // Reuse of an old resource path does not retire historical references to
      // the relocated resource. Keep both protected; active references remain
      // attached only to their authored path.
      if (destination && source.status !== 'missing') {
        const uses = source.uses.filter(use => use.source === 'history' || use.source === 'trash')
        if (uses.length) {
          const relocated = { ...structuredClone(source), path: destination, name: destination.split('/').at(-1)!, url: documentAsset(source.url) ? 'rove-asset:' + encodeURIComponent(destination) + '#' + encodeURIComponent(source.mediaType) : resourceUrl(destination), uses: structuredClone(uses), status: 'missing' as const, bytes: undefined, version: undefined }
          const next: AttachmentLibrary['entries'][number] = relocated
          try {
            const info = await this.fs.stat(await this.target(destination))
            if (info?.type === 'file') { next.status = 'present'; next.bytes = info.size; next.version = info.version }
          } catch (error) { next.status = 'unavailable'; library.errors.push({ path: destination, message: errorText(error) }) }
          add(next)
        }
      }
    }
    const relocated: { from: string; to: string }[] = []
    for (const [from, to] of locations) if (entries.get(to)?.status === 'present' && !await this.fs.lstat(from, { cwd: this.root })) relocated.push({ from, to })
    return { ...library, relocated, entries: [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path)) }
  }
  async recoveries() {
    const entries: LibraryMoveRecovery[] = [], errors: string[] = [], root = await this.target(directory)
    if (!await this.fs.stat(root)) return { entries, errors }
    for (const item of await this.fs.listDir(root)) {
      if (item.type !== 'directory' || !/^[a-f\d-]{36}$/.test(item.name)) continue
      try {
        if (!await this.fs.lstat(this.base(item.name) + '/operation.json', { cwd: this.root })) continue
        const { value } = await this.journal(item.name)
        entries.push({ ...this.previewValue(value), createdAt: value.createdAt, state: value.state, ...(value.error ? { error: value.error } : {}) })
      } catch (error) { errors.push(item.name + ': ' + errorText(error)) }
    }
    return { entries: entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), errors }
  }
  async original(key: string, index: number) {
    const { value } = await this.journal(key)
    if (!Number.isSafeInteger(index) || index < 0 || index >= value.content.length) throw new Error(damaged)
    const row = value.content[index]!
    return { path: row.path, text: await this.snapshot(key, index, 'before', row.before), captured: !!await this.fs.lstat(this.base(key) + '/' + index + '-captured', { cwd: this.root }) }
  }
  async attachments() {
    const result: AttachmentReferences = { references: [], errors: [] }, root = await this.target(directory)
    if (!await this.fs.stat(root)) return result
    let snapshots = 0, operations = 0
    for (const entry of await this.fs.listDir(root)) {
      const base = directory + '/' + entry.name
      try {
        if (++operations > 5000) throw new Error('Attachment recovery discovery exceeds its operation limit.')
        const { value } = await this.journal(entry.name)
        for (let index = 0; index < value.content.length; index++) {
          const row = value.content[index]!
          for (const which of ['before', 'after'] as const) {
            if (++snapshots > 25000) throw new Error('Attachment recovery discovery exceeds its snapshot limit.')
            await attachmentSnapshot(result, { path: base + '/' + index + '-' + which + '.txt',
              authoredPath: which === 'after' ? row.destination : value.externalTree?.entries.find(entry => entry.path === row.path)?.destination ?? (value.external?.rebase && row.path === value.external.to ? value.external.from : row.path), kind: row.kind,
              read: () => this.snapshot(entry.name, index, which, row[which]) })
          }
          const capture = base + '/' + index + '-captured'
          if (await this.fs.lstat(capture, { cwd: this.root })) await attachmentSnapshot(result, {
            path: capture, authoredPath: row.path, kind: row.kind, read: async () => (await this.read(capture)).text,
          })
        }
      } catch (error) { result.errors.push({ path: base, message: errorText(error) }) }
      if (operations > 5000 || snapshots > 25000) break
    }
    return result
  }
  async captured(key: string, index: number, offset: number, length: number) {
    const { value } = await this.journal(key)
    if (!Number.isSafeInteger(index) || index < 0 || index >= value.content.length || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error(damaged)
    const target = await this.target(this.base(key) + '/' + index + '-captured'), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The source has not been captured. Its current file remains at the original location.')
    const data = await this.fs.readByteRange(target, { offset, length }), after = await this.fs.stat(target)
    if (before.version !== after?.version) throw new Error('The captured original changed while reading. Try again.')
    return { data: Buffer.from(data).toString('base64'), bytes: after.size, version: after.version }
  }
}
