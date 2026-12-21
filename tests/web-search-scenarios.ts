import { presetSurface, selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { webSearchFixture } from './web-search-fixture.js'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Verify original search settings, provider protocols and result cards through the actual desktop. */
export function webSearchScenario(managed: boolean) {
  test('Web search configures credentials, shows sources and failures, cancels, and reopens across all providers', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-search-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const service = await webSearchFixture()
    const patch = join(root, 'search.patch.yml')
    await writeFile(patch, JSON.stringify([{ id: 'web-search-deepseek', config: {
      baseURL: service.baseURL('deepseek'), apiKeyEnv: 'ROVE_FIXTURE_SEARCH_KEY',
    } }]))
    let next: string | undefined
    const requests: Array<{ messages: Array<{ role: string; content: unknown }>; tools?: Array<{ function: { name: string } }> }> = []
    const agentRequests = () => requests.filter(row => (row.tools?.length ?? 0) > 0)
    const model = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk
      const parsed = JSON.parse(body)
      requests.push(parsed)
      const query = parsed.tools?.some((tool: { function: { name: string } }) => tool.function.name === 'web_search') ? next : undefined
      if (query) next = undefined
      respondCompletion(response, { choices: [{ message: query
        ? { tool_calls: [{ id: `search-${requests.length}`, type: 'function', function: { name: 'web_search', arguments: JSON.stringify({ queries: [query] }) } }] }
        : { content: 'Search finished with source references.' } }] })
    })
    await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'search', ROVE_API_KEY: 'separate-model-key', ROVE_CONFIG_PATCH: patch,
      ROVE_BASE_URL: `http://127.0.0.1:${(model.address() as { port: number }).port}` }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_FIXTURE_SEARCH_KEY']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    const run = async (page: Page, query?: string, pending = false) => {
      next = query
      const count = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(query ? `Search for ${query}.` : 'Continue without searching.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      if (pending) return
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(count + 1)
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    }
    const openSettings = async (page: Page) => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
      await dialog.getByRole('button', { name: 'Show settings: Web search', exact: true }).click()
      return dialog
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      await run(page, 'MISSING_KEY')
      let row = page.locator('[data-tool="web_search"]').last()
      await expect(row).toHaveAttribute('data-state', 'error')
      await expandTool(row)
      await expect(row).toContainText('ROVE_FIXTURE_SEARCH_KEY')
      await expect(row).toContainText('Settings > Plugins > Plugin configuration > Web search')
      expect(service.requests).toHaveLength(0)
      let dialog = await openSettings(page)
      const card = dialog.locator('li').filter({ has: page.getByRole('button', { name: /settings: Web search$/ }) })
      await expect(card).toContainText('No key is configured')
      await dialog.getByLabel('Max searches per request', { exact: true }).fill('-1')
      await card.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(card.getByRole('status')).toContainText('did not accept')
      await card.getByRole('button', { name: 'Discard', exact: true }).click()
      await dialog.getByLabel('API key', { exact: true }).fill('desktop-search-key')
      const endpoint = `${service.baseURL('deepseek')}/configured`
      await dialog.getByLabel('Endpoint', { exact: true }).fill(endpoint)
      await dialog.getByLabel('Max searches per request', { exact: true }).fill('2')
      await card.getByRole('button', { name: 'Save', exact: true }).click()
      await dialog.getByRole('button', { name: 'Show settings: Web search', exact: true }).click()
      await expect(dialog.getByLabel('API key', { exact: true })).toHaveValue('')
      await expect(card).toContainText('A key is configured.')
      await expect.poll(async () => JSON.parse(await readFile(join(root, 'profile', 'settings.json'), 'utf8'))['web-search-deepseek']?.baseURL).toBe(endpoint)
      expect(await readFile(join(root, 'profile', 'settings.json'), 'utf8')).not.toContain('desktop-search-key')
      await expect(dialog.getByLabel('Endpoint', { exact: true })).toBeVisible()
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-web-search-settings${managed ? '-managed' : ''}.png` })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await run(page, 'DESKTOP_SEARCH')
      row = page.locator('[data-tool="web_search"]').last()
      await expect(row).toHaveAttribute('data-state', 'ok')
      await expandTool(row)
      await expect(row.getByRole('link', { name: 'deepseek result 0', exact: true })).toHaveAttribute('href', 'https://docs.example.test/0')
      await app!.evaluate(({ shell }) => {
        const state = globalThis as typeof globalThis & { roveSearchUrls: string[] }
        state.roveSearchUrls = []
        shell.openExternal = async url => { state.roveSearchUrls.push(url) }
      })
      await row.getByRole('link', { name: 'deepseek result 0', exact: true }).click()
      await expect.poll(() => app!.evaluate(() => (globalThis as typeof globalThis & { roveSearchUrls: string[] }).roveSearchUrls)).toEqual(['https://docs.example.test/0'])
      await page.evaluate(() => { window.open('file:///tmp/rove-disallowed-link'); window.open('rove-test://disallowed') })
      expect(await app!.evaluate(() => (globalThis as typeof globalThis & { roveSearchUrls: string[] }).roveSearchUrls)).toEqual(['https://docs.example.test/0'])
      await expect(row).toContainText('SEARCH_RESULT DESKTOP_SEARCH')
      expect(service.requests.at(-1)!.headers['x-api-key']).toBe('desktop-search-key')
      expect(service.requests.at(-1)!.path).toBe('/deepseek/configured/messages')
      expect(service.requests.at(-1)!.body.tools).toEqual([{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }])
      expect(JSON.stringify(agentRequests().at(-1)!.messages.filter(row => row.role === 'tool'))).toContain('Cite the relevant URLs')
      await page.screenshot({ path: `.artifacts/rove-web-search-results${managed ? '-managed' : ''}.png` })
      await run(page, 'SEARCH_FAIL')
      row = page.locator('[data-tool="web_search"]').last()
      await expect(row).toHaveAttribute('data-state', 'error')
      await expandTool(row)
      await expect(row).toContainText('Search service refused')
      await expect(row).toContainText('Settings > Plugins')
      await run(page, 'SEARCH_WAIT', true)
      await expect.poll(() => service.requests.at(-1)?.query).toBe('SEARCH_WAIT')
      await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await expect.poll(() => service.requests.at(-1)!.cancelled).toBe(true)
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.locator('[data-tool="web_search"]').first()).toHaveAttribute('data-state', 'error')
      row = page.locator('[data-tool="web_search"]').nth(1)
      await expandTool(row)
      await expect(row.getByRole('link', { name: 'deepseek result 0', exact: true })).toBeVisible()
      dialog = await openSettings(page)
      await expect(dialog.getByLabel('API key', { exact: true })).toHaveValue('')
      await expect(dialog).toContainText('A key is configured.')
      await expect(dialog.getByLabel('Endpoint', { exact: true })).toHaveValue(endpoint)
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await run(page, 'AFTER_DESKTOP_RESTART')
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).toContain('SEARCH_RESULT DESKTOP_SEARCH')
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).not.toContain('desktop-search-key')
      const sessionId = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      const chooser = presetSurface(page)
      await chooser.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Shell/ }).click()
      await run(page)
      expect(agentRequests().at(-1)!.tools!.some(tool => tool.function.name === 'web_search')).toBe(false)
      await selectConversation(page, sessionId)
      await app!.close(); app = undefined

      for (const provider of ['exa', 'perplexity'] as const) {
        await writeFile(patch, JSON.stringify([
          { id: 'web-search-deepseek', disabled: true }, { id: 'web', config: { searchProvider: provider } },
          { insert: [{ id: `search-${provider}`, name: `@deepseek-ai/dsh-web-search-${provider}`, config: { apiKey: `${provider}-fixture-key`, baseURL: service.baseURL(provider) } }] },
        ]))
        page = await launch()
        await run(page, `DESKTOP_${provider}`)
        row = page.locator('[data-tool="web_search"]').last()
        await expect(row).toHaveAttribute('data-state', 'ok')
        await expandTool(row)
        await expect(row.getByRole('link', { name: `${provider} result 0`, exact: true })).toBeVisible()
        expect(service.requests.at(-1)!.provider).toBe(provider)
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
        await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
        await expect(dialog.getByRole('button', { name: 'Show settings: Web search', exact: true })).toHaveCount(0)
        await dialog.getByRole('button', { name: 'Close', exact: true }).click()
        await app!.close(); app = undefined
      }
      expect(errors).toEqual([])
    } catch (error) {
      const page = app?.windows()[0]
      if (page) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: '.artifacts/rove-web-search-failure.png' }) }
      console.error(diagnostics, errors)
      throw error
    } finally {
      try { await app?.close() } finally { model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await service.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
