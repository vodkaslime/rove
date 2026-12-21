import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** Inventory the distributed template, including its lockfile and SDK archives. */
export async function inventory(directory, prefix = '') {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    const name = prefix + entry.name
    if (entry.isDirectory()) files.push(...await inventory(path, name + '/'))
    else if (entry.isFile()) {
      const bytes = await readFile(path)
      files.push({ path: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
    } else throw new Error(`SDK template contains an unsupported entry: ${name}`)
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

export async function verifyTemplate(distribution) {
  let release
  try { release = JSON.parse(await readFile(join(distribution, 'sdk.json'), 'utf8')) }
  catch (error) {
    throw new Error('SDK release metadata is unavailable. Use the archive produced by pnpm sdk:pack.', { cause: error })
  }
  const manifest = JSON.parse(await readFile(join(distribution, 'package.json'), 'utf8'))
  if (release.schemaVersion !== 1 || release.roveVersion !== manifest.version ||
      release.packageManager !== `pnpm@${manifest.dependencies.pnpm}` || !/^[a-f0-9]{40}$/.test(release.harnessRevision)) {
    throw new Error('SDK release metadata does not match this initializer')
  }
  const actual = await inventory(join(distribution, 'template'))
  if (JSON.stringify(actual) !== JSON.stringify(release.files)) {
    throw new Error('SDK template integrity check failed. Obtain an intact release archive before creating a workspace.')
  }
  return release
}
