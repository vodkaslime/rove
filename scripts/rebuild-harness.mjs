/** Build pinned Harness sources in independent checkouts and compare import candidates. */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { copyFile, mkdir, mkdtemp, open, readFile, readdir, realpath, symlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { stableClientBuildPaths } from './harness-build-paths.mjs'
import { clientCatalogInputs } from './harness-client-catalog.mjs'
import { brandInputs } from './import-harness-brand.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const { values } = parseArgs({ options: {
  source: { type: 'string' }, revision: { type: 'string' }, output: { type: 'string' },
  check: { type: 'boolean' }, once: { type: 'boolean' }, offline: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} })
if (values.help) {
  console.log(`Usage: pnpm harness:rebuild [--source /path/to/deepseek-harness] [--revision COMMIT] [--output NEW_DIRECTORY] [--check] [--once] [--offline]

Builds the recorded upstream commit twice in isolated checkouts, using its
frozen lockfile and original native/Host/Client build commands. Runs Rove's
existing importer into each candidate directory, verifies its hashes, and
writes a comparison report. The source checkout and active vendor tree are
never modified. --once skips the second build and does not prove reproducibility.
--check also requires the candidate to match the active import. --offline
requires an already populated pnpm store. Outputs and logs remain for review.`)
  process.exit(0)
}

const baselineText = await readFile(join(repo, 'vendor/harness-import.json'), 'utf8')
const baseline = JSON.parse(baselineText)
const source = await realpath(resolve(values.source ?? join(repo, '../deepseek-harness')))
const revision = values.revision ?? baseline.revision
if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Use a full 40-character upstream commit SHA')
const tools = createRequire(join(repo, 'packages/desktop-tools/package.json'))
const pnpmManifestPath = tools.resolve('pnpm')
const pnpmManifest = JSON.parse(await readFile(pnpmManifestPath, 'utf8'))
const pnpm = join(dirname(pnpmManifestPath), pnpmManifest.bin.pnpm)
// Copy the complete importer/helper family, including newly introduced adapters.
const importers = (await readdir(join(repo, 'scripts'))).filter(name => /^(?:import-harness(?:-|\.)|harness-)/.test(name) && /\.(?:mjs|ts|css)$/.test(name)).concat('verify-harness.mjs').sort()
const slotInputs = clientCatalogInputs(repo)
const inputs = Object.fromEntries(await Promise.all([...importers.map(name => `scripts/${name}`), ...slotInputs, ...brandInputs, 'scripts/rebuild-harness.mjs', 'package.json', 'tsconfig.json', 'pnpm-lock.yaml'].map(async path => [path, hash(await readFile(join(repo, path)))])))
const releaseVersion = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8')).version
let output
if (values.output) {
  output = resolve(values.output)
  const withinSource = relative(source, output)
  if (!withinSource || (!withinSource.startsWith('..' + sep) && withinSource !== '..' && !isAbsolute(withinSource))) {
    throw new Error('Choose an output directory outside the upstream source checkout')
  }
  await mkdir(output) // Refuse any existing destination, including a prior attempt.
} else {
  await mkdir(join(repo, '.artifacts'), { recursive: true })
  output = await mkdtemp(join(repo, '.artifacts/harness-rebuild-'))
}
console.log(`Harness rebuild: ${revision}\nReview directory: ${output}`)
const report = {
  schemaVersion: 1, revision, source, toolchain: { node: process.version, pnpm: pnpmManifest.version, platform: process.platform, architecture: process.arch },
  importerInputs: inputs, baseline: hash(baselineText), runs: [], reproducible: null, matchesBaseline: null, status: 'building',
}
const saveReport = () => writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
await saveReport()
let active
let interrupted
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  interrupted ??= signal
  active?.kill(signal)
})

