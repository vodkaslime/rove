import { selectConversation } from './conversation.js'
import { openModules } from './module-manager.js'
import { pluginAction, pluginRow } from './plugin-panel.js'
import { normalTranscript, expandTool } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const hostSource = `let count = 0; harness.handle('increment', () => ++count);
return { inject: ['tools'], apply(ctx) {
  harness.registerTool(ctx, harness.defineTool({ name: 'card_value', description: 'Read a card value', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute() { return 'Original custom tool result'; }
  }));
} }`
const clientSource = (label: string, broken = false) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'tool.call.toolview', key: 'card_value' }, function Result(props) {
    const text = 'kind' in props.block ? props.block.content.map(item => item.text || '').join('') : 'Working';
    return React.createElement('section', { 'aria-label': 'Custom tool result' }, text,
      React.createElement('button', { onClick: () => props.openFile('card-file.txt') }, 'Open card file'));
  });
  ctx.slots.register({ name: 'tool.view.cordis', key: 'self' }, function View(props) {
    ${broken ? 'throw new Error("Business view needs repair");' : ''}
    const [value, setValue] = React.useState(0);
    return React.createElement('section', { 'aria-label': 'Plugin business view', 'data-session': props.sessionId, style: { padding: '12px' } },
      React.createElement('strong', null, ${JSON.stringify(label)}),
      React.createElement('output', { style: { marginLeft: '12px' } }, String(value)),
      React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment card'));
  });
} }`

test('Cordis cards replay canonical results and seat only the current business view across reruns, sessions and reloads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-plugin-cards-'))
  let app: ElectronApplication | undefined
  let pluginId = '', packageId = '', slotResult = ''
  let requests = 0
  let repair = false, repaired = false, renderFeedback = ''
  const errors: string[] = []
  type Call = { name: string; arguments: object }
  let script: Array<() => Call> = []
  const define = (label: string, broken = false): Call => ({ name: 'cordis_define', arguments: {
    plugin: pluginId ? { kind: 'existing', pluginId } : { kind: 'new', idPrefix: 'card' },
    name: 'card-counter', purpose: 'Interactive output in a tool result', code: { host: hostSource, client: clientSource(label, broken) },
  } })
  const run = (mode = 'run'): Call => ({ name: 'cordis_run', arguments: { pluginId, packageId, mode } })
  script = [() => ({ name: 'cordis_inspect_query', arguments: { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: 'tool.view.cordis' } } }), () => define('First card'), () => run()]
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body); requests++
    const result = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content ?? ''
    const receipt = typeof result === 'string' && /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(result)
    if (receipt) { pluginId = receipt[1]; packageId = receipt[2] }
    if (String(result).includes('requestedRoot')) slotResult = result
    if (repair && !repaired && JSON.stringify(payload.messages).includes('Business view needs repair')) {
      repaired = true; renderFeedback = JSON.stringify(payload.messages)
      script = [() => define('Repaired card'), () => run('update')]
    }
    const call = script.shift()?.()
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `card-call-${requests}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: 'Card operation complete.' } }] })
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'cards-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await openModules(page)
    await normalTranscript(page)
    page.on('pageerror', error => errors.push(error.message))
    const ask = async (message: string) => {
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agent.phase))).not.toBe('running')
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(message)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
    }
    await ask('Create a card counter')
    const controls = page.getByRole('article', { name: 'Plugin card-counter' })
    await expect((await pluginRow(page, 'card-counter')).getByRole('button', { name: 'Allow future versions of this plugin', exact: true })).toBeVisible()
    expect(JSON.parse(slotResult).data.selected).toMatchObject({ name: 'tool.view.cordis', kind: 'keyed', scope: 'session' })
    await expect(page.locator('[data-tool="cordis_define"][data-state="ok"]')).toContainText('card-counter')
    await pluginAction(page, 'card-counter', 'Allow future versions of this plugin')
    const business = page.getByRole('region', { name: 'Plugin business view' })
    await expect(business).toHaveCount(1)
    await expect(business).toContainText('First card')
    await business.getByRole('button').click()
    await expect(business.locator('output')).toHaveText('1')
    const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
    await expect(business).toHaveAttribute('data-session', sessionId)
    const originalRun = (await page.evaluate(() => window.rove.state())).plugins[0].activeRun
    script = [() => ({ name: 'card_value', arguments: {} })]
    await ask('Use the custom card tool')
    const custom = page.getByRole('region', { name: 'Custom tool result' })
    await expect(custom).toContainText('Original custom tool result')
    await writeFile(join(root, 'card-file.txt'), 'Card file navigation')
    await custom.getByRole('button', { name: 'Open card file' }).click()
    const preview = page.locator('[data-sidebar-right-open]')
    await expect(preview).toContainText('Card file navigation')
    await rm(join(root, 'card-file.txt'))
    await preview.getByRole('button', { name: 'Read the file again', exact: true }).click()
    await expect(preview).toContainText('File not found')
    await writeFile(join(root, 'card-file.txt'), 'Recovered card file navigation')
    await preview.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(preview).toContainText('Recovered card file navigation')

    script = [() => run()]
    await ask('Run the same package again')
    await expect(page.locator('[data-tool="cordis_run"][data-cordis-status="superseded"]')).toHaveCount(1)
    await expect(business).toHaveCount(1)
    await business.getByRole('button').click()
    await expect(business.locator('output')).toHaveText('1')
    const rerun = (await page.evaluate(() => window.rove.state())).plugins[0].activeRun
    expect(rerun!.pluginRunId).not.toBe(originalRun!.pluginRunId)

    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(business).toHaveCount(0)
    await selectConversation(page, sessionId)
    await expect(business).toHaveCount(1)
    await business.getByRole('button').click()
    await expect(business.locator('output')).toHaveText('2')
    await page.reload()
    await openModules(page)
    await expect(page.locator('[data-tool="cordis_define"][data-state="ok"]')).toHaveCount(1)
    await expect(business).toHaveCount(0)
    await pluginAction(page, 'card-counter', 'Run')
    await expect(business).toHaveCount(1)
    await business.getByRole('button').click()
    await expect(business.locator('output')).toHaveText('3')
    expect((await page.evaluate(() => window.rove.state())).plugins[0].activeRun).toEqual(rerun)

    script = [() => define('Updated card'), () => run('update')]
    await ask('Update the card')
    await expect(business).toHaveCount(1)
    await expect(business).toContainText('Updated card')
    await expect(page.locator('[data-cordis-business-view]')).toHaveCount(1)
    script = [() => define('Broken card', true), () => run('update')]
    repair = true
    await ask('Make a card revision that will need repair')
    await expect(business).toContainText('Repaired card', { timeout: 15000 })
    expect(repaired).toBe(true)
    expect(renderFeedback).toContain('tool.view.cordis')
    expect(renderFeedback).toContain(pluginId)
    await expect(page.locator('[data-cordis-business-view]')).toHaveCount(1)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-plugin-business-card.png' })
    script = [() => ({ name: 'cordis_stop', arguments: { pluginId } })]
    await ask('Stop the card')
    await expect(business).toHaveCount(0)
    await expect(custom).toHaveCount(0)
    const fallback = page.locator('[data-tool="card_value"]')
    await expandTool(fallback)
    await expect(fallback).toContainText('Original custom tool result')
    await expect(page.locator('[data-tool="cordis_stop"]')).toHaveCount(1)
    script = [() => ({ name: 'cordis_undefine', arguments: { pluginId } })]
    await ask('Remove the card')
    await expect(page.locator('[data-tool="cordis_undefine"]')).toHaveCount(1)
    await expect(page.locator('[data-tool="cordis_define"][data-cordis-status="removed"]')).toHaveCount(4)
    expect(errors).toEqual([])
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agent.phase))).not.toBe('running')
    const beforeRestart = requests
    await app.close(); app = undefined
    await rm(join(root, '.rove', 'sessions', `${sessionId}.jsonl`))
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env: { ...env, ROVE_SESSION_ID: sessionId } })
    const replay = await app.firstWindow()
    await openModules(replay)
    await replay.getByRole('button', { name: 'Load earlier', exact: true }).click()
    await expect(replay.locator('[data-tool="cordis_define"][data-state="ok"]')).toHaveCount(4)
    await expect(replay.locator('[data-tool="cordis_undefine"]')).toHaveCount(1)
    await expect(replay.getByRole('region', { name: 'Plugin business view' })).toHaveCount(0)
    await replay.getByText('Register Cordis Plugin', { exact: true }).first().click()
    await replay.getByRole('tab', { name: 'Host', exact: true }).click()
    await expect(replay.getByRole('tabpanel', { name: 'Host' })).toContainText('increment')
    expect(requests).toBe(beforeRestart)

    const failure = await replay.evaluate(() => window.rove.files.open('').then(() => '', error => String(error)))
    expect(failure).toContain('Invalid file path')
  } catch (error) { console.error(errors); throw error } finally {
    await app?.close()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
