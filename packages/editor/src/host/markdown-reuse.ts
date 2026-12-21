import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { FsError, type FileSystem } from '@deepseek-ai/dsh-fs'
import type { NoteSummary } from '../shared/document.js'
import type { LibraryQuery, LibraryResult } from '../shared/library.js'
import type { SearchDocument } from '../shared/library-search.js'
import { searchDocuments } from '../shared/library-search.js'
import { MARKDOWN_LIBRARY_BYTES, markdownSummary } from '../shared/markdown-library.js'
import { markdownLocation } from '../shared/markdown-relocation.js'
import { frontmatterRegion } from '../shared/markdown-metadata.js'
import { captureMarkdownFragment, copyMarkdownContent, markdownReuse, markMarkdownReuse, type MarkdownCapture, type MarkdownFileRecord, type MarkdownReusable } from '../shared/markdown-reuse.js'
import type { DocumentFiles } from './document-files.js'
import { notePath } from '../shared/files.js'

interface Catalog { markdown: SearchDocument[]; summaries: NoteSummary[]; errors: LibraryResult['errors'] }
const stale = 'The reusable content changed. Select it again to refresh the preview.'
function validateText(text: string) { if (typeof text !== 'string' || new TextEncoder().encode(text).length > MARKDOWN_LIBRARY_BYTES || text.includes('\0')) throw new Error('Expected UTF-8 text up to 1 MiB.') }
function name(title: string) { if (typeof title !== 'string' || !title.trim() || title.length > 500 || /[\x00-\x1f]/.test(title)) throw new Error('Choose a reusable content name of 1–500 characters.'); return title.trim() }
const filename = (title: string) => (title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 70) || 'Untitled') + '-' + randomUUID().slice(0, 8) + '.md'

/** Ordinary Markdown files and the original guarded filesystem own reusable
 * content. Metadata identifies its purpose; there is no second content store. */
export class MarkdownReuseFiles {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles, private readonly catalog: () => Promise<Catalog>, private readonly folders: () => readonly string[] = () => ['Notes']) {}
  private async target(path: string, write = false, capturedFolder?: string) { markdownLocation(path, capturedFolder ? [...this.folders(), capturedFolder] : this.folders()); await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private async read(path: string): Promise<MarkdownFileRecord> {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The reusable content no longer exists.')
    const bytes = await this.fs.readBytes(target, undefined, MARKDOWN_LIBRARY_BYTES), text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    validateText(text)
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(stale)
    return { path, text, version: before.version }
  }
  private async create(path: string, text: string, folder: string, check = () => {}): Promise<MarkdownFileRecord> {
    check()
    validateText(text); await this.target(path, true, folder)
    await mkdir(dirname(await this.files.local(path, true)), { recursive: true })
    const target = await this.target(path, true, folder)
    check()
    const result = await this.fs.writeText(target, text, { kind: 'createIfAbsent' })
    return { path, text, version: result.version }
  }
  async createNote(title: string, folder: string, check = () => {}): Promise<MarkdownFileRecord> {
    if (folder !== '.') notePath(folder, true)
    if (typeof title !== 'string' || !title.trim() || title.length > 500 || /[\x00-\x1f]/.test(title)) throw new Error('Choose a document title of 1–500 characters.')
    const stem = title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 70) || 'Untitled'
    for (let index = 1; index <= 1000; index++) {
      check()
      const path = `${folder === '.' ? '' : folder + '/'}${stem}${index === 1 ? '' : ' ' + index}.md`
      // Validate against configured roots before the generic reuse writer adds
      // a captured folder. Otherwise an excluded directory could become visible.
      markdownLocation(path, this.folders())
      // Occupied names, including directories and symlinks, remain untouched.
      if (await this.fs.lstat(path, { cwd: this.root })) continue
      try { return await this.create(path, '', folder, check) }
      catch (error) { if (!(error instanceof FsError) || error.code !== 'FS_NOT_OBSERVED') throw error }
    }
    throw new Error('Too many notes share this name. Rename a note or choose another folder.')
  }
  async createLinkedNote(path: string, check = () => {}): Promise<MarkdownFileRecord> {
    markdownLocation(path, this.folders())
    // A link names one exact file. Never silently suffix an occupied destination.
    return this.create(path, '', path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.', check)
  }
  async createRecoveredNote(path: string, text: string, check = () => {}): Promise<MarkdownFileRecord> {
    markdownLocation(path, this.folders())
    return this.create(path, text, path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.', check)
  }
  async search(query: LibraryQuery) {
    searchDocuments({ notes: [], errors: [] }, query)
    const catalog = await this.catalog()
    return searchDocuments({ notes: catalog.markdown, errors: catalog.errors }, query)
  }
  async open(path: string, version?: string): Promise<MarkdownReusable> {
    const record = await this.read(path), reuse = markdownReuse(record.text)
    if (!reuse || version !== undefined && version !== record.version) throw new Error(stale)
    return { ...record, kind: reuse.kind, title: reuse.title || markdownSummary(path, record.text).title }
  }
  async capture(input: MarkdownCapture, folder = 'Notes'): Promise<MarkdownReusable> {
    notePath(folder, true)
    if (!input || !['template', 'fragment'].includes(input.kind)) throw new Error('Choose a reusable content type.')
    validateText(input.text); const title = name(input.title), original = await this.read(input.path)
    if (original.version !== input.version) throw new Error(stale)
    const path = folder + '/' + (input.kind === 'template' ? 'Templates/' : 'Fragments/') + filename(title), catalog = await this.catalog()
    const text = input.kind === 'fragment' ? captureMarkdownFragment(input.text, input.from, input.to) : input.text
    const content = markMarkdownReuse(copyMarkdownContent(text, input.path, path, catalog.summaries, input.kind === 'fragment'), input.kind, title)
    if ((await this.read(input.path)).version !== input.version) throw new Error(stale)
    return { ...await this.create(path, content, folder), kind: input.kind, title }
  }
  async instantiate(path: string, version: string, title: string, folder = 'Notes'): Promise<MarkdownFileRecord> {
    notePath(folder, true)
    title = name(title)
    const record = await this.open(path, version)
    if (record.kind !== 'template') throw new Error('Choose a document template.')
    const destination = folder + '/' + filename(title), catalog = await this.catalog()
    const text = copyMarkdownContent(markMarkdownReuse(record.text), path, destination, catalog.summaries)
    await this.open(path, version)
    return this.create(destination, text, folder)
  }
  async convertedTemplate(source: string, text: string, title: string, folder: string, validate: () => Promise<void>): Promise<MarkdownFileRecord> {
    notePath(folder, true); validateText(text); title = name(title)
    await validate()
    const destination = folder + '/' + filename(title), catalog = await this.catalog()
    const content = copyMarkdownContent(markMarkdownReuse(text), source, destination, catalog.summaries)
    await validate()
    return this.create(destination, content, folder)
  }
  async fragment(path: string, version: string, destination: string) {
    markdownLocation(destination, this.folders())
    const record = await this.open(path, version)
    if (record.kind !== 'fragment') throw new Error('Choose a reusable Markdown fragment.')
    const start = frontmatterRegion(record.text).end, catalog = await this.catalog()
    const text = copyMarkdownContent(captureMarkdownFragment(record.text, start, record.text.length), path, destination, catalog.summaries, true)
    await this.open(path, version)
    return { text }
  }
}
