import { constants, createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

/** Inspect application-owned paths without following linked files or directories. */
export async function dataPath(path: string) {
  const info = await lstat(path).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  })
  if (info && !info.isDirectory() && !info.isFile()) throw new Error(`Application data contains a linked or special path: ${path}`)
  return info
}

export async function dataDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 })
  if (!(await dataPath(path))?.isDirectory()) throw new Error(`Application data path is not a directory: ${path}`)
}

async function fileDigest(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

/** Stable content inventory; callers exclude only provider-owned transient or derived data. */
export async function dataInventory(root: string, omit: (path: string) => boolean = () => false): Promise<Record<string, string>> {
  const result: Record<string, string> = Object.create(null)
  const walk = async (path: string) => {
    if (omit(path)) return
    const full = join(root, path), info = await dataPath(full)
    if (!info) return
    if (info.isFile()) result[path] = await fileDigest(full)
    else for (const name of (await readdir(full)).sort()) await walk(path ? `${path}/${name}` : name)
  }
  await walk('')
  return result
}

/** Copy a stopped provider tree, refusing differing bytes at an already retained path. */
export async function copyDataTree(source: string, target: string, omit: (path: string) => boolean = () => false): Promise<void> {
  const walk = async (path: string) => {
    if (omit(path)) return
    const from = join(source, path), to = join(target, path), info = await dataPath(from)
    if (!info) return
    if (info.isDirectory()) {
      await dataDirectory(to)
      for (const name of (await readdir(from)).sort()) await walk(path ? `${path}/${name}` : name)
    } else {
      const present = await dataPath(to)
      if (present) {
        if (!present.isFile() || await fileDigest(from) !== await fileDigest(to)) throw new Error(`Application data conflicts at ${to}; source ${from} was retained`)
      } else await copyFile(from, to, constants.COPYFILE_EXCL)
    }
  }
  await walk('')
}

export const dataDigest = (inventory: Record<string, string>) => createHash('sha256').update(JSON.stringify(inventory)).digest('hex')

/** Original history locks and regenerable caches do not identify a legacy data snapshot. */
export function legacyDerived(path: string): boolean {
  return path === 'storage/session_projcache.json' || path === 'storage/session_projcache' ||
    path.endsWith('/session.lock') || path === 'attachments/v1/tmp' || path === 'attachments/v1/request-images'
}

export const legacyFamilies = (path: string) => Boolean(path && !['history', 'storage', 'attachments'].includes(path.split('/')[0]!)) || legacyDerived(path)
