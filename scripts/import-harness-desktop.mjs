import { adaptManagerLocale } from './import-harness-i18n.mjs'
import { adaptManagerAppearance, managerAppearanceNote } from './import-harness-appearance.mjs'
/** Import Harness's desktop pipes and Node Host lifecycle; replace only application composition. */
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'
import { profileEditorUi } from './import-harness-profile-editor.mjs'
import { desktopArchiveSources, desktopArchiveUi } from './import-harness-archives.mjs'

export async function importDesktop(upstream, destination, hashes) {
  const target = join(destination, 'harness-desktop')
  await mkdir(join(target, 'src'), { recursive: true })
  const sources = {
    'host-process.ts': 'apps/desktop/src/host-process.ts',
    'host-protocol.ts': 'apps/desktop/src/host-protocol.ts',
    'wire.ts': 'apps/desktop-host/src/wire.ts',
    'host.ts': 'apps/desktop-host/src/index.ts',
    'project-manager.ts': 'apps/desktop/src/project-manager.ts',
    'core-package-set.ts': 'apps/desktop/src/core-package-set.ts',
    'paths.ts': 'apps/desktop/src/paths.ts',
    'release.ts': 'apps/desktop/src/release.ts',
    'seed-store.ts': 'apps/desktop/src/seed-store.ts',
    'ipc.ts': 'apps/desktop/src/ipc.ts',
    'locale.ts': 'apps/desktop/src/locale.ts',
    'single-instance.ts': 'apps/desktop/src/single-instance.ts',
    'update-coordinator.ts': 'apps/desktop/src/update-coordinator.ts',
    'update-prompt.ts': 'apps/desktop/src/main.ts',
    'update-feed.ts': 'apps/desktop/scripts/desktop-auto-update-environment.mjs',
    'static-assets.ts': 'apps/desktop/src/main.ts',
  }
  const sourceHashes = {}
  for (const [name, path] of Object.entries(sources)) {
    const original = await readFile(join(upstream, path), 'utf8')
    let content = original
    if (name === 'update-feed.ts') {
      const start = original.indexOf('function httpsOrigin(')
      const end = original.indexOf('\n/**', start)
      if (start < 0 || end < 0) throw new Error('Missing original Desktop HTTPS origin validation')
      const validate = original.slice(start, end).replace('function httpsOrigin(value, name)', 'function httpsOrigin(value: string, name: string)')
      const targetStart = original.indexOf('export function resolveDesktopAutoUpdateTarget(')
      const targetEnd = original.indexOf('\n/**', targetStart)
      if (targetStart < 0 || targetEnd < 0) throw new Error('Missing original Desktop update target resolution')
      const targets = original.slice(targetStart, targetEnd).replace('platform, arch)', 'platform: string, arch: string)')
      content = `/** Original Harness HTTPS origin validation and target mapping for Rove update feeds. */\n${validate}\nconst UPDATE_TARGETS = new Set(['mac-arm64', 'mac-x64', 'win-x64', 'linux-x64', 'linux-arm64'])\n${targets}\n/** Resolve an explicitly configured release origin; unconfigured builds have no updater feed. */\nexport function desktopUpdateFeed(origin: string | undefined, platform: string, arch: string) {\n  if (origin === undefined) return undefined\n  const target = resolveDesktopAutoUpdateTarget(platform, arch)\n  return { provider: 'generic' as const, url: httpsOrigin(origin.trim(), 'ROVE_DESKTOP_UPDATE_ORIGIN') + '/rove/desktop/' + target + '/' }\n}\n`
    }
    if (name === 'update-prompt.ts') {
      const prompt = original.slice(original.indexOf('  const checkAndPrompt = async'), original.indexOf('  const openPluginWindow ='))
      if (!prompt.includes('const installed = await updates.install()')) throw new Error('Missing original Desktop update prompt')
      content = `/** Original Harness native update confirmation and failure presentation. */\nimport { dialog } from 'electron'\nimport type { DesktopUpdateCoordinator } from './update-coordinator.js'\nimport { formatDesktopMessage, type DesktopMessages } from './locale.js'\n\nexport function createDesktopUpdatePrompt(updates: Pick<DesktopUpdateCoordinator, 'check' | 'install'>, messages: DesktopMessages) {\n${prompt}  return checkAndPrompt\n}\n`
    }
    if (name === 'static-assets.ts') {
      const mime = original.slice(original.indexOf('const MIME:'), original.indexOf('interface RuntimeResources'))
      const serve = original.slice(original.indexOf('async function serveShellAsset('), original.indexOf('async function main():'))
      if (!mime.startsWith('const MIME:') || !serve.includes("const root = resolve(app.getAppPath(), 'renderer')")) throw new Error('Missing original Desktop asset carrier')
      content = `/** Original Harness Desktop static-asset carrier with an app-supplied root. */\nimport { readFile } from 'node:fs/promises'\nimport { extname, join, normalize, resolve, sep } from 'node:path'\n\n${mime}${serve}`
        .replace('async function serveShellAsset(request: Request)', 'export async function serveDesktopAsset(request: Request, root: string)')
        .replace("  const root = resolve(app.getAppPath(), 'renderer')\n", '')
    }
    if (name === 'host-process.ts') {
      content = content.replace("import { join } from 'node:path'", "import { join } from 'node:path'\nimport { createRequire } from 'node:module'")
        .replace("join(this.projectDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'index.js')", "createRequire(join(this.projectDir, 'package.json')).resolve('@rove/harness-desktop/host')")
    }
    if (name === 'host.ts') {
      const wire = original.slice(original.indexOf('import {\n  DESKTOP_HOST_PROTOCOL_VERSION'), original.indexOf("} from './wire.ts'") + "} from './wire.ts'".length)
      const types = original.slice(original.indexOf('export { DESKTOP_HOST_PROTOCOL_VERSION }'), original.indexOf('interface PackageManifest'))
      const transport = original.slice(original.indexOf('interface NodeRequestInit'))
      content = `/** Harness desktop Host transport with Rove application composition. */\nimport { closeSync, createReadStream, createWriteStream, readFileSync } from 'node:fs'\nimport { once } from 'node:events'\nimport { join } from 'node:path'\nimport { createRequire } from 'node:module'\nimport { pathToFileURL } from 'node:url'\n${wire}\n\n${types}${transport}`
      const start = content.indexOf('  const absoluteProject = resolve(projectDir)')
      const end = content.indexOf('  const requests = new Map', start)
      content = content.slice(0, start) + `  const require = createRequire(join(projectDir, 'package.json'))\n  const manifest = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8')) as { name: string }\n  const { createAppHost } = await import(pathToFileURL(require.resolve('@rove/desktop/host')).href) as {\n    createAppHost(options: { profileDir?: string }): Promise<{ fetch(request: Request): Promise<Response>; dispose(): Promise<void> }>\n  }\n  const application = await createAppHost({ profileDir: manifest.name === '@rove/desktop' ? undefined : projectDir })\n  const version = (JSON.parse(readFileSync(require.resolve('@rove/desktop/package.json'), 'utf8')) as { version: string }).version\n` + content.slice(end)
      content = content.replace('      await current?.fiber.dispose()\n      current = undefined', '      await application.dispose()')
        .replace('dshVersion: dshVersion(absoluteProject)', 'dshVersion: version')
      const routeStart = content.indexOf('        const response = url.pathname === DESKTOP_STREAM_PATH')
      const routeEnd = content.indexOf('        await writeResponse(', routeStart)
      content = content.slice(0, routeStart) + '        const response = await application.fetch(request)\n' + content.slice(routeEnd)
    }
    if (name === 'project-manager.ts' || name === 'core-package-set.ts') {
      content = content.replaceAll("'@deepseek-ai/dsh-desktop-runtime'", "'@rove/desktop-runtime'")
        .replaceAll("'@deepseek-ai/dsh-desktop-host'", "'@rove/desktop'")
        .replaceAll("'@deepseek-ai/dsh'", "'@rove/cli'")
        .replace("['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']", "['@rove/runtime', '@rove/desktop']")
        .replace("  'lib/index.js',\n  'config/desktop.cordis.patch.yml',", "  'dist/electron/app-host.js',\n  'config/desktop.cordis.patch.yml',")
    }
    if (name === 'project-manager.ts') {
      // The original SDK child installs the published Harness subprocess
      // provider too. Its reviewed postinstall only chmods node-pty's helper.
      const buildPolicy = "  protobufjs: false\\n"
      if (content.split(buildPolicy).length !== 2) throw new Error('Missing desktop dependency build policy')
      content = content.replace(buildPolicy, "  '@deepseek-ai/dsh-subprocess-local@0.1.5-rc.3': true\\n" + buildPolicy)
      // Staging contains metadata only until pnpm runs. Read the remaining
      // installed versions from the active profile under the existing lock.
      content = content.replace('const remaining = pluginRecords(projectDir).filter', 'const remaining = pluginRecords(this.paths.profile).filter')
      // Core profiles now use the original user patch layer. Keep that file
      // through the installer's existing staging and release transactions.
      content = content.replace("  'package.json',\n", "  'package.json',\n  'cordis.patch.yml',\n")
        .replace('          const plugins = pluginRecords(this.paths.profile)\n          copyMetadata(seedDir, stagingProfile)', "          const plugins = pluginRecords(this.paths.profile)\n          copyMetadata(seedDir, stagingProfile)\n          const userPatch = join(this.paths.profile, 'cordis.patch.yml')\n          if (existsSync(userPatch)) copyFileSync(userPatch, join(stagingProfile, 'cordis.patch.yml'))")
      // Application data migration runs inside the existing transaction lock,
      // before the unchanged health check and directory activation/rollback.
      const replace = (before, after, count = 1) => {
        if (content.split(before).length !== count + 1) throw new Error(`Missing desktop migration anchor: ${before}`)
        content = content.replaceAll(before, after)
      }
      replace('export interface DesktopProjectHooks {', `export interface DesktopProjectHooks {
  /** Recognize an application-owned legacy profile even at the same development version. */
  requiresRelease?(projectDir: string): boolean
  /** Read a verified predecessor's plugins; undefined retains the original current reader. */
  readPreviousPlugins?(projectDir: string): readonly DesktopPluginRecord[] | undefined
  /** Prepare application-owned files in staging before the original health check. */
  prepareProject?(previousProjectDir: string | undefined, projectDir: string): Promise<void>`)
      replace('&& this.installedPackageVersion(DESKTOP_HOST_PACKAGE) === target.version) {', '&& this.installedPackageVersion(DESKTOP_HOST_PACKAGE) === target.version\n        && !hooks.requiresRelease?.(this.paths.profile)) {')
      replace('const plugins = pluginRecords(this.paths.profile)', 'const plugins = hooks.readPreviousPlugins?.(this.paths.profile) ?? pluginRecords(this.paths.profile)')
      replace('        await hooks.healthCheck(stagingProfile)', '        await hooks.prepareProject?.(existsSync(this.paths.profile) ? this.paths.profile : undefined, stagingProfile)\n        await hooks.healthCheck(stagingProfile)', 2)
      replace('function inspectPlugin(projectDir:', 'export function inspectPlugin(projectDir:')
      // Configuration edits use the same staged install/check/activation path.
      // The application prepares and parses its patch through prepareProject.
      replace('export type DesktopProjectMutation =', "export type DesktopProjectMutation =\n  | { readonly type: 'profile-refresh' }")
      replace("    switch (mutation.type) {", "    switch (mutation.type) {\n      case 'profile-refresh':\n        await this.runPnpm(projectDir, ['install', '--offline', '--frozen-lockfile', '--trust-lockfile'])\n        return")
      replace("  'cordis.patch.yml',\n", "  'cordis.patch.yml',\n  'rove-profile-migration.json',\n")
      // Observe the original pnpm diagnostics without changing its process,
      // lock, retry, installation or activation behavior.
      replace('    readonly runtime: DesktopRuntimeExecutables,\n', '    readonly runtime: DesktopRuntimeExecutables,\n    private readonly onOutput?: (chunk: string) => void,\n')
      replace('        diagnostics = (diagnostics + chunk).slice(-MAX_PNPM_DIAGNOSTIC_BYTES)', `        diagnostics = (diagnostics + chunk).slice(-MAX_PNPM_DIAGNOSTIC_BYTES)
        try { this.onOutput?.(chunk) }
        catch (error) { console.error('desktop project: output observer failed', error) }`)
    }
    if (name === 'paths.ts') {
      content = content.replace("import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'\n", '')
        .replace('dshHome: string = resolveDshHome()', 'dshHome: string')
    }
    if (name === 'project-manager.ts') content = desktopArchiveSources(content)
    if (name === 'locale.ts') content = content.replaceAll('DeepSeek Harness', 'Rove')
    content = content.replaceAll("'./host-protocol.ts'", "'./host-protocol.js'").replaceAll("'./wire.ts'", "'./wire.js'")
      .replace(/from '(\.\/[^']+)\.ts'/g, "from '$1.js'")
    sourceHashes[name] = createHash('sha256').update(original).digest('hex')
    await writeFile(join(target, 'src', name), content)
    hashes[`harness-desktop/src/${name}`] = { source: sourceHashes[name], imported: createHash('sha256').update(content).digest('hex') }
  }
  await writeFile(join(target, 'package.json'), JSON.stringify({ name: '@rove/harness-desktop', version: '0.0.0', private: true, type: 'module', license: 'MIT',
    dependencies: { semver: '^7.8.5', tar: '^7.5.0', '@types/semver': '^7.8.0', 'electron-updater': '^6.8.9' },
    devDependencies: { electron: '^44.11.6' },
    exports: { '.': { types: './lib/host-process.d.ts', default: './lib/host-process.js' }, './host': './lib/host.js', './renderer/*': './renderer/*', './*': { types: './lib/*.d.ts', default: './lib/*.js' } }, files: ['lib', 'renderer', 'LICENSE', 'UPSTREAM.md'] }, null, 2) + '\n')
  await mkdir(join(target, 'renderer'), { recursive: true })
  for (const name of ['plugin-manager.html', 'plugin-manager.js', 'plugin-manager.css']) {
    const original = await readFile(join(upstream, 'apps/desktop/renderer', name), 'utf8')
    let content = original
    // Electron does not implement window.prompt. Keep the upstream operation
    // and copy, with an inline native HTML input for its target version.
    if (name === 'plugin-manager.js') {
      content = content.replace("      update.addEventListener('click', () => {\n        const next = window.prompt(message('targetVersion', { name: plugin.name }), plugin.version)?.trim()", "      const target = document.createElement('input')\n      target.value = plugin.version\n      target.setAttribute('aria-label', message('targetVersion', { name: plugin.name }))\n      update.addEventListener('click', () => {\n        const next = target.value.trim()")
        .replace('actions.append(update, remove)', 'actions.append(target, update, remove)')
      const listAnchor = '    list.replaceChildren(...plugins.map(plugin => {'
      if (content.split(listAnchor).length !== 2 || content.split('      target.value = plugin.version').length !== 2) throw new Error('Missing desktop version-draft anchors')
      // Progress polling refreshes inventory after a refused operation; keep the user's inline target.
      content = content.replace(listAnchor, `    const focused = list.contains(document.activeElement) && document.activeElement.dataset.package
      ? { name: document.activeElement.dataset.package, start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd } : undefined
    const targets = new Map([...list.querySelectorAll('input[data-package]')]
      .filter(target => target.value !== target.dataset.installedVersion)
      .map(target => [target.dataset.package, target.value]))
${listAnchor}`)
        .replace('      target.value = plugin.version', `      target.value = targets.get(plugin.name) ?? plugin.version
      target.dataset.package = plugin.name
      target.dataset.installedVersion = plugin.version`)
        .replace('    empty.hidden = plugins.length !== 0', `    empty.hidden = plugins.length !== 0
    if (focused) {
      const target = [...list.querySelectorAll('input[data-package]')].find(input => input.dataset.package === focused.name)
      if (target) { target.focus(); target.setSelectionRange(focused.start, focused.end) }
    }`)
      const anchor = "  const refresh = document.querySelector('#refresh')"
      if (content.split(anchor).length !== 2) throw new Error('Missing desktop progress UI anchor')
      content = content.replace(anchor, anchor + String.raw`
  let localBusy = false
  let observedBusy = false
  let previousPhase
  let disposed = false
  let pollTimer
  const progress = document.querySelector('#package-progress')
  const progressTitle = document.querySelector('#progress-title')
  const progressPhase = document.querySelector('#progress-phase')
  const progressTime = document.querySelector('#progress-time')
  const progressBar = document.querySelector('#progress-bar')
  const progressOutput = document.querySelector('#progress-output')
  const progressDetails = document.querySelector('#progress-details')
  const progressHint = document.querySelector('#progress-hint')
  const progressError = document.querySelector('#progress-read-error')
  const copyProgress = document.querySelector('#copy-progress')
  const phases = { preparing: 'Preparing packages', installing: 'Downloading and installing packages',
    checking: 'Checking the updated workspace', activating: 'Activating the update',
    restarting: 'Restarting the workspace', completed: 'Completed', failed: 'Failed' }

  function refreshControls() {
    for (const control of document.querySelectorAll('button:not([data-progress-action]), input')) control.disabled = localBusy || observedBusy
  }
  copyProgress.addEventListener('click', async () => {
    copyProgress.disabled = true
    try { await api.plugins.copyProgress(); progressHint.textContent = 'Copied package operation details.' }
    catch (error) { progressHint.textContent = String(error) }
    finally { copyProgress.disabled = false }
  })
  async function pollProgress() {
    try {
      const next = await api.plugins.progress()
      if (disposed) return
      progressError.hidden = true
      progress.hidden = next === null
      observedBusy = Boolean(next && !next.finishedAt)
      refreshControls()
      if (next) {
        progress.dataset.phase = next.phase
        progressTitle.textContent = next.operation
        progressPhase.textContent = phases[next.phase]
        const elapsed = Math.max(0, Math.floor(((next.finishedAt ?? Date.now()) - next.startedAt) / 1000))
        progressTime.textContent = 'Elapsed: ' + Math.floor(elapsed / 60) + 'm ' + (elapsed % 60) + 's'
        progressBar.hidden = !observedBusy
        if (progressOutput.textContent !== next.output) {
          const follow = progressOutput.scrollHeight - progressOutput.scrollTop - progressOutput.clientHeight < 24
          progressOutput.textContent = next.output || 'Waiting for package-manager output…'
          if (follow) progressOutput.scrollTop = progressOutput.scrollHeight
        }
        if (previousPhase !== next.phase) {
          progressHint.textContent = observedBusy ? 'Package downloads may retry. The output below shows their progress.'
            : next.phase === 'failed' ? 'Review the output, then retry the package action above. Refresh checks the installed versions.'
            : 'The updated workspace is ready.'
          if (next.phase === 'failed') progressDetails.open = true
          if (!observedBusy) await render()
        }
        status.textContent = observedBusy ? next.operation + ' — ' + phases[next.phase]
          : next.phase === 'failed' ? next.error : messages.operationComplete
        previousPhase = next.phase
      }
    } catch (error) {
      if (!disposed) { progressError.hidden = false; progressError.textContent = 'Could not read package progress. Retrying… ' + String(error) }
    } finally {
      if (!disposed) pollTimer = setTimeout(pollProgress, 500)
    }
  }
  window.addEventListener('pagehide', () => { disposed = true; clearTimeout(pollTimer) }, { once: true })
`)
        .replace("    for (const control of document.querySelectorAll('button, input')) control.disabled = busy", '    localBusy = busy\n    refreshControls()')
        .replace('    empty.hidden = plugins.length !== 0', '    empty.hidden = plugins.length !== 0\n    refreshControls()')
        .replace("  await load(messages.loadingPlugins, '')", "  await load(messages.loadingPlugins, '')\n  void pollProgress()")
    }
    if (name === 'plugin-manager.html') {
      content = content.replace('      <section aria-labelledby="installed-heading">', `      <p id="progress-read-error" role="alert" hidden></p>
      <section id="package-progress" aria-label="Package operation" hidden>
        <h2 id="progress-title"></h2>
        <div class="progress-summary"><strong id="progress-phase" aria-live="polite"></strong><span id="progress-time"></span></div>
        <progress id="progress-bar" aria-label="Package operation in progress"></progress>
        <p id="progress-hint"></p>
        <details id="progress-details"><summary>Package manager output</summary><pre id="progress-output" tabindex="0" aria-label="Package manager output"></pre></details>
        <button id="copy-progress" class="quiet" type="button" data-progress-action>Copy details</button>
      </section>
      <section aria-labelledby="installed-heading">`)
    }
    if (name === 'plugin-manager.css') {
      content += `
#package-progress { padding: 18px; border: 1px solid ButtonBorder; border-radius: 10px; }
#package-progress h2 { font-size: 1rem; overflow-wrap: anywhere; }
.progress-summary { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 12px; }
#progress-time, #progress-hint { color: GrayText; font-size: 0.85rem; }
#progress-bar { width: 100%; height: 8px; margin-bottom: 12px; }
#progress-output { max-height: 180px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.8rem; line-height: 1.5; user-select: text; }
#progress-details summary { cursor: pointer; }
#copy-progress { margin-top: 12px; }
#status { white-space: pre-wrap; overflow-wrap: anywhere; }
`
    }
    content = desktopArchiveUi(name, profileEditorUi(name, content))
    if (name === 'plugin-manager.css') {
      // Guidance, paths and operation status are enabled content. GrayText is
      // the platform's disabled-control color and can fail body-text contrast.
      content = content.replaceAll('color: GrayText', 'color: color-mix(in srgb, CanvasText 70%, Canvas)')
    }
    content = adaptManagerLocale(name, adaptManagerAppearance(name, content))
    await writeFile(join(target, 'renderer', name), content)
    hashes[`harness-desktop/renderer/${name}`] = { source: createHash('sha256').update(original).digest('hex'), imported: createHash('sha256').update(content).digest('hex') }
  }
  const appearanceBoot = 'window.roveAppearance.applyInitial()\n'
  await writeFile(join(target, 'renderer/rove-appearance.js'), appearanceBoot)
  hashes['harness-desktop/renderer/rove-appearance.js'] = { source: createHash('sha256').update(appearanceBoot).digest('hex'), imported: createHash('sha256').update(appearanceBoot).digest('hex') }
  const foundation = await readFile(new URL('./import-harness-ui-foundation.css', import.meta.url), 'utf8')
  await writeFile(join(target, 'renderer/rove-foundation.css'), foundation)
  hashes['harness-desktop/renderer/rove-foundation.css'] = { source: createHash('sha256').update(foundation).digest('hex'), imported: createHash('sha256').update(foundation).digest('hex') }
  await copyFile(join(upstream, 'LICENSE'), join(target, 'LICENSE'))
  // Reuse the original directory replacement and PID lock independently of
  // npm installation. Rove's saved modules supply their own paths and hooks.
  const transactionSource = await readFile(join(upstream, 'apps/desktop/src/project-manager.ts'), 'utf8')
  const tree = ts.createSourceFile('project-manager.ts', transactionSource, ts.ScriptTarget.Latest, true)
  const manager = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'DesktopProjectManager')
  const declaration = name => {
    const node = tree.statements.find(node => node.name?.text === name)
    if (!node) throw new Error(`Missing desktop transaction declaration: ${name}`)
    return node.getText(tree)
  }
  const method = name => {
    const node = manager?.members.find(node => node.name?.getText(tree) === name)
    if (!node) throw new Error(`Missing desktop transaction member: ${name}`)
    return node.getText(tree).replace(/^private /, '').replace('hooks: DesktopProjectHooks', 'hooks: DirectoryTransactionHooks')
  }
  const transaction = `/** Original Harness desktop directory transaction and process lock. */
import { closeSync, existsSync, fsyncSync, ftruncateSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative, sep } from 'node:path'

export interface DirectoryTransactionPaths { profile: string; staging: string; rollback: string; pending: string }
export interface DirectoryTransactionHooks { beforeActivate(): Promise<void>; afterActivate(): Promise<void> }
${['DesktopPendingTransaction', 'writeJson', 'readJson', 'isRecord', 'isDescendant', 'removeOwnedDirectory'].map(declaration).join('\n\n')}

export class DirectoryTransaction {
  constructor(readonly paths: DirectoryTransactionPaths) {}
  ${method('recover')}
  ${method('activate')}
}

export class TransactionLock {
  private lockDescriptor: number | undefined
  constructor(readonly paths: { root: string; lock: string }) {}
  ${method('writeLockOwner')}
  ${method('withLock')}
}
`.replaceAll('desktop project:', 'directory transaction:')
  await writeFile(join(target, 'src/directory-transaction.ts'), transaction)
  sourceHashes['directory-transaction.ts'] = createHash('sha256').update(transactionSource).digest('hex')
  hashes['harness-desktop/src/directory-transaction.ts'] = { source: sourceHashes['directory-transaction.ts'], imported: createHash('sha256').update(transaction).digest('hex') }
  await writeFile(join(target, 'tsconfig.json'), JSON.stringify({ extends: '../../tsconfig.json', compilerOptions: { rootDir: 'src', outDir: 'lib', noEmit: false }, include: ['src/**/*.ts'] }, null, 2) + '\n')
  execFileSync(process.execPath, [resolve(destination, '../node_modules/typescript/bin/tsc'), '-p', join(target, 'tsconfig.json')], { stdio: 'inherit' })
  for (const name of await readdir(join(target, 'lib'))) {
    const content = await readFile(join(target, 'lib', name))
    const sourceName = name.replace(/(?:\.d)?\.ts$|\.js$/, '.ts')
    hashes[`harness-desktop/lib/${name}`] = { source: sourceHashes[sourceName], imported: createHash('sha256').update(content).digest('hex') }
  }
  await writeFile(join(target, 'UPSTREAM.md'), '# Harness desktop integration\n\nSource: apps/desktop/src/{host-process,host-protocol,project-manager,core-package-set,paths,release,seed-store,ipc,locale,single-instance,main}.ts, apps/desktop-host/src/{index,wire}.ts, and apps/desktop/renderer/plugin-manager.* at the revision in ../harness-import.json. Protocol framing, backpressure, cancellation, process lifecycle, package transactions, lock ownership, seed integrity and recovery algorithms are original. Adaptations select Rove package names and runtime entry paths, require an explicit application-owned data directory, and replace the Host application composition with createAppHost. The Host resolves its transport and application from the selected project. Locale branding says Rove. Management guidance, paths and operation status use a theme-derived foreground instead of the disabled-control color. The management renderer uses an inline version input because Electron does not support window.prompt. Inventory refreshes retain edited target versions and focused input selections. Plugin removal reads remaining installed versions from the active profile under the original lock; the upstream staging directory contains only metadata before pnpm runs. The core bundle tuple is @rove/runtime plus @rove/desktop. The build policy additionally allows the reviewed original @deepseek-ai/dsh-subprocess-local@0.1.5-rc.3 spawn-helper permission repair required by the independent SDK child. The original metadata transaction retains cordis.patch.yml and the application migration report, including release reconciliation. Optional application hooks recognize known predecessor profiles, read their verified plugins using the exported original inspector, and prepare application files in staging before the unchanged health check and activation journal. TypeScript imports target built JavaScript. lib is compiled during import; source and artifacts are hash-verified. The additional directory-transaction subpath extracts the original recover/activate methods and PID-owned lock with their helpers. Method visibility, path/hook interfaces and diagnostic prefixes adapt to application-owned saved module directories; the original state transitions, rollback, stale-owner checks and filesystem operations remain unchanged. The optional output observer forwards the original bounded pnpm diagnostic stream to the application without changing process ownership, retry, locks or activation. The management renderer displays the application-owned bounded progress snapshot, elapsed time and output, preserves busy controls across page replacement, and exposes copied details. The profile-refresh mutation installs the frozen graph offline through the same transaction; application hooks prepare and parse the staged user patch before health checking. The management renderer adds an authorized core-configuration editor with application-owned drafts and stale-edit checks. The native application selects local or managed SSH profile ownership through the same editor IPC; its locale capability controls editor availability. The static-assets subpath extracts the original Desktop asset handler and MIME table, accepting the application renderer root as an argument. The app page and Host resources share the native origin, retaining upstream scheme privileges and opaque-preview separation. Local plugin archives add an explicit package source to the original mutation transaction. The profile retains content-addressed archive copies across registry changes and core releases; pnpm still owns extraction, dependency resolution and build policy. The original lock, health check, activation journal and rollback remain in use. The management renderer offers native file selection and same-name replacement. The update-coordinator subpath copies the original complete-release coordinator without algorithm changes. The update-prompt subpath extracts its original native confirmation and error presentation into an injectable function. The update-feed subpath retains the original HTTPS-origin validator with an explicit Rove origin and the original macOS/Windows target mapping plus existing Linux directories; no DeepSeek publication destination is inherited. Rove owns native progress, application shutdown and Host recovery after an installer error. This is one application Host, not per-plugin isolation.\n')
  await writeFile(join(target, 'UPSTREAM.md'), (await readFile(join(target, 'UPSTREAM.md'), 'utf8')) + '\n## Rove appearance adaptation\n\n' + managerAppearanceNote + '\n')
}
