import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import { desktopApplicationVersion } from './remote-host-info.js'

export interface RemoteHostTarget { platform: 'linux' | 'darwin'; architecture: 'x64' | 'arm64' }
export interface RemoteHostPackage extends RemoteHostTarget {
  schemaVersion: 1
  applicationVersion: string
  file: string
  bytes: number
  sha256: string
}

/** Verify the application-supplied Host archive before copying it to the selected SSH machine. */
export async function readRemoteHostPackage(directory: string, target: RemoteHostTarget, signal: AbortSignal) {
  signal.throwIfAborted()
  let value: unknown
  try { value = JSON.parse(await readFile(join(directory, 'remote-host.json'), 'utf8')) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`This application has no remote Host package for ${target.platform}/${target.architecture}.`)
    throw error
  }
  if (!value || typeof value !== 'object') throw new Error('Invalid remote Host package metadata.')
  const row = value as RemoteHostPackage
  if (row.schemaVersion !== 1 || row.applicationVersion !== desktopApplicationVersion || row.platform !== target.platform || row.architecture !== target.architecture
    || typeof row.file !== 'string' || basename(row.file) !== row.file || !/^rove-host-[a-zA-Z0-9.+_-]+\.tar\.gz$/.test(row.file)
    || !Number.isSafeInteger(row.bytes) || row.bytes <= 0 || typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.sha256)) {
    throw new Error(`Choose the Rove ${desktopApplicationVersion} Host package for ${target.platform}/${target.architecture}.`)
  }
  const path = join(directory, row.file)
  if ((await stat(path)).size !== row.bytes) throw new Error('The remote Host archive has changed. Restore its matching release package.')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk)
  if (hash.digest('hex') !== row.sha256) throw new Error('The remote Host archive failed its release checksum.')
  return { ...row, path }
}
