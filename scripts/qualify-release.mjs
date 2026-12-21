/** Run existing release journeys sequentially against one completed application and SDK. */
import { execFile, spawn } from 'node:child_process'
import { constants, createWriteStream } from 'node:fs'
import { access, chmod, copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { parseArgs, promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { stageRelease, verifyRelease } from './release-delivery.mjs'

const repository = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(new URL('../vendor/harness-desktop/package.json', import.meta.url))
const { lt } = require('semver'), tar = require('tar')
const { positionals, values } = parseArgs({ allowPositionals: true, options: { previous: { type: 'string' }, 'previous-tag': { type: 'string' }, 'window-predecessor': { type: 'string' }, 'previous-remote-host': { type: 'string' }, powershell: { type: 'string' }, 'require-wayland': { type: 'boolean' } } })
if (positionals.length !== 4 || (values['previous-tag'] && !values.previous)) throw new Error('Usage: node scripts/qualify-release.mjs <prepared-runtime> <packaged-directory> <SDK.tgz> <new-output-directory> [--previous <verified-release-directory> [--previous-tag v<version>]] [--window-predecessor <multiwindow-AppImage>] [--previous-remote-host <retained-Host-package>] [--powershell <executable-path>] [--require-wayland]')
if (process.platform !== 'linux' || process.arch !== 'x64' || !process.env.DISPLAY) throw new Error('Release qualification requires Linux x64 and an X11 or Xwayland display. Use a headless Mutter session for complete X11 and Wayland coverage.')
if (values['require-wayland'] && !process.env.WAYLAND_DISPLAY) throw new Error('Wayland qualification requires an actual Wayland session; start a compositor before running the qualifier.')
const display = { x11: process.env.DISPLAY, wayland: process.env.WAYLAND_DISPLAY || null, waylandRequired: Boolean(values['require-wayland']) }
const [runtime, packaged, sdk, output] = positionals.map(path => resolve(path))
let powerShell
if (values.powershell !== undefined) {
  try {
    const executable = await realpath(resolve(values.powershell))
    await access(executable, constants.X_OK)
    const { stdout } = await promisify(execFile)(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()'], { timeout: 15000 })
    const version = stdout.trim()
    if (!/^7\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version)) throw new Error('Expected PowerShell 7')
    powerShell = { executable, version, executableSha256: createHash('sha256').update(await readFile(executable)).digest('hex') }
  } catch (error) { throw new Error('PowerShell qualification requires a working PowerShell 7 executable.', { cause: error }) }
}
await mkdir(output)
const evidence = join(output, 'evidence'), bundle = join(output, 'release')
await mkdir(evidence)
const steps = []
let manifest, previous
const environment = { ...process.env }
for (const key of Object.keys(environment)) if (key.startsWith('ROVE_TEST_')) delete environment[key]
if (powerShell) environment.ROVE_TEST_PWSH = powerShell.executable
const powerShellTests = carrier => powerShell ? [`powershell-agent-${carrier}`, `powershell-visible-${carrier}`] : []
Object.assign(environment, { ROVE_TEST_RUNTIME: runtime, ROVE_TEST_SDK_ARCHIVE: sdk, ROVE_TEST_PACKAGING_ARTIFACTS: join(evidence, 'packaging'),
  ROVE_REMOTE_HOST_PACKAGE: join(packaged, 'linux-unpacked/resources/remote-host'),
  ROVE_TEST_PACKAGE_ARTIFACTS: join(evidence, 'packages'),
  ROVE_TEST_DATA_ARTIFACTS: join(evidence, 'data'), ROVE_TEST_RELEASE_UPGRADE_ARTIFACTS: join(evidence, 'upgrade'),
  ROVE_TEST_APPIMAGE_UPGRADE_ARTIFACTS: join(evidence, 'appimage-upgrade'), ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS: join(evidence, 'update-errors') })

async function run(name, command, args, env = {}) {
  console.log(`Release qualification: ${name}`)
  const log = join(evidence, `${name}.log`), stream = createWriteStream(log, { flags: 'wx' })
  const step = { name, command: [command, ...args], log: `${name}.log`, status: 'running' }
  steps.push(step)
  try {
    await new Promise((done, reject) => {
      const child = spawn(command, args, { cwd: repository, env: { ...environment, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
      child.stdout.pipe(stream, { end: false }); child.stderr.pipe(stream, { end: false })
      child.once('error', reject)
      child.once('close', (code, signal) => code === 0 ? done() : reject(new Error(`${name} failed (${code ?? signal}); see ${log}`)))
    })
    step.status = 'passed'
  } catch (error) { step.status = 'failed'; throw error }
  finally { await new Promise(done => stream.end(done)) }
}
async function extract(directory, release, target) {
  await mkdir(target)
  await tar.x({ cwd: target, file: join(directory, `rove-${release.version}-linux-x64.tar.gz`), strict: true })
  return join(target, `rove-${release.version}-linux-x64`, 'rove')
}
async function electron(name, config, tests, env = {}) {
  await run(name, 'pnpm', ['exec', 'playwright', 'test', '--config', `tests/${config}.config.ts`,
    '--output', join(evidence, `${name}-results`), ...tests.map(test => `tests/${test}.spec.ts`)], env)
}
try {
  manifest = await stageRelease(packaged, sdk, bundle, { sourceRevision: process.env.GITHUB_SHA ?? null })
  if (manifest.platform !== 'linux' || manifest.architecture !== 'x64') throw new Error('These release journeys qualify Linux x64 artifacts only; native platforms require their own execution.')
  environment.ROVE_TEST_SDK_ARCHIVE = join(bundle, `rove-create-plugin-${manifest.version}.tgz`)
  if (manifest.updateFeed) environment.ROVE_TEST_UPDATE_METADATA = join(bundle, manifest.files.find(file => file.name.endsWith('-linux.yml')).name)
  if (values['window-predecessor']) {
    if (!manifest.updateFeed) throw new Error('Automatic multiwindow upgrade qualification requires a configured candidate update feed')
    environment.ROVE_TEST_PREVIOUS_WINDOW_APPIMAGE = resolve(values['window-predecessor'])
  }
  if (values.previous) {
    const directory = resolve(values.previous)
    previous = await verifyRelease(directory, { tag: values['previous-tag'] })
    if (previous.platform !== manifest.platform || previous.architecture !== manifest.architecture) throw new Error('The predecessor must match the qualification platform and architecture')
    if (!lt(previous.version, manifest.version)) throw new Error('The predecessor must be an earlier release')
    environment.ROVE_TEST_PREVIOUS_EXECUTABLE = await extract(directory, previous, join(output, 'previous'))
    // Downloaded artifacts do not preserve executable modes. Use an owned copy
    // for execution, leaving the verified predecessor bundle untouched.
    environment.ROVE_TEST_PREVIOUS_APPIMAGE = join(output, 'previous', `rove-${previous.version}-linux-x86_64.AppImage`)
    await copyFile(join(directory, `rove-${previous.version}-linux-x86_64.AppImage`), environment.ROVE_TEST_PREVIOUS_APPIMAGE)
    await chmod(environment.ROVE_TEST_PREVIOUS_APPIMAGE, 0o755)
    environment.ROVE_TEST_PREVIOUS_SDK = join(directory, `rove-create-plugin-${previous.version}.tgz`)
  }
  const executable = await extract(bundle, manifest, join(output, 'portable'))
  const appimage = join(bundle, `rove-${manifest.version}-linux-x86_64.AppImage`)
  await run('contents', 'python3', ['scripts/verify-release-contents.py', runtime, packaged, join(evidence, 'contents.json')])
  if (values['previous-remote-host']) await run('remote-host-upgrade', process.execPath,
    ['--import', 'tsx/esm', '--test', '--test-name-pattern=a versioned remote candidate', 'apps/desktop/test-built/ssh-install-recovery.test.ts'], {
      ROVE_PREVIOUS_REMOTE_HOST_PACKAGE: resolve(values['previous-remote-host']), ROVE_TEST_REMOTE_UPGRADE_ARTIFACTS: join(evidence, 'remote-upgrade'),
    })
  await run('sdk', process.execPath, ['--test', 'tests/plugin-sdk.test.mjs'])
  await electron('source', 'desktop', [...powerShellTests('desktop'), 'workspace-layout-desktop', 'terminal-contrast-desktop', 'author-guidance-desktop', 'event-inspection-desktop', 'client-service-desktop', 'host-reference-desktop', 'plugin-status-desktop', 'session-search-desktop', 'child-conversation-search-desktop', 'conversation-events-desktop', 'upstream-plugins-desktop', 'conversation-deletion-desktop', 'terminal-throughput-desktop', 'agent-sidebar-desktop', 'terminal-directory-desktop', 'workspace-windows-desktop', 'workspace-window-restoration-desktop', 'desktop-updates-desktop', 'ssh-project-desktop', 'remote-plugin-management-desktop', 'remote-core-configuration-desktop', 'remote-plugin-startup-repair-desktop', 'remote-management-closure-desktop', 'remote-conversation-deletion-desktop', 'remote-clients-desktop', 'remote-client-management-desktop', 'remote-client-agents-desktop', 'browser-draft-crash-desktop', 'remote-client-crash-desktop'], {
    ROVE_TEST_REMOTE_HOST_ARTIFACTS: join(evidence, 'ssh-source'),
    ROVE_TEST_DELETION_ARTIFACTS: join(evidence, 'source'), ROVE_TEST_TERMINAL_THROUGHPUT_ARTIFACTS: join(evidence, 'terminal-output-source'),
    ROVE_TEST_AGENT_SIDEBAR_ARTIFACTS: join(evidence, 'sidebar-source'), ROVE_TEST_TERMINAL_DIRECTORY_ARTIFACTS: join(evidence, 'directory-source'),
    ROVE_TEST_WORKSPACE_WINDOWS_ARTIFACTS: join(evidence, 'windows-source'), ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS: join(evidence, 'updates-source') })
  await electron('managed', 'managed', [...powerShellTests('managed'), 'terminal-layout-managed', 'terminal-contrast-managed', 'author-guidance-managed', 'event-inspection-managed', 'client-service-managed', 'host-reference-managed', 'plugin-status-managed', 'session-search-managed', 'child-conversation-search-managed', 'conversation-events-managed', 'upstream-plugins-managed', 'conversation-deletion-managed', 'terminal-throughput-managed', 'agent-sidebar-managed', 'terminal-directory-managed', 'managed-runtime-desktop', 'workspace-windows-managed',
    'workspace-window-restoration-managed', 'workspace-window-packages-managed', 'desktop-updates-managed', 'browser-draft-crash-managed', 'remote-client-crash-managed', ...(previous ? ['release-upgrade-managed'] : [])], {
    ROVE_TEST_DELETION_ARTIFACTS: join(evidence, 'managed'), ROVE_TEST_TERMINAL_THROUGHPUT_ARTIFACTS: join(evidence, 'terminal-output-managed'),
    ROVE_TEST_AGENT_SIDEBAR_ARTIFACTS: join(evidence, 'sidebar-managed'), ROVE_TEST_TERMINAL_DIRECTORY_ARTIFACTS: join(evidence, 'directory-managed'),
    ROVE_TEST_WORKSPACE_WINDOWS_ARTIFACTS: join(evidence, 'windows-managed'), ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS: join(evidence, 'updates-managed') })
  await electron('portable', 'packaged', [...powerShellTests('packaged'), 'terminal-layout-packaged', 'terminal-contrast-packaged', 'author-guidance-packaged', 'event-inspection-packaged', 'client-service-packaged', 'host-reference-packaged', 'plugin-status-packaged', 'session-search-packaged', 'child-conversation-search-packaged', 'conversation-events-packaged', 'desktop-packaged', 'upstream-plugins-packaged', 'conversation-deletion-packaged', 'terminal-throughput-packaged', 'agent-sidebar-packaged', 'terminal-directory-packaged', 'workspace-windows-packaged', 'workspace-window-restoration-packaged', 'workspace-window-packages-packaged', 'ssh-project-packaged', 'remote-management-packaged', 'remote-management-closure-packaged', 'remote-conversation-deletion-packaged', 'remote-client-management-packaged', 'browser-draft-crash-packaged', 'remote-client-crash-packaged', ...(previous ? ['release-upgrade-packaged'] : []),
    manifest.updateFeed ? 'desktop-updates-packaged' : 'manual-update-packaged'], {
    ROVE_TEST_EXECUTABLE: executable, ROVE_TEST_DELETION_ARTIFACTS: join(evidence, 'portable'), ROVE_TEST_TERMINAL_THROUGHPUT_ARTIFACTS: join(evidence, 'terminal-output-portable'),
    ROVE_TEST_REMOTE_HOST_ARTIFACTS: join(evidence, 'ssh-portable'),
    ROVE_TEST_AGENT_SIDEBAR_ARTIFACTS: join(evidence, 'sidebar-portable'), ROVE_TEST_TERMINAL_DIRECTORY_ARTIFACTS: join(evidence, 'directory-portable'),
    ROVE_TEST_WORKSPACE_WINDOWS_ARTIFACTS: join(evidence, 'windows-portable'), ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS: join(evidence, 'updates-portable') })
  await electron('appimage', 'packaged', [...powerShellTests('packaged'), 'terminal-layout-packaged', 'terminal-contrast-packaged', 'author-guidance-packaged', 'event-inspection-packaged', 'client-service-packaged', 'host-reference-packaged', 'plugin-status-packaged', 'session-search-packaged', 'child-conversation-search-packaged', 'conversation-events-packaged', 'appimage-packaged', 'upstream-plugins-packaged', 'conversation-deletion-packaged', 'terminal-throughput-packaged', 'agent-sidebar-packaged', 'terminal-directory-packaged', 'workspace-windows-packaged', 'workspace-window-restoration-packaged', 'workspace-window-packages-packaged', 'ssh-project-packaged', 'remote-management-packaged', 'remote-management-closure-packaged', 'remote-conversation-deletion-packaged', 'remote-client-management-packaged', 'browser-draft-crash-packaged', 'remote-client-crash-packaged',
    manifest.updateFeed ? 'desktop-updates-packaged' : 'manual-update-packaged'], {
    APPIMAGE_EXTRACT_AND_RUN: '1', ROVE_TEST_EXECUTABLE: appimage, ROVE_TEST_APPIMAGE: appimage, ROVE_TEST_DELETION_ARTIFACTS: join(evidence, 'appimage'),
    ROVE_TEST_REMOTE_HOST_ARTIFACTS: join(evidence, 'ssh-appimage'),
    ROVE_TEST_TERMINAL_THROUGHPUT_ARTIFACTS: join(evidence, 'terminal-output-appimage'), ROVE_TEST_WORKSPACE_WINDOWS_ARTIFACTS: join(evidence, 'windows-appimage'),
    ROVE_TEST_AGENT_SIDEBAR_ARTIFACTS: join(evidence, 'sidebar-appimage'), ROVE_TEST_TERMINAL_DIRECTORY_ARTIFACTS: join(evidence, 'directory-appimage'),
    ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS: join(evidence, 'updates-appimage') })
  if (previous?.updateFeed && manifest.updateFeed) await electron('appimage-upgrade', 'packaged', ['appimage-upgrade-packaged'], { ROVE_TEST_APPIMAGE: appimage })
  if (values['window-predecessor']) await electron('appimage-window-upgrade', 'packaged', ['appimage-window-upgrade-packaged'], { ROVE_TEST_APPIMAGE: appimage })
  await verifyRelease(bundle)
  await writeFile(join(output, 'qualification.json'), JSON.stringify({ status: 'passed', version: manifest.version, sourceRevision: manifest.sourceRevision, previousVersion: previous?.version ?? null,
    display, powerShell: powerShell ?? null, remoteHostPredecessor: values['previous-remote-host'] ? resolve(values['previous-remote-host']) : null,
    automaticUpdate: Boolean(previous?.updateFeed && manifest.updateFeed), multiwindowPredecessor: values['window-predecessor'] ? resolve(values['window-predecessor']) : null,
    steps, limitation: 'Local deterministic model fixtures; platform and public delivery evidence require their own execution.' }, null, 2) + '\n')
  console.log(`Qualified ${manifest.version}: ${bundle}`)
} catch (error) {
  await writeFile(join(output, 'qualification.json'), JSON.stringify({ status: 'failed', version: manifest?.version ?? null, display, powerShell: powerShell ?? null, steps, error: error.message }, null, 2) + '\n')
  console.error(error.message)
  process.exitCode = 1
}
