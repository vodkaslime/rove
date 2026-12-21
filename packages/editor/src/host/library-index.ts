import { searchDocuments } from '../shared/library-search.js'
import type { FileSystem, FsTarget } from '@deepseek-ai/dsh-fs'
import { documentText, type NoteRecord, type NoteSummary, type Json } from '../shared/document.js'
import type { LibraryQuery, LibraryResult } from '../shared/library.js'
import { documentLink, documentReferences, type DocumentReference, type DocumentBacklinks } from '../shared/document-links.js'
import { notePath } from '../shared/files.js'
import { prepareLibraryEntries, type LibraryListing } from './library-scan.js'

interface IndexedNote { version: string; summary: NoteSummary; text: string; folded: string; references: DocumentReference[]; properties: Record<string, Json> }
interface IndexScan { notes: IndexedNote[]; errors: LibraryResult['errors'] }
const detail = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Rebuildable, version-indexed search data. Ordinary note files remain authoritative. */
export class DocumentIndex {
  private readonly entries = new Map<string, IndexedNote>()
  private refreshWork?: Promise<IndexScan>
  private generation = 0
  constructor(private readonly fs: FileSystem, private readonly target: (path: string) => Promise<FsTarget>, private readonly read: (path: string) => Promise<NoteRecord>, private readonly folders: () => readonly string[] = () => ['Notes']) {}
  invalidate() { this.generation++ }
  private refresh(listing?: LibraryListing): Promise<IndexScan> {
    if (this.refreshWork) return this.refreshWork
    const generation = this.generation
    const work: Promise<IndexScan> = this.scan(listing).then(result => {
      if (generation === this.generation) return result
      // A mutation can finish after an entry was read by this scan. Drain the
      // old scan and repeat before publishing, including to callers sharing it.
      if (this.refreshWork === work) this.refreshWork = undefined
      return this.refresh()
    }).finally(() => { if (this.refreshWork === work) this.refreshWork = undefined })
    this.refreshWork = work
    return work
  }
  private async scan(listing: LibraryListing = target => this.fs.listDir(target)) {
    const notes: IndexedNote[] = [], errors: LibraryResult['errors'] = [], seen = new Set<string>(), directories = new Set<string>(), identities = new Map<string, string>(), duplicates = new Set<string>()
    const folders = [...this.folders()]
    const walk = async (path: string, depth: number, root: FsTarget) => {
      const directory = await this.target(path)
      if (!this.fs.contains(root, directory)) throw new Error('The document folder must stay inside its library folder.')
      if (depth > 64) throw new Error('The document folder contains a cycle or exceeds 64 levels.')
      if (directories.has(directory.targetKey)) return
      directories.add(directory.targetKey)
      const excluded = (name: string) => name.toLowerCase() === 'assets' && folders.includes(path) || path.endsWith('/assets') && /^[a-f0-9]{64}$/.test(name)
      const prepared = prepareLibraryEntries(await listing(directory), async item => {
          if (excluded(item.name) || item.type !== 'file' || !item.name.endsWith('.rove.json')) return
          const child = path + '/' + item.name
          notePath(child)
          seen.add(child)
          const file = await this.target(child)
          if (!this.fs.contains(root, file)) throw new Error('The document file must stay inside its library folder.')
          const info = await this.fs.stat(file)
          let indexed = this.entries.get(child)
          if (!info || info.version !== indexed?.version) {
            const record = await this.read(child), document = record.document, text = documentText(document.blocks)
            indexed = { version: record.version, text, properties: document.properties, references: documentReferences(document.blocks), folded: (document.title + '\n' + document.tags.join(' ') + '\n' + JSON.stringify(document.properties) + '\n' + text).toLocaleLowerCase(),
              summary: { id: document.id, path: child, title: document.title, updatedAt: document.updatedAt, tags: document.tags, ...(document.reuse ? { reuse: document.reuse } : {}), excerpt: text.slice(0, 240) } }
            this.entries.set(child, indexed)
          }
          return indexed
      })
      for await (const row of prepared) {
        const item = row.entry
        if (excluded(item.name)) continue
        const child = path + '/' + item.name
        try {
          if (!row.ok) throw row.error
          if (item.type === 'directory') { notePath(child, true); await walk(child, depth + 1, root); continue }
          const indexed = row.value
          if (!indexed) continue
          if (identities.has(indexed.summary.id)) { duplicates.add(indexed.summary.id); throw new Error('Duplicate document identity also found at ' + identities.get(indexed.summary.id)) }
          identities.set(indexed.summary.id, child); notes.push(indexed)
        } catch (error) { this.entries.delete(child); errors.push({ path: child, message: detail(error) }) }
      }
    }
    for (const folder of folders) try {
      const root = await this.target(folder), info = await this.fs.stat(root)
      if (info && info.type !== 'directory') throw new Error('Choose a document folder.')
      if (info) await walk(folder, 0, root)
    } catch (error) { errors.push({ path: folder, message: detail(error) }) }
    for (const path of this.entries.keys()) if (!seen.has(path)) this.entries.delete(path)
    return { notes: notes.filter(note => !duplicates.has(note.summary.id)), errors }
  }
  async list(listing?: LibraryListing) {
    const result = await this.refresh(listing)
    return { notes: result.notes.map(note => ({ ...note.summary, tags: [...note.summary.tags] })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.path.localeCompare(b.path)), errors: result.errors }
  }
  async resolve(id: string) {
    documentLink({ documentId: id })
    const result = await this.refresh(), note = result.notes.find(note => note.summary.id === id)
    if (!note) throw new Error('The linked document is unavailable or its identity is ambiguous. Check the library and Trash.')
    return { ...note.summary, tags: [...note.summary.tags] }
  }
  async backlinks(id: string, offset = 0, limit = 50): Promise<DocumentBacklinks> {
    documentLink({ documentId: id })
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new Error('Invalid document links page.')
    const result = await this.refresh()
    const references = result.notes.flatMap(note => note.references.filter(link => link.documentId === id).map(link => ({ ...link, source: { ...note.summary, tags: [...note.summary.tags] } })))
      .sort((a, b) => b.source.updatedAt.localeCompare(a.source.updatedAt) || a.source.path.localeCompare(b.source.path) || a.sourceBlockId.localeCompare(b.sourceBlockId))
    return { references: references.slice(offset, offset + limit), total: references.length, errors: result.errors }
  }
  catalog(listing?: LibraryListing) { return this.refresh(listing) }
  async search(query: LibraryQuery = {}): Promise<LibraryResult> {
    searchDocuments({ notes: [], errors: [] }, query)
    return searchDocuments(await this.refresh(), query)
  }
}
