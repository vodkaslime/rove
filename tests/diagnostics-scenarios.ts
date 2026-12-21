import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { hooksFixture } from './hooks-fixture.js'
import { diagnosticsFixture } from './diagnostics-fixture.js'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function diagnosticsScenarios(managed: boolean) {
  test('Host diagnostics show configuration warnings, live errors and recovery across pages and workspaces', async () => {
    test.setTimeout(managed ? 180000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-desktop-diagnostics-'))
    const model = await planningFixture()
    let registry: Awaited<ReturnType<typeof registryFixture>> | undefined
    let app: ElectronApplication | undefined
    let stderr = ''
    const errors: string[] = []
    try {
      const hook = await hooksFixture(root, 'codex', { shippedExample: true, rules: { PreToolUse: { decision: 'deny', reason: 'The repaired hook now refuses this change.' } } })
      const valid = await readFile(hook.config, 'utf8')
      await writeFile(hook.config, '{ invalid JSON')
      if (managed) registry = await registryFixture(root)
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'diagnostics', ROVE_BASE_URL: model.endpoint, ROVE_CONFIG_PATCH: hook.patch, ROVE_PLUGIN_CONFIG: await diagnosticsFixture(root) }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_API_KEY']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
        app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) })
        const page = await app.firstWindow()
        page.on('pageerror', error => errors.push(error.message))
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        return page
      }
      const open = async (page: Page) => {
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await settings.getByRole('button', { name: 'Diagnostics', exact: true }).click()
        return settings
      }
      let page = await launch()
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries.filter(entry => entry.entryId !== 'include:codex-hooks')).toEqual([])
      const terminal = (await page.evaluate(() => window.rove.terminal.list()))[0]!.id
      await expect(page.getByLabel('Host diagnostics', { exact: true })).toContainText('Settings → Diagnostics')
      let settings = await open(page)
      await expect(settings).toContainText('no hooks registered')
      await expect(settings).toContainText('include:codex-hooks')
      await settings.getByRole('button', { name: 'Copy visible entries' }).click()
      await expect(settings).toContainText('Copied visible entries.')
      expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('no hooks registered')
      await settings.getByRole('searchbox', { name: 'Search diagnostics' }).fill('unmatched-diagnostic')
      await expect(settings).toContainText('No entries match these filters.')
      await settings.getByRole('searchbox', { name: 'Search diagnostics' }).fill('')
      await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
      await settings.getByRole('tab', { name: 'Plugin list', exact: true }).click()
      await settings.getByRole('searchbox', { name: 'Search plugins', exact: true }).fill('hooks-codex')
      const provider = settings.locator('[data-plugin-entry="include:codex-hooks"]')
      await provider.getByRole('button').click()
      await expect(provider).toContainText('Running')
      await settings.getByRole('button', { name: 'Diagnostics', exact: true }).click()
      await settings.getByLabel('Diagnostic severity').selectOption('error')
      await page.evaluate(() => window.rove.modules.create({ name: 'diagnostic-trigger', description: 'Desktop diagnostic fixture', template: 'note' }))
      await expect(settings).toContainText('A project module changed')
      await expect(settings.locator('[data-diagnostic-id][data-severity="warn"]')).toHaveCount(0)
      await settings.getByLabel('Diagnostic severity').selectOption('all')
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-diagnostics${managed ? '-managed' : ''}.png`) })
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused()
      expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).toBe(terminal)

      await page.reload()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      settings = await open(page)
      await expect(settings).toContainText('no hooks registered')
      await expect(settings).toContainText('A project module changed')
      await settings.getByRole('button', { name: 'Clear history' }).click()
      await expect(settings).toContainText('No Host warnings or errors captured.')
      await expect(page.getByLabel('Host diagnostics', { exact: true })).toHaveCount(0)
      await page.reload()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      settings = await open(page)
      await expect(settings).toContainText('No Host warnings or errors captured.')
      await page.keyboard.press('Escape')

      const other = join(root, 'other-workspace')
      await mkdir(other)
      await app!.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
      await page.evaluate(path => window.rove.workspaces.reopen(path), other)
      await expect(page.locator('.workspace-location')).toHaveAttribute('title', other)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      settings = await open(page)
      await expect(settings).toContainText(join(other, '.codex/hooks.json'))
      await expect(settings).not.toContainText('A project module changed')
      await page.keyboard.press('Escape')
      await page.evaluate(path => window.rove.workspaces.reopen(path), root)
      await expect(page.locator('.workspace-location')).toHaveAttribute('title', root)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await app!.close(); app = undefined

      await writeFile(hook.config, valid)
      page = await launch()
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries.filter(entry => entry.entryId === 'include:codex-hooks')).toEqual([])
      await normalTranscript(page)
      model.call('write', { file_path: 'refused.txt', content: 'This must not be written' })
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Write refused.txt.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.getByLabel('Task history')).toContainText('The repaired hook now refuses this change.')
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      await expect(readFile(join(root, 'refused.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
      expect(errors).toEqual([])
    } catch (error) { console.error(stderr); throw error }
    finally { try { await app?.close() } finally { await registry?.close(); await model.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
