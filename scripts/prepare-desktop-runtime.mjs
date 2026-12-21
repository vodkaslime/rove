/** Prepare real npm core packages and an offline seed for the original desktop installer. */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { createRequire } from 'node:module'
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { createSeedMetadata, verifySeedIntegrity } from '../vendor/harness-desktop/lib/project-manager.js'
import { DESKTOP_HOST_PROTOCOL_VERSION } from '../vendor/harness-desktop/lib/host-protocol.js'
import { verifyDesktopCoreLockfile } from '../vendor/harness-desktop/lib/core-package-set.js'
import { archivePnpmStore, extractPnpmStoreArchives, removePnpmProjectRegistrations } from '../vendor/harness-desktop/lib/seed-store.js'
import { verifyDesktopExecutables } from './verify-desktop-executables.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const tools = createRequire(new URL('../packages/desktop-tools/package.json', import.meta.url))
const pnpmRoot = dirname(tools.resolve('pnpm'))
const pnpmManifest = JSON.parse(await readFile(join(pnpmRoot, 'package.json'), 'utf8'))
const pnpm = join(pnpmRoot, pnpmManifest.bin.pnpm)
const rootManifest = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))
const args = process.argv.slice(2)
const destination = args[0] && !args[0].startsWith('--') ? args.shift() : undefined
const options = new Map()
while (args.length) {
  const key = args.shift(), value = args.shift()
  if (!['--cache-runtime', '--desktop-package'].includes(key) || !value || value.startsWith('--') || options.has(key)) {
    throw new Error('Usage: node scripts/prepare-desktop-runtime.mjs [output-directory] [--cache-runtime prepared-runtime-directory] [--desktop-package compiled-desktop-directory]')
  }
  options.set(key, resolve(value))
}
const output = resolve(destination ?? join(repo, '.desktop-build', 'runtime'))
const cacheSeed = options.has('--cache-runtime') ? join(options.get('--cache-runtime'), 'seed') : undefined
const desktopPackage = options.get('--desktop-package')
const scratch = await mkdtemp(join(tmpdir(), 'rove-desktop-seed-'))
const seed = join(scratch, 'seed')
const store = join(scratch, 'store')
const packageDir = join(seed, 'desktop-packages')
await mkdir(packageDir, { recursive: true })

function run(entry, args, cwd, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('ROVE_DESKTOP_WINDOWS_')))
    const child = spawn(process.execPath, [entry, ...args], { cwd, env: { ...environment, ...extraEnv }, stdio: 'inherit' })
    child.once('error', reject)
    child.once('close', (code, signal) => code === 0 ? resolve() : reject(new Error(`pnpm ${args[0]} failed (${code ?? signal})`)))
  })
}
const seedPnpm = args => run(pnpm, [
  '--config.registry=https://registry.npmjs.org/', `--config.store-dir=${store}`,
  '--config.enable-global-virtual-store=false', `--config.userconfig=${join(scratch, 'npmrc')}`, ...args,
], seed, { XDG_CACHE_HOME: join(scratch, 'cache'), XDG_CONFIG_HOME: join(scratch, 'config'), XDG_STATE_HOME: join(scratch, 'state') })