try {
  for (const label of values.once ? ['a'] : ['a', 'b']) {
    if (interrupted) throw new Error(`Build interrupted by ${interrupted}`)
    const directory = join(output, label)
    const checkout = join(directory, 'upstream')
    const candidate = join(directory, 'candidate')
    await mkdir(checkout, { recursive: true })
    await mkdir(join(candidate, 'scripts'), { recursive: true })
    const run = async (step, executable, args, cwd = checkout, environment = {}) => {
      console.log(`[${label}] ${step}`)
      await execute(executable, args, cwd, join(directory, `${step}.log`), environment)
    }
    await run('git-init', 'git', ['init', '--quiet'])
    await run('git-fetch', 'git', ['fetch', '--quiet', '--no-tags', '--depth=1', source, revision])
    await run('git-checkout', 'git', ['checkout', '--quiet', '--detach', revision])
    const upstreamManifest = JSON.parse(await readFile(join(checkout, 'package.json'), 'utf8'))
    if (upstreamManifest.packageManager !== `pnpm@${pnpmManifest.version}`) {
      throw new Error(`Upstream requires ${upstreamManifest.packageManager}; install that exact pnpm in @rove/desktop-tools before rebuilding`)
    }
    const lock = await readFile(join(checkout, 'pnpm-lock.yaml'))
    const environment = { TZ: 'UTC', LANG: 'C', LC_ALL: 'C', CI: 'true', NODE_ENV: 'production', LEFTHOOK: '0', PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1', ELECTRON_SKIP_BINARY_DOWNLOAD: '1' }
    const invoke = (step, args) => run(step, process.execPath, [pnpm, '--config.manage-package-manager-versions=false', '--config.package-manager-strict=false', ...args], checkout, environment)
    await invoke('install', ['install', '--frozen-lockfile', '--prod=false', ...(values.offline ? ['--offline'] : [])])
    await invoke('build-native', ['run', 'build:native-system'])
    // Resolve the original build metadata before applying the temporary CSS-path adaptation.
    await run('client-environment', process.execPath, ['--import', 'tsx/esm', '--input-type=module', '--eval',
      "import { repositoryClientBuildEnvironment } from './scripts/client-build-environment.ts'; console.log(JSON.stringify(repositoryClientBuildEnvironment(process.cwd(), {})))"])
    Object.assign(environment, JSON.parse(await readFile(join(directory, 'client-environment.log'), 'utf8')))
    const clientPresetPath = join(checkout, 'packages/client/tsdown.client.ts')
    const clientPreset = await readFile(clientPresetPath, 'utf8')
    const stablePreset = stableClientBuildPaths(clientPreset)
    await writeFile(clientPresetPath, stablePreset)
    try { await invoke('build-libraries', ['run', 'build:lib']) }
    finally { await writeFile(clientPresetPath, clientPreset) }
    if (hash(await readFile(join(checkout, 'pnpm-lock.yaml'))) !== hash(lock)) throw new Error('Upstream build modified its frozen lockfile')
    for (const name of importers) await copyFile(join(repo, 'scripts', name), join(candidate, 'scripts', name))
    for (const path of [...slotInputs, ...brandInputs]) {
      await mkdir(dirname(join(candidate, path)), { recursive: true })
      await copyFile(join(repo, path), join(candidate, path))
    }
    await copyFile(join(repo, 'tsconfig.json'), join(candidate, 'tsconfig.json'))
    await writeFile(join(candidate, 'package.json'), JSON.stringify({ private: true, type: 'module', version: releaseVersion }) + '\n')
    // Only the integration compiler uses Rove's installed tooling. Upstream
    // installs and compiles against its own checkout and frozen dependency tree.
    await symlink(await realpath(join(repo, 'node_modules')), join(candidate, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    await mkdir(join(candidate, 'vendor/harness-desktop'), { recursive: true })
    await symlink(await realpath(join(repo, 'vendor/harness-desktop/node_modules')), join(candidate, 'vendor/harness-desktop/node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    await run('import', process.execPath, [join(candidate, 'scripts/import-harness.mjs'), checkout], candidate)
    await run('verify', process.execPath, [join(candidate, 'scripts/verify-harness.mjs')], candidate)
    const manifest = JSON.parse(await readFile(join(candidate, 'vendor/harness-import.json'), 'utf8'))
    if (manifest.revision !== revision) throw new Error('Imported revision does not match the requested commit')
    report.runs.push({ label, lockfile: hash(lock), buildEnvironment: environment,
      sourceAdaptations: [{ path: 'packages/client/tsdown.client.ts', source: hash(clientPreset), built: hash(stablePreset) }],
      manifest: hash(JSON.stringify(manifest)), files: Object.keys(manifest.files).length,
      candidate: `${label}/candidate/vendor`, changes: compare(baseline.files, manifest.files) })
    await saveReport()
  }
  for (const [path, digest] of Object.entries(inputs)) {
    if (hash(await readFile(join(repo, path))) !== digest) throw new Error(`Build input changed during qualification: ${path}; rerun with stable inputs`)
  }
  if (hash(await readFile(join(repo, 'vendor/harness-import.json'))) !== report.baseline) throw new Error('Active import changed during qualification; review against the new baseline')
  const manifests = await Promise.all(report.runs.map(run => readFile(join(output, run.candidate, 'harness-import.json'), 'utf8').then(JSON.parse)))
  report.matchesBaseline = report.runs[0].changes.length === 0
  if (manifests.length === 2) {
    report.reproductionChanges = compare(manifests[0].files, manifests[1].files)
    report.reproducible = report.reproductionChanges.length === 0 && report.runs[0].lockfile === report.runs[1].lockfile
  }
  report.status = report.reproducible === false ? 'non-reproducible' : values.check && !report.matchesBaseline ? 'baseline-drift' : 'verified'
  await saveReport()
  console.log(`Candidate files: ${report.runs[0].files}; baseline changes: ${report.runs[0].changes.length}; reproducible: ${report.reproducible ?? 'not checked'}\nReport: ${join(output, 'report.json')}`)
  if (report.status !== 'verified') process.exitCode = 1
} catch (error) {
  report.status = interrupted ? 'interrupted' : 'failed'
  report.error = error instanceof Error ? error.message : String(error)
  await saveReport()
  console.error(`${report.error}\nReview retained logs at ${output}`)
  process.exitCode = interrupted === 'SIGINT' ? 130 : 1
}

function hash(value) { return createHash('sha256').update(value).digest('hex') }
function compare(previous, next) {
  return [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort().flatMap(path => {
    if (!previous[path]) return [{ path, kind: 'added' }]
    if (!next[path]) return [{ path, kind: 'removed' }]
    if (previous[path].source !== next[path].source || previous[path].imported !== next[path].imported) {
      return [{ path, kind: 'changed', upstreamChanged: previous[path].source !== next[path].source, importedChanged: previous[path].imported !== next[path].imported }]
    }
    return []
  })
}
async function execute(command, args, cwd, log, environment) {
  if (interrupted) throw new Error(`Build interrupted by ${interrupted}`)
  const file = await open(log, 'w')
  try {
    await new Promise((done, reject) => {
      const env = { ...process.env }
      for (const key of Object.keys(env)) if (key.startsWith('DSH_CLIENT_') || key === 'DSH_BUILD_CLIENT_PROFILE') delete env[key]
      Object.assign(env, environment)
      active = spawn(command, args, { cwd, env, stdio: ['ignore', file.fd, file.fd] })
      active.once('error', reject)
      active.once('close', (code, signal) => {
        active = undefined
        code === 0 ? done() : reject(new Error(`${command} ${args.join(' ')} failed (${code ?? signal}); see ${log}`))
      })
    })
  } finally { await file.close() }
}
