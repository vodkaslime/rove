import { expect, type Page } from '@playwright/test'
import { planningTool, planningReply, planningCompaction, type planningFixture } from './planning-fixture.js'
import { pluginAction } from './plugin-panel.js'

/** Send actual Agent turns through the model transport and original inspection tools. */
export function clientInspector(page: Page, model: Awaited<ReturnType<typeof planningFixture>>) {
  const call = async (name: string, args: object) => {
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
    let requested: string | undefined
    let answer: string | undefined
    let failure: Error | undefined
    model.respond((body, response) => {
      if (planningCompaction(body, response)) return
      if (!requested) { requested = planningTool(response, name, args); return }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === requested)
      if (!result) failure = new Error(`No result for the requested ${name} call ${requested}; refusing an earlier tool result`)
      answer = String(result?.content ?? '')
      planningReply(response, 'The requested Client operation finished.')
    })
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await page.getByRole('textbox', { name: 'Message to agent' }).fill(`Use ${name} for this plugin check.`)
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    try { await expect.poll(() => answer, { timeout: 15000 }).not.toBeUndefined() }
    catch (error) {
      const state = await page.evaluate(() => window.rove.state())
      console.error({ name, args, requested, agent: state.agent, events: state.events.slice(-8), lastMessages: model.requests.at(-1)?.messages.slice(-3) })
      throw error
    }
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
    if (failure) throw failure
    return answer!
  }
  const query = (method: string, input: object = {}) => call('cordis_inspect_query', { platform: 'client', provider: 'RoveClient', method, input })
  return { call, query }
}

/** Compose a generated Client with a real installed package's published service and event. */
export async function verifyClientComposition(page: Page, model: Awaited<ReturnType<typeof planningFixture>>) {
  const { call, query } = clientInspector(page, model)
  expect(await call('cordis_inspect_list', {})).toContain('RoveClient')
  const directory = JSON.parse(await query('services')).data.services
  expect(directory.filter((row: { key: string }) => row.key === 'exampleCounterView')).toHaveLength(1)
  const service = JSON.parse(await query('services', { service: 'exampleCounterView' })).data
  expect(service.package).toBe('@rove-example/counter')
  expect(service.members.map((member: { signature: string }) => member.signature)).toContain('rename(label: string): CounterViewSnapshot')
  expect(JSON.stringify(service.types)).toContain('label: string')
  const event = JSON.parse(await query('events', { event: 'example/counter-view' })).data.events
  expect(event).toHaveLength(1)
  expect(event[0].signature).toContain('snapshot: CounterViewSnapshot')
  expect(JSON.stringify(event[0].types)).toContain('label: string')

  const client = `return { inject: ['exampleCounterView', 'slots'], apply(ctx) {
    function View() {
      const [snapshot, setSnapshot] = React.useState(() => ctx.exampleCounterView.read());
      React.useEffect(() => { const off = ctx.on('example/counter-view', setSnapshot); return () => { off(); }; }, []);
      return React.createElement('section', { 'aria-label': 'Generated Client observer' },
        React.createElement('output', null, snapshot.label),
        React.createElement('button', { onClick: () => ctx.exampleCounterView.rename('Agent named counter') }, 'Rename installed view'));
    }
    ctx.slots.register({ name: 'rove.workspace', id: 'client-observer', label: 'Client observer' }, View);
  } }`
  const defined = await call('cordis_define', { plugin: { kind: 'new', idPrefix: 'client' }, name: 'client-observer',
    purpose: 'Use the installed counter Client API', code: { client } })
  expect(defined).toMatch(/^Defined [a-z0-9-]+\/[a-z0-9-]+/)
  const [, pluginId, packageId] = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(defined)!
  // The original tool returns an awaiting-approval receipt. Finish submission
  // before opening the approval panel so two UI gestures cannot race.
  const running = await call('cordis_run', { pluginId, packageId, mode: 'run' })
  expect(running).toContain(`${pluginId}/${packageId}`)
  await pluginAction(page, 'client-observer', 'Allow future versions of this plugin')
  const observer = page.getByRole('region', { name: 'Generated Client observer', exact: true, includeHidden: true })
  await expect(observer.locator('output')).toHaveText('Example counter')
  await observer.getByRole('button', { name: 'Rename installed view', exact: true }).click()
  await expect(observer.locator('output')).toHaveText('Agent named counter')
  await page.getByRole('tab', { name: 'Counter', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Example counter', exact: true }).getByRole('heading')).toHaveText('Agent named counter')
  await pluginAction(page, 'client-observer', 'Stop')
  await expect(observer).toHaveCount(0)
  expect(await query('services', { service: 'exampleCounterView' })).toContain('CounterViewSnapshot')
}
