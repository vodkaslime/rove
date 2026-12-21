import { revealProfileSection } from './workbench-actions.js'
import { selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function modelRoutingScenario(managed: boolean) {
  test('original model menus and Subagent settings retain independent saved routes through reload and restart', async () => {
    test.setTimeout(180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-model-routing-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const requests: number[] = []
    const servers = [0, 1].map(route => createServer(async (request, response) => {
      for await (const _chunk of request) { /* Drain the real request. */ }
      requests.push(route)
      respondCompletion(response, { choices: [{ message: { content: `Endpoint ${route} answered.` } }] })
    }))
    await Promise.all(servers.map(server => new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))))
    const endpoints = servers.map(server => { const address = server.address(); if (!address || typeof address === 'string') throw new Error('Missing fixture endpoint'); return `http://127.0.0.1:${address.port}` })
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: join(root, 'workspace'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'FORCE_COLOR']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    await mkdir(env.ROVE_WORKSPACE!, { recursive: true })
    let app: ElectronApplication | undefined
    let log = ''
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { log = (log + chunk).slice(-18000) })
      const page = await app.firstWindow()
      await waitForNativeStartup(page, 60000)
      page.setDefaultTimeout(10000)
      await expect(page.getByRole('heading', { name: 'Workspace control' })).toBeVisible()
      return page
    }
    try {
      let page = await launch()
      const openModels = async () => {
        await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
        return page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
      }
      let dialog = await openModels()
      for (const index of [0, 1]) {
        if (index) await dialog.getByRole('button', { name: 'New profile', exact: true }).click()
        await dialog.getByLabel('Profile name', { exact: true }).fill(`Endpoint ${index}`)
        await dialog.getByLabel('Model ID', { exact: true }).fill('same-model-id')
        await dialog.getByLabel('API base URL', { exact: true }).fill(endpoints[index]!)
        await dialog.getByRole('button', { name: index ? 'Save profile' : 'Save and use', exact: true }).click()
        await expect(dialog.getByRole('button', { name: `Use Endpoint ${index}`, exact: true })).toBeVisible()
      }
      await dialog.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
      const send = async (text: string, expected: number) => {
        const count = requests.length
        await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect.poll(() => requests.length).toBe(count + 1)
        expect(requests.at(-1)).toBe(expected)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(`Endpoint ${expected} answered.`)
        await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      }
      const choose = async (index: number) => {
        await page.getByRole('button', { name: /^Select model/ }).click()
        await page.getByRole('menuitem', { name: /^Model/ }).click()
        await page.getByRole('group', { name: `Endpoint ${index}`, exact: true }).getByRole('menuitemradio', { name: 'same-model-id', exact: true }).click()
      }
      await expect(page.getByRole('button', { name: 'Select model, current same-model-id', exact: true })).toBeVisible()
      await send('First conversation uses endpoint zero.', 0)
      const first = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(page.locator('.conversation-controls strong')).toHaveText('New conversation')
      await send('Removed route recovery starts on endpoint zero.', 0)
      const removedSession = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(page.locator('.conversation-controls strong')).toHaveText('New conversation')
      await choose(1)
      await send('Second conversation uses endpoint one.', 1)
      const second = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await selectConversation(page, first)
      await expect(page.locator('.conversation-controls strong')).toContainText('First conversation')
      await send('First conversation still uses endpoint zero.', 0)
      await page.reload()
      await expect(page.getByRole('button', { name: /^Select model/ })).toBeVisible()
      await send('Page reload preserves endpoint zero.', 0)
      await app!.close(); app = undefined
      page = await launch()
      await send('Restart preserves endpoint zero.', 0)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(page.locator('.conversation-controls strong')).toHaveText('New conversation')
      await send('The original remembered default is endpoint one.', 1)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
      await settings.getByRole('button', { name: 'Show settings: Subagent', exact: true }).click()
      await settings.getByRole('switch', { name: 'Allow agents to choose models for subagents', exact: true }).click()
      await settings.getByRole('checkbox', { name: /Endpoint 1/ }).check()
      await settings.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(settings).not.toContainText('Unsaved changes')
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await selectConversation(page, first)
      await expect(page.locator('.conversation-controls strong')).toContainText('First conversation')
      await choose(0)
      await selectConversation(page, second)
      await expect(page.locator('.conversation-controls strong')).toContainText('Second conversation')
      dialog = await openModels()
      await expect(dialog.getByLabel('Default model profile')).toContainText('same-model-id')
      await dialog.getByRole('button', { name: 'Edit Endpoint 0', exact: true }).click()
      await revealProfileSection(dialog, 'actions')
      await dialog.getByRole('button', { name: 'Delete profile', exact: true }).click()
      await dialog.getByRole('button', { name: 'Delete Endpoint 0', exact: true }).click()
      await dialog.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
      await send('Removing the default profile keeps this conversation on endpoint one.', 1)
      await app!.close(); app = undefined
      page = await launch()
      await send('Restart keeps endpoint one working without a native default profile.', 1)
      await selectConversation(page, first)
      await expect(page.locator('.conversation-controls strong')).toContainText('First conversation')
      await expect(page.getByText('This model is unavailable — select one to continue', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveAttribute('contenteditable', 'false')
      await choose(1)
      await send('Explicitly repair the removed route.', 1)
      const repairedDiagnostics = await page.evaluate(() => window.rove.diagnostics.read())
      expect(repairedDiagnostics.entries.length).toBeGreaterThan(0)
      for (const entry of repairedDiagnostics.entries) {
        expect(entry.severity).toBe('warn')
        expect(entry.source).toBe('basic-compaction-engine')
        expect(entry.message).toMatch(/^step compaction failed: no adapter registered for provider "rove-model-[a-f0-9-]+"; continuing the turn$/)
      }
      await selectConversation(page, removedSession)
      await expect(page.locator('.conversation-controls strong')).toContainText('Removed route recovery')
      await expect(page.getByText('This model is unavailable — select one to continue', { exact: true })).toBeVisible()
      dialog = await openModels()
      await revealProfileSection(dialog, 'default')
      await dialog.getByRole('button', { name: 'Clear default', exact: true }).click()
      await expect(dialog.getByLabel('Default model profile')).toContainText('No default saved profile')
      await dialog.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
      await expect(page.getByRole('button', { name: /^Select model/ })).toHaveCount(1)
      await expect(page.getByText('This model is unavailable — select one to continue', { exact: true })).toBeVisible()
      await selectConversation(page, first)
      await expect(page.locator('.conversation-controls strong')).toContainText('First conversation')
      await send('Clearing the future default keeps this saved route working.', 1)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(page.locator('.conversation-controls strong')).toHaveText('New conversation')
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveAttribute('contenteditable', 'false')
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveAttribute('contenteditable', 'false')
      await choose(1)
      await send('The original menu enables a new conversation without a native override.', 1)
      const diagnostics = await page.evaluate(() => window.rove.diagnostics.read())
      expect(diagnostics.entries).toEqual([])
      await mkdir('.artifacts', { recursive: true })
      await writeFile(managed ? '.artifacts/rove-model-routing-managed-diagnostics.json' : '.artifacts/rove-model-routing-diagnostics.json', JSON.stringify(diagnostics, null, 2))
      await page.getByRole('button', { name: /^Select model/ }).click()
      await page.getByRole('menuitem', { name: /^Model/ }).click()
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: managed ? '.artifacts/rove-model-routing-managed.png' : '.artifacts/rove-model-routing.png' })
    } catch (error) {
      await mkdir('.artifacts', { recursive: true })
      await (await app?.firstWindow())?.screenshot({ path: '.artifacts/rove-model-routing-failure.png' }).catch(() => undefined)
      console.error(log); throw error
    }
    finally {
      await app?.close()
      await Promise.all(servers.map(server => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()) })))
      await registry?.close()
      await rm(root, { recursive: true, force: true })
    }
  })
}
