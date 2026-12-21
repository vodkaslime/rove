import { presetSurface, selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
type Request = { messages: Array<{ role: string; content?: unknown }>; tools: Array<{ function: { name: string } }> }
const probe = `return { inject: ['agentPresets', 'tools'], apply(ctx) {
  harness.registerTool(ctx, harness.defineTool({
    name: 'preset_probe', description: 'Copy or validate a user preset through the original registry.',
    parameters: { action: { type: 'string', enum: ['copy', 'check'], required: true } },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) {
      if (args.action === 'copy') {
        await ctx.agentPresets.copy('rove', 'reviewer', 'Created reviewer');
        const preset = await ctx.agentPresets.resolve('reviewer');
        return JSON.stringify({ path: preset.path, content: await ctx.agentPresets.read('reviewer') });
      }
      await ctx.agentPresets.standingKeyFor('reviewer');
      return 'Reviewer mounted successfully';
    }
  }));
} }`
const reviewer = JSON.stringify([
  { name: '@deepseek-ai/dsh-persona', config: { prefix: 'CREATED_REVIEWER: inspect source and explain findings. You are powered by {{model}}.', suffix: 'Workspace: {{cwd}}' } },
  { name: '@deepseek-ai/dsh-tool-fs-search', config: { sampleOverCapGlobResults: false } },
], null, 2)

async function presetSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog.getByRole('button', { name: 'Agent presets', exact: true }).click()
  return dialog
}

