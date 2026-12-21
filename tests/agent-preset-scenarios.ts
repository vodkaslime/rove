import { waitForNativeStartup } from './native-startup.js'
import { presetSurface, selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function agentPresetScenario(managed: boolean) {
  test('original preset chooser and management compose sessions, preserve defaults and recover history', async () => {
    test.setTimeout(managed ? 180000 : 70000)
    const root = await mkdtemp(join(tmpdir(), 'rove-preset-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const requests: Array<{ tools: Array<{ function: { name: string } }> }> = []
    const server = createServer(async (request, response) => {
      let text = ''; for await (const chunk of request) text += chunk
      requests.push(JSON.parse(text))
      respondCompletion(response, { choices: [{ message: { content: 'Preset task finished.' } }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'presets', ROVE_API_KEY: '',
      ROVE_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
      ROVE_OPENED_DOCUMENT: join(root, 'opened-preset') }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_DEV']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    if (process.platform === 'linux') {
      await mkdir(join(root, 'bin'))
      await writeFile(join(root, 'bin', 'xdg-open'), '#!/bin/sh\nprintf \'%s\' "$1" > "$ROVE_OPENED_DOCUMENT"\n', { mode: 0o755 })
      env.PATH = `${join(root, 'bin')}:${env.PATH}`
    }
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') diagnostics += message.text() })
      await waitForNativeStartup(page, 60000)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    const settings = async (page: Page) => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Agent presets', exact: true }).click()
      return dialog
    }
    try {
      let page = await launch()
      let control = presetSurface(page)
      await expect(control.getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('/cordis')
      await expect(page.getByRole('option', { name: /cordis-plugin-development/ })).toBeVisible()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('')
      await control.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Shell/ }).click()
      await expect(control.getByRole('button', { name: 'Shell', exact: true })).toBeVisible()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('/')
      await expect(page.getByRole('option', { name: /permission/ })).toBeVisible()
      await expect(page.getByRole('option', { name: /cordis-plugin-development/ })).toHaveCount(0)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('')
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-agent-preset-chooser${managed ? '-managed' : ''}.png`) })
      const shellId = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Use the selected Shell preset.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Preset task finished.')
      await expect(control).toContainText('Shell')
      await expect(control.getByRole('button')).toHaveCount(0)
      expect(requests.at(-1)!.tools.some(tool => tool.function.name === 'bash')).toBe(true)
      expect(requests.at(-1)!.tools.some(tool => tool.function.name === 'module_create')).toBe(false)

      let dialog = await settings(page)
      await dialog.getByRole('button', { name: 'View: Workspace', exact: true }).click()
      const view = page.getByRole('dialog', { name: 'View · Workspace', exact: true })
      await expect(view.locator('pre')).toContainText('cordis:rove-module-tools')
      await view.getByRole('button', { name: 'Close', exact: true }).last().click()
      await dialog.getByRole('button', { name: 'Duplicate: Workspace', exact: true }).click()
      const copy = page.getByRole('dialog', { name: /^Duplicate preset · Copied from Workspace$/ })
      await copy.getByLabel('Identifier', { exact: true }).fill('team')
      await copy.getByLabel('Name', { exact: true }).fill('Team workspace')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      await dialog.getByRole('button', { name: 'Set as default: Team workspace', exact: true }).click()
      const userPreset = join(root, 'profile', 'agent-presets-v2', 'team')
      expect(await readFile(join(userPreset, 'agent.cordis.yml'), 'utf8')).toContain('@deepseek-ai/dsh-tool-cordis')
      if (process.platform === 'linux') {
        await writeFile(env.ROVE_OPENED_DOCUMENT, '')
        await dialog.getByRole('button', { name: 'Open folder: Team workspace', exact: true }).click()
        await expect.poll(() => readFile(env.ROVE_OPENED_DOCUMENT, 'utf8')).toBe(userPreset)
      }
      await mkdir(join(userPreset, 'skills'))
      await writeFile(join(userPreset, 'skills', 'team-guide.md'), '---\nname: team-guide\ndescription: TEAM_PRESET_SKILL\n---\nTeam-specific instructions.\n')
      await expect.poll(async () => JSON.parse(await readFile(join(root, 'profile', 'settings.json'), 'utf8'))['agent-presets']?.default).toBe('team')
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-agent-presets${managed ? '-managed' : ''}.png`) })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(control).toContainText('Shell')
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(control.getByRole('button', { name: 'Team workspace', exact: true })).toBeVisible()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('/team')
      await expect(page.getByRole('option', { name: /team-guide/ })).toBeVisible()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Use the copied Workspace preset.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Preset task finished.')
      expect(requests.at(-1)!.tools.some(tool => tool.function.name === 'module_create')).toBe(true)
      expect(JSON.stringify(requests.at(-1))).toContain('TEAM_PRESET_SKILL')
      await app!.close(); app = undefined
      page = await launch()
      control = presetSurface(page)
      await expect(control).toContainText('Team workspace')
      await expect(control.getByRole('button')).toHaveCount(0)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Preset task finished.')

      // File edits are discovered through the original roster on reopening.
      await writeFile(join(userPreset, 'agent.cordis.yml'), '- name: missing-rove-test-provider\n')
      dialog = await settings(page)
      await expect(dialog).toContainText('Failed to load')
      await dialog.getByRole('button', { name: 'Delete: Team workspace', exact: true }).click()
      const deletion = page.getByRole('dialog', { name: 'Delete this preset?', exact: true })
      await deletion.getByRole('button', { name: 'Delete', exact: true }).click()
      await expect(deletion).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: 'Delete: Team workspace', exact: true })).toHaveCount(0)
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Continue using the already running composition.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(2)
      expect(requests.at(-1)!.tools.some(tool => tool.function.name === 'module_create')).toBe(true)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(control.getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      await selectConversation(page, shellId)
      await expect(control).toContainText('Shell')
      await expect(control.getByRole('button')).toHaveCount(0)
      expect(errors).toEqual([])
    } catch (error) {
      const page = app?.windows()[0]
      if (page) {
        console.error(await page.locator('.chat-pane').innerText())
        await page.screenshot({ path: test.info().outputPath('rove-agent-presets-failure.png') })
      }
      console.error(diagnostics, errors)
      throw error
    } finally {
      try { await app?.close() } finally { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
