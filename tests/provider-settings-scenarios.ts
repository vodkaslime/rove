import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startResponsesFixture } from '../vendor/harness-subagent-codex/tests/responses-fixture.js'
import { startMessagesFixture } from '../vendor/harness-subagent-claude-code/tests/messages-fixture.js'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { registryFixture } from './registry-fixture.js'
import { agentAction } from './workbench-actions.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Original provider forms, discovery and three actual adapter protocols in Electron. */
export function providerSettingsScenario(managed: boolean) {
  test('original Models settings configure providers, discover models and retain protocol selections after restart', async () => {
    test.setTimeout(180_000)
    const root = await mkdtemp(join(tmpdir(), 'rove-provider-settings-'))
    const workspace = join(root, 'workspace'), data = join(root, 'data')
    await mkdir(workspace)
    const evidence = join(workspace, 'provider-evidence.txt')
    await writeFile(evidence, 'protocol-tool-evidence')
    const requests: Array<{ path: string; key?: string; body?: unknown }> = []
    let discoveryFailure = true
    const chat = createServer(async (request, response) => {
      const path = request.url ?? ''
      let text = ''; for await (const chunk of request) text += chunk
      requests.push({ path, key: request.headers.authorization, ...(text ? { body: JSON.parse(text) } : {}) })
      if (path.endsWith('/models')) {
        response.setHeader('content-type', 'application/json')
        if (discoveryFailure) { response.writeHead(503); response.end(JSON.stringify({ error: { message: 'Fixture discovery unavailable' } })); return }
        response.end(JSON.stringify({ data: [{ id: 'fixture-chat', name: 'Fixture Chat' }, { id: 'another-model' }] })); return
      }
      respondCompletion(response, { choices: [{ message: { content: 'Chat provider answered.' } }] })
    })
    await new Promise<void>(done => chat.listen(0, '127.0.0.1', done))
    const address = chat.address(); if (!address || typeof address === 'string') throw new Error('Missing fixture address')
    const responses = await startResponsesFixture([
      { kind: 'functionCall', name: 'read', arguments: { file_path: evidence } },
      ...Array.from({ length: 5 }, () => ({ kind: 'complete' as const, text: 'Responses provider answered.' })),
    ])
    const messages = await startMessagesFixture({ kind: 'tool-use', toolName: 'read', input: { file_path: evidence }, finalText: 'Messages provider answered.' })
    const registry = managed ? await registryFixture(root) : undefined
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_RUNTIME_DIR', 'ROVE_CONFIG_PATCH', 'ROVE_API_KEY']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined, page: Page
    let remoteHost: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
    let diagnostics = ''
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${data}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-24000) })
      const window = await app.firstWindow()
      await waitForNativeStartup(window, 60000)
      await expect(window.locator('.agent-heading h1')).toBeVisible()
      await expect(window.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await expect(window.getByRole('dialog', { name: 'Internal Testing Notice', exact: true })).toHaveCount(0)
      return window
    }
    const open = async () => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Models', exact: true }).click()
      await expect(dialog.getByRole('button', { name: 'Add provider', exact: true })).toBeVisible()
      return dialog
    }
    const choose = async (name: string, model: string) => {
      await page.getByRole('button', { name: /^Select model/ }).click()
      await page.getByRole('menuitem', { name: /^Model/ }).click()
      await page.getByRole('group', { name, exact: true }).getByRole('menuitemradio', { name: model, exact: true }).click()
    }
    const send = async (expected: string) => {
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Confirm the selected provider.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(expected)
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    }
    try {
      page = await launch()
      await mkdir(test.info().outputPath(''), { recursive: true })
      const initialTerminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      let dialog
      if (managed) dialog = await open()
      else {
        const entry = page.getByRole('button', { name: 'Model settings', exact: true })
        await expect(entry).toBeVisible()
        await page.screenshot({ path: test.info().outputPath('first-run.png') })
        await entry.focus(); await page.keyboard.press('Enter')
        dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
        await expect(dialog.getByRole('button', { name: 'Models', exact: true })).toHaveAttribute('aria-current', 'true')
        await expect(dialog.getByRole('button', { name: 'Add provider', exact: true })).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(entry).toBeFocused()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', initialTerminal!)
        expect(requests).toEqual([]); expect(responses.requests).toEqual([]); expect(messages.requests).toEqual([])
        await entry.click()
      }
      await dialog.getByRole('button', { name: 'Add provider', exact: true }).click()
      await expect(dialog.getByLabel('Provider', { exact: true })).toContainText('anthropic')
      await expect(dialog.getByLabel('Provider', { exact: true })).toContainText('openai')
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      const providers = [
        { route: 'fixture-chat', label: 'Chat fixture', api: 'openai-completions', url: `http://127.0.0.1:${address.port}/v1`, model: 'fixture-chat', answer: 'Chat provider answered.' },
        { route: 'fixture-responses', label: 'Responses fixture', api: 'openai-responses', url: responses.baseUrl, model: 'fixture-responses', answer: 'Responses provider answered.' },
        { route: 'fixture-messages', label: 'Messages fixture', api: 'anthropic-messages', url: messages.baseUrl, model: 'fixture-messages', answer: 'Messages provider answered.' },
      ]
      for (const provider of providers) {
        await dialog.getByRole('button', { name: 'Add a custom provider', exact: true }).click()
        await dialog.getByLabel('Provider ID', { exact: true }).fill(provider.route)
        await dialog.getByLabel('Display name', { exact: true }).fill(provider.label)
        await dialog.getByLabel('Base URL', { exact: true }).fill(provider.url)
        await dialog.getByLabel('API protocol', { exact: true }).selectOption(provider.api)
        await dialog.getByLabel('API key', { exact: true }).fill(`${provider.route}-secret`)
        if (provider.api === 'openai-completions') {
          await dialog.getByRole('button', { name: 'Fetch available models', exact: true }).click()
          await expect(dialog.getByText(`${provider.url}/models answered 503`, { exact: true })).toBeVisible()
          await expect(dialog.getByLabel('Provider ID', { exact: true })).toHaveValue(provider.route)
          discoveryFailure = false
          await dialog.getByRole('button', { name: 'Fetch available models', exact: true }).click()
          const candidates = page.getByRole('dialog', { name: 'Choose models to add', exact: true })
          await candidates.getByRole('checkbox', { name: /fixture-chat/ }).check()
          await candidates.getByRole('button', { name: 'Add selected', exact: true }).click()
        } else {
          await dialog.getByRole('button', { name: 'Add model', exact: true }).click()
          await dialog.getByLabel('Model ID 1', { exact: true }).fill(provider.model)
        }
        if (!managed && provider.api === 'openai-responses') {
          await dialog.getByRole('heading', { name: 'Models', exact: true }).scrollIntoViewIfNeeded()
          await page.screenshot({ path: test.info().outputPath('custom-provider.png') })
          await app!.evaluate(({ BrowserWindow }) => {
            const window = BrowserWindow.getAllWindows()[0]!
            window.setMinimumSize(320, 360); window.setContentSize(620, 760)
          })
          await expect.poll(() => page.evaluate(() => innerWidth)).toBe(620)
          await expect(dialog.getByRole('button', { name: 'Models', exact: true })).toBeInViewport()
          await expect(dialog.getByLabel('API protocol', { exact: true })).toHaveValue('openai-responses')
          await dialog.getByRole('heading', { name: 'Models', exact: true }).scrollIntoViewIfNeeded()
          await page.screenshot({ path: test.info().outputPath('custom-provider-narrow.png') })
          await dialog.getByRole('button', { name: 'Create provider', exact: true }).scrollIntoViewIfNeeded()
          await expect(dialog.getByRole('button', { name: 'Create provider', exact: true })).toBeInViewport()
          await expect(dialog.getByLabel('Model ID 1', { exact: true })).toHaveValue(provider.model)
          await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1100, 800))
        }
        await dialog.getByRole('button', { name: 'Create provider', exact: true }).click()
        await expect(dialog.getByRole('button', { name: `Edit ${provider.label} (${provider.route})`, exact: true })).toBeVisible()
      }
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`settings-${managed ? 'managed' : 'source'}.png`) })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(page.getByText('Connect a model', { exact: true })).toHaveCount(0)
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      for (const provider of providers) {
        await choose(provider.label, provider.api === 'openai-completions' ? 'Fixture Chat' : provider.model)
        await send(provider.answer)
      }
      if (!managed) {
        const composer = page.getByRole('textbox', { name: 'Message to agent', exact: true })
        await composer.fill('Keep this unsent request while I adjust a provider.')
        await agentAction(page, 'Model settings')
        const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
        await expect(settings.getByRole('button', { name: 'Models', exact: true })).toHaveAttribute('aria-current', 'true')
        await page.keyboard.press('Escape')
        await expect(page.getByRole('button', { name: 'Agent options', exact: true })).toBeFocused()
        await expect(composer).toHaveText('Keep this unsent request while I adjust a provider.')
        await composer.fill('')
      }
      expect(requests.find(request => request.path.endsWith('/models'))?.key).toBe('Bearer fixture-chat-secret')
      expect(requests.find(request => request.path.endsWith('/chat/completions'))?.key).toBe('Bearer fixture-chat-secret')
      expect(responses.requests[0]?.headers.authorization).toBe('Bearer fixture-responses-secret')
      expect(messages.requests[0]?.headers['x-api-key']).toBe('fixture-messages-secret')
      expect(new URL(messages.requests[0]!.path, messages.baseUrl).pathname).toBe('/v1/messages')
      expect(JSON.stringify(responses.requests[1]?.body)).toContain('protocol-tool-evidence')
      expect(JSON.stringify(messages.requests[1]?.body)).toContain('protocol-tool-evidence')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
      expect(await readFile(join(data, 'settings.json'), 'utf8')).not.toContain('-secret')
      expect(await readFile(join(data, '.credentials.yaml'), 'utf8')).toContain('fixture-responses-secret')
      const session = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await app!.close(); app = undefined
      page = await launch()
      expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
      await send('Messages provider answered.')
      await choose('Responses fixture', 'fixture-responses')
      await send('Responses provider answered.')
      dialog = await open()
      await dialog.getByRole('button', { name: 'Delete Responses fixture (fixture-responses)', exact: true }).click()
      await page.getByRole('dialog', { name: 'Delete Responses fixture (fixture-responses)?', exact: true }).getByRole('button', { name: 'Delete Responses fixture (fixture-responses)', exact: true }).click()
      await expect(dialog.getByRole('button', { name: 'Edit Responses fixture (fixture-responses)', exact: true })).toHaveCount(0)
      expect(await readFile(join(data, '.credentials.yaml'), 'utf8')).not.toContain('fixture-responses-secret')
      expect(await readFile(join(data, '.credentials.yaml'), 'utf8')).toContain('fixture-messages-secret')
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
      await choose('Messages fixture', 'fixture-messages')
      await send('Messages provider answered.')
      const warnings = await page.evaluate(() => window.rove.diagnostics.read())
      for (const entry of warnings.entries) {
        expect(entry.severity).toBe('warn')
        expect(entry.source).toBe('basic-compaction-engine')
        expect(entry.message).toBe('step compaction failed: no adapter registered for provider "fixture-responses"; continuing the turn')
      }
      await page.screenshot({ path: test.info().outputPath(`workspace-${managed ? 'managed' : 'source'}.png`) })
      if (!managed) {
        const remoteRoot = join(root, 'remote'); await mkdir(remoteRoot)
        remoteHost = await remoteWorkspaceHost(remoteRoot)
        const opening = app!.waitForEvent('window')
        await page.evaluate(url => window.rove.connections.connect(url), remoteHost.loginUrl)
        const remote = await opening
        await remote.getByRole('button', { name: 'Model settings', exact: true }).click()
        const settings = remote.getByRole('dialog', { name: 'Settings', exact: true })
        await expect(settings.getByRole('button', { name: 'Models', exact: true })).toHaveAttribute('aria-current', 'true')
        await expect(settings.getByRole('button', { name: 'Edit Chat fixture (fixture-chat)', exact: true })).toHaveCount(0)
        await settings.getByRole('button', { name: 'Add a custom provider', exact: true }).click()
        await settings.getByLabel('Provider ID', { exact: true }).fill('remote-chat')
        await settings.getByLabel('Base URL', { exact: true }).fill(`http://127.0.0.1:${address.port}/v1`)
        await settings.getByLabel('API protocol', { exact: true }).selectOption('openai-completions')
        await settings.getByRole('button', { name: 'Add model', exact: true }).click()
        await settings.getByLabel('Model ID 1', { exact: true }).fill('remote-fixture')
        const before = requests.length
        await settings.getByRole('button', { name: 'Create provider', exact: true }).click()
        await expect(settings.getByRole('button', { name: 'Edit remote-chat', exact: true })).toBeVisible()
        expect(requests.length).toBe(before)
        expect(await readFile(join(remoteRoot, '.rove-data/settings.json'), 'utf8')).toContain('remote-chat')
        expect(await readFile(join(data, 'settings.json'), 'utf8')).not.toContain('remote-chat')
        await remote.screenshot({ path: test.info().outputPath('remote-model-settings.png') })
        await settings.getByRole('button', { name: 'Close', exact: true }).click()
        await remote.getByRole('button', { name: 'Agent options', exact: true }).click()
        await expect(remote.getByRole('menuitem', { name: 'Saved profiles', exact: true })).toHaveCount(0)
        await remote.getByRole('menuitem', { name: 'Model settings', exact: true }).click()
        await expect(settings.getByRole('button', { name: 'Edit remote-chat', exact: true })).toBeVisible()
        await remote.close()
      }
    } catch (error) { console.error(diagnostics); throw error }
    finally {
      try { await app?.close() } finally {
        await remoteHost?.stop(); await responses.close(); await messages.close(); await registry?.close()
        chat.closeAllConnections(); await new Promise<void>(done => chat.close(() => done()))
        await rm(root, { recursive: true, force: true })
      }
    }
  })
}
