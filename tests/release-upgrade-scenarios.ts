import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { normalTranscript, presetSurface } from './conversation.js'
import { openModules } from './module-manager.js'
import { retainPredecessorPreferences, verifyUpgradedCapabilities, verifyUpgradedDeletion } from './release-capabilities.js'
import { retainUpgradeWindow, releaseProjectPage, verifyUpgradeWindow } from './release-window-state.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const targetVersion: string = require('./package.json').version
const sharp = createRequire(resolve('vendor/harness-attachment-local/package.json'))('sharp') as typeof import('../vendor/harness-attachment-local/node_modules/sharp/lib/index.js')
const packageName = '@rove-example/release-counter'
const host = 'let count = 0; harness.handle("increment", () => ++count); return () => {}'
const client = (label: string) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: ${JSON.stringify(label)}, label: ${JSON.stringify(label)} }, function Counter() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { 'aria-label': ${JSON.stringify(label)} }, React.createElement('output', null, String(count)),
      React.createElement('button', { onClick: async () => setCount(await host.call('increment')) }, 'Increment'));
  }));
} }`
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

/** Start with an actual packaged predecessor; retain the original release transaction. */
export function releaseUpgradeScenario(executable?: string) {
  test('a versioned release preserves user work and retained archives after a real failed candidate', async () => {
    const previousExecutable = process.env.ROVE_TEST_PREVIOUS_EXECUTABLE
    test.skip(!previousExecutable, 'Set ROVE_TEST_PREVIOUS_EXECUTABLE to a retained earlier packaged release.')
    test.setTimeout(1_200_000)
    const root = await mkdtemp(join(tmpdir(), 'rove-release-upgrade-'))
    const workspace = join(root, 'workspace'), data = join(root, 'data'), profile = join(data, 'profiles/desktop')
    const artifacts = resolve(process.env.ROVE_TEST_RELEASE_UPGRADE_ARTIFACTS ?? '.artifacts/release-upgrade', executable ? 'packaged' : 'managed')
    await mkdir(artifacts, { recursive: true })
    await mkdir(workspace)
    for (const [name, label] of [['upgrade-counter', 'Saved release counter'], ['export-counter', 'Installed release counter']]) {
      const directory = join(workspace, '.rove/modules', name!)
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name, version: '1.0.0', description: label, entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
      await writeFile(join(directory, 'index.js'), host)
      await writeFile(join(directory, 'client.js'), client(label!))
    }
    const candidateRuntime = resolve(process.env.ROVE_TEST_RUNTIME ?? '.desktop-build/runtime')
    if (!executable) expect(JSON.parse(await readFile(join(candidateRuntime, 'seed/desktop-release.json'), 'utf8')).version).toBe(targetVersion)
    const model = await planningFixture()
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_PATH', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'ROVE_IMAGE_INPUT', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    let app: ElectronApplication | undefined, page: Page | undefined
    let diagnostics = '', previousVersion = ''
    let passed = false
    const close = async () => { await app?.close(); app = undefined }
    const launch = async (kind: 'previous' | 'candidate' | 'installed', ready = true) => {
      console.log(`Release upgrade: launching ${kind}${ready ? '' : ' for candidate rejection'}`)
      const binary = kind === 'previous' ? previousExecutable! : executable
      const entry = kind === 'installed' ? join(profile, 'node_modules/@rove/desktop') : resolve('apps/desktop')
      app = await electron.launch({ executablePath: binary ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${data}`, ...(binary ? [] : [entry])],
        chromiumSandbox: binary ? true : undefined, cwd: workspace, env: { ...env, ...(!binary ? { ROVE_RUNTIME_DIR: candidateRuntime } : {}) }, timeout: 60_000 })
      app.process().stderr?.on('data', value => { diagnostics += value.toString() })
      const version = await app.evaluate(({ app }) => app.getVersion())
      if (kind === 'previous') { previousVersion = version; expect(version).not.toBe(targetVersion) }
      else expect(version).toBe(targetVersion)
      page = await app.firstWindow()
      if (ready) {
        await waitForNativeStartup(page, 120_000)
        await expect(input(page)).toBeVisible()
        await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      }
      return page
    }
    const manager = async () => {
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      const window = await opened
      await expect(window.getByRole('heading', { name: 'Desktop Plugins', exact: true })).toBeVisible()
      return window
    }
    const savedCounter = () => page!.getByRole('region', { name: 'Saved release counter', exact: true })
    const installedCounter = () => page!.getByRole('region', { name: 'Installed release counter', exact: true })
    const useInstalled = async () => {
      await openModules(page!)
      const card = page!.getByRole('article', { name: `Installed module ${packageName}`, exact: true })
      await card.getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(installedCounter().locator('output')).toHaveText('0')
      await installedCounter().getByRole('button', { name: 'Increment', exact: true }).click()
      await expect(installedCounter().locator('output')).toHaveText('1')
      await page!.getByRole('button', { name: 'Close modules', exact: true }).click()
    }
    try {
      await launch('previous')
      await normalTranscript(page!)
      await page!.evaluate(async endpoint => {
        const profiles = await window.rove.model.profiles()
        const saved = await window.rove.model.save({ revision: profiles.revision, name: 'Release upgrade model', provider: 'openai', model: 'release-upgrade', imageInput: true, endpoint, key: { action: 'remove' } })
        await window.rove.model.select(saved.id, saved.snapshot.revision)
      }, model.endpoint)
      const savedProfile = (await page!.evaluate(() => window.rove.model.profiles())).active.profile
      const predecessorDeletion = await retainPredecessorPreferences(page!)
      await page!.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page!.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Agent presets', exact: true }).click()
      await settings.getByRole('button', { name: 'Duplicate: Workspace', exact: true }).click()
      const copy = page!.getByRole('dialog', { name: /^Duplicate preset/ })
      await copy.getByLabel('Identifier', { exact: true }).fill('release-team')
      await copy.getByLabel('Name', { exact: true }).fill('Release team')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      await settings.getByRole('button', { name: 'Set as default: Release team', exact: true }).click()
      await settings.getByRole('button', { name: 'Close', exact: true }).last().click()
      await presetSurface(page!).getByRole('button', { name: 'Workspace', exact: true }).click()
      await page!.getByRole('menuitem', { name: /^Release team/ }).click()
      await input(page!).fill('Keep this conversation across the application upgrade.')
      await page!.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page!.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      const session = (await page!.evaluate(() => window.rove.state())).sessionId
      const archive = join(root, 'received release counter.tgz')
      await app!.evaluate(({ dialog }, file) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: file }) }, archive)
      await page!.evaluate(async name => {
        const source = await window.rove.modules.inspect('export-counter')
        await window.rove.modules.export('export-counter', source.digest, { name, version: '1.0.0' })
      }, packageName)
      const archiveHash = sha256(await readFile(archive))
      await page!.evaluate(() => window.rove.modules.remove('export-counter'))
      let controls = await manager()
      await app!.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, archive)
      const installStarted = Date.now()
      await controls.getByRole('button', { name: 'Install from file…', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 600_000 })
      await writeFile(join(artifacts, 'predecessor-package-install.json'), JSON.stringify({ elapsedMs: Date.now() - installStarted,
        output: await controls.locator('#progress-output').textContent() }, null, 2) + '\n')
      await controls.close()
      await rm(archive)
      await useInstalled()
      const savedModule = await page!.evaluate(() => window.rove.modules.inspect('upgrade-counter'))
      await openModules(page!)
      await page!.getByRole('article', { name: /^(?:Saved|Project) module upgrade-counter$/, exact: true }).getByRole('button', { name: 'Review source', exact: true }).click()
      await page!.getByRole('dialog', { name: 'Review module', exact: true }).getByRole('button', { name: 'Run and start with workspace', exact: true }).click()
      await expect(savedCounter().locator('output')).toHaveText('0')
      await page!.getByRole('button', { name: 'Close modules', exact: true }).click()
      await close()

      const presetPath = join(data, 'agent-presets-v2/release-team/agent.cordis.yml')
      const preset = '# Edited in the previous application\n' + await readFile(presetPath, 'utf8')
      await writeFile(presetPath, preset)
      const patch = '- insert:\n    - id: release-local\n      name: "./release-local.mjs"\n'
      await writeFile(join(profile, 'cordis.patch.yml'), patch)
      const local = `export const inject = ['systemPrompt']; export function apply(ctx) { ctx.systemPrompt.section({ name: 'release-local', order: 0, text: 'RETAINED_RELEASE_PROFILE_SOURCE' }); }\n`
      const failing = `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); if (require('@rove/runtime/package.json').version !== ${JSON.stringify(previousVersion)}) throw new Error('Release fixture requires author repair');\n` + local
      await writeFile(join(profile, 'release-local.mjs'), failing)
      await mkdir(join(profile, 'assets'))
      await writeFile(join(profile, 'assets/release-note.txt'), 'Retain this local profile asset.\n')
      await launch('previous')
      await expect(savedCounter().locator('output')).toHaveText('0')
      await savedCounter().getByRole('button', { name: 'Increment', exact: true }).click()
      await expect(savedCounter().locator('output')).toHaveText('1')
      await input(page!).fill('Verify the original local profile plugin.')
      await page!.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBe(2)
      await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      expect(JSON.stringify(model.requests[1])).toContain('RETAINED_RELEASE_PROFILE_SOURCE')
      await page!.evaluate(async () => {
        const [terminal] = await window.rove.terminal.list()
        await window.rove.terminal.write(terminal!.id, "printf '\\033[2J\\033[HRELEASE_UPGRADE_TERMINAL\\n'\n")
      })
      await expect.poll(() => page!.evaluate(async () => {
        const [terminal] = await window.rove.terminal.list()
        return (await window.rove.terminal.capture(terminal!.id)).text
      })).toContain('RELEASE_UPGRADE_TERMINAL')
      await page!.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page!.locator('.layout-save-status')).toHaveText('Layout saved')
      const layout = (await page!.evaluate(() => window.rove.layout.read())).layout
      await page!.getByRole('button', { name: 'Attach screen', exact: true }).click()
      const image = await sharp({ create: { width: 320, height: 180, channels: 3, background: '#467b71' } }).png().toBuffer()
      const binary = Buffer.from([0, 255, 13, 10, 128, 65, 0, 42])
      await page!.getByLabel('Choose images or files', { exact: true }).setInputFiles([
        { name: 'upgrade.png', mimeType: 'image/png', buffer: image },
        { name: 'upgrade-α.bin', mimeType: 'application/octet-stream', buffer: binary },
        { name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
      ])
      await input(page!).fill('Retain this unsent release draft.')
      await expect(page!.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
      await close()
      const previousModelRequests = model.allRequests.length
      const retainedArchives = await readdir(join(profile, 'desktop-plugin-packages'))
      expect(retainedArchives).toEqual([`${archiveHash}.tgz`])
      const unchanged = [
        ...['package.json', 'desktop-release.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'cordis.patch.yml', 'release-local.mjs', 'assets/release-note.txt', `desktop-plugin-packages/${archiveHash}.tgz`].map(file => join(profile, file)),
        presetPath, ...['module.json', 'index.js', 'client.js'].map(file => join(workspace, '.rove/modules/upgrade-counter', file)),
      ]
      const originalHashes = await Promise.all(unchanged.map(async file => sha256(await readFile(file))))
      await launch('candidate', false)
      await expect(page!.locator('body')).toContainText('Release fixture requires author repair', { timeout: 120_000 })
      await expect(page!.getByLabel('Startup error', { exact: true })).toBeHidden()
      await expect(page!.getByRole('button', { name: 'Retry', exact: true })).toBeInViewport()
      await expect(page!.getByRole('button', { name: /^(Open workspace|Workspace menu)$/ })).toBeInViewport()
      expect(await Promise.all(unchanged.map(async file => sha256(await readFile(file))))).toEqual(originalHashes)
      await page!.screenshot({ path: join(artifacts, 'rejected-candidate.png') })
      await close()

      const retainedWork = async () => {
        expect((await page!.evaluate(() => window.rove.state())).sessionId).toBe(session)
        expect((await page!.evaluate(() => window.rove.model.profiles())).active.profile).toEqual(savedProfile)
        await expect(presetSurface(page!)).toContainText('Release team')
        expect(await readFile(presetPath, 'utf8')).toBe(preset)
        expect(await page!.evaluate(() => window.rove.modules.inspect('upgrade-counter'))).toEqual(savedModule)
        await expect(savedCounter().locator('output')).toHaveText('0')
        expect((await page!.evaluate(() => window.rove.layout.read())).layout).toBe(layout)
        await expect(page!.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(2)
        await expect(input(page!)).toHaveText('Retain this unsent release draft.')
        await expect(page!.getByRole('group', { name: 'Pending attachments', exact: true })).toContainText('upgrade-α.bin')
        await expect(page!.getByRole('img', { name: 'upgrade.png', exact: true })).toBeVisible()
        await expect(page!.getByLabel('Attached terminal context')).toContainText('RELEASE_UPGRADE_TERMINAL')
        await expect(page!.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
        expect(model.requests).toHaveLength(2)
        expect(model.allRequests).toHaveLength(previousModelRequests)
        await expect.poll(() => page!.evaluate(async () => {
          const [terminal] = await window.rove.terminal.list()
          return (await window.rove.terminal.capture(terminal!.id)).text
        })).toContain('RELEASE_UPGRADE_TERMINAL')
      }
      await launch('previous')
      await retainedWork()
      await close()
      await writeFile(join(profile, 'release-local.mjs'), local)
      await launch('candidate')
      await retainedWork()
      expect(JSON.parse(await readFile(join(profile, 'desktop-release.json'), 'utf8')).version).toBe(targetVersion)
      for (const name of ['desktop', 'cli', 'runtime']) {
        expect(JSON.parse(await readFile(join(profile, `node_modules/@rove/${name}/package.json`), 'utf8')).version).toBe(targetVersion)
      }
      expect(await readFile(join(profile, 'release-local.mjs'), 'utf8')).toBe(local)
      expect(await readFile(join(profile, 'cordis.patch.yml'), 'utf8')).toBe(patch)
      expect(await readFile(join(profile, 'assets/release-note.txt'), 'utf8')).toBe('Retain this local profile asset.\n')
      expect(sha256(await readFile(join(profile, `desktop-plugin-packages/${archiveHash}.tgz`)))).toBe(archiveHash)
      const installedManifest = JSON.parse(await readFile(join(profile, 'node_modules', packageName, 'package.json'), 'utf8'))
      expect(installedManifest.version).toBe('1.0.0')
      expect(installedManifest.peerDependencies['@rove/runtime']).toBe(previousVersion)
      await close()
      await launch('installed')
      await retainedWork()
      await page!.screenshot({ path: join(artifacts, 'retained-work.png') })
      await page!.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBe(3)
      await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      const final = JSON.stringify(model.requests[2])
      expect(final).toContain('RETAINED_RELEASE_PROFILE_SOURCE')
      expect(final).toContain('RELEASE_UPGRADE_TERMINAL')
      expect(final).toContain(image.toString('base64'))
      const users = model.requests[2]!.messages.filter(message => message.role === 'user').map(message => typeof message.content === 'string' ? message.content : (message.content as Array<{ text?: string }>).map(part => part.text ?? '').join('\n')).join('\n')
      const paths = [...users.matchAll(/saved at ("(?:[^"\\]|\\.)*")/g)].map(match => JSON.parse(match[1]!) as string)
      const contents = await Promise.all(paths.map(path => readFile(path)))
      expect(contents.some(content => content.equals(binary))).toBe(true)
      expect(contents.some(content => content.length === 0)).toBe(true)
      await useInstalled()
      await page!.getByRole('tab', { name: 'Saved release counter', exact: true }).click()
      await savedCounter().getByRole('button', { name: 'Increment', exact: true }).click()
      await expect(savedCounter().locator('output')).toHaveText('1')
      controls = await manager()
      await controls.locator('#plugins li').filter({ hasText: packageName }).getByRole('button', { name: 'Remove', exact: true }).click()
      await expect(controls.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 180_000 })
      await controls.close()
      await expect(installedCounter()).toHaveCount(0)
      expect(await readdir(join(profile, 'desktop-plugin-packages'))).toEqual([])
      await close()
      const settledModelRequests = model.allRequests.length
      await launch('installed')
      await expect(page!.getByRole('group', { name: 'Pending attachments', exact: true })).toHaveCount(0)
      await expect(input(page!)).toBeEmpty()
      await expect(savedCounter().locator('output')).toHaveText('0')
      expect(model.requests).toHaveLength(3)
      expect(model.allRequests).toHaveLength(settledModelRequests)
      const newCapabilities = await verifyUpgradedCapabilities(page!, model, workspace, artifacts)
      const secondWindow = await retainUpgradeWindow(page!, join(root, 'second-workspace'))
      const beforeDeletionRequests = model.allRequests.length
      const deletion = await verifyUpgradedDeletion(page!, app!, predecessorDeletion, artifacts)
      await verifyUpgradeWindow(() => app!.windows(), secondWindow)
      delete env.ROVE_WORKSPACE
      await close()
      await launch('installed')
      await expect.poll(() => app!.windows().length).toBe(2)
      page = await releaseProjectPage(() => app!.windows(), workspace)
      const secondary = await verifyUpgradeWindow(() => app!.windows(), secondWindow)
      await secondary.screenshot({ path: join(artifacts, 'upgraded-second-window.png') })
      expect((await page!.evaluate(() => window.rove.state())).sessionId).toBe(deletion.retained)
      expect((await page!.evaluate(() => window.rove.sessions.list())).map(row => row.id)).not.toContain(deletion.deleted)
      await expect(input(page!)).toHaveText('Keep this upgraded conversation draft.')
      await expect(savedCounter().locator('output')).toHaveText('0')
      await savedCounter().getByRole('button', { name: 'Increment', exact: true }).click()
      await expect(savedCounter().locator('output')).toHaveText('1')
      expect(await page!.evaluate(() => window.rove.modules.inspect('upgrade-counter'))).toEqual(savedModule)
      expect(model.allRequests).toHaveLength(beforeDeletionRequests)
      await writeFile(join(artifacts, 'result.json'), JSON.stringify({ previousVersion, targetVersion, archiveHash, modelRequests: model.requests.length, allModelRequests: model.allRequests.length, predecessor: previousExecutable, candidate: executable ?? process.env.ROVE_TEST_RUNTIME, newCapabilities, deletion, secondWindow, status: 'passed' }, null, 2) + '\n')
      passed = true
    } catch (error) {
      if (page && !page.isClosed()) await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => undefined)
      for (const window of app?.windows() ?? []) {
        if (window.isClosed() || !(await window.locator('#progress-output').count())) continue
        await writeFile(join(artifacts, 'failure-package-output.txt'), await window.locator('#progress-output').textContent() ?? '')
        await window.screenshot({ path: join(artifacts, 'failure-package-window.png') }).catch(() => undefined)
      }
      throw error
    } finally {
      try { await close() } finally {
        await writeFile(join(artifacts, 'stderr.log'), diagnostics)
        await writeFile(join(artifacts, 'fixture.txt'), root + '\n')
        await model.close()
        if (passed && !process.env.ROVE_KEEP_UPGRADE_FIXTURE) await rm(root, { recursive: true, force: true })
      }
    }
  })
}
