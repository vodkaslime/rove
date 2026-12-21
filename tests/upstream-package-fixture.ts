import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, realpath, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const repository = fileURLToPath(new URL('..', import.meta.url))
const { x, c } = createRequire(join(repository, 'vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const fixtures = join(repository, 'tests/fixtures/upstream-plugins')
export const upstreamEntries = [
  { id: 'upstream-reference', name: '@deepseek-ai/dsh-session-reference' },
  { id: 'upstream-jobs', name: '@deepseek-ai/dsh-client-ui-jobs' },
  { id: 'upstream-editor', name: '@deepseek-ai/dsh-tool-str-replace-editor' },
  { id: 'upstream-badge', name: '@deepseek-ai/dsh-skill-badge' },
]

/** Published npm archives stay byte-identical; fixtures never rewrite plugin code or metadata. */
export async function upstreamArchives() {
  const records = JSON.parse(await readFile(join(fixtures, 'packages.json'), 'utf8')) as Array<{
    name: string; version: string; file: string; integrity: string
  }>
  for (const record of records) {
    const bytes = await readFile(join(fixtures, record.file))
    if ('sha512-' + createHash('sha512').update(bytes).digest('base64') !== record.integrity) {
      throw new Error(`Published plugin integrity mismatch: ${record.name}`)
    }
  }
  return records.map(record => ({ ...record, archive: join(fixtures, record.file) }))
}

/** Compose original registry packages against the source Host's actual shared dependencies. */
export async function upstreamPackageFixture(root: string) {
  const modules = join(root, 'node_modules')
  const archives = await upstreamArchives()
  for (const record of archives) {
    const target = join(modules, record.name)
    await mkdir(target, { recursive: true })
    await x({ file: record.archive, cwd: target, strip: 1 })
  }
  for (const entry of await readdir(join(repository, 'vendor'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const source = join(repository, 'vendor', entry.name)
    let manifest: { name: string }
    try { manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8')) }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error }
    if (archives.some(record => record.name === manifest.name)) continue
    const target = join(modules, manifest.name)
    await mkdir(dirname(target), { recursive: true })
    await symlink(source, target, 'dir')
  }
  const require = createRequire(join(repository, 'vendor/harness-typert-registry/package.json'))
  await symlink(dirname(require.resolve('zod/package.json')), join(modules, 'zod'), 'dir')
  const config = join(root, 'plugins.cordis.yml')
  await writeFile(config, JSON.stringify(upstreamEntries))
  // References now ship in the core. Replace that provider explicitly before
  // mounting the byte-identical published implementation from this directory.
  const patch = join(root, 'core.patch.yml')
  await writeFile(patch, JSON.stringify([{ id: 'session-references', disabled: true }]))
  return { config, patch }
}

/** An ordinary composition bundle depends on the unchanged published packages. */
export async function upstreamBundle(root: string) {
  const directory = join(root, 'upstream-bundle')
  const target = join(directory, 'package')
  await mkdir(target, { recursive: true })
  const name = '@rove-example/upstream-compatibility'
  await writeFile(join(target, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module',
    dependencies: Object.fromEntries((await upstreamArchives()).map(record => [record.name, record.version])),
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }))
  await writeFile(join(target, 'cordis.patch.yml'), JSON.stringify([{ id: 'session-references', disabled: true }, { insert: upstreamEntries }]))
  const archive = join(directory, 'bundle.tgz')
  await c({ gzip: true, file: archive, cwd: directory }, ['package'])
  return { name, archive }
}

/** Compare the actual managed dependency graph with retained published files. Core overrides remain authoritative. */
export async function inspectUpstreamInstallation(project: string, output: string) {
  const projectRequire = createRequire(join(project, 'package.json'))
  const bundleRequire = createRequire(projectRequire.resolve('@rove-example/upstream-compatibility/package.json'))
  const projectManifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
  const packages = []
  for (const record of await upstreamArchives()) {
    const installed = dirname(await realpath(bundleRequire.resolve(`${record.name}/package.json`)))
    const manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8')) as { version: string }
    const expected = join(output, 'published', record.name)
    await mkdir(expected, { recursive: true })
    await x({ file: record.archive, cwd: expected, strip: 1 })
    const files = await readdir(expected, { recursive: true, withFileTypes: true })
    const differences = [], matching = []
    for (const file of files) {
      if (!file.isFile()) continue
      const name = relative(expected, join(file.parentPath, file.name)).replaceAll('\\', '/')
      const published = await readFile(join(expected, name))
      let actual: Buffer | undefined
      try { actual = await readFile(join(installed, name)) }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
      if (actual?.equals(published)) matching.push(name)
      else differences.push(name)
    }
    packages.push({ name: record.name, expectedVersion: record.version, installedVersion: manifest.version,
      resolution: projectManifest.dependencies[record.name] ? 'pinned-core' : 'published-archive', matching, differences })
  }
  await writeFile(join(output, 'installed-packages.json'), JSON.stringify(packages, null, 2) + '\n')
  return packages
}
