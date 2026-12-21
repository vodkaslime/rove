import { conversationAction } from './workbench-actions.js'
import { openModules } from './module-manager.js'
import { pluginAction, pluginRow } from './plugin-panel.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { respondCompletion } from './model-fixture.js'
import { normalTranscript, expandTool } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('desktop reopens a durable session with original tool cards and continues its model context', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-session-desktop-'))
  const requests: any[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    const message = requests.length === 1 ? { content: null, tool_calls: [
      { id: 'remember-read', type: 'function', function: { name: 'read', arguments: '{"file_path":"remember.txt"}' } },
    ] } : { content: requests.length === 2 ? 'The marker is saved in our conversation.' : 'The earlier tool result is still available.' }
    respondCompletion(response, { choices: [{ message }] })
  })
  let app: ElectronApplication | undefined
  let hostLog = ''
  try {
    await writeFile(join(root, 'remember.txt'), 'desktop-durable-marker\n')
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'session-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.FORCE_COLOR
    delete env.ROVE_SESSION_ID
    const launch = async (sessionId?: string) => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')],
        env: { ...env, ...(sessionId ? { ROVE_SESSION_ID: sessionId } : {}) }, timeout: 15000 })
      app.process().stderr?.on('data', chunk => { hostLog += chunk.toString() })
      const page = await app.firstWindow()
      await openModules(page)
      await expect(page.getByRole('heading', { name: /^(Agent|Workspace control)$/ })).toBeVisible()
      return page
    }
    let page = await launch()
    await normalTranscript(page)
    const input = () => page.getByRole('textbox', { name: 'Message to agent' })
    await input().fill('Read and remember the file for our next conversation turn.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('marker is saved')
    const id = await page.evaluate(async () => (await window.rove.state()).sessionId)
    await app!.close(); app = undefined
    await rm(join(root, 'remember.txt'))
    await rm(join(root, '.rove', 'sessions', `${id}.jsonl`))

    page = await launch(id)
    expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(id)
    await expect(page.locator('[data-chat-flow-kind="user"]')).toContainText('Read and remember')
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('marker is saved')
    const read = page.getByLabel('Task history').locator('[data-tool="read"]')
    await expect(read).toHaveAttribute('data-state', 'ok')
    await expandTool(read)
    await expect(read).toContainText('desktop-durable-marker')
    expect(requests).toHaveLength(2)
    await input().fill('Continue from the earlier tool result.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toContainText('still available')
    expect(JSON.stringify(requests[2].messages)).toContain('desktop-durable-marker')
    await expect(page.locator('[data-chat-flow-kind="user"]')).toHaveCount(2)
    await mkdir(test.info().outputPath(''), { recursive: true })
    await page.screenshot({ path: test.info().outputPath('rove-resumed-session.png') })
  } catch (error) { console.error(hostLog); throw error }
  finally {
    await app?.close()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})

