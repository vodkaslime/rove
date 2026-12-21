import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, copyFile, link, mkdir, rename, rmdir, stat } from 'node:fs/promises'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { DocumentFiles } from './document-files.js'
import { notePath } from '../shared/files.js'
import { portablePath } from '../shared/document-portability.js'
import { managedAssetPath } from '../shared/media.js'

export interface TreeIdentity { dev: string; ino: string; size: string; mtime: string; mode: number }
export interface FolderTreeEntry {
  path: string; destination: string; kind: 'file' | 'directory'; identity: TreeIdentity;
  digest?: string; version?: string; published?: TreeIdentity;
}
export interface FolderTree { from: string; to: string; entries: FolderTreeEntry[]; bytes: number }
const changed = 'The folder changed. Refresh the move preview.'
const occupied = 'A file or folder already exists at that location.'
const damaged = 'The folder move recovery record is damaged.'
const maxEntries = 10000, maxFileBytes = 256 * 1024 * 1024, maxTreeBytes = 2 * 1024 * 1024 * 1024
const metadata = async (path: string): Promise<TreeIdentity> => {
  const value = await stat(path, { bigint: true })
  return { dev: String(value.dev), ino: String(value.ino), size: String(value.size), mtime: String(value.mtimeNs), mode: Number(value.mode & 0o777n) }
}
const sameNode = (a: TreeIdentity, b: TreeIdentity) => a.dev === b.dev && a.ino === b.ino
const sameFile = (a: TreeIdentity, b: TreeIdentity) => sameNode(a, b) && a.size === b.size && a.mtime === b.mtime && a.mode === b.mode
const childOf = (path: string, parent: string) => path === parent || path.startsWith(parent + '/')
const internalPath = (path: string) => path.split('/').some(part => ['.git', '.rove'].includes(part.toLowerCase()))
function treePath(path: string, file: boolean) {
  if (file && /(?:^|\/)assets\/[a-f\d]{64}\//.test(path)) { managedAssetPath(path); notePath(path.split('/').at(-1)!, true) }
  else notePath(path, true)
}
function validIdentity(value: TreeIdentity | undefined) {
  return !!value && ['dev', 'ino', 'size', 'mtime'].every(key => typeof value[key as keyof TreeIdentity] === 'string' && /^\d+$/.test(String(value[key as keyof TreeIdentity])))
    && Number.isSafeInteger(value.mode) && value.mode >= 0 && value.mode <= 0o777
}

/** File mechanics for the existing library-move journal. Text rewrites, history,
 * configuration and editor lifetime remain owned by LibraryMoves and its callers.
 * Originals, immutable reviewed bytes and published inodes have separate owners. */
export class FolderMoveTree {
  constructor(private readonly fs: FileSystem, private readonly root: string, private readonly files: DocumentFiles) {}
  private async target(path: string, write = false) { await this.files.local(path, write); return this.fs.resolve(path, { cwd: this.root }) }
  private info(path: string) { return this.fs.lstat(path, { cwd: this.root }) }
  private async digest(path: string) {
    const target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file' || typeof before.size !== 'number' || before.size > maxFileBytes) throw new Error('Folder moves support regular files up to 256 MiB.')
    const hash = createHash('sha256')
    let offset = 0
    while (offset < before.size) {
      const bytes = await this.fs.readByteRange(target, { offset, length: Math.min(512 * 1024, before.size - offset) })
      if (!bytes.length) throw new Error(changed)
      offset += bytes.length; hash.update(bytes)
    }
    if ((await this.fs.stat(target))?.version !== before.version) throw new Error(changed)
    return { digest: hash.digest('hex'), version: before.version }
  }
  static validate(tree: FolderTree) {
    if (!tree || typeof tree.from !== 'string' || typeof tree.to !== 'string') throw new Error(damaged)
    const file = tree.entries?.length === 1 && tree.entries[0]?.kind === 'file'
    treePath(tree.from, file); treePath(tree.to, file)
    if (internalPath(tree.from) || internalPath(tree.to) || (file ? tree.from === tree.to : childOf(tree.from.toLowerCase(), tree.to.toLowerCase()) || childOf(tree.to.toLowerCase(), tree.from.toLowerCase()))
      || !Array.isArray(tree.entries) || !tree.entries.length || tree.entries.length > maxEntries
      || !Number.isSafeInteger(tree.bytes) || tree.bytes < 0 || tree.bytes > maxTreeBytes) throw new Error(damaged)
    const paths = new Map<string, FolderTreeEntry>(), destinations = new Set<string>()
    let bytes = 0
    for (const entry of tree.entries) {
      if (!entry || !portablePath(entry.path) || !portablePath(entry.destination) || internalPath(entry.path) || internalPath(entry.destination) || !childOf(entry.path, tree.from)
        || entry.destination !== tree.to + entry.path.slice(tree.from.length) || !['file', 'directory'].includes(entry.kind)
        || !validIdentity(entry.identity) || entry.published && !validIdentity(entry.published)
        || paths.has(entry.path) || destinations.has(entry.destination.toLowerCase())) throw new Error(damaged)
      if (entry.kind === 'file') {
        if (!/^[a-f\d]{64}$/.test(entry.digest ?? '') || typeof entry.version !== 'string' || !entry.version || Number(entry.identity.size) > maxFileBytes) throw new Error(damaged)
        bytes += Number(entry.identity.size)
      }
      paths.set(entry.path, entry); destinations.add(entry.destination.toLowerCase())
    }
    if (bytes !== tree.bytes || paths.get(tree.from)?.kind !== (file ? 'file' : 'directory')) throw new Error(damaged)
    for (const entry of tree.entries) if (entry.path !== tree.from && paths.get(entry.path.slice(0, entry.path.lastIndexOf('/')))?.kind !== 'directory') throw new Error(damaged)
  }
  async preview(from: string, to: string, kind: 'file' | 'directory' = 'directory', writeDestination = true): Promise<FolderTree> {
    treePath(from, kind === 'file'); treePath(to, kind === 'file')
    if (internalPath(from) || internalPath(to)) throw new Error('Choose a folder without application or version-control internals.')
    if (kind === 'file' ? from === to : childOf(from.toLowerCase(), to.toLowerCase()) || childOf(to.toLowerCase(), from.toLowerCase())) throw new Error(kind === 'file' ? 'Choose a different file location.' : 'Choose a destination outside the source folder.')
    await this.target(from, true); await this.target(to, writeDestination)
    if ((await this.info(from))?.type !== kind) throw new Error(kind === 'file' ? 'Choose an existing attachment file.' : 'Choose an existing document folder.')
    if (await this.info(to)) throw new Error(occupied)
    const tree: FolderTree = { from, to, entries: [], bytes: 0 }
    const walk = async (path: string, depth: number) => {
      if (depth > 64 || tree.entries.length >= maxEntries) throw new Error('Folder moves support up to 10000 entries and 64 levels.')
      const destination = to + path.slice(from.length)
      if (!portablePath(path) || !portablePath(destination) || path.split('/').some(part => ['.git', '.rove'].includes(part.toLowerCase()))) throw new Error('Choose a folder without application or version-control internals.')
      const disk = await this.files.local(path, true), info = await this.info(path)
      if (!info || !['file', 'directory'].includes(info.type)) throw new Error('Folder moves do not include symbolic links or special files.')
      await this.target(destination, writeDestination)
      const identity = await metadata(disk)
      if (info.type === 'file') {
        tree.bytes += Number(identity.size)
        if (tree.bytes > maxTreeBytes) throw new Error('Folder moves are limited to 2 GiB.')
        const digest = await this.digest(path)
        if (!sameFile(identity, await metadata(disk))) throw new Error(changed)
        tree.entries.push({ path, destination, kind: 'file', identity, ...digest })
      } else {
        tree.entries.push({ path, destination, kind: 'directory', identity })
        const children = await this.fs.listDir(await this.target(path))
        for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) await walk(path + '/' + child.name, depth + 1)
        if (!sameFile(identity, await metadata(disk))) throw new Error(changed)
      }
    }
    await walk(from, 0); FolderMoveTree.validate(tree); return tree
  }
  async verify(tree: FolderTree) {
    const current = await this.preview(tree.from, tree.to, tree.entries.length === 1 && tree.entries[0]?.kind === 'file' ? 'file' : 'directory')
    if (JSON.stringify(current) !== JSON.stringify(tree)) throw new Error(changed)
  }
  /** Outside repair inspects the current tree without writing its former path.
   * Original guarded document writes may replace inodes while retaining exactly
   * the reviewed before/after bytes. Every other file keeps its reviewed bytes. */
  async verifyRepair(tree: FolderTree, documents: ReadonlyMap<string, ReadonlySet<string>>) {
    const current = await this.preview(tree.from, tree.to, 'directory', false)
    if (current.entries.length !== tree.entries.length) throw new Error(changed)
    for (const [index, row] of tree.entries.entries()) {
      const next = current.entries[index]!
      if (next.path !== row.path || next.kind !== row.kind || (row.kind === 'directory' ? !sameNode(row.identity, next.identity)
        : !(documents.get(row.path) ?? new Set([row.digest!])).has(next.digest!))) throw new Error(changed)
    }
  }
  private snapshot(base: string, index: number, which: 'before' | 'destination' | 'captured') { return base + '/tree-' + index + '-' + which }
  /** Stage binary/opaque files independently; never hard-link a live source into
   * the destination or its reviewed snapshot. Native guarded text writes stay in
   * the original library-move owner. */
  async stage(tree: FolderTree, base: string, documents: ReadonlySet<string>) {
    FolderMoveTree.validate(tree)
    await mkdir(await this.files.local(base, true), { recursive: true })
    for (let index = 0; index < tree.entries.length; index++) {
      const entry = tree.entries[index]!
      if (entry.kind !== 'file' || documents.has(entry.path)) continue
      const source = await this.files.local(entry.path, true), before = this.snapshot(base, index, 'before'), destination = this.snapshot(base, index, 'destination')
      if (!sameFile(await metadata(source), entry.identity) || (await this.digest(entry.path)).digest !== entry.digest) throw new Error(changed)
      await copyFile(source, await this.files.local(before, true), constants.COPYFILE_EXCL)
      if (!sameFile(await metadata(source), entry.identity) || (await this.digest(before)).digest !== entry.digest) throw new Error(changed)
      await copyFile(await this.files.local(before), await this.files.local(destination, true), constants.COPYFILE_EXCL)
      await chmod(await this.files.local(destination, true), entry.identity.mode)
    }
  }
  async publish(tree: FolderTree, base: string, documents: ReadonlySet<string>, checkpoint: () => Promise<void>) {
    FolderMoveTree.validate(tree)
    for (const entry of tree.entries.filter(row => row.kind === 'directory').sort((a, b) => a.path.length - b.path.length)) {
      const disk = await this.files.local(entry.destination, true)
      if (entry.published) {
        if ((await this.info(entry.destination))?.type !== 'directory' || !sameNode(await metadata(disk), entry.published)) throw new Error(occupied)
      } else {
        // A crash between mkdir and the checkpoint can leave an empty directory.
        // Recovery must refuse it until explicitly removed, never adopt a path
        // whose ownership was not durably recorded.
        const parent = entry.destination.includes('/') ? entry.destination.slice(0, entry.destination.lastIndexOf('/')) : ''
        if (parent) await mkdir(await this.files.local(parent, true), { recursive: true })
        try { await mkdir(disk, { mode: entry.identity.mode | 0o700 }) } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(occupied); throw error }
        entry.published = await metadata(disk); await checkpoint()
      }
    }
    for (let index = 0; index < tree.entries.length; index++) {
      const entry = tree.entries[index]!
      if (entry.kind !== 'file' || documents.has(entry.path)) continue
      const stagedPath = this.snapshot(base, index, 'destination'), staged = await this.files.local(stagedPath, true), destination = await this.files.local(entry.destination, true)
      if ((await this.digest(this.snapshot(base, index, 'before'))).digest !== entry.digest || (await this.digest(stagedPath)).digest !== entry.digest) throw new Error(damaged)
      try { await link(staged, destination) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        if (!sameNode(await metadata(staged), await metadata(destination))) throw new Error(occupied)
      }
    }
  }
  async capture(tree: FolderTree, base: string, documents: ReadonlySet<string>) {
    for (let index = 0; index < tree.entries.length; index++) {
      const entry = tree.entries[index]!
      if (entry.kind !== 'file' || documents.has(entry.path)) continue
      const captured = this.snapshot(base, index, 'captured'), existing = await this.info(captured), source = existing ? captured : entry.path
      if (!sameFile(await metadata(await this.files.local(source, true)), entry.identity) || (await this.digest(source)).digest !== entry.digest) throw new Error('A source file changed. Its bytes are retained; resolve the outside change before continuing.')
      const destination = await this.files.local(entry.destination)
      if (!sameNode(await metadata(destination), await metadata(await this.files.local(this.snapshot(base, index, 'destination')))) || (await this.digest(entry.destination)).digest !== entry.digest) throw new Error('The moved file changed before the operation finished. Both files are retained.')
      if (!existing) await rename(await this.files.local(entry.path, true), await this.files.local(captured, true))
      if (!sameFile(await metadata(await this.files.local(captured)), entry.identity) || (await this.digest(captured)).digest !== entry.digest) throw new Error('A source file changed during capture. The captured bytes remain in file move recovery.')
    }
    for (const entry of tree.entries.filter(row => row.kind === 'directory').sort((a, b) => b.path.length - a.path.length)) {
      const info = await this.info(entry.path)
      if (!info) continue
      const disk = await this.files.local(entry.path, true)
      if (info.type !== 'directory' || !sameNode(await metadata(disk), entry.identity)) throw new Error(changed)
      // Never recursively remove the source. An outside file added after review
      // keeps its directory in place and leaves the operation visibly pending.
      await rmdir(disk)
    }
  }
  async finishPermissions(tree: FolderTree) {
    for (const entry of tree.entries.filter(row => row.kind === 'directory').sort((a, b) => b.path.length - a.path.length)) {
      const disk = await this.files.local(entry.destination, true)
      if (!entry.published || !sameNode(await metadata(disk), entry.published)) throw new Error(occupied)
      await chmod(disk, entry.identity.mode)
    }
  }
  async relocated(tree: FolderTree, base: string, documents: ReadonlySet<string>) {
    const result: { from: string; to: string }[] = []
    for (let index = 0; index < tree.entries.length; index++) {
      const entry = tree.entries[index]!
      if (entry.kind !== 'file' || documents.has(entry.path) || !await this.info(this.snapshot(base, index, 'captured'))) continue
      try {
        if (sameNode(await metadata(await this.files.local(entry.destination)), await metadata(await this.files.local(this.snapshot(base, index, 'destination'))))
          && (await this.digest(entry.destination)).digest === entry.digest) result.push({ from: entry.path, to: entry.destination })
      } catch { /* Do not adopt an outside replacement into an open buffer. */ }
    }
    return result
  }
  async original(tree: FolderTree, base: string, index: number, captured: boolean, offset: number, length: number) {
    FolderMoveTree.validate(tree)
    if (!Number.isSafeInteger(index) || index < 0 || tree.entries[index]?.kind !== 'file' || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > 512 * 1024) throw new Error(damaged)
    const path = this.snapshot(base, index, captured ? 'captured' : 'before'), target = await this.target(path), before = await this.fs.stat(target)
    if (!before || before.type !== 'file') throw new Error('The source has not been captured. Its current file remains at the original location.')
    const bytes = await this.fs.readByteRange(target, { offset, length }), after = await this.fs.stat(target)
    if (after?.version !== before.version) throw new Error('The captured original changed while reading. Try again.')
    return { data: Buffer.from(bytes).toString('base64'), bytes: after.size, version: after.version }
  }
}
