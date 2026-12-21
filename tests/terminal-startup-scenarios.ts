import { openWorkspacePicker, paneAction, saveWorkspaceLayout } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { planningFixture } from './planning-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const name = '@rove-fixture/terminal-widget'

/** Actual cold startup without Agents or the original Session Controller. */
export function terminalStartupScenarios(managed: boolean) {
  test('terminal-only composition starts, runs ordinary plugins, reloads and remembers projects without creating a conversation', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-terminal-startup-'))
    const workspace = join(root, 'project a'), other = join(root, 'project b'), source = join(root, 'author/package')
    await mkdir(workspace); await mkdir(other); await mkdir(source, { recursive: true })
    await mkdir(join(root, 'profile'))
    await writeFile(join(root, 'profile/settings.json'), JSON.stringify({ locale: { preference: 'en' } }))
    const patch = join(root, 'terminal.patch.yml'), pluginConfig = join(root, 'plugin.yml')
    await cp('apps/desktop/config/terminal.cordis.patch.yml', patch)
    await writeFile(join(source, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'terminal-widget', name }] }]))
    await writeFile(join(source, 'client.js'), `window.__ModuleLoader__.load({ id: ${JSON.stringify(name)}, factory(require) {
      const React = require('react');
      return { inject: ['slots', 'loader'], apply(ctx) {
        window.terminalStartupDiagnostic = () => ({ entries: [...ctx.loader.entries()].map(e => ({ name: e.options.name, disabled: e.disabled, state: e.fiber?.state, missing: e.fiber && Object.keys(e.fiber.inject).filter(key => !ctx.get(key)) })),
          native: Boolean(ctx.get('roveDesktop')), sessions: Boolean(ctx.get('sessions')) });
        ctx.effect(() => () => { delete window.terminalStartupDiagnostic });
        function Counter({ renderSlot }) { const [count, setCount] = React.useState(0), [scoped, setScoped] = React.useState(false), [failed, setFailed] = React.useState(false);
          if (failed) throw new Error('Ordinary plugin render failure');
          return React.createElement('section', { 'aria-label': 'Terminal plugin' },
          React.createElement('p', null, 'Ordinary plugin without a conversation'),
          React.createElement('button', { onClick: () => setCount(count + 1) }, 'Count ' + count),
          React.createElement('button', { onClick: () => setFailed(true) }, 'Fail plugin view'),
          React.createElement('button', { onClick: () => setScoped(true) }, 'Try Session view'),
          scoped && renderSlot('terminal-widget.session', {})); }
        ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'terminal-counter', label: 'Counter',
          children: { 'terminal-widget.session': { kind: 'single', scope: 'session-maybe' } } }, Counter));
      } };
    } });\n`)
    const registry = managed ? await registryFixture(root) : undefined
    if (registry) {
      const archive = join(root, 'widget.tgz')
      await tar.c({ gzip: true, file: archive, cwd: join(root, 'author') }, ['package'])
      await registry.publishArchive(archive)
      await rm(join(root, 'author'), { recursive: true, force: true })
    } else await writeFile(pluginConfig, JSON.stringify([{ id: 'terminal-widget', name: join(source, 'index.js') }]))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_MODEL: '', ROVE_CONFIG_PATCH: patch }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_DATA_HOME', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_PLUGIN_CONFIG = pluginConfig
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-40000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      await expect(page.locator('.app-shell')).toHaveClass('app-shell terminal-only')
      await expect(page.locator('.chat-pane')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^(Show|Hide) Agent sidebar$/ })).toHaveCount(0)
      await expect(page.getByRole('separator', { name: 'Resize Agent sidebar', exact: true })).toHaveCount(0)
      await expect(page.getByRole('alert', { name: 'Plugin startup failures', exact: true })).toHaveCount(0)
    }
    const histories = async (): Promise<string[]> => {
      const home = (await app!.evaluate(() => process.env.ROVE_DATA_HOME))!
      try { return (await readdir(join(home, 'history'), { recursive: true })).filter(path => path.endsWith('.jsonl')) }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
    }
    try {
      await launch()
      expect(await histories()).toEqual([])
      await page!.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page!.getByRole('dialog', { name: 'Settings', exact: true })
      if (!managed) {
        const terminal = await page!.locator('.terminal-session').getAttribute('data-terminal-id')
        await settings.getByRole('button', { name: 'English', exact: true }).click()
        await page!.getByRole('menuitem', { name: '中文', exact: true }).click()
        await expect(page!.locator('html')).toHaveAttribute('lang', 'zh-CN')
        const chineseSettings = page!.getByRole('dialog', { name: '设置', exact: true })
        await expect(chineseSettings.getByText('语言', { exact: true })).toBeVisible()
        await expect.poll(() => app!.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')?.label)).toBe('检查更新…')
        await expect(page!.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
        expect(await histories()).toEqual([])
        await page!.screenshot({ path: test.info().outputPath('terminal-only-zh.png') })
        await chineseSettings.getByRole('button', { name: '中文', exact: true }).click()
        await page!.getByRole('menuitem', { name: 'English', exact: true }).click()
        await expect(page!.locator('html')).toHaveAttribute('lang', 'en')
      }
      await settings.getByRole('button', { name: 'Terminal', exact: true }).click()
      await settings.getByLabel('Terminal font size', { exact: true }).fill('16')
      await settings.getByRole('button', { name: 'Save terminal settings', exact: true }).click()
      await expect(settings.getByRole('status')).toContainText('Terminal settings saved.')
      await settings.getByRole('button', { name: 'Diagnostics', exact: true }).click()
      await expect(settings.getByRole('heading', { name: 'Diagnostics', exact: true })).toBeVisible()
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(row => row.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${name}@1.0.0`)
        await manager.getByRole('button', { name: 'Install', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
        await expect(page!.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      }
      const counter = () => page.getByRole('region', { name: 'Terminal plugin', exact: true })
      await page!.getByRole('tab', { name: 'Counter', exact: true }).click()
      await counter().getByRole('button', { name: 'Count 0', exact: true }).click()
      await expect(counter().getByRole('button', { name: 'Count 1', exact: true })).toBeVisible()
      expect(await page!.evaluate(() => {
        const value = (window as unknown as { terminalStartupDiagnostic(): { native: boolean; sessions: boolean } }).terminalStartupDiagnostic()
        return { native: value.native, sessions: value.sessions }
      })).toEqual({ native: true, sessions: false })
      await page!.getByRole('tab', { name: 'Terminal 1', exact: true }).click()
      const first = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      await page!.evaluate(id => window.rove.terminal.write(id, "printf '\\143old-terminal-ready\\n'\n"), first)
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('cold-terminal-ready')
      await paneAction(page!, 'Terminal 1', 'Split right')
      await expect(page!.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      await saveWorkspaceLayout(page!)
      await expect(page!.locator('.layout-save-status')).toHaveText('Layout saved')
      await page!.reload()
      await expect(page!.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      await expect(page!.locator('.chat-pane')).toHaveCount(0)
      await expect(page!.getByRole('alert', { name: 'Plugin startup failures', exact: true })).toHaveCount(0)
      const reopened = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      expect(reopened).toBe(first)
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, reopened)).toContain('cold-terminal-ready')
      await page!.getByRole('tab', { name: 'Counter', exact: true }).click()
      await counter().getByRole('button', { name: 'Count 0', exact: true }).click()
      await expect(counter().getByRole('button', { name: 'Count 1', exact: true })).toBeVisible()
      expect(await histories()).toEqual([])
      await mkdir('.artifacts/terminal-startup', { recursive: true })
      await page!.screenshot({ path: `.artifacts/terminal-startup/${managed ? 'installed' : 'source'}-cold.png` })
      await app!.evaluate(({ dialog }, directory) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [directory] })
        dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
      }, other)
      await openWorkspacePicker(page!)
      await page!.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await expect.poll(() => page!.evaluate(async () => (await window.rove.workspaces.list()).current)).toBe(other)
      await expect(page!.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      expect(await histories()).toEqual([])
      await app!.close(); app = undefined
      delete env.ROVE_WORKSPACE
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      expect((await page!.evaluate(() => window.rove.workspaces.list())).current).toBe(other)
      expect(await histories()).toEqual([])
      await page!.getByRole('tab', { name: 'Counter', exact: true }).click()
      const retainedTerminal = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      const errorStart = errors.length
      await counter().getByRole('button', { name: 'Fail plugin view', exact: true }).click()
      await expect.poll(() => errors.slice(errorStart).length).toBeGreaterThan(0)
      for (const error of errors.splice(errorStart)) expect(error).toContain('Ordinary plugin render failure')
      await expect(page!.locator(`[data-terminal-id="${retainedTerminal}"]`)).toHaveAttribute('data-phase', 'ready')
      await page!.evaluate(id => window.rove.terminal.write(id, "printf '\\163cope-error-retained-shell\\n'\n"), retainedTerminal)
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, retainedTerminal)).toContain('scope-error-retained-shell')
      await page!.reload()
      await expect(page!.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      await page!.getByRole('tab', { name: 'Counter', exact: true }).click()
      await counter().getByRole('button', { name: 'Try Session view', exact: true }).click()
      await expect.poll(() => errors.slice(errorStart).length).toBeGreaterThan(0)
      for (const error of errors.splice(errorStart)) expect(error).toContain("scope 'session-maybe' rendered without an installed adapter")
      // Original assembly errors remain fatal; the root-only adaptation must
      // not supply a fabricated Session binding to an invalid scoped view.
      await expect(page!.locator('.app-shell')).toHaveCount(0)
      await page!.reload()
      await expect(page!.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      expect(await histories()).toEqual([])
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|Cannot read properties of undefined|EBADF/)
    } catch (error) {
      await page!.screenshot({ path: '.artifacts/terminal-startup/failure.png' }).catch(() => undefined)
      console.error(stderr, errors, await page!.evaluate(() => JSON.stringify((window as unknown as { terminalStartupDiagnostic?(): unknown }).terminalStartupDiagnostic?.())).catch(() => 'Page unavailable'))
      throw error
    }
    finally { try { await app?.close() } finally { await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })

  test('restoring the full composition resumes the original conversation and draft without replaying work', async () => {
    test.setTimeout(managed ? 300000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-terminal-roundtrip-'))
    const workspace = join(root, 'workspace'), patch = join(root, 'composition.yml')
    await mkdir(workspace)
    await writeFile(patch, '[]\n')
    const terminalPatch = await readFile('apps/desktop/config/terminal.cordis.patch.yml', 'utf8')
    const model = await planningFixture(), registry = managed ? await registryFixture(root) : undefined
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: workspace,
      ROVE_MODEL: 'terminal-roundtrip', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_DATA_HOME', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page: Page, applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-40000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const compose = async (source: string) => {
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(row => row.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        await manager.getByRole('textbox', { name: 'Core configuration YAML', exact: true }).fill(source)
        const reloaded = page.waitForEvent('domcontentloaded')
        await manager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
        await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed', { timeout: 90000 })
        await reloaded
        await manager.close()
        await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      } else {
        await app!.close(); app = undefined
        await writeFile(patch, source)
        await launch()
      }
    }
    try {
      await launch()
      const prompt = 'Remember the conversation before terminal-only composition.'
      const draft = 'Keep this unsent draft while using the terminal.'
      const input = () => page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input().fill(prompt); await input().press('Enter')
      await expect(page!.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      const session = (await page!.evaluate(() => window.rove.state())).sessionId
      await input().fill(draft)
      const home = (await app!.evaluate(() => process.env.ROVE_DATA_HOME))!
      const histories = () => readdir(join(home, 'history'), { recursive: true }).then(files => files.filter(path => path.endsWith('.jsonl')).sort())
      const historyPaths = await histories(), requests = model.requests.length
      expect(requests).toBe(1)
      await compose(terminalPatch)
      await expect(page!.locator('.app-shell')).toHaveClass('app-shell terminal-only')
      await expect(input()).toHaveCount(0)
      expect(await histories()).toEqual(historyPaths)
      expect(model.requests.length).toBe(requests)
      const terminal = (await page!.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
      await page!.evaluate(id => window.rove.terminal.write(id, "printf '\\164erminal-roundtrip-ready\\n'\n"), terminal)
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('terminal-roundtrip-ready')
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await expect(page!.locator('.app-shell')).toHaveClass('app-shell terminal-only')
      expect(model.requests.length).toBe(requests)
      await compose('[]\n')
      await expect(input()).toHaveText(draft)
      expect((await page!.evaluate(() => window.rove.state())).sessionId).toBe(session)
      expect(await histories()).toEqual(historyPaths)
      expect(model.requests.length).toBe(requests)
      await input().fill('Continue the original conversation now.'); await input().press('Enter')
      await expect.poll(() => model.requests.length).toBe(requests + 1)
      await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain(prompt)
      expect(JSON.stringify(model.requests.at(-1)!.messages)).not.toContain(draft)
      await expect(page!.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Planning step finished.')
      await app!.close(); app = undefined
      expect(errors).toEqual([])
      expect(stderr).not.toMatch(/host request pipe is unavailable|Client did not finish closing|Cannot read properties of undefined|EBADF/)
    } catch (error) { console.error(stderr, errors); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
