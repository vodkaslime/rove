/** Package a verified prepared runtime using Harness's Electron Builder / offline pnpm layout. */
import { build } from 'esbuild'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { isBuiltin, createRequire } from 'node:module'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { verifySeedIntegrity } from '../vendor/harness-desktop/lib/project-manager.js'
import { extractPnpmStoreArchives, archivePnpmStore, removePnpmProjectRegistrations } from '../vendor/harness-desktop/lib/seed-store.js'
import { preparePackagedNode } from './prepare-packaged-node.mjs'
import { prepareRemoteHostArchive } from './remote-host-archive.mjs'
import { desktopConfig } from '../apps/desktop/electron-builder.config.mjs'
import { desktopReleaseTarget, desktopArtifactNames } from './desktop-release-target.mjs'
import { desktopUpdateFeed } from '../vendor/harness-desktop/lib/update-feed.js'

const repo = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const unpacked = args.includes('--dir')
const positional = args.filter(arg => arg !== '--dir')
if (positional.length > 2 || positional.some(arg => arg.startsWith('--'))) throw new Error('Usage: node scripts/package-desktop.mjs [prepared-runtime [output-directory]] [--dir]')
const target = desktopReleaseTarget()
const updateFeed = desktopUpdateFeed(process.env.ROVE_DESKTOP_UPDATE_ORIGIN, process.platform, process.arch)
// Validate the original release identity before downloading or staging work.
desktopConfig({}, target.platform)
const source = resolve(positional[0] ?? join(repo, '.desktop-build/runtime'))
const output = resolve(positional[1] ?? join(repo, '.desktop-build/releases'))
const seed = join(source, 'seed')
verifySeedIntegrity(seed)
const release = JSON.parse(await readFile(join(seed, 'desktop-release.json'), 'utf8'))
const executables = JSON.parse(await readFile(join(seed, 'executables.json'), 'utf8'))
if (executables.platform !== process.platform || executables.architecture !== process.arch) throw new Error('Prepare the runtime on the packaging target before building its desktop app')
const desktopRequire = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const toolRequire = createRequire(new URL('../packages/desktop-tools/package.json', import.meta.url))
const electronVersion = desktopRequire('electron/package.json').version
const scratchRoot = join(repo, '.desktop-build')
await mkdir(scratchRoot, { recursive: true })
const scratch = await mkdtemp(join(scratchRoot, 'package-work-'))
const app = join(scratch, 'app')
const runtime = join(scratch, 'runtime')
const store = join(scratch, 'store')

function run(executable, argv, cwd, env = {}) {
  return new Promise((resolve, reject) => {
    const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('ROVE_DESKTOP_WINDOWS_')))
    const child = spawn(executable, argv, { cwd, env: { ...environment, ...env }, stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`${executable} exited with ${code ?? signal}`)))
  })
}