try {
  // Reuse only an explicitly selected, integrity-verified Rove seed. Extraction
  // populates this build's private store and never changes the source runtime.
  if (cacheSeed) {
    verifySeedIntegrity(cacheSeed)
    extractPnpmStoreArchives(cacheSeed, store)
    console.log(`Loaded verified package cache from ${cacheSeed}`)
  }
  const catalog = new Map()
  for (const group of ['apps', 'packages', 'vendor']) for (const entry of await readdir(join(repo, group), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const path = join(repo, group, entry.name)
    try {
      const manifest = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'))
      catalog.set(manifest.name, { path, manifest })
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  const closure = new Map()
  if (desktopPackage) {
    const manifest = JSON.parse(await readFile(join(desktopPackage, 'package.json'), 'utf8'))
    if (manifest.name !== '@rove/desktop' || manifest.version !== rootManifest.version) throw new Error('Use a compiled @rove/desktop package matching the application version.')
    catalog.set(manifest.name, { path: desktopPackage, manifest })
  }
  const pending = ['@rove/cli', '@rove/desktop']
  while (pending.length) {
    const name = pending.pop()
    if (closure.has(name)) continue
    const entry = catalog.get(name)
    if (!entry) throw new Error(`Missing core package ${name}`)
    closure.set(name, entry)
    for (const [dependency, version] of Object.entries(entry.manifest.dependencies ?? {})) {
      if (catalog.has(dependency)) pending.push(dependency)
      else if (version.startsWith('workspace:')) throw new Error(`Unresolved workspace dependency ${dependency}`)
    }
  }
  const packPnpm = process.env.npm_execpath ?? pnpm
  const records = []
  for (const [name, { path, manifest }] of [...closure].sort(([a], [b]) => a.localeCompare(b))) {
    await run(packPnpm, ['--config.manage-package-manager-versions=false', '--config.package-manager-strict=false', 'pack', '--pack-destination', packageDir], path)
    const file = `${name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`
    const bytes = await readFile(join(packageDir, file))
    records.push({ name, version: manifest.version, file, bytes: bytes.length, integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}` })
  }
  const packageSet = { schemaVersion: 1, packages: records }
  await writeFile(join(seed, 'desktop-packages.json'), JSON.stringify(packageSet, null, 2) + '\n')
  createSeedMetadata(seed, { schemaVersion: 1, version: rootManifest.version, hostProtocolVersion: DESKTOP_HOST_PROTOCOL_VERSION, nodeVersion: process.versions.node, pnpmVersion: pnpmManifest.version })
  await writeFile(join(scratch, 'npmrc'), '')
  await seedPnpm(['install', '--lockfile-only', '--ignore-scripts'])
  // Large native archives need a longer transfer window than metadata reads.
  await seedPnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--fetch-timeout=1800000'])
  verifyDesktopCoreLockfile(await readFile(join(seed, 'pnpm-lock.yaml'), 'utf8'), packageSet)
  // Prove that the complete locked graph installs from the prepared store.
  await rm(join(seed, 'node_modules'), { recursive: true, force: true })
  await seedPnpm(['install', '--offline', '--frozen-lockfile', '--trust-lockfile'])
  const executables = verifyDesktopExecutables(seed)
  await writeFile(join(seed, 'executables.json'), JSON.stringify({ platform: process.platform, architecture: process.arch, executables }, null, 2) + '\n')
  await rm(join(seed, 'node_modules'), { recursive: true, force: true })
  removePnpmProjectRegistrations(store)
  archivePnpmStore(seed, store)
  const extracted = join(scratch, 'extracted')
  extractPnpmStoreArchives(seed, extracted)
  const inventory = []
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) await visit(path)
      else if (entry.isFile()) {
        const body = await readFile(path)
        inventory.push({ path: path.slice(seed.length + 1).replaceAll('\\', '/'), bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') })
      } else throw new Error(`Unsupported seed entry ${path}`)
    }
  }
  await visit(seed)
  inventory.sort((a, b) => a.path.localeCompare(b.path))
  await writeFile(join(seed, 'integrity.json'), JSON.stringify({ schemaVersion: 2, files: inventory }, null, 2) + '\n')
  verifySeedIntegrity(seed)
  await mkdir(output, { recursive: true })
  // The caller selects a build output directory; only its owned seed/tools are replaced.
  await rm(join(output, 'seed'), { recursive: true, force: true })
  await rm(join(output, 'pnpm'), { recursive: true, force: true })
  await cp(seed, join(output, 'seed'), { recursive: true })
  await cp(pnpmRoot, join(output, 'pnpm'), { recursive: true })
  await mkdir(join(output, 'node'), { recursive: true })
  const node = join(output, 'node', process.platform === 'win32' ? 'node.exe' : 'node')
  await rm(node, { force: true })
  await pipeline(createReadStream(process.execPath), createWriteStream(node, { flags: 'wx' }))
  if (process.platform !== 'win32') await chmod(node, 0o755)
  console.log(`Prepared ${records.length} real core packages and offline store at ${output}`)
} finally { await rm(scratch, { recursive: true, force: true }) }
