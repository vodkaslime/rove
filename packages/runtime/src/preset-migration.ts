import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { legacyPackages, migratePluginYaml } from '@rove/config-migration'

/** Publish one new preset generation without changing the previous app's data. */
export async function migrateUserPresets(previous: string, destination: string) {
  const existing = await lstat(destination).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  })
  if (existing) {
    if (!existing.isDirectory()) throw new Error(`Preset directory is not a regular directory: ${destination}`)
    return
  }
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
  const staging = await mkdtemp(join(dirname(destination), '.rove-preset-migration-'))
  const changed: string[] = []
  const warnings: Array<{ file: string; message: string }> = []
  const copy = async (source: string, target: string, prefix = '') => {
    await mkdir(target, { recursive: true, mode: 0o700 })
    for (const entry of await readdir(source, { withFileTypes: true })) {
      const name = prefix + entry.name
      const from = join(source, entry.name), to = join(target, entry.name)
      if (entry.isDirectory()) await copy(from, to, name + '/')
      else if (entry.isFile()) {
        await cp(from, to)
        let text: string | undefined
        if (/\.ya?ml$/.test(entry.name)) {
          const before = await readFile(from, 'utf8')
          text = before
          let after: string
          try { after = migratePluginYaml(before) }
          catch (error) {
            // Invalid presets already appear as unavailable in the original
            // roster. Preserve them without preventing other presets migrating.
            warnings.push({ file: name, message: error instanceof Error ? error.message : String(error) })
            continue
          }
          if (before !== after) { await writeFile(to, after); changed.push(name) }
          text = after
        } else if (/\.(?:[cm]?[jt]sx?|md)$/.test(entry.name)) {
          text = await readFile(from, 'utf8')
        }
        if (text !== undefined) {
          const references = [...new Set(text.match(/@rove\/[\w.-]+/g) ?? [])].filter(name => Object.hasOwn(legacyPackages, name))
          if (references.length) warnings.push({ file: name, message: `Legacy package references require review: ${references.join(', ')}. Source code, instructions and configuration strings are preserved; only Cordis entry names migrate automatically.` })
        }
      } else throw new Error(`Preset migration cannot copy linked or special files: ${from}. Keep the original and copy its source files before retrying.`)
    }
  }
  try {
    const source = await lstat(previous).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    })
    if (source) {
      if (!source.isDirectory()) throw new Error(`Previous preset directory is not a regular directory: ${previous}`)
      await copy(previous, staging)
    }
    await writeFile(join(staging, 'rove-migration.json'), JSON.stringify({ schemaVersion: 1, source: previous, changed, warnings }, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    try { await rename(staging, destination) }
    catch (error) {
      // Another startup can finish the same generation first. Never replace
      // its published data or recopy the older generation over user edits.
      if (!['EEXIST', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      if (!(await lstat(destination)).isDirectory()) throw error
    }
    return { warnings, reportPath: join(destination, 'rove-migration.json') }
  } finally { await rm(staging, { recursive: true, force: true }) }
}
