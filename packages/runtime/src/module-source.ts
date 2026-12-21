import { lstat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { parseManifest, type ModuleManifest } from './module-manifest.js'
import { moduleDigest, moduleFile } from './module-files.js'

/** Portable saved source. Runtime state and configuration have separate owners. */
export interface ModuleSourceSnapshot {
  manifest: ModuleManifest
  source?: string
  clientSource?: string
}

/** Read the existing module format without importing or evaluating its code. */
export async function readModuleSource(directory: string) {
  if (!isAbsolute(directory)) throw new Error('Module source directory must be absolute')
  const info = await lstat(directory)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Module source must be a regular directory')
  const manifestPath = join(directory, 'module.json')
  const manifestText = await moduleFile(manifestPath)
  const json = JSON.parse(manifestText)
  const manifest = parseManifest(json, json?.name)
  const source = manifest.entry ? await moduleFile(join(directory, manifest.entry)) : undefined
  const clientSource = manifest.clientEntry ? await moduleFile(join(directory, manifest.clientEntry)) : undefined
  return { manifest, manifestPath, manifestText, source, clientSource, digest: moduleDigest(manifestText, source, clientSource), knownTemplate: false }
}
