import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Read the SDK ownership recorded by a previously created author workspace. */
export async function readWorkspaceSdk(root, aliases) {
  let release
  try { release = JSON.parse(await readFile(join(root, '.rove-sdk/release.json'), 'utf8')) }
  catch (error) {
    throw new Error('The source has no readable .rove-sdk/release.json. Use migrate for a legacy author workspace.', { cause: error })
  }
  const invalid = () => { throw new Error('The source SDK release metadata is unsupported. Restore its original .rove-sdk/release.json before upgrading.') }
  if (release?.schemaVersion !== 1 || typeof release.roveVersion !== 'string' ||
      typeof release.packageManager !== 'string' || !release.packageManager.startsWith('pnpm@') ||
      typeof release.harnessRevision !== 'string' || !/^[a-f0-9]{40}$/.test(release.harnessRevision) ||
      !Array.isArray(release.packages) || !release.packages.length) invalid()
  const names = new Set(), files = new Set()
  for (const item of release.packages) {
    if (!item || typeof item.name !== 'string' || typeof item.version !== 'string' ||
        typeof item.file !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.tgz$/.test(item.file) ||
        names.has(item.name) || files.has(item.file)) invalid()
    if (aliases[item.name]) throw new Error('The source uses legacy SDK package names. Run rove-create-plugin migrate first.')
    names.add(item.name); files.add(item.file)
  }
  if (!names.has('@rove/plugin-tools')) invalid()
  return release
}

/** Align SDK-owned dependency declarations with the chosen release; retain author dependencies. */
export function upgradeSdkDependencies(manifest, previous, versions) {
  const owned = new Set(previous.packages.map(item => item.name))
  const changes = []
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, before] of Object.entries(manifest[field] ?? {})) {
      const version = versions.get(name)
      if (!version) {
        if (owned.has(name)) throw new Error(`The selected SDK no longer supplies ${name}, used in ${field}. Review that dependency before upgrading.`)
        continue
      }
      if (typeof before !== 'string' || before.startsWith('workspace:')) {
        throw new Error(`SDK dependency ${name} in ${field} must use an SDK version, not a workspace replacement.`)
      }
      if (before !== version) {
        manifest[field][name] = version
        changes.push({ field, package: name, before, after: version })
      }
    }
  }
  return changes
}
