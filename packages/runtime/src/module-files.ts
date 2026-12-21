import { lstat, mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

export async function moduleDirectory(path: string) {
  await mkdir(path, { recursive: true })
  const info = await lstat(path)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`Module directory must not be a symlink: ${path}`)
}

export async function moduleFile(path: string, maxBytes = 256 * 1024) {
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink() || info.size > maxBytes) throw new Error(`Expected a regular module file under ${maxBytes} bytes: ${path}`)
  return readFile(path, 'utf8')
}

export function moduleDigest(manifest: string, source?: string, clientSource?: string) {
  const hash = createHash('sha256').update(manifest).update('\0').update(source ?? '')
  if (clientSource !== undefined) hash.update('\0client\0').update(clientSource)
  return hash.digest('hex')
}
