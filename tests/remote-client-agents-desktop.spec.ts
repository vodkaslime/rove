import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { planningFixture, planningReply, planningTool, type PlanningRequest } from './planning-fixture.js'
import { pluginAction } from './plugin-panel.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
type Owner = 'first' | 'second'
type Decision = (body: PlanningRequest, response: ServerResponse) => void

test('independent remote Agents create Client plugins concurrently and the remaining desktop can inspect, update and dispose them after its peer quits', async () => {
  test.setTimeout(180000)
  let localRequests = 0
  const a = await attachmentFixture(false, (_, response) => { localRequests++; response.writeHead(500).end() })
  const b = await attachmentFixture(false, (_, response) => { localRequests++; response.writeHead(500).end() })
  const model = await planningFixture()
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-client-agents-'))
  const held = new Map<Owner, ServerResponse>()
  const receipts = new Map<Owner, { pluginId: string; packageId: string }>()
  const decisions = new Map<Owner, Decision[]>()
  const errors: string[] = []
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let initiating: Page | undefined
  let remaining: Page | undefined
  const title = (owner: Owner) => `${owner} generated counter`
  const name = (owner: Owner) => `${owner}-counter`
  const code = (owner: Owner, version: number) => ({
    host: `let count = 0; harness.handle('increment', () => ++count); return () => {}`,
    client: `styles.insert('.${owner}-generated { padding: 16px; }');
return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'rove.workspace', id: '${owner}-generated', label: '${title(owner)}' }, function Counter() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { className: '${owner}-generated', 'aria-label': '${title(owner)}' },
      React.createElement('strong', null, '${owner} version ${version}'),
      React.createElement('output', null, String(count)),
      React.createElement('button', { onClick: async () => setCount(await host.call('increment')) }, 'Increment'));
  });
} }`,
  })
  const define = (owner: Owner, version: number, response: ServerResponse) => planningTool(response, 'cordis_define', {
    plugin: version === 1 ? { kind: 'new', idPrefix: owner } : { kind: 'existing', pluginId: receipts.get(owner)!.pluginId },
    name: name(owner), purpose: `Interactive capability owned by the ${owner} Agent`, code: code(owner, version),
  })
  const run = (owner: Owner, mode: 'run' | 'update'): Decision => (body, response) => {
    const last = body.messages.findLast(message => message.role === 'tool')?.content
    const receipt = typeof last === 'string' ? /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last) : null
    if (!receipt) { errors.push(`Missing ${owner} definition receipt`); planningReply(response); return }
    receipts.set(owner, { pluginId: receipt[1]!, packageId: receipt[2]! })
    planningTool(response, 'cordis_run', { ...receipts.get(owner)!, mode })
  }
  for (const owner of ['first', 'second'] as const) decisions.set(owner, [(_body, response) => { held.set(owner, response) }, run(owner, 'run')])
  model.respond((body, response) => {
    const owner = (['first', 'second'] as const).find(owner => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes(`task-${owner}:`)))
    if (!owner) { errors.push('A model request lost its owning conversation'); planningReply(response); return }
    const decision = decisions.get(owner)?.shift()
    if (decision) decision(body, response)
    else planningReply(response, `${owner} Agent action complete.`)
  })
  const connect = async (fixture: typeof a) => {
    const local = await fixture.launch()
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Host sign-in URL').fill(host!.loginUrl)
    const opening = fixture.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const page = await opening
    page.on('pageerror', error => errors.push(error.message))
    await expect(ready(page)).toHaveCount(1, { timeout: 30000 })
    return page
  }
  const ask = async (page: Page, text: string) => {
    await input(page).fill(text)
    await expect(input(page)).toHaveText(text)
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
  }
  const newConversation = async (page: Page) => {
    const previous = (await page.evaluate(() => window.rove.state())).sessionId
    const create = page.getByRole('button', { name: 'New conversation', exact: true })
    await create.click()
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).not.toBe(previous)
    await expect(create).toBeEnabled()
    await expect(input(page)).toBeEditable()
    return (await page.evaluate(() => window.rove.state())).sessionId
  }
  const show = async (page: Page, owner: Owner) => {
    await page.getByRole('tab', { name: title(owner), exact: true }).click()
    const counter = page.getByRole('region', { name: title(owner), exact: true })
    await expect(counter).toBeVisible()
    return counter
  }
  try {
    host = await remoteWorkspaceHost(root)
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'remote-concurrent-agents', endpoint: model.endpoint })
    const first = initiating = await connect(a), second = remaining = await connect(b)
    expect(a.app.process().pid).not.toBe(b.app.process().pid)
    const firstSession = await newConversation(first)
    await ask(first, 'task-first: Create an interactive counter while the other desktop keeps working.')
    await expect.poll(() => held.has('first')).toBe(true)
    const secondSession = await newConversation(second)
    await ask(second, 'task-second: Create a separate interactive counter concurrently.')
    await expect.poll(() => held.size).toBe(2)
    expect(secondSession).not.toBe(firstSession)
    expect((await first.evaluate(() => window.rove.state())).sessionId).toBe(firstSession)
    for (const page of [first, second]) {
      const state = await page.evaluate(() => window.rove.state())
      expect(state.agentBusy).toBe(true)
      expect(state.agent.phase).toBe('running')
    }
    for (const owner of ['first', 'second'] as const) { define(owner, 1, held.get(owner)!); held.delete(owner) }
    for (const page of [first, second]) {
      const badge = page.getByRole('button', { name: 'Cordis plugins', exact: true })
      await expect(badge).toHaveAttribute('data-cordis-approval-badge', '2')
      await expect(badge).toHaveAttribute('aria-expanded', 'true')
      for (const owner of ['first', 'second'] as const) {
        const row = page.locator(`[data-cordis-row="${receipts.get(owner)!.pluginId}"]`)
        await expect(row.getByRole('button', { name: 'Allow future versions of this plugin', exact: true })).toBeVisible()
      }
    }
    await pluginAction(first, name('first'), 'Allow future versions of this plugin')
    await pluginAction(second, name('second'), 'Allow future versions of this plugin')
    for (const page of [first, second]) await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    await expect(await show(first, 'first')).toContainText('first version 1')
    await expect(await show(second, 'second')).toContainText('second version 1')
    const originalRun = (await first.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.name === name('first'))!.activeRun
    await (await show(first, 'first')).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect((await show(first, 'first')).locator('output')).toHaveText('1')
    await pluginAction(second, name('first'), 'Run')
    await (await show(second, 'first')).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect((await show(second, 'first')).locator('output')).toHaveText('2')
    expect((await second.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.name === name('first'))!.activeRun).toEqual(originalRun)
    await input(first).fill('First desktop independent unsent draft')
    await input(second).fill('Second desktop independent unsent draft')
    await a.stop()
    await expect(input(second)).toHaveText('Second desktop independent unsent draft')
    await (await show(second, 'first')).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect((await show(second, 'first')).locator('output')).toHaveText('3')
    let slots = ''
    decisions.set('second', [
      (_body, response) => planningTool(response, 'cordis_inspect_query', { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: 'rove.workspace' } }),
      (body, response) => { slots = String(body.messages.findLast(message => message.role === 'tool')?.content); define('second', 2, response) },
      run('second', 'update'),
    ])
    await ask(second, 'task-second: Inspect the available workspace slot and update my counter after the other desktop quits.')
    await expect(await show(second, 'second')).toContainText('second version 2', { timeout: 15000 })
    await expect.poll(async () => (await second.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    expect(JSON.parse(slots)).toMatchObject({ platform: 'client', provider: 'Slots', data: { requestedRoot: { name: 'rove.workspace', available: true } } })
    await (await show(second, 'second')).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect((await show(second, 'second')).locator('output')).toHaveText('1')
    await (await show(second, 'first')).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect((await show(second, 'first')).locator('output')).toHaveText('4')
    const screenshots = test.info().outputPath('reviewed'); await mkdir(screenshots, { recursive: true })
    await second.screenshot({ path: join(screenshots, 'remaining-client-plugins.png') })
    await pluginAction(second, name('first'), 'Stop')
    await expect(second.getByRole('region', { name: title('first'), exact: true })).toHaveCount(0)
    await (await show(second, 'second')).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect((await show(second, 'second')).locator('output')).toHaveText('2')
    await pluginAction(second, name('second'), 'Stop')
    await expect(second.locator('style[data-dyn]')).toHaveCount(0)
    for (const owner of ['first', 'second'] as const) await pluginAction(second, name(owner), 'Remove')
    expect((await second.evaluate(() => window.rove.state())).plugins).toHaveLength(0)
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(secondSession)
    expect(localRequests).toBe(0)
    expect(errors).toEqual([])
  } catch (error) {
    for (const [name, page] of [['initiating-client', initiating], ['remaining-client', remaining]] as const) {
      if (!page || page.isClosed()) continue
      await test.info().attach(name, { body: await page.locator('body').innerText(), contentType: 'text/plain' })
      await test.info().attach(`${name}-state`, { body: JSON.stringify(await page.evaluate(async () => {
        const { sessionId, agent, agentBusy, plugins } = await window.rove.state()
        return { sessionId, agent, agentBusy, plugins }
      }), null, 2), contentType: 'application/json' })
      await page.screenshot({ path: test.info().outputPath(`${name}-failure.png`) })
    }
    throw error
  } finally {
    for (const response of held.values()) response.destroy()
    try { await a.close(); await b.close() }
    finally { await host?.stop(); await model.close(); await rm(root, { recursive: true, force: true }) }
  }
})
