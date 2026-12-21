import { presetSurface, selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { controlledServer, lspQueries, typescriptServer, typescriptSource } from './lsp-fixture.js'
import { expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Exercise the same original LSP composition in source and independently installed Hosts. */
export function lspScenario(managed: boolean) {
  test('LSP navigation, errors, cancellation and history use the configured providers and selected preset', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-lsp-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const controlled = controlledServer(root)
    const patch = join(root, 'language-servers.patch.yml')
    await writeFile(controlled.env.ROVE_LSP_LOG, '')
    await writeFile(patch, JSON.stringify([{ insert: [{ id: 'language-servers', name: '@deepseek-ai/dsh-lsp-stdio', config: {
      servers: { typescript: typescriptServer(), controlled },
    } }] }]))
    await writeFile(join(root, 'shapes.ts'), typescriptSource)
    await writeFile(join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, module: 'nodenext' } }))
    const source = (text: string) => writeFile(join(root, 'fixture.rove-lsp'), text)
    const events = async () => (await readFile(controlled.env.ROVE_LSP_LOG, 'utf8')).trim().split('\n').filter(Boolean).map(row => JSON.parse(row))
    let next: object | undefined
    const requests: Array<{ messages: Array<{ role: string; content: unknown }>; tools?: Array<{ function: { name: string } }> }> = []
    const agentRequests = () => requests.filter(row => (row.tools?.length ?? 0) > 0)
    const model = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk
      const parsed = JSON.parse(body)
      requests.push(parsed)
      const args = parsed.tools?.some((tool: { function: { name: string } }) => tool.function.name === 'lsp') ? next : undefined
      if (args) next = undefined
      respondCompletion(response, { choices: [{ message: args
        ? { tool_calls: [{ id: `lsp-${requests.length}`, type: 'function', function: { name: 'lsp', arguments: JSON.stringify(args) } }] }
        : { content: 'Code navigation finished.' } }] })
    })
    await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'lsp', ROVE_API_KEY: '', ROVE_CONFIG_PATCH: patch,
      ROVE_BASE_URL: `http://127.0.0.1:${(model.address() as { port: number }).port}` }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async (ready = true) => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      if (ready) await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    const run = async (page: Page, args?: object, pending = false) => {
      next = args
      const count = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(args ? 'Navigate this source precisely.' : 'Continue without language navigation.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      if (pending) return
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
      expect(await events()).toEqual([])
      await normalTranscript(page)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      let dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Agent presets', exact: true }).click()
      await dialog.getByRole('button', { name: 'Duplicate: Workspace', exact: true }).click()
      const copy = page.getByRole('dialog', { name: /Duplicate preset/ })
      await copy.getByLabel('Identifier', { exact: true }).fill('code')
      await copy.getByLabel('Name', { exact: true }).fill('Code navigation')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      const preset = join(root, 'profile', 'agent-presets-v2', 'code', 'agent.cordis.yml')
      await writeFile(preset, (await readFile(preset, 'utf8')) + '\n- id: lsp-tool\n  name: "@deepseek-ai/dsh-tool-lsp"\n')
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      const chooser = presetSurface(page)
      await chooser.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Code navigation/ }).click()
      await expect(chooser).toContainText('Code navigation')
      await expect(chooser.getByRole('button', { name: 'Code navigation', exact: true })).toBeEnabled()
      const sessionId = await page.evaluate(async () => (await window.rove.state()).sessionId)
      for (const query of lspQueries) {
        await run(page, query)
        const row = page.locator('[data-tool="lsp"]').last()
        await expect(row).toHaveAttribute('data-state', 'ok')
        await expandTool(row)
        await expect(row).toContainText(query.operation)
        await expect(row).toContainText(query.operation === 'hover' ? 'Circle' : 'shapes.ts:')
      }
      expect(agentRequests()[0]!.tools!.some(tool => tool.function.name === 'lsp')).toBe(true)
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).toContain('Positions are one-based line and character')
      expect(JSON.stringify(agentRequests().at(-1)!.messages.filter(row => row.role === 'tool'))).toContain('shapes.ts:10:')
      const controlledQuery = { operation: 'hover', file_path: 'fixture.rove-lsp', line: 1, character: 1 }
      await source('LSP_FAIL')
      await run(page, controlledQuery)
      let row = page.locator('[data-tool="lsp"]').last()
      await expect(row).toHaveAttribute('data-state', 'error')
      await expandTool(row)
      await expect(row).toContainText('Fixture language server refused')
      await source('LSP_WAIT')
      await run(page, controlledQuery, true)
      await expect.poll(async () => (await events()).filter(row => row.event === 'query').length).toBe(2)
      await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await expect.poll(async () => (await events()).some(row => row.event === 'cancelled')).toBe(true)
      await source('DESKTOP_CURRENT_SOURCE')
      await run(page, controlledQuery)
      row = page.locator('[data-tool="lsp"]').last()
      await expect(row).toHaveAttribute('data-state', 'ok')
      await expandTool(row)
      await expect(row).toContainText('DESKTOP_CURRENT_SOURCE')
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-lsp-navigation${managed ? '-managed' : ''}.png` })

      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
      await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
      await dialog.getByRole('searchbox', { name: 'Search plugins', exact: true }).fill('lsp-stdio')
      const provider = dialog.locator('[data-plugin-entry="include:language-servers"]')
      await expect(provider).toBeVisible()
      await provider.getByRole('button').click()
      await expect(provider).toContainText('Running')
      await page.screenshot({ path: `.artifacts/rove-lsp-provider${managed ? '-managed' : ''}.png` })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await app!.close(); app = undefined
      await assertStopped()
      const validPatch = await readFile(patch, 'utf8')
      await writeFile(patch, JSON.stringify([{ insert: [{ id: 'language-servers', name: '@deepseek-ai/dsh-lsp-stdio', config: {
        servers: { broken: { command: join(root, 'missing-language-server'), extensionToLanguage: { '.ts': 'typescript' } } },
      } }] }]))
      page = await launch(false)
      await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
      await expect(page.getByRole('alert')).toContainText('missing-language-server')
      await writeFile(patch, validPatch)
      const retryStarted = performance.now()
      await page.getByRole('button', { name: 'Retry', exact: true }).click()
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible({ timeout: 15000 })
      console.log(`LSP startup recovery completed in ${Math.round(performance.now() - retryStarted)} ms`)
      await expect(presetSurface(page)).toContainText('Code navigation')
      await run(page, lspQueries[0]!)
      await expect(page.locator('[data-tool="lsp"]').last()).toHaveAttribute('data-state', 'ok')
      expect(errors).toEqual([])
      await app!.close(); app = undefined
      await assertStopped()
      page = await launch()
      await expect(presetSurface(page)).toContainText('Code navigation')
      await expect(page.locator('[data-tool="lsp"]').last()).toHaveAttribute('data-state', 'ok')
      await source('DESKTOP_RESTART_SOURCE')
      await run(page, controlledQuery)
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).toContain('DESKTOP_CURRENT_SOURCE')
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).toContain('DESKTOP_RESTART_SOURCE')
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(presetSurface(page)).toContainText('Workspace')
      await run(page)
      expect(agentRequests().at(-1)!.tools!.some(tool => tool.function.name === 'lsp')).toBe(false)
      expect(JSON.stringify(agentRequests().at(-1)!.messages)).not.toContain('Positions are one-based line and character')
      await selectConversation(page, sessionId)
      await expect(presetSurface(page)).toContainText('Code navigation')
      expect(errors).toEqual([])
      await app!.close(); app = undefined
      await assertStopped()
    } catch (error) {
      const page = app?.windows()[0]
      if (page) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: '.artifacts/rove-lsp-failure.png' }) }
      console.error(diagnostics, errors)
      throw error
    } finally {
      try { await app?.close() } finally { model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
