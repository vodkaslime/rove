import { presetSurface, selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { httpMcpFixture } from './mcp-fixture.js'
import { expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function mcpScenario(managed: boolean) {
  test('MCP presets invoke external tools, show failures, cancel and resume in the desktop', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-mcp-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const http = await httpMcpFixture()
    const log = join(root, 'mcp.jsonl')
    const readyGate = join(root, 'mcp-ready')
    await writeFile(log, '')
    const events = async () => (await readFile(log, 'utf8')).trim().split('\n').filter(Boolean).map(row => JSON.parse(row))
    let next: { name: string; arguments: string } | undefined
    const requests: Array<{ messages: Array<{ role: string; content: unknown }>; tools?: Array<{ function: { name: string } }> }> = []
    const agentRequests = () => requests.filter(row => (row.tools?.length ?? 0) > 0)
    const model = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk
      const parsed = JSON.parse(body)
      requests.push(parsed)
      const call = next && parsed.tools?.some((tool: { function: { name: string } }) => tool.function.name === next!.name) ? next : undefined
      if (call) next = undefined
      respondCompletion(response, { choices: [{ message: call
        ? { tool_calls: [{ id: `mcp-${requests.length}`, type: 'function', function: call }] }
        : { content: 'MCP desktop task finished.' } }] })
    })
    await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'mcp', ROVE_API_KEY: '',
      ROVE_BASE_URL: `http://127.0.0.1:${(model.address() as { port: number }).port}` }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE']) delete env[key]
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
    const run = async (page: Page, name?: string, args = {}) => {
      next = name ? { name, arguments: JSON.stringify(args) } : undefined
      const count = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(name ? `Use ${name}.` : 'Continue the conversation.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      if (name?.endsWith('__wait')) return
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(count + 1)
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    }
    const assertStopped = async () => {
      for (const row of (await events()).filter(row => row.event === 'started')) {
        await expect.poll(() => { try { process.kill(row.pid, 0); return false } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error } }).toBe(true)
      }
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      let dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Agent presets', exact: true }).click()
      await dialog.getByRole('button', { name: 'Duplicate: Shell', exact: true }).click()
      const copy = page.getByRole('dialog', { name: /Duplicate preset/ })
      await copy.getByLabel('Identifier', { exact: true }).fill('connected')
      await copy.getByLabel('Name', { exact: true }).fill('Connected tools')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      const preset = join(root, 'profile', 'agent-presets-v2', 'connected', 'agent.cordis.yml')
      const stdio = { transport: 'stdio', serverName: 'external', command: process.execPath, args: [resolve('tests/fixtures/mcp-server.mjs')], cwd: root,
        env: { ROVE_MCP_LOG: log, ROVE_MCP_LABEL: 'desktop', ROVE_MCP_READY_GATE: readyGate }, failOnStartupError: true }
      await writeFile(preset, (await readFile(preset, 'utf8')) + [
        { id: 'mcp-local', name: '@deepseek-ai/dsh-mcp-client', config: stdio },
        { id: 'mcp-remote', name: '@deepseek-ai/dsh-mcp-client', config: { transport: 'streamable-http', serverName: 'remote', url: http.url, headers: { Authorization: 'Bearer desktop-fixture' }, failOnStartupError: true } },
      ].map(row => `\n- ${JSON.stringify(row)}\n`).join(''))
      await dialog.getByRole('button', { name: 'Duplicate: Shell', exact: true }).click()
      await copy.getByLabel('Identifier', { exact: true }).fill('broken-mcp')
      await copy.getByLabel('Name', { exact: true }).fill('Unavailable MCP')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      const broken = join(root, 'profile', 'agent-presets-v2', 'broken-mcp', 'agent.cordis.yml')
      await writeFile(broken, JSON.stringify([{ id: 'unavailable', name: '@deepseek-ai/dsh-mcp-client', config: {
        ...stdio, command: join(root, 'missing-mcp-server'), reconnect: { enabled: false },
      } }]))
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      const control = presetSurface(page)
      await control.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Unavailable MCP/ }).click()
      await expect(page.getByText(/Could not switch to Unavailable MCP:.*initial connection or tool synchronization failed/)).toBeVisible()
      await expect(control.getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      await control.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Connected tools/ }).click()
      await expect(control.getByRole('button', { name: 'Connected tools', exact: true })).toBeVisible()
      await expect.poll(async () => (await events()).some(row => row.event === 'discovering')).toBe(true)
      await expect(page.getByRole('status').filter({ hasText: 'Preparing agent preset' })).toBeVisible()
      const input = page.getByRole('textbox', { name: 'Message to agent' })
      await input.fill('Keep this draft until the selected tools are ready.')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
      await input.press('Enter')
      await expect(input).toContainText('Keep this draft until the selected tools are ready.')
      expect(agentRequests()).toHaveLength(0)
      await writeFile(readyGate, 'ready')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeEnabled()
      await expect(control.getByRole('button', { name: 'Connected tools', exact: true })).toBeEnabled()
      const connectedId = await page.evaluate(async () => (await window.rove.state()).sessionId)
      await run(page, 'mcp__external__echo', { text: 'DESKTOP_EXTERNAL_RESULT' })
      const echo = page.locator('[data-tool="mcp__external__echo"]')
      await expect(echo).toHaveAttribute('data-state', 'ok')
      await expandTool(echo)
      await expect(echo).toContainText('DESKTOP_EXTERNAL_RESULT')
      expect(agentRequests().at(-1)!.tools!.some(tool => tool.function.name === 'mcp__external__echo')).toBe(true)
      expect(JSON.stringify(agentRequests().at(-1)!.messages.filter(row => row.role === 'tool'))).toContain('DESKTOP_EXTERNAL_RESULT')
      await run(page, 'mcp__remote__echo', { text: 'DESKTOP_HTTP_RESULT' })
      await expect(page.locator('[data-tool="mcp__remote__echo"]')).toHaveAttribute('data-state', 'ok')
      expect(http.authorization.every(value => value === 'Bearer desktop-fixture')).toBe(true)
      await run(page, 'mcp__external__fail')
      const failure = page.locator('[data-tool="mcp__external__fail"]')
      await expect(failure).toHaveAttribute('data-state', 'error')
      await expandTool(failure)
      await expect(failure).toContainText('Fixture upstream failure')
      await run(page, 'mcp__external__wait')
      await expect.poll(async () => (await events()).some(row => row.event === 'call' && row.name === 'wait')).toBe(true)
      await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await expect.poll(async () => (await events()).some(row => row.event === 'cancelled')).toBe(true)

      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
      await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
      await dialog.getByRole('searchbox', { name: 'Search plugins', exact: true }).fill('mcp-client')
      await dialog.getByRole('button', { name: 'Connected tools', exact: true }).click()
      await expect(dialog.getByText('mcp-client', { exact: true })).toHaveCount(2)
      const bounds = await dialog.boundingBox()
      const switcher = dialog.getByRole('button', { name: 'Choose the agent preset to inspect', exact: true })
      const switcherBounds = await switcher.boundingBox()
      expect(switcherBounds!.x + switcherBounds!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width)
      await dialog.getByRole('button', { name: /mcp-client, .*mcp-local, Enabled/ }).click()
      await expect(dialog).toContainText('@deepseek-ai/dsh-mcp-client')
      await expect(dialog.getByText('Running', { exact: true })).toBeVisible()
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-mcp-inventory${managed ? '-managed' : ''}.png` })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await page.screenshot({ path: `.artifacts/rove-mcp-tools${managed ? '-managed' : ''}.png` })
      await app!.close(); app = undefined
      await assertStopped()
      page = await launch()
      await expect(presetSurface(page)).toContainText('Connected tools')
      await expect(page.locator('[data-tool="mcp__external__echo"]')).toHaveAttribute('data-state', 'ok')
      await run(page, 'mcp__external__echo', { text: 'AFTER_DESKTOP_RESTART' })
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).toContain('DESKTOP_EXTERNAL_RESULT')
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).toContain('AFTER_DESKTOP_RESTART')

      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      const newControl = presetSurface(page)
      await newControl.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Shell/ }).click()
      await expect(newControl).toContainText('Shell')
      await run(page)
      expect(agentRequests().at(-1)!.tools!.some(tool => tool.function.name.startsWith('mcp__'))).toBe(false)
      await selectConversation(page, connectedId)
      await expect(presetSurface(page)).toContainText('Connected tools')
      expect(errors).toEqual([])
      await app!.close(); app = undefined
      await assertStopped()
    } catch (error) {
      console.error('MCP model requests:', requests.map(row => ({ tools: row.tools?.map(tool => tool.function.name), messages: row.messages.map(message => ({ role: message.role, content: JSON.stringify(message.content).slice(0, 180) })) })))
      const page = app?.windows()[0]
      if (page) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: '.artifacts/rove-mcp-failure.png' }) }
      console.error(diagnostics, errors)
      throw error
    } finally {
      await writeFile(readyGate, 'ready')
      try { await app?.close() } finally { model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await http.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
