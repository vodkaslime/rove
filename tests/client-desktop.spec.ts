import { openModules } from './module-manager.js'
import { pluginAction, pluginRow } from './plugin-panel.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const host = `let value = 0; harness.handle('increment', () => ({ value: ++value })); return () => {}`
const client = (label: string, broken = false) => `styles.insert('.rove-counter { padding: 16px; border: 1px solid #456; border-radius: 8px; }');
return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'rove.workspace', id: 'counter' }, function Counter() {
    ${broken ? 'throw new Error("Counter render needs repair");' : ''}
    const [value, setValue] = React.useState(0);
    return React.createElement('section', { className: 'rove-counter', 'aria-label': 'Generated counter' },
      React.createElement('strong', null, ${JSON.stringify(label)}),
      React.createElement('output', null, String(value)),
      React.createElement('button', { onClick: async () => setValue((await host.call('increment')).value) }, 'Increment'));
  });
} }`

test('Client approval, Host calls, automatic version updates, render repair, decline and disposal use Harness', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-client-'))
  type Call = { name: string; arguments: Record<string, unknown> }
  let pluginId = '', latestReceipt = { pluginId: '', packageId: '' }
  let script: Array<() => Call> = []
  let repair = false, repaired = false
  let slotResult = '', renderFeedback = ''
  const define = (label: string, broken = false, fresh = false): Call => ({ name: 'cordis_define', arguments: {
    plugin: fresh || !pluginId ? { kind: 'new', idPrefix: 'view' } : { kind: 'existing', pluginId },
    name: fresh ? 'declined-counter' : 'interactive-counter', purpose: 'A generated interactive workspace capability', code: { host, client: client(label, broken) },
  } })
  const run = (mode: string): Call => ({ name: 'cordis_run', arguments: { ...latestReceipt, mode } })
  script = [
    () => ({ name: 'cordis_inspect_query', arguments: { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: 'rove.workspace' } } }),
    () => define('Counter one'), () => run('run'),
  ]
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    const last = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content
    if (typeof last === 'string' && last.includes('rove.workspace')) slotResult = last
    const receipt = typeof last === 'string' ? /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last) : null
    if (receipt) { latestReceipt = { pluginId: receipt[1]!, packageId: receipt[2]! }; if (!pluginId) pluginId = latestReceipt.pluginId }
    const feedback = payload.messages.find((message: { role: string; content: unknown }) => message.role === 'user'
      && JSON.stringify(message.content).includes('Cordis Client UI')
      && JSON.stringify(message.content).includes('failed while rendering')
      && JSON.stringify(message.content).includes('Counter render needs repair'))
    if (repair && !repaired && feedback) {
      renderFeedback = JSON.stringify(feedback.content)
      repaired = true
      script = [() => ({ name: 'cordis_inspect_self', arguments: { pluginId } }), () => define('Counter repaired'), () => run('update')]
    }
    const call = script.shift()?.()
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `call-${crypto.randomUUID()}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: 'The requested plugin action is recorded.' } }] })
  })
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
      ROVE_WORKSPACE: root, ROVE_MODEL: 'client-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    await openModules(page)
    const ask = async (text: string) => {
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
      await page.getByRole('button', { name: 'Run task' }).click()
    }
    // A departing page clears the original shared inspect manifest. The
    // remaining native Client must republish before the Agent discovers slots.
    const cleared = await page.evaluate(async () => {
      const rpcId = crypto.randomUUID()
      return window.rove.remote.request(rpcId, '/api/dynamicCordisRunner/syncInspectManifest', {
        type: 'client-request', rpcId, method: 'dynamicCordisRunner/syncInspectManifest', payload: { args: { providers: [] } },
      })
    })
    expect(cleared).toMatchObject({ result: { ok: true } })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send('rove:client:refresh-inspection'))
    await ask('Create an interactive counter')
    const card = page.getByRole('article', { name: 'Plugin interactive-counter' })
    await expect((await pluginRow(page, 'interactive-counter')).getByRole('button', { name: 'Allow future versions of this plugin', exact: true })).toBeVisible()
    expect(JSON.parse(slotResult)).toMatchObject({ platform: 'client', provider: 'Slots', method: 'listSubTree', data: {
      requestedRoot: { name: 'rove.workspace', available: true },
      selected: { name: 'rove.workspace', kind: 'list', scope: 'root' },
    } })
    await expect(page.getByRole('region', { name: 'Generated counter' })).toHaveCount(0)
    // Pending approvals survive page loss through the Host inventory.
    await page.reload()
    await openModules(page)
    await expect((await pluginRow(page, 'interactive-counter')).getByRole('button', { name: 'Allow future versions of this plugin', exact: true })).toBeVisible()
    await pluginAction(page, 'interactive-counter', 'Allow future versions of this plugin')
    const counter = page.getByRole('region', { name: 'Generated counter' })
    await expect(counter).toContainText('Counter one')
    await expect(page.locator('style[data-dyn]')).toHaveCount(1)
    await counter.getByRole('button', { name: 'Increment' }).click()
    await expect(counter.locator('output')).toHaveText('1')
    await counter.getByRole('button', { name: 'Increment' }).click()
    await expect(counter.locator('output')).toHaveText('2')
    const activeBeforeReload = (await page.evaluate(() => window.rove.state())).plugins[0]!.activeRun
    await page.reload()
    await openModules(page)
    await expect((await pluginRow(page, 'interactive-counter')).getByRole('button', { name: 'Run', exact: true })).toBeVisible()
    await expect(counter).toHaveCount(0)
    await pluginAction(page, 'interactive-counter', 'Run')
    await expect(counter).toContainText('Counter one')
    await counter.getByRole('button', { name: 'Increment' }).click()
    await expect(counter.locator('output')).toHaveText('3')
    expect((await page.evaluate(() => window.rove.state())).plugins[0]!.activeRun).toEqual(activeBeforeReload)
    script = [() => define('Counter two'), () => run('update')]
    await ask(`Update @${pluginId}`)
    await expect(counter).toContainText('Counter two')
    await expect((await pluginRow(page, 'interactive-counter')).getByRole('button', { name: 'Allow future versions of this plugin', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Cordis plugins', exact: true }).click()
    await expect(counter.locator('output')).toHaveText('0')
    script = [() => define('Broken counter', true), () => run('update')]
    repair = true
    await ask('Update the counter with a version needing repair')
    await expect(counter).toContainText('Counter repaired', { timeout: 15000 })
    expect(repaired).toBe(true)
    expect(renderFeedback).toContain(pluginId)
    expect(renderFeedback).toContain('rove.workspace')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).events.some(event =>
      event.type === 'agent/context' && String(event.data.text).includes('Cordis Client UI')
      && String(event.data.text).includes('Counter render needs repair'))).toBe(true)
    expect((await page.evaluate(() => window.rove.state())).plugins[0]!.packages).toHaveLength(4)
    await counter.getByRole('button', { name: 'Increment' }).click()
    await expect(counter.locator('output')).toHaveText('1')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-interactive-plugin.png' })
    await pluginAction(page, 'interactive-counter', 'Stop')
    await expect(counter).toHaveCount(0)
    await expect(page.locator('style[data-dyn]')).toHaveCount(0)
    await pluginAction(page, 'interactive-counter', 'Run')
    await expect(counter).toContainText('Counter repaired')
    script = [() => define('Declined', false, true), () => run('run')]
    await ask('Create another counter to decline')
    const declined = page.getByRole('article', { name: 'Plugin declined-counter' })
    await pluginAction(page, 'declined-counter', 'Decline')
    await expect(declined.locator('.module-status')).toHaveText('rejected')
    await expect(counter).toHaveCount(1)
    await page.getByRole('button', { name: 'Stop all modules' }).click()
    await expect(counter).toHaveCount(0)
    await pluginAction(page, 'interactive-counter', 'Remove')
    await expect(card).toHaveCount(0)
  } finally {
    try { await app?.close() } finally {
      server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
