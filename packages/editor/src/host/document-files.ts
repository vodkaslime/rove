import { createHash, randomUUID } from 'node:crypto'
import { mkdir, rename, link, unlink, rmdir, stat } from 'node:fs/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { writableRoots, type SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type { NoteRecord } from '../shared/document.js'
import { notePath, type DocumentFolders, type DocumentTrash, type DocumentTrashEntry } from '../shared/files.js'
import type { LibraryListing } from './library-scan.js'

interface TrashManifest { format: 'rove-document-trash'; originalPath: string; deletedAt: string; operation: 'trash' | 'move'; destination?: string; originalDigest?: string }
const trashRoot = '.rove/documents/trash'
const validKey = (key: string) => typeof key === 'string' && /^[a-f0-9-]{36}$/.test(key)
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

/** Native local file organization, not a replacement filesystem provider.
 * Original filesystem identities and observations fence every operation. Content
 * writes still use that provider. A durable trash entry precedes native capture;
 * publication never replaces a destination and interrupted captures stay recoverable.
 */
export class DocumentFiles {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly read: (path: string) => Promise<NoteRecord>, private readonly policy?: () => SandboxExecutionPolicy) {}
  private async target(path: string) {
    const root = await this.fs.resolve(this.root), target = await this.fs.resolve(path, { cwd: this.root })
    if (!this.fs.contains(root, target)) throw new Error('Choose a valid location inside this workspace.')
    return target
  }
  async local(path: string, mutation = false): Promise<string> {
    const target = await this.target(path), disk = this.fs.processPath(target)
    if (this.fs.processPathFromHostPath(disk) !== disk) throw new Error('File organization is unavailable for this filesystem.')
    // Reuse the original policy owner and allow-list. Like the original local
    // filesystem provider this is a trusted, path-checked native operation,
    // never a mechanism for running untrusted code outside its sandbox.
    if (mutation && this.fs.sandboxMode !== undefined) {
      const policy = this.policy?.()
      if (!policy) throw new Error('File organization is unavailable for this filesystem.')
      if (policy.mode !== 'danger-full-access') {
        let allowed = false
        for (const root of writableRoots(policy)) if (this.fs.contains(await this.fs.resolve(root), target)) { allowed = true; break }
        if (!allowed) throw new Error('The current filesystem policy does not allow this change.')
      }
    }
    const parts = path.split('/')
    for (let index = 1; index <= parts.length; index++) {
      const info = await this.fs.lstat(parts.slice(0, index).join('/'), { cwd: this.root })
      if (info?.type === 'symlink') throw new Error('File organization does not follow symbolic links.')
      if (index < parts.length && info && info.type !== 'directory') throw new Error('Choose a document folder.')
    }
    return disk
  }
  async folders(roots: readonly string[] = ['Notes'], listing: LibraryListing = target => this.fs.listDir(target)): Promise<DocumentFolders> {
    const folders: string[] = [], errors: string[] = [], seen = new Set<string>()
    const walk = async (path: string, depth: number) => {
      await this.local(path)
      const target = await this.target(path)
      if (depth > 64) throw new Error('The document folder contains a cycle or exceeds 64 levels.')
      if (seen.has(target.targetKey)) return
      seen.add(target.targetKey)
      const info = await this.fs.stat(target)
      if (info && info.type !== 'directory') throw new Error('Choose a document folder.')
      folders.push(path)
      if (!info) return
      for (const item of await listing(target)) {
        if (item.type !== 'directory' || item.name.toLowerCase() === 'assets' && roots.includes(path) || path.endsWith('/assets') && /^[a-f0-9]{64}$/.test(item.name)) continue
        const child = path + '/' + item.name
        try {
          notePath(child, true)
          if ((await this.fs.lstat(child, { cwd: this.root }))?.type === 'symlink') continue
          await walk(child, depth + 1)
        } catch (error) { errors.push(child + ': ' + errorText(error)) }
      }
    }
    for (const root of roots) try { await walk(notePath(root, true), 0) } catch (error) { errors.push(root + ': ' + errorText(error)) }
    return { folders: folders.sort(), errors }
  }
  async createFolder(path: string) {
    notePath(path, true)
    const disk = await this.local(path, true)
    if (await this.fs.lstat(path, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
    await mkdir(disk, { recursive: true })
    await this.local(path)
    return path
  }
  /** Share the original native policy/path checks with attachment publication. */
  async assertWritable(path: string) { await this.local(path, true) }
  private entryPath(key: string) {
    if (!validKey(key)) throw new Error('Choose a valid trash entry.')
    return `${trashRoot}/${key}`
  }
  private async manifest(key: string) {
    const path = this.entryPath(key) + '/entry.json'
    await this.local(path)
    const bytes = await this.fs.readBytes(await this.target(path), undefined, 16384)
    const value = JSON.parse(new TextDecoder().decode(bytes)) as TrashManifest
    if (value.format !== 'rove-document-trash' || !Number.isFinite(Date.parse(value.deletedAt)) || !['trash', 'move'].includes(value.operation)) throw new Error('The trash entry is damaged.')
    notePath(value.originalPath)
    if (value.destination !== undefined) notePath(value.destination)
    return value
  }
  private async completedPath(key: string, manifest: TrashManifest) {
    if (manifest.operation !== 'move' || !manifest.destination) return undefined
    try {
      const captured = await stat(await this.local(this.entryPath(key) + '/document.rove.json'), { bigint: true })
      const destination = await stat(await this.local(manifest.destination), { bigint: true })
      return captured.dev === destination.dev && captured.ino === destination.ino ? manifest.destination : undefined
    } catch { return undefined }
  }
  async trash(): Promise<DocumentTrash> {
    const entries: DocumentTrashEntry[] = [], errors: string[] = [], target = await this.target(trashRoot)
    if (!await this.fs.stat(target)) return { entries, errors }
    await this.local(trashRoot)
    for (const item of await this.fs.listDir(target)) {
      if (item.type !== 'directory' || !validKey(item.name)) continue
      try {
        const manifest = await this.manifest(item.name), path = this.entryPath(item.name) + '/document.rove.json'
        await this.local(path)
        if (!await this.fs.stat(await this.target(path))) continue
        const record = await this.read(path)
        const completedPath = await this.completedPath(item.name, manifest)
        entries.push({ key: item.name, title: record.document.title, documentId: record.document.id, version: record.version,
          originalPath: manifest.originalPath, deletedAt: manifest.deletedAt, interrupted: manifest.operation === 'move', ...(completedPath ? { completedPath } : {}) })
      } catch (error) { errors.push(item.name + ': ' + errorText(error)) }
    }
    return { entries: entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)), errors }
  }
  private async cleanup(key: string) {
    const base = this.entryPath(key)
    // Remove only files owned by this operation, never a recursively chosen path.
    await unlink(await this.local(base + '/entry.json', true)).catch(() => {})
    await rmdir(await this.local(base, true)).catch(() => {})
  }
  private async publish(key: string, destination: string): Promise<NoteRecord> {
    notePath(destination)
    const path = this.entryPath(key) + '/document.rove.json', source = await this.local(path, true), target = await this.local(destination, true)
    const parent = destination.slice(0, destination.lastIndexOf('/'))
    await mkdir(await this.local(parent, true), { recursive: true })
    if (await this.local(destination, true) !== target) throw new Error('The document location changed. Try again.')
    try { await link(source, target) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const [captured, existing] = await Promise.all([stat(source, { bigint: true }), stat(target, { bigint: true })])
      // A previous publication can have completed just before interruption.
      // Finishing its cleanup must not create a second active document identity.
      if (captured.dev !== existing.dev || captured.ino !== existing.ino) throw new Error('A file or folder already exists at that location.')
    }
    // Publication is no-replace. The captured inode remains reachable even if
    // another writer still holds it open. A crash before cleanup leaves a
    // recoverable extra link in Trash, never the only copy in an invisible temp file.
    await this.read(destination)
    await unlink(source)
    await this.cleanup(key)
    // Unlink changes ctime, so observe the destination after removing the extra link.
    return this.read(destination)
  }
  async relocate(path: string, version: string, destination?: string) {
    notePath(path)
    if (destination !== undefined) notePath(destination)
    const previous = await this.read(path)
    if (!version || previous.version !== version) throw new Error('The document changed outside this editor. Your changes are retained.')
    if (destination === path) return previous
    if (destination && await this.fs.lstat(destination, { cwd: this.root })) throw new Error('A file or folder already exists at that location.')
    const source = await this.local(path, true)
    if (destination) await this.local(destination, true)
    const key = randomUUID(), base = this.entryPath(key), stagedPath = base + '/document.rove.json'
    const originalDigest = createHash('sha256').update(await this.fs.readBytes(await this.target(path), undefined, 16 * 1024 * 1024)).digest('hex')
    if ((await this.fs.stat(await this.target(path)))?.version !== version) throw new Error('The document changed outside this editor. Your changes are retained.')
    const manifest: TrashManifest = { format: 'rove-document-trash', originalPath: path, deletedAt: new Date().toISOString(), originalDigest, operation: destination ? 'move' : 'trash', ...(destination ? { destination } : {}) }
    await this.local(base + '/entry.json', true)
    await this.fs.writeText(await this.target(base + '/entry.json'), JSON.stringify(manifest) + '\n', { kind: 'createIfAbsent' })
    let captured = false
    try {
      const before = await stat(source, { bigint: true })
      if ((await this.fs.stat(await this.target(path)))?.version !== version) throw new Error('The document changed outside this editor. Your changes are retained.')
      const staged = await this.local(stagedPath, true)
      if (await this.local(path, true) !== source) throw new Error('The document location changed. Try again.')
      await rename(source, staged); captured = true
      const after = await stat(staged, { bigint: true })
      // Rename changes ctime. Identity, bytes, size and mtime must still match
      // the observed file, including an outside replacement in the capture window.
      const observed = await this.read(stagedPath)
      if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeNs !== after.mtimeNs
        || JSON.stringify(observed.document) !== JSON.stringify(previous.document)) throw new Error('The document changed during this operation. Its contents are kept in Trash.')
      if (destination) return await this.publish(key, destination)
      return undefined
    } catch (error) {
      if (captured) {
        // Restore the original name if it is still free. A concurrent new file
        // is never replaced; the captured document remains visible in Trash.
        try { await this.publish(key, path) } catch { throw new Error('The operation was interrupted. Open Trash to recover the document.') }
      } else await this.cleanup(key)
      throw error
    }
  }
  async restore(key: string, version: string, destination?: string) {
    const manifest = await this.manifest(key), path = this.entryPath(key) + '/document.rove.json'
    const previous = await this.read(path)
    if (!version || previous.version !== version) throw new Error('The trash entry changed. Refresh Trash before restoring.')
    const selected = notePath(destination ?? await this.completedPath(key, manifest) ?? manifest.originalPath)
    // Link publication keeps bytes intact and refuses occupied paths. The
    // original document ID, its history and all workspace-relative assets survive.
    return this.publish(key, selected)
  }
}
