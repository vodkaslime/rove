import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { externalFixture, externalProviders, externalTool } from './external-subagents-fixture.js'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { presetSurface, expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** The same composed providers and native products run inside either installed Host. */
export function externalSubagentsScenario(managed: boolean) {
  test('external agents execute, fail, cancel, run as jobs and recover history through the desktop', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-external-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const children = []
    for (const provider of externalProviders) children.push(await externalFixture(root, provider, provider === 'dsh-sdk' ? 'plugins' : 'complete'))
    const waiting = await externalFixture(join(root, 'waiting'), 'acp', 'hold')
    waiting.entry.config.providerName = 'waiting'
    waiting.entry.id = 'external-waiting'
    const waitTool = { ...externalTool('acp'), id: 'delegate-waiting', config: { ...externalTool('acp').config, provider: 'waiting', toolName: 'delegate_waiting' } }
    const broken = { id: 'external-broken', name: '@deepseek-ai/dsh-subagent-acp', config: {
      providerName: 'broken', command: join(root, 'missing-external-agent'), disposeEofGraceMs: 100, disposeGraceMs: 100,
    } }
    const brokenTool = { ...externalTool('acp'), id: 'delegate-broken', config: { ...externalTool('acp').config, provider: 'broken', toolName: 'delegate_broken' } }
    const patch = join(root, 'external.patch.yml')
    await writeFile(patch, JSON.stringify([{ insert: [...children.map(child => child.entry), waiting.entry, broken] }]))
    let next: { name: string; arguments: string } | undefined
    const requests: Array<{ messages: unknown[]; tools?: Array<{ function: { name: string } }> }> = []
    const model = createServer(async (request, response) => {
      let body = ''; for await (const part of request) body += part
      const parsed = JSON.parse(body); requests.push(parsed)
      const call = next && parsed.tools?.some((tool: { function: { name: string } }) => tool.function.name === next!.name) ? next : undefined
      if (call) next = undefined
      respondCompletion(response, { choices: [{ message: call
        ? { tool_calls: [{ id: `external-${requests.length}`, type: 'function', function: call }] }
        : { content: 'External delegation finished.' } }] })
    })
    await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'external-parent', ROVE_API_KEY: 'parent-model-only',
      ROVE_CONFIG_PATCH: patch, ROVE_BASE_URL: `http://127.0.0.1:${(model.address() as { port: number }).port}` }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page, 60000)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    const run = async (page: Page, name?: string, background = false) => {
      next = name ? { name, arguments: JSON.stringify({ description: name, prompt: 'CHILD_TASK_ONLY', run_in_background: background }) } : undefined
      const count = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(name ? `Delegate using ${name}.` : 'Continue the conversation.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      if (name === 'delegate_waiting' && !background) return
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(count + 1)
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      for (const child of children) expect(child.requests).toHaveLength(0)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
      await dialog.getByRole('button', { name: 'Agent presets', exact: true }).click()
      await dialog.getByRole('button', { name: 'Duplicate: Workspace', exact: true }).click()
      const copy = page.getByRole('dialog', { name: /Duplicate preset/ })
      await copy.getByLabel('Identifier', { exact: true }).fill('external')
      await copy.getByLabel('Name', { exact: true }).fill('External agents')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      const preset = join(root, 'profile', 'agent-presets-v2', 'external', 'agent.cordis.yml')
      await writeFile(preset, (await readFile(preset, 'utf8')) + [...externalProviders.map(externalTool), waitTool, brokenTool].map(tool => `\n- ${JSON.stringify(tool)}\n`).join(''))
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      const chooser = presetSurface(page)
      await chooser.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^External agents/ }).click()
      await expect(chooser.getByRole('button', { name: 'External agents', exact: true })).toBeEnabled()
      for (const child of children) {
        const name = externalTool(child.provider).config.toolName
        await run(page, name)
        if (child.provider === 'dsh-sdk') {
          const messages = child.requests.at(-1)!.body.messages as Array<{ role: string; content?: unknown }>
          const inspection = messages.find(message => message.role === 'tool')
          expect(inspection, await child.diagnostics()).toBeDefined()
          expect(JSON.stringify(inspection!.content)).toContain('Service')
          expect(JSON.stringify(inspection!.content)).toContain('Builtin')
        }
        const row = page.locator(`[data-tool="${name}"]`).last()
        await expect(row).toHaveAttribute('data-state', 'ok')
        await expandTool(row)
        await expect(row).toContainText(child.answer)
        expect(JSON.stringify(requests.at(-1)!.messages)).toContain(child.answer)
        expect(JSON.stringify(requests.at(-1)!.messages)).not.toContain(child.key)
        expect(await child.stopped()).toBe(true)
      }
      await mkdir('.artifacts', { recursive: true })
      await page.locator('[data-tool="delegate_dsh_sdk"]').last().scrollIntoViewIfNeeded()
      await page.screenshot({ path: `.artifacts/rove-external-results${managed ? '-managed' : ''}.png` })
      await run(page, 'delegate_broken')
      const failure = page.locator('[data-tool="delegate_broken"]').last()
      await expect(failure).toHaveAttribute('data-state', 'error')
      await expandTool(failure)
      await expect(failure).toContainText('Subagent failure')
      await run(page, 'delegate_waiting')
      await expect.poll(waiting.ready).toBe(true)
      await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await run(page, 'delegate_waiting', true)
      const job = page.locator('.job-row').filter({ hasText: 'delegate_waiting' })
      await expect(job).toContainText('running')
      await job.getByRole('button', { name: /^Stop subagent-/ }).click()
      await expect(job).toContainText('killed')
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-external-agents${managed ? '-managed' : ''}.png` })
      await app!.close(); app = undefined
      page = await launch()
      await expect(presetSurface(page)).toContainText('External agents')
      for (const child of children) {
        const row = page.locator(`[data-tool="${externalTool(child.provider).config.toolName}"]`).first()
        await expect(row).toHaveAttribute('data-state', 'ok')
        await expandTool(row)
        await expect(row).toContainText(child.answer)
      }
      await run(page)
      for (const child of children) expect(JSON.stringify(requests.at(-1)!.messages)).toContain(child.answer)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(presetSurface(page)).toContainText('Workspace')
      await run(page)
      expect(requests.at(-1)!.tools!.some(tool => tool.function.name.startsWith('delegate_'))).toBe(false)
      expect(errors).toEqual([])
    } catch (error) {
      for (const child of children) console.error(await child.diagnostics())
      const page = app?.windows()[0]
      if (page) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: '.artifacts/rove-external-agents-failure.png' }) }
      console.error(diagnostics, errors); throw error
    } finally {
      try { await app?.close() } finally {
        for (const child of children) await child.close()
        await waiting.close(); model.closeAllConnections()
        await new Promise<void>(done => model.close(() => done()))
        await registry?.close(); await rm(root, { recursive: true, force: true })
      }
    }
  })
}