export function creatorScenario(managed: boolean) {
  test('Creator authors and repairs a custom preset through original tools and approvals while retaining the terminal and existing conversation', async () => {
    test.setTimeout(180000)
    // Harness deliberately grants platform temp roots under workspace-write.
    // Keep this profile elsewhere to exercise a real out-of-workspace refusal.
    await mkdir('.artifacts', { recursive: true })
    const root = await mkdtemp(join(resolve('.artifacts'), 'creator-fixture-'))
    const workspace = join(root, 'workspace')
    await mkdir(workspace)
    const registry = managed ? await registryFixture(root) : undefined
    const requests: Request[] = [], results: string[] = []
    let stage = 0, presetPath = '', plugin: { pluginId: string; packageId: string }, fixtureError: unknown
    const server = createServer(async (request, response) => {
      try {
        let text = ''; for await (const part of request) text += part
        const body = JSON.parse(text) as Request
        requests.push(body)
        const creating = body.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('CREATE_REVIEWER'))
        const result = String(body.messages.findLast(row => row.role === 'tool')?.content ?? '')
        let next: { name: string; arguments: object } | undefined
        const call = (name: string, args: object) => { next = { name, arguments: args } }
        if (creating) {
          results.push(result)
          switch (stage++) {
            case 0: call('skill', { name: 'editing-cordis-compositions' }); break
            case 1:
              expect(result).toContain('Never edit, delete, or overwrite')
              expect(result).toContain('agent-presets-v2')
              call('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'agentPresets' } }); break
            case 2:
              expect(result).toContain('standingKeyFor')
              call('cordis_define', { plugin: { kind: 'new', idPrefix: 'create' }, name: 'Preset authoring probe', purpose: 'Create and validate a reusable reviewer', code: { host: probe } }); break
            case 3: {
              const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(result)
              expect(receipt, result).not.toBeNull()
              plugin = { pluginId: receipt![1]!, packageId: receipt![2]! }
              call('cordis_run', { ...plugin, mode: 'run' }); break
            }
            case 4: call('preset_probe', { action: 'copy' }); break
            case 5: {
              const copied = JSON.parse(result) as { path: string; content: string }
              expect(copied.content).toContain('cordis:rove-module-tools')
              presetPath = copied.path
              expect(presetPath).toBe(join(root, 'profile', 'agent-presets-v2', 'reviewer', 'agent.cordis.yml'))
              call('read', { file_path: presetPath }); break
            }
            case 6: call('write', { file_path: presetPath, content: '- name: missing-creator-fixture-provider\n' }); break
            case 7:
              expect(result).toMatch(/outside|workspace|denied/i)
              call('write', { file_path: presetPath, content: '- name: missing-creator-fixture-provider\n', sandbox_permissions: 'danger-full-access', justification: 'Edit the copied reviewer preset outside this workspace.' }); break
            case 8: call('preset_probe', { action: 'check' }); break
            case 9:
              expect(result).toContain('missing-creator-fixture-provider')
              call('read', { file_path: presetPath }); break
            case 10: call('write', { file_path: presetPath, content: reviewer, sandbox_permissions: 'danger-full-access', justification: 'Repair the copied reviewer composition after validation failed.' }); break
            case 11: call('read', { file_path: join(dirname(presetPath), 'preset.yml') }); break
            case 12: call('write', { file_path: join(dirname(presetPath), 'preset.yml'), content: 'name: Created reviewer\ndescription: Inspect source and explain findings without file mutation tools.\n', sandbox_permissions: 'danger-full-access', justification: 'Describe the custom reviewer in the preset chooser.' }); break
            case 13: call('preset_probe', { action: 'check' }); break
            case 14:
              expect(result).toBe('Reviewer mounted successfully')
              call('cordis_stop', { pluginId: plugin!.pluginId }); break
            case 15: call('cordis_undefine', { pluginId: plugin!.pluginId }); break
          }
        }
        respondCompletion(response, { choices: [{ message: next ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: next.name, arguments: JSON.stringify(next.arguments) } }] } : { content: creating ? 'Created reviewer is ready. Open a new conversation and select it to verify its behavior.' : 'Conversation completed.' } }] })
      } catch (error) { fixtureError = error; response.statusCode = 500; response.end('Creator fixture failed') }
    })
    let app: ElectronApplication | undefined, diagnostics = ''
    const errors: string[] = []
    try {
      await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'creator-fixture', ROVE_API_KEY: '', ROVE_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}` }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
        app.process().stderr?.on('data', chunk => { diagnostics += chunk })
        const page = await app.firstWindow()
        page.on('pageerror', error => errors.push(error.message))
        await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
        return page
      }
      let page = await launch()
      const submit = async (text: string) => {
        await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
      }
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const original = (await page.evaluate(() => window.rove.state())).sessionId
      await submit('Keep this original Workspace conversation.')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Conversation completed.')
      let dialog = await presetSettings(page)
      await dialog.getByRole('button', { name: 'Set as default: Shell', exact: true }).click()
      await expect.poll(async () => JSON.parse(await readFile(join(root, 'profile/settings.json'), 'utf8'))['agent-presets']?.default).toBe('shell')
      await dialog.getByRole('button', { name: 'Draft a custom preset with Creator mode', exact: true }).click()
      await expect(dialog).toHaveCount(0)
      await expect(presetSurface(page)).toContainText('Creator mode')
      const creator = (await page.evaluate(() => window.rove.state())).sessionId
      expect(creator).not.toBe(original)
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
      await submit('CREATE_REVIEWER: create a source review preset with its own persona and search tools.')
      for (const justification of ['Edit the copied reviewer', 'Repair the copied reviewer', 'Describe the custom reviewer']) {
        await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible({ timeout: 30000 })
        await expect(page.getByRole('group', { name: 'Approval details' })).toContainText(justification)
        await page.getByRole('button', { name: 'Allow once', exact: true }).click()
        await expect(page.getByRole('group', { name: 'Approval details' }).filter({ hasText: justification })).toHaveCount(0)
      }
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Created reviewer is ready.', { timeout: 30000 })
      expect(fixtureError).toBeUndefined()
      expect(stage).toBe(17)
      expect(await readFile(presetPath, 'utf8')).toBe(reviewer)
      expect(JSON.stringify(requests.find(row => JSON.stringify(row.messages).includes('CREATE_REVIEWER'))!.messages)).toContain("Rove's Creator agent")
      expect(results.some(result => result.includes('missing-creator-fixture-provider'))).toBe(true)
      dialog = await presetSettings(page)
      await expect(dialog.getByRole('button', { name: 'Open folder: Created reviewer', exact: true })).toBeVisible()
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-creator${managed ? '-managed' : ''}.png` })
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      const chooser = presetSurface(page)
      await chooser.getByRole('button', { name: 'Shell', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Created reviewer/ }).click()
      await submit('Review this workspace using the created preset.')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Conversation completed.')
      const checkReviewer = () => {
        expect(JSON.stringify(requests.at(-1)!.messages)).toContain('CREATED_REVIEWER')
        expect(JSON.stringify(requests.at(-1)!.messages)).not.toContain("Rove's Creator agent")
        const tools = requests.at(-1)!.tools.map(tool => tool.function.name)
        expect(tools).toContain('grep')
        expect(tools).not.toContain('write')
        expect(tools).not.toContain('cordis_define')
      }
      checkReviewer()
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
      await app!.close(); app = undefined
      page = await launch()
      await expect(presetSurface(page)).toContainText('Created reviewer')
      await submit('Continue reviewing after restart.')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(2)
      checkReviewer()
      await selectConversation(page, original)
      await expect(presetSurface(page)).toContainText('Workspace')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Conversation completed.')
      await selectConversation(page, creator)
      await expect(presetSurface(page)).toContainText('Creator mode')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Created reviewer is ready.')
      expect(errors).toEqual([])
    } catch (error) {
      console.error('Creator stage', stage, 'Fixture error', String(fixtureError), diagnostics)
      if (app?.windows()[0]) await app.windows()[0]!.screenshot({ path: '.artifacts/rove-creator-failure.png' })
      throw error
    } finally {
      try { await app?.close() } finally { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })

  test('Creator creation failure stays visible in Settings and retry retains the original conversation', async () => {
    test.setTimeout(120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-creator-failure-'))
    const workspace = join(root, 'workspace'), presets = join(root, 'presets')
    await mkdir(workspace)
    await cp(resolve('packages/runtime/config/presets/cordis'), join(presets, 'cordis'), { recursive: true })
    const path = join(presets, 'cordis/agent.cordis.yml'), originalSource = await readFile(path, 'utf8')
    const patch = join(root, 'patch.yml')
    await writeFile(patch, `- id: agent-presets\n  config:\n    default: rove\n    includeShippedRoot: false\n    includeUserRoot: false\n    roots:\n      - path: ${JSON.stringify(presets)}\n        trust: system\n      - path: !!js ctx.roveLaunch.presetRoot\n        trust: system\n      - path: !!js ctx.roveLaunch.userPresetRoot\n        trust: user\n`)
    const registry = managed ? await registryFixture(root) : undefined
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: '', ROVE_CONFIG_PATCH: patch }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    try {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      const page = await app.firstWindow()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const original = (await page.evaluate(() => window.rove.state())).sessionId
      const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const dialog = await presetSettings(page)
      const create = dialog.getByRole('button', { name: 'Draft a custom preset with Creator mode', exact: true })
      await expect(create).toBeEnabled()
      await writeFile(path, '- name: missing-creator-startup-provider\n')
      await create.click()
      await expect(dialog.getByRole('alert')).toContainText('missing-creator-startup-provider')
      await expect(create).toBeEnabled()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(original)
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-creator-retry${managed ? '-managed' : ''}.png` })
      await writeFile(path, originalSource)
      await create.click()
      await expect(dialog).toHaveCount(0)
      await expect(presetSurface(page)).toContainText('Creator mode')
      expect((await page.evaluate(() => window.rove.state())).sessionId).not.toBe(original)
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminal)
      await selectConversation(page, original)
      await expect(presetSurface(page)).toContainText('Workspace')
    } finally { await app?.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) }
  })
}
