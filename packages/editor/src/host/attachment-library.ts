import type { FileSystem, FsTarget } from '@deepseek-ai/dsh-fs'
import type { NoteRecord } from '../shared/document.js'
import { documentAsset } from '../shared/media.js'
import { attachmentReferences, type AttachmentLibrary, type AttachmentUse, type LibraryAttachment } from '../shared/attachment-library.js'
import type { AttachmentReference } from '../shared/attachment-library.js'
import { resourceUrl, workspaceAsset } from '../shared/markdown-resources.js'

const detail = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Read the existing repository and original filesystem; no attachment catalog replaces files. */
export class AttachmentLibraryReader {
  constructor(private readonly fs: FileSystem, private readonly root: string,
    private readonly target: (path: string) => Promise<FsTarget>, private readonly read: (path: string) => Promise<NoteRecord>, private readonly folders: readonly string[] = ['Notes']) {}

  async scan(markdown: { reference: AttachmentReference; use: AttachmentUse }[] = [], paths: string[] = []): Promise<AttachmentLibrary> {
    if (!Array.isArray(paths) || paths.some(path => typeof path !== 'string' || path.length > 4096 || !workspaceAsset('rove-file:' + encodeURIComponent(path)))) throw new Error('Invalid workspace attachment read.')
    if (paths.length > 25000) throw new Error('Attachment discovery exceeds 25000 entries. Narrow the document library before trying again.')
    const entries = new Map<string, LibraryAttachment>(), errors: AttachmentLibrary['errors'] = []
    const seen = new Set<string>(); let visited = 0
    const entry = (path: string) => {
      let item = entries.get(path)
      if (!item) {
        const url = resourceUrl(path)
        const asset = documentAsset(url) ?? workspaceAsset(url)
        if (!asset) throw new Error('Invalid workspace attachment read.')
        item = { ...asset, url, blockIds: [], status: 'missing', uses: [] }; entries.set(path, item)
      }
      return item
    }
    const walk = async (path: string, source: AttachmentUse['source'] | 'asset', depth = 0): Promise<void> => {
      if (++visited > 25000) throw new Error('Attachment discovery exceeds 25000 entries. Narrow the document library before trying again.')
      if (depth === 0) {
        const parts = path.split('/')
        for (let index = 1; index < parts.length; index++) if ((await this.fs.lstat(parts.slice(0, index).join('/'), { cwd: this.root }))?.type === 'symlink') throw new Error('Attachment discovery does not follow symbolic links.')
      }
      const lexical = await this.fs.lstat(path, { cwd: this.root })
      if (!lexical) return
      if (lexical.type === 'symlink') throw new Error('Attachment discovery does not follow symbolic links.')
      const target = await this.target(path)
      if (lexical.type === 'directory') {
        if (depth > 64) throw new Error('The document folder contains a cycle or exceeds 64 levels.')
        if (seen.has(target.targetKey)) return
        seen.add(target.targetKey)
        for (const child of await this.fs.listDir(target)) {
          if (visited >= 25000) throw new Error('Attachment discovery exceeds 25000 entries. Narrow the document library before trying again.')
          const next = path + '/' + child.name
          const managed = source === 'document' && (child.name === 'assets' && this.folders.includes(path) || path.endsWith('/assets') && /^[a-f0-9]{64}$/.test(child.name))
          try { await walk(next, managed ? 'asset' : source, depth + 1) }
          catch (error) { errors.push({ path: next, message: detail(error) }) }
        }
        return
      }
      if (source === 'asset') {
        if (lexical.type === 'file') entry(path)
        return
      }
      const accepted = source === 'history' ? /^[a-f0-9]{64}\.json$/.test(path.split('/').at(-1)!) : path.endsWith('.rove.json')
      if (lexical.type !== 'file' || !accepted) return
      const record = await this.read(path)
      for (const reference of attachmentReferences(record.document)) {
        const item = entry(reference.path)
        item.mediaType = reference.mediaType; item.url = reference.url
        item.uses.push({ documentId: record.document.id, title: record.document.title, path, source, blockIds: reference.blockIds })
      }
    }
    const locations: [string, AttachmentUse['source'] | 'asset'][] = [
      ...this.folders.map(folder => [folder, 'document'] as [string, 'document']),
      ['.rove/documents/history', 'history'], ['.rove/documents/trash', 'trash'],
      ...this.folders.map(folder => [folder + '/assets', 'asset'] as [string, 'asset']),
    ]
    for (const [path, source] of locations) {
      try { await walk(path, source) } catch (error) { errors.push({ path, message: detail(error) }) }
    }
    for (const { reference, use } of markdown) {
      try { entry(reference.path).uses.push(use) }
      catch (error) { errors.push({ path: reference.path, message: detail(error) }) }
    }
    for (const path of paths) entry(path)
    for (const item of entries.values()) {
      try {
        // Check every component so a reference cannot bypass the scan's symlink rule.
        const parts = item.path.split('/')
        for (let index = 1; index <= parts.length; index++) if ((await this.fs.lstat(parts.slice(0, index).join('/'), { cwd: this.root }))?.type === 'symlink') throw new Error('Attachment discovery does not follow symbolic links.')
        const info = await this.fs.stat(await this.target(item.path))
        if (info?.type === 'file') { item.status = 'present'; item.bytes = info.size; item.version = info.version }
        else if (info) throw new Error('Attachment unavailable.')
      } catch (error) { item.status = 'unavailable'; errors.push({ path: item.path, message: detail(error) }) }
    }
    return { entries: [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path)), errors }
  }
}
