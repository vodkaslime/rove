import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { LibraryResult } from '../shared/library.js'
import type { SearchDocument } from '../shared/library-search.js'
import { MARKDOWN_LIBRARY_BYTES, markdownFile, markdownSummary } from '../shared/markdown-library.js'
import { markdownReferences, type MarkdownReference } from '../shared/markdown-links.js'
import { markdownMetadata } from '../shared/markdown-metadata.js'
import { prepareLibraryEntries, type LibraryListing } from './library-scan.js'
import { markdownExcluded, markdownExcludedPaths } from '../shared/markdown-discovery.js'

const excluded = new Set(['node_modules', 'vendor', 'dist', 'build', 'coverage', 'target', '__pycache__'])
const limits = { entries: 50000, documents: 10000, directories: 2000, bytes: 32 * 1024 * 1024, depth: 32 }

/** Bounded, rebuildable discovery through the original filesystem provider. */
export class MarkdownIndex {
  private readonly cache = new Map<string, SearchDocument & { version: string; bytes: number; references: MarkdownReference[]; warning?: string }>()
  private work?: ReturnType<MarkdownIndex['scan']>
  private workScope = ''
  private generation = 0
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly folders: () => readonly string[] = () => ['Notes']) {}
  invalidate() { this.generation++ }
  catalog(listing?: LibraryListing, excludedPaths: readonly string[] = []): ReturnType<MarkdownIndex['scan']> {
    const exclusions = markdownExcludedPaths(excludedPaths), scope = JSON.stringify([...exclusions].sort())
    // Reference maintenance still needs the complete catalog. Serialize distinct
    // scopes through this same index; never share a filtered result with it.
    if (this.work) return this.workScope === scope ? this.work : this.work.then(() => this.catalog(listing, exclusions))
    const generation = this.generation
    this.workScope = scope
    const work = this.scan(listing, exclusions).then(result => {
      if (generation === this.generation) return result
      if (this.work === work) this.work = undefined
      return this.catalog(undefined, exclusions)
    }).finally(() => { if (this.work === work) this.work = undefined })
    return this.work = work
  }
  private async scan(listing: LibraryListing = target => this.fs.listDir(target), exclusions: readonly string[] = []) {
    const root = await this.fs.resolve(this.root), notes: (SearchDocument & { references: MarkdownReference[]; version: string })[] = [], errors: LibraryResult['errors'] = []
    const folders = [...this.folders()]
    const seen = new Set<string>(), directories = new Set<string>()
    let count = 0, bytes = 0, limited = false
    const limit = () => { if (!limited) errors.push({ path: '.', message: 'Markdown discovery reached its workspace limit. Some files are not listed; open them through Browse files.' }); limited = true }
    const walk = async (path: string, depth: number) => {
      if (limited || markdownExcluded(path, exclusions)) return
      const info = await this.fs.lstat(path, { cwd: this.root })
      if (!info || info.type !== 'directory') return
      const directory = await this.fs.resolve(path, { cwd: this.root })
      if (!this.fs.contains(root, directory) || directories.has(directory.targetKey)) return
      if (depth > limits.depth || directories.size >= limits.directories) { limit(); return }
      directories.add(directory.targetKey)
      const skip = (name: string) => name.startsWith('.') || excluded.has(name) || markdownExcluded(path === '.' ? name : path + '/' + name, exclusions) || (path === 'Notes' || folders.includes(path)) && name === 'assets' || path.endsWith('/assets') && /^[a-f0-9]{64}$/.test(name)
      // Only metadata is prepared ahead. Reads, parsing and cache publication
      // remain ordered under the existing document-count and total-byte limits.
      const prepared = prepareLibraryEntries(await listing(directory), async item => {
        if (skip(item.name) || item.type !== 'file' || !markdownFile(item.name) || !this.fs.contains(root, item.target)) return
        const child = path === '.' ? item.name : path + '/' + item.name
        const entry = await this.fs.lstat(child, { cwd: this.root })
        if (entry?.type !== 'file') return
        const target = await this.fs.resolve(child, { cwd: this.root })
        if (!this.fs.contains(root, target)) return
        const before = await this.fs.stat(target)
        if (!before || before.type !== 'file') return
        if (before.size !== undefined && before.size > MARKDOWN_LIBRARY_BYTES) throw new Error('This Markdown file exceeds the editor limit of 1 MiB.')
        return { target, before }
      })
      for await (const row of prepared) {
        const item = row.entry
        if (++count > limits.entries) { limit(); return }
        if (skip(item.name)) continue
        const child = path === '.' ? item.name : path + '/' + item.name
        if (!this.fs.contains(root, item.target)) continue
        try {
          if (!row.ok) throw row.error
          if (item.type === 'directory') { await walk(child, depth + 1); if (limited) return; continue }
          if (item.type !== 'file' || !markdownFile(child)) continue
          if (!row.value) continue
          if (notes.length >= limits.documents) { limit(); return }
          const { target, before } = row.value
          if (bytes + (before.size ?? MARKDOWN_LIBRARY_BYTES) > limits.bytes) { limit(); return }
          let indexed = this.cache.get(child)
          if (!indexed || indexed.version !== before.version) {
            const data = await this.fs.readBytes(target, undefined, MARKDOWN_LIBRARY_BYTES)
            const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
            if (source.includes('\u0000')) throw new Error('Binary files cannot be edited.')
            const after = await this.fs.stat(target)
            if (after?.version !== before.version) throw new Error('The file changed while reading. Refresh the library.')
            const metadata = markdownMetadata(source), summary = markdownSummary(child, source, metadata)
            indexed = { summary, text: source, folded: (summary.title + '\n' + child + '\n' + source).toLocaleLowerCase(), properties: metadata.properties, warning: metadata.warning, version: before.version, bytes: data.length, references: markdownReferences(source) }
            this.cache.set(child, indexed)
          }
          seen.add(child); bytes += indexed.bytes; notes.push(indexed)
          if (indexed.warning) errors.push({ path: child, message: indexed.warning })
        } catch (error) { this.cache.delete(child); errors.push({ path: child, message: error instanceof Error ? error.message : String(error) }) }
      }
    }
    try { await walk('.', 0) } catch (error) { errors.push({ path: '.', message: String(error) }) }
    // Explicit library roots may themselves live under normally excluded parents.
    for (const folder of folders) try {
      if (markdownExcluded(folder, exclusions)) continue
      const parts = folder.split('/')
      let linked = false
      for (let i = 1; i <= parts.length; i++) if ((await this.fs.lstat(parts.slice(0, i).join('/'), { cwd: this.root }))?.type === 'symlink') { linked = true; break }
      if (!linked) await walk(folder, 0)
    } catch (error) { errors.push({ path: folder, message: String(error) }) }
    for (const path of this.cache.keys()) if (!seen.has(path)) this.cache.delete(path)
    return { notes, errors }
  }
}
