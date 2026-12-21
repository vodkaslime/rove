import { constants, existsSync, readFileSync } from 'node:fs'
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { legacyPackages, migratePluginYaml } from '@rove/config-migration'
import { desktopCorePackageOverrides, readDesktopCorePackageSet, verifyDesktopCorePackageSet } from '@rove/harness-desktop/core-package-set'
import { DESKTOP_PLUGIN_ARCHIVES_DIR, inspectPlugin, packageNameFromSpec, type DesktopProjectHooks } from '@rove/harness-desktop/project-manager'

const metadata = new Set(['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'desktop-release.json', 'desktop-packages.json', 'cordis.yml', 'cordis.patch.yml', 'rove-profile-migration.json'])
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'))

/** Detect only the known earlier composition and package-identity formats. */
export function requiresProfileMigration(project: string): boolean {
  const manifest = readJson(join(project, 'package.json'))
  return manifest.dsh?.profile?.bundles?.[0] === '@rove/desktop' ||
    readDesktopCorePackageSet(project).packages.some(pkg => Object.hasOwn(legacyPackages, pkg.name))
}

/** Use the original package verifier and plugin reader without executing old configuration. */
export function previousProfilePlugins(project: string) {
  if (!requiresProfileMigration(project)) return undefined
  const release = readJson(join(project, 'desktop-release.json'))
  const core = verifyDesktopCorePackageSet(project, release.version)
  const expected = desktopCorePackageOverrides(core)
  const manifest = readJson(join(project, 'package.json'))
  const bundles: unknown = manifest.dsh?.profile?.bundles
  if (manifest.name !== '@rove/desktop-runtime' || manifest.private !== true ||
      !manifest.dependencies || Object.entries(expected).some(([name, spec]) => manifest.dependencies[name] !== spec) ||
      !Array.isArray(bundles) || !bundles.every(name => typeof name === 'string') || new Set(bundles).size !== bundles.length) {
    throw new Error(`Cannot migrate an inconsistent desktop profile: ${project}`)
  }
  const prefix = bundles[0] === '@rove/desktop' ? 1 : bundles[0] === '@rove/runtime' && bundles[1] === '@rove/desktop' ? 2 : 0
  if (!prefix) throw new Error('The previous desktop profile has an unrecognized core bundle list')
  return (bundles.slice(prefix) as string[]).map(name => {
    if (packageNameFromSpec(name) !== name) throw new Error(`Invalid previous plugin identity: ${name}`)
    const plugin = inspectPlugin(project, name)
    const definition = readJson(join(project, 'node_modules', ...name.split('/'), 'package.json'))
    const old = Object.keys({ ...definition.dependencies, ...definition.peerDependencies, ...definition.optionalDependencies }).filter(key => Object.hasOwn(legacyPackages, key))
    if (old.length) {
      throw new Error(`Plugin ${name}@${plugin.version} requires the previous Rove SDK (${old.join(', ')}). Its author must rebuild it with rove-create-plugin migrate and provide a compatible release. The existing installation at ${project} has not been changed.`)
    }
    return plugin
  })
}

/** Preserve local profile sources/assets through the original package transaction. */
async function copyUserFiles(source: string, target: string, root = true): Promise<void> {
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (root && (metadata.has(entry.name) || ['node_modules', 'desktop-packages', DESKTOP_PLUGIN_ARCHIVES_DIR].includes(entry.name))) continue
    const from = join(source, entry.name), to = join(target, entry.name)
    if (entry.isDirectory()) { await mkdir(to, { recursive: true, mode: 0o700 }); await copyUserFiles(from, to, false) }
    else if (entry.isFile()) await cp(from, to, { force: false, errorOnExist: true })
    else throw new Error(`Profile migration cannot copy linked or special files: ${from}. Copy their source into the profile before retrying.`)
  }
}

export const profileMigrationHooks: Pick<DesktopProjectHooks, 'requiresRelease' | 'readPreviousPlugins' | 'prepareProject'> = {
  requiresRelease: requiresProfileMigration,
  readPreviousPlugins: previousProfilePlugins,
  async prepareProject(previous, project) {
    if (!previous) return
    await copyUserFiles(previous, project)
    const previousReport = join(previous, 'rove-profile-migration.json')
    if (existsSync(previousReport) && !existsSync(join(project, 'rove-profile-migration.json'))) {
      await copyFile(previousReport, join(project, 'rove-profile-migration.json'))
    }
    const patch = join(project, 'cordis.patch.yml')
    const before = existsSync(patch) ? await readFile(patch, 'utf8') : undefined
    const after = before === undefined ? undefined : migratePluginYaml(before)
    const legacy = requiresProfileMigration(previous)
    if (before === after && !legacy) return
    const backups = join(project, 'migration-backups')
    await mkdir(backups, { recursive: true, mode: 0o700 })
    const backup = await mkdtemp(join(backups, 'pre-canonical-'))
    for (const name of ['package.json', 'pnpm-workspace.yaml', 'cordis.patch.yml', 'rove-profile-migration.json']) {
      const from = join(previous, name)
      if (existsSync(from)) await copyFile(from, join(backup, name), constants.COPYFILE_EXCL)
    }
    if (after !== undefined && after !== before) await writeFile(patch, after)
    await writeFile(join(project, 'rove-profile-migration.json'), JSON.stringify({
      schemaVersion: 1,
      previousRelease: readJson(join(previous, 'desktop-release.json')).version,
      release: readJson(join(project, 'desktop-release.json')).version,
      legacyProfile: legacy, changedFiles: before === after ? [] : ['cordis.patch.yml'],
      backup: relative(project, backup),
    }, null, 2) + '\n', { mode: 0o600 })
  },
}
