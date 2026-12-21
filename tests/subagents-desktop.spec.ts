import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer, type ServerResponse } from 'node:http'
import { respondCompletion } from './model-fixture.js'
import { pluginAction, pluginRow } from './plugin-panel.js'
import { normalTranscript, expandTool } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
function call(response: ServerResponse, name: string, args: unknown) {
  respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: `call-${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] })
}

test('original subagent catalog opens child history, sends follow-ups, interrupts, and reopens durable children', async () => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-subagents-desktop-'))
  let delegated = false, forked = false, read = false
  let held: ServerResponse | undefined
  let app: ElectronApplication | undefined
  let diagnostics = ''
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as { messages: Array<{ role: string; content?: unknown }> }
    const users = body.messages.filter(row => row.role === 'user').map(row => JSON.stringify(row.content))
    if (users.some(text => text.includes('ONESHOT_CHILD_MARKER'))) reply(response, 'One-shot inspection result.')
    else if (users.some(text => text.includes('CONTINUABLE_CHILD_MARKER'))) {
      if (users.some(text => text.includes('WAIT_FOR_INTERRUPT')) && !users.some(text => text.includes('AFTER_RESTART'))) held = response
      else if (users.some(text => text.includes('AFTER_RESTART'))) reply(response, 'Durable child continued after restart.')
      else if (users.some(text => text.includes('FOLLOW_UP_MARKER'))) reply(response, 'The child received your follow-up.')
      else if (!read) { read = true; call(response, 'read', { file_path: 'child-evidence.txt' }) }
      else reply(response, 'Child inspected the workspace evidence.')
    } else if (users.some(text => text.includes('CREATE_ONE_SHOT')) && !forked) {
      forked = true; call(response, 'subagent_fork', { description: 'Review once only', prompt: 'ONESHOT_CHILD_MARKER', run_in_background: false })
    } else if (!delegated) {
      delegated = true; call(response, 'subagent', { description: 'Inspect project evidence', prompt: 'CONTINUABLE_CHILD_MARKER' })
    } else reply(response, 'Parent delegated the task.')
  })
  try {
    await writeFile(join(root, 'child-evidence.txt'), 'CHILD_DESKTOP_EVIDENCE')
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + String(chunk)).slice(-20000) })
      const page = await app.firstWindow()
      await waitForNativeStartup(page, 60000)
      page.on('pageerror', error => { diagnostics += `\nPAGE: ${error.message}` })
      await expect(page.locator('.chat-pane .agent-heading h1')).toBeVisible()
      return page
    }
    let page = await launch()
    const input = () => page.getByRole('textbox', { name: 'Message to agent', exact: true })
    const send = async (text: string) => { await input().fill(text); await page.getByRole('button', { name: 'Run task', exact: true }).click() }
    const openChild = async (label: string) => {
      await page.locator('button[aria-haspopup="tree"]').click()
      const tree = page.getByRole('tree', { name: 'Subagent sessions', exact: true })
      await expect(tree).toBeVisible()
      await tree.getByRole('treeitem').filter({ hasText: label }).click()
      await expect(page.getByRole('complementary', { name: 'Subagent conversation', exact: true })).toBeVisible()
    }
    await send('START_SUBAGENT')
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').first()).toContainText('Parent delegated')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    await openChild('Inspect project evidence')
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Child inspected the workspace evidence.')
    await normalTranscript(page)
    await expandTool(page.locator('[data-tool="read"]'))
    await expect(page.getByLabel('Task history')).toContainText('CHILD_DESKTOP_EVIDENCE')
    await send('FOLLOW_UP_MARKER')
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toContainText('received your follow-up')
    await send('WAIT_FOR_INTERRUPT')
    await expect.poll(() => Boolean(held)).toBe(true)
    expect((await page.evaluate(() => window.rove.state())).agentBusy).toBe(true)
    const blocked = await page.evaluate(() => window.rove.model.configure(null).then(() => '', error => String(error)))
    expect(blocked).toContain('running tasks')
    await expect(page.locator('.native-conversation-actions')).toHaveCount(0)
    await input().fill('Unsent child draft')
    await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(1)
    await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
    await expect(input()).toHaveText('Unsent child draft')
    await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(0)
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    await mkdir(test.info().outputPath(''), { recursive: true })
    await page.screenshot({ path: test.info().outputPath('rove-subagent-conversation.png') })
    await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
    await expect(page.locator('.subagent-pane')).toHaveCount(0)
    await expect(page.locator('.chat-pane .agent-heading h1')).toBeVisible()
    await send('CREATE_ONE_SHOT')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    await openChild('Review once only')
    await expect(page.getByText('One-shot subagent record', { exact: true })).toBeVisible()
    await expect(input()).toHaveCount(0)
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toContainText('One-shot inspection result.')
    await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
    await app!.close(); app = undefined
    page = await launch()
    await openChild('Inspect project evidence')
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText(['Child inspected the workspace evidence.', 'The child received your follow-up.'])
    await send('AFTER_RESTART')
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toContainText('Durable child continued after restart.')
  } catch (error) { console.error(diagnostics); throw error }
  finally {
    await app?.close(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})

test('child Client activation exposes the original subagent routing refusal without mounting a view', async () => {
  test.setTimeout(60000)
  const root = await mkdtemp(join(tmpdir(), 'rove-subagent-plugin-'))
  let delegated = false, stage = 0
  let childResponse: ServerResponse | undefined, finish = false
  let app: ElectronApplication | undefined
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as { messages: Array<{ role: string; content?: unknown }> }
    const users = body.messages.filter(row => row.role === 'user').map(row => JSON.stringify(row.content))
    if (users.some(text => text.includes('CHILD_PLUGIN_MARKER'))) {
      if (stage === 0) {
        stage++
        call(response, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'child' }, name: 'child-counter', purpose: 'A child-created workspace capability', code: {
          host: 'let value = 0; harness.handle("increment", () => ++value); return () => {}',
          client: `return { inject: ['slots'], apply(ctx) {
            ctx.slots.register({ name: 'rove.workspace', id: 'child-counter' }, function Counter() {
              const [value, setValue] = React.useState(0);
              return React.createElement('section', { 'aria-label': 'Child counter' },
                React.createElement('output', null, String(value)),
                React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment child counter'));
            });
          } }`,
        } })
      } else if (stage === 1) {
        const result = body.messages.findLast(row => row.role === 'tool')?.content
        const receipt = typeof result === 'string' && /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(result)
        if (!receipt) { reply(response, 'Missing plugin receipt'); return }
        stage++
        call(response, 'cordis_run', { pluginId: receipt[1], packageId: receipt[2], mode: 'run' })
      } else if (finish) reply(response, 'Child plugin work is complete.')
      else childResponse = response
    } else if (!delegated) {
      delegated = true
      call(response, 'subagent', { description: 'Build workspace counter', prompt: 'CHILD_PLUGIN_MARKER build an interactive counter' })
    } else reply(response, 'The child owns the plugin work.')
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
      await waitForNativeStartup(page, 60000)
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Delegate the counter')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect((await pluginRow(page, 'child-counter')).getByRole('button', { name: 'Allow this version only', exact: true })).toBeVisible()
    await pluginAction(page, 'child-counter', 'Allow this version only')
    const counter = page.getByRole('region', { name: 'Child counter', exact: true })
    const row = await pluginRow(page, 'child-counter')
    await expect(row).toContainText('owned by subagent routing')
    await expect(counter).toHaveCount(0)
    await expect.poll(() => Boolean(childResponse)).toBe(true)
    const state = await page.evaluate(() => window.rove.state())
    const plugin = state.plugins.find(row => row.name === 'child-counter')!
    expect(plugin.sessionId).not.toBe(state.sessionId)
    expect(plugin.currentPackageId).toBeUndefined()
    expect(plugin.latestRun?.status).toBe('failed')
    finish = true
    reply(childResponse!, 'Child plugin work is complete.')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
  } finally {
    await app?.close(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
