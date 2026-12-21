/** Assemble the original Harness toolchain into a portable, versioned SDK template. */
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inventory } from '../packages/create-plugin/sdk.mjs'
import { runPnpm } from '../packages/create-plugin/pnpm.mjs'
import { seedDependencyLock } from './seed-dependency-lock.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))

export async function preparePluginSdk(distribution) {
  const rootManifest = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))
  const creator = JSON.parse(await readFile(join(repo, 'packages/create-plugin/package.json'), 'utf8'))
  if (creator.version !== rootManifest.version || `pnpm@${creator.dependencies.pnpm}` !== rootManifest.packageManager) {
    throw new Error('The SDK initializer version and package manager must match the Rove release')
  }
  await mkdir(distribution)
  for (const file of await readdir(join(repo, 'packages/create-plugin'))) {
    if (file.endsWith('.mjs') || ['package.json', 'README.md'].includes(file)) {
      await cp(join(repo, 'packages/create-plugin', file), join(distribution, file))
    }
  }
  await cp(join(repo, 'LICENSE'), join(distribution, 'LICENSE'))
  // Ship the same pure configuration migration in the initializer without
  // requiring its unpublished workspace package from a public registry.
  const migrationSource = join(repo, 'packages/config-migration')
  await cp(join(migrationSource, 'index.mjs'), join(distribution, 'config-migration.mjs'))
  await cp(join(migrationSource, 'package-identities.json'), join(distribution, 'package-identities.json'))
  const sourceMigration = await readFile(join(distribution, 'migrate.mjs'), 'utf8')
  if (!sourceMigration.includes("'@rove/config-migration'")) throw new Error('SDK configuration migration import is missing')
  await writeFile(join(distribution, 'migrate.mjs'), sourceMigration.replaceAll("'@rove/config-migration'", "'./config-migration.mjs'"))
  const archiveManifest = structuredClone(creator)
  delete archiveManifest.dependencies['@rove/config-migration']
  archiveManifest.files.push('package-identities.json')
  await writeFile(join(distribution, 'package.json'), JSON.stringify(archiveManifest, null, 2) + '\n')
  const root = join(distribution, 'template')
  await cp(join(repo, 'packages/plugin-tools/template'), root, { recursive: true })
  const sdk = join(root, '.rove-sdk')
  await mkdir(sdk)
  await cp(join(repo, 'LICENSE'), join(sdk, 'LICENSE'))
  const catalog = new Map()
  for (const group of ['packages', 'vendor']) {
    for (const entry of await readdir(join(repo, group), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const path = join(repo, group, entry.name)
      try {
        const manifest = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'))
        catalog.set(manifest.name, { path, manifest })
      } catch (error) { if (error.code !== 'ENOENT') throw error }
    }
  }
  const workspace = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const example = JSON.parse(await readFile(join(root, 'packages/example/counter/package.json'), 'utf8'))
  const pending = Object.keys({ ...workspace.devDependencies, ...example.dependencies, ...example.peerDependencies, ...example.devDependencies }).filter(name => catalog.has(name))
  const closure = new Map()
  while (pending.length) {
    const name = pending.pop()
    if (closure.has(name)) continue
    const item = catalog.get(name)
    if (!item) throw new Error(`Missing SDK workspace package: ${name}`)
    closure.set(name, item)
    for (const [dependency, version] of Object.entries(item.manifest.dependencies ?? {})) {
      if (catalog.has(dependency)) pending.push(dependency)
      else if (version.startsWith('workspace:')) throw new Error(`Unresolved SDK dependency: ${dependency}`)
    }
  }
  const overrides = {}
  const packages = []
  for (const [name, { path, manifest }] of [...closure].sort(([a], [b]) => a.localeCompare(b))) {
    await runPnpm(['pack', '--pack-destination', sdk], path)
    const file = `${name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`
    overrides[name] = `file:.rove-sdk/${file}`
    packages.push({ name, version: manifest.version, file })
  }
  workspace.packageManager = rootManifest.packageManager
  workspace.engines = rootManifest.engines
  workspace.pnpm = { overrides }
  await writeFile(join(root, 'package.json'), JSON.stringify(workspace, null, 2) + '\n')
  await seedDependencyLock(root, { overrides })
  // Resolve once at release preparation; every consumer uses this frozen graph.
  await runPnpm(['install', '--lockfile-only', '--ignore-scripts', '--no-frozen-lockfile'], root)
  const { revision } = JSON.parse(await readFile(join(repo, 'vendor/harness-import.json'), 'utf8'))
  const legacy = JSON.parse(await readFile(join(migrationSource, 'package-identities.json'), 'utf8'))
  const release = { schemaVersion: 1, roveVersion: rootManifest.version, harnessRevision: revision, packageManager: rootManifest.packageManager, packages, legacyPackages: legacy.packages }
  await writeFile(join(sdk, 'release.json'), JSON.stringify(release, null, 2) + '\n')
  await writeFile(join(distribution, 'sdk.json'), JSON.stringify({ ...release, files: await inventory(root) }, null, 2) + '\n')
  return creator
}