test('conversation switching retains terminals, global plugin approvals, live views and background Agents', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-live-sessions-'))
  let app: ElectronApplication | undefined
  let hostLog = ''
  let held!: () => void, release!: () => void
  const waiting = new Promise<void>(resolve => { held = resolve })
  const gate = new Promise<void>(resolve => { release = resolve })
  const requests: any[] = []
  let stage = 0
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    requests.push(payload)
    const user = JSON.stringify(payload.messages.filter((message: { role: string }) => message.role === 'user'))
    let call: { name: string; arguments: unknown } | undefined
    let content = 'Plugin work recorded.'
    if (user.includes('Keep A request pending')) { held(); await gate; content = 'A response after switching.' }
    else if (user.includes('B conversation marker')) content = 'B response stays here.'
    else if (stage === 0 && user.includes('Build a retained counter')) {
      stage++
      call = { name: 'cordis_define', arguments: { plugin: { kind: 'new', idPrefix: 'view' }, name: 'session-counter', purpose: 'Keep this counter across conversation switches', code: {
        host: 'let value = 0; harness.handle("increment", () => ++value); return () => {}',
        client: `return { inject: ['slots'], apply(ctx) {
          ctx.slots.register({ name: 'rove.workspace', id: 'session-counter' }, function Counter() {
            const [value, setValue] = React.useState(0);
            return React.createElement('section', { 'aria-label': 'Retained counter' },
              React.createElement('output', null, String(value)),
              React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment retained counter'));
          });
        } }`,
      } } }
    } else if (stage === 1) {
      const result = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content
      const receipt = typeof result === 'string' && /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(result)
      if (receipt) { stage++; call = { name: 'cordis_run', arguments: { pluginId: receipt[1], packageId: receipt[2], mode: 'run' } } }
    }
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `call-${crypto.randomUUID()}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content } }] })
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'session-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.ROVE_SESSION_ID
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { hostLog += chunk.toString() })
      const page = await app.firstWindow()
      await openModules(page)
      await expect(page.getByRole('heading', { name: /^(Agent|Workspace control)$/ })).toBeVisible()
      return page
    }
    let page = await launch()
    const composer = () => page.getByRole('textbox', { name: 'Message to agent' })
    const choose = async (page: Page, id: string) => {
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      await page.locator(`[data-session-id="${id}"] .session-select`).click()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).toBe(id)
      await expect(page.getByRole('dialog', { name: 'Conversations' })).toHaveCount(0)
    }
    const renameCurrent = async (name: string) => {
      const id = (await page.evaluate(() => window.rove.state())).sessionId
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      const row = page.locator(`[data-session-id="${id}"]`)
      await conversationAction(page.getByRole('dialog', { name: 'Conversations', exact: true }), id, 'Rename')
      await row.getByRole('textbox', { name: 'Conversation title' }).fill(name)
      await row.getByRole('button', { name: 'Save title' }).click()
      await expect(row.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible()
      await page.getByRole('dialog', { name: 'Conversations' }).getByRole('button', { name: 'Close', exact: true }).click()
    }
    const firstId = (await page.evaluate(() => window.rove.state())).sessionId
    await renameCurrent('Alpha conversation')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminalId = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await page.evaluate(id => window.rove.terminal.write(id!, 'export ROVE_RETAINED_VALUE=kept; printf "%s" "$$" > before-pid\r'), terminalId)
    await expect.poll(() => readFile(join(root, 'before-pid'), 'utf8').catch(() => '')).toMatch(/^\d+$/)
    const pid = await readFile(join(root, 'before-pid'), 'utf8')
    await page.getByRole('button', { name: 'New module', exact: true }).click()
    await page.getByRole('textbox', { name: 'Module name', exact: true }).fill('retained-note')
    await page.getByRole('combobox', { name: 'Module template' }).selectOption('note')
    await page.getByRole('button', { name: 'Create module', exact: true }).click()
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module retained-note$/ })).toContainText('active')
    await composer().fill('Build a retained counter')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    const plugin = page.getByRole('article', { name: 'Plugin session-counter' })
    await expect((await pluginRow(page, 'session-counter')).getByRole('button', { name: 'Allow this version only', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(firstId)
    const secondId = (await page.evaluate(() => window.rove.state())).sessionId
    await renameCurrent('Beta conversation')
    await pluginAction(page, 'session-counter', 'Allow this version only')
    const counter = page.getByRole('region', { name: 'Retained counter' })
    await counter.getByRole('button').click()
    await expect(counter.locator('output')).toHaveText('1')
    const before = (await page.evaluate(() => window.rove.state())).plugins.find(item => item.name === 'session-counter')!
    expect(before.sessionId).toBe(firstId)
    await composer().fill('Unsent Beta draft')
    await choose(page, firstId)
    await expect(composer()).toHaveJSProperty('textContent', '')
    await composer().fill('Keep A request pending')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await waiting
    await choose(page, secondId)
    await expect(composer()).toHaveJSProperty('textContent', 'Unsent Beta draft')
    await expect(page.getByRole('button', { name: 'Running in Alpha conversation · Open' })).toBeVisible()
    await composer().fill('B conversation marker')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toHaveText(/B response stays here/)
    const refusal = await page.evaluate(() => window.rove.model.configure(null).then(() => '', error => String(error)))
    expect(refusal).toContain('Wait for all running tasks')
    const secondRequest = requests.find(request => JSON.stringify(request.messages).includes('B conversation marker'))
    expect(JSON.stringify(secondRequest.messages)).not.toContain('Keep A request pending')
    release()
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toHaveText(/B response stays here/)
    await choose(page, firstId)
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toHaveText(/A response after switching/)
    await counter.getByRole('button').click()
    await expect(counter.locator('output')).toHaveText('2')
    expect((await page.evaluate(() => window.rove.state())).plugins.find(item => item.name === 'session-counter')!.activeRun).toEqual(before.activeRun)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminalId!)
    await page.evaluate(id => window.rove.terminal.write(id!, 'printf "%s:%s" "$$" "$ROVE_RETAINED_VALUE" > after-pid\r'), terminalId)
    await expect.poll(() => readFile(join(root, 'after-pid'), 'utf8').catch(() => '')).toBe(`${pid}:kept`)
    await choose(page, secondId)
    await page.getByRole('button', { name: 'Module management', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Stop all modules', exact: true }).click()
    await expect(counter).toHaveCount(0)
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module retained-note$/ })).toContainText('disabled')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app!.close(); app = undefined

    page = await launch()
    await page.getByRole('button', { name: 'Conversations', exact: true }).click()
    const history = page.getByRole('dialog', { name: 'Conversations' })
    await history.getByRole('searchbox', { name: 'Search conversations' }).fill('Alpha')
    await expect(history.locator('.session-row')).toHaveCount(1)
    await expect(history).toContainText('Alpha conversation')
    await mkdir(test.info().outputPath(''), { recursive: true })
    await page.screenshot({ path: test.info().outputPath('rove-conversation-history.png') })
    await history.locator('.session-select').click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toHaveText(/A response after switching/)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(firstId)
  } catch (error) { console.error(hostLog); throw error }
  finally {
    release()
    await app?.close()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