try {
  await mkdir(app, { recursive: true })
  await mkdir(runtime, { recursive: true })
  await cp(seed, join(runtime, 'seed'), { recursive: true })
  await cp(join(source, 'pnpm'), join(runtime, 'pnpm'), { recursive: true })
  const node = await preparePackagedNode(release.nodeVersion, join(runtime, 'node'), join(scratchRoot, 'downloads'))
  const pnpmManifest = JSON.parse(await readFile(join(runtime, 'pnpm/package.json'), 'utf8'))
  if (pnpmManifest.version !== release.pnpmVersion) throw new Error('Prepared pnpm version differs from the seed release')
  const executable = join(runtime, 'node', target.platform === 'win32' ? 'node.exe' : 'node')
  const pnpm = join(runtime, 'pnpm/bin/pnpm.mjs')
  await writeFile(join(scratch, 'npmrc'), '')
  const install = argv => run(executable, [pnpm, `--config.store-dir=${store}`, '--config.enable-global-virtual-store=false', `--config.userconfig=${join(scratch, 'npmrc')}`, ...argv], app,
    { XDG_CACHE_HOME: join(scratch, 'cache'), XDG_CONFIG_HOME: join(scratch, 'config'), XDG_STATE_HOME: join(scratch, 'state'), CI: 'true' })
  for (const name of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'desktop-packages']) await cp(join(seed, name), join(app, name), { recursive: true })
  extractPnpmStoreArchives(seed, store)
  let macOSSeedSigning
  if (target.platform === 'darwin') {
    const { resolveMacOSSigningEnvironment } = await import('../vendor/harness-desktop-release/desktop-release-environment.mjs')
    const { signMacOSSeedStore, verifyMacOSSeedStore } = await import('../vendor/harness-desktop-release/macos-seed-store.mjs')
    const signing = resolveMacOSSigningEnvironment(process.env)
    macOSSeedSigning = await signMacOSSeedStore(store, 'org.rove.desktop', signing)
    // Prove the rewritten index still installs before archiving the signed CAS.
    await install(['install', '--offline', '--frozen-lockfile', '--trust-lockfile'])
    await rm(join(app, 'node_modules'), { recursive: true, force: true })
    removePnpmProjectRegistrations(store)
    const signedSeed = join(runtime, 'seed')
    archivePnpmStore(signedSeed, store)
    // The original archiver removes its loose store after writing the shards.
    // Restore it for the signature check and the shell's offline installation.
    extractPnpmStoreArchives(signedSeed, store)
    const verified = verifyMacOSSeedStore(store, signing)
    if (verified !== macOSSeedSigning.signedFiles) throw new Error('Archived macOS seed signature inventory differs from the signed store')
    const files = []
    async function visit(directory) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name)
        if (entry.isDirectory()) await visit(path)
        else if (entry.isFile()) {
          if (path === join(signedSeed, 'integrity.json')) continue
          const bytes = await readFile(path)
          files.push({ path: path.slice(signedSeed.length + 1).replaceAll('\\', '/'), bytes: bytes.length,
            sha256: createHash('sha256').update(bytes).digest('hex') })
        } else throw new Error(`Unsupported signed seed entry ${path}`)
      }
    }
    await visit(signedSeed)
    files.sort((a, b) => a.path.localeCompare(b.path))
    await writeFile(join(signedSeed, 'integrity.json'), JSON.stringify({ schemaVersion: 2, files }, null, 2) + '\n')
    verifySeedIntegrity(signedSeed)
  }
  await install(['install', '--offline', '--frozen-lockfile', '--trust-lockfile'])
  const installed = createRequire(join(app, 'package.json'))
  const desktopRoot = dirname(installed.resolve('@rove/desktop/package.json'))
  const installedDesktop = createRequire(join(desktopRoot, 'package.json'))
  const desktopManifest = JSON.parse(await readFile(join(desktopRoot, 'package.json'), 'utf8'))
  if (desktopManifest.version !== release.version) throw new Error('Desktop package and release versions differ')
  // Bundle before pruning the installer-only dependency graph. Both the bootstrap
  // and migration data come from this offline installation, never the live source tree.
  const remoteHostDirectory = target.platform === 'win32' ? undefined : join(scratch, 'remote-host')
  const remoteHost = remoteHostDirectory ? await prepareRemoteHostArchive({ runtime, desktopRoot,
    nodeDirectory: join(runtime, 'node'), output: remoteHostDirectory }) : undefined
  const result = await build({
    entryPoints: [join(desktopRoot, 'dist/electron/main.js')],
    outfile: join(app, 'dist/electron/main.js'), bundle: true, platform: 'node', format: 'esm', target: 'node24',
    tsconfigRaw: {}, metafile: true,
    plugins: [{ name: 'preserve-harness-packages', setup(builder) {
      builder.onResolve({ filter: /^[^./]/ }, args => args.path.startsWith('@rove/runtime/') ? undefined : { path: args.path, external: true })
    } }],
  })
  const originalManifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8'))
  const dependencies = {}
  for (const entry of Object.values(result.metafile.outputs).flatMap(output => output.imports)) {
    if (!entry.external || entry.path === 'electron' || isBuiltin(entry.path)) continue
    const name = entry.path.startsWith('@') ? entry.path.split('/').slice(0, 2).join('/') : entry.path.split('/')[0]
    const version = originalManifest.dependencies[name] ?? (desktopManifest.dependencies[name] && installedDesktop(`${name}/package.json`).version)
    if (!version || version.startsWith('workspace:')) throw new Error(`Packaged shell dependency has no locked source: ${name}`)
    dependencies[name] = version
  }
  // Resolved dynamically for the original management HTML/CSS/JS assets.
  dependencies['@rove/harness-desktop'] = originalManifest.dependencies['@rove/harness-desktop']
  for (const file of ['preload.cjs', 'preload-plugins.cjs']) await cp(join(desktopRoot, 'dist/electron', file), join(app, 'dist/electron', file))
  await cp(join(desktopRoot, 'dist/renderer'), join(app, 'dist/renderer'), { recursive: true })
  for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) await cp(join(repo, name), join(app, name))
  // Preserve Electron's existing default userData identity across source and
  // packaged launches; product/executable/desktop names are separate metadata.
  await writeFile(join(app, 'package.json'), JSON.stringify({ name: desktopManifest.name, version: release.version, private: true, type: 'module',
    description: 'An open, terminal-first agentic workspace.', author: 'Rove contributors', license: 'MIT', desktopName: 'rove.desktop', main: 'dist/electron/main.js',
    exports: { './package.json': './package.json' }, dependencies }, null, 2) + '\n')
  // New direct dependencies require registry metadata even when their exact
  // versions already occur transitively in the seed. Artifact installation
  // remains offline, so pruning cannot introduce bytes absent from the seed.
  await install(['install', '--lockfile-only', '--ignore-scripts'])
  await install(['install', '--offline', '--frozen-lockfile', '--prod', '--trust-lockfile'])
  // A fresh Node observes the rewritten manifest after graph pruning; this
  // builder has already cached the original installer project's package scope.
  await run(executable, ['--input-type=module', '--eval', `
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(resolve('dist/electron/main.js'));
assert.equal(require.resolve('@rove/desktop/package.json'), resolve('package.json'));
assert.equal(require('@rove/desktop/package.json').version, process.argv[1]);
`, release.version], app)
  const options = { app, runtime, output, electronDist: join(dirname(desktopRequire.resolve('electron/package.json')), 'dist'), electronVersion,
    notices: join(repo, 'THIRD_PARTY_NOTICES.md'), harnessLicense: join(repo, 'vendor/harness-desktop/LICENSE'), icon: join(repo, 'apps/desktop/build/icon.png'), updateFeed,
    ...(remoteHost ? { remoteHostDirectory, remoteHostFile: remoteHost.file } : {}) }
  // Keep the original function hooks in executable configuration; JSON drops them.
  const configFile = join(scratch, 'builder.mjs')
  await writeFile(configFile, `import { desktopConfig } from ${JSON.stringify(pathToFileURL(join(repo, 'apps/desktop/electron-builder.config.mjs')).href)};\nexport default desktopConfig(${JSON.stringify(options)});\n`)
  const signingEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith('ROVE_DESKTOP_WINDOWS_')))
  await run(process.execPath, [toolRequire.resolve('electron-builder/cli.js'), '--config', configFile, target.builderPlatform, target.builderArch,
    ...(unpacked ? ['--dir'] : []), '--publish', 'never'], repo, signingEnv)
  const artifacts = []
  const names = desktopArtifactNames(release.version, target.platform, target.arch)
  for (const name of unpacked ? [] : [...names.application, ...names.sidecars].sort((a, b) => a.localeCompare(b))) {
    const bytes = await readFile(join(output, name))
    if (bytes.length === 0) throw new Error(`Empty desktop release artifact: ${name}`)
    artifacts.push({ name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  const report = { schemaVersion: 1, version: release.version, platform: process.platform, architecture: process.arch,
    electronVersion, node, pnpmVersion: pnpmManifest.version,
    seedInventorySha256: createHash('sha256').update(await readFile(join(runtime, 'seed/integrity.json'))).digest('hex'),
    ...(macOSSeedSigning ? { macOSSeedSigning } : {}),
    ...(remoteHost ? { remoteHost } : {}),
    shellDependencies: dependencies, artifacts, unpackedOnly: unpacked, updateFeed: updateFeed ?? null }
  await writeFile(join(output, 'release.json'), JSON.stringify(report, null, 2) + '\n')
  if (artifacts.length) await writeFile(join(output, 'SHA256SUMS'), artifacts.map(file => `${file.sha256}  ${file.name}\n`).join(''))
  console.log(`Packaged Rove ${release.version}: ${output}`)
} finally { await rm(scratch, { recursive: true, force: true }) }
