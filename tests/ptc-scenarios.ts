import { test, expect, type Page } from '@playwright/test'
import type { ServerResponse } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { planningReply, planningTool, type PlanningRequest } from './planning-fixture.js'
import { normalTranscript, presetSurface } from './conversation.js'
import { pluginAction } from './plugin-panel.js'
import { waitForNativeStartup } from './native-startup.js'

const host = `let value = 0; harness.handle('increment', () => ++value); return () => {}`
const client = (label: string) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({name:'rove.workspace',id:'ptc-counter'}, function Counter() {
    const [value, setValue] = React.useState(0);
    return React.createElement('section', {'aria-label':'PTC counter'},
      React.createElement('strong', null, ${JSON.stringify(label)}),
      React.createElement('output', null, String(value)),
      React.createElement('button', {onClick:async () => setValue(await host.call('increment'))}, 'Increment PTC counter'));
  });
} }`

/** Qualify the original PTC transport and generated UI in each real desktop carrier. */
export function ptcScenarios(managed: boolean, executable?: string) {
  test('PTC creates an interactive plugin through original approval, revises and saves it, and cold-replays its conversation', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    const requests: PlanningRequest[] = []
    let respond = (_body: PlanningRequest, response: ServerResponse) => planningReply(response)
    const f = await attachmentFixture(managed, (body, response) => {
      const request = body as PlanningRequest
      if (request.tools?.length) { requests.push(request); respond(request, response) }
      else planningReply(response)
    }, executable)
    let step = 0
    const run = async (page: Page, code: string, pending?: () => Promise<void>) => {
      const label = `PTC workspace step ${++step} completed.`
      let called = false, result = ''
      respond = (body, response) => {
        if (!called) { called = true; planningTool(response, 'run_code', { code, description: 'Create and maintain the workspace counter' }); return }
        result = String(body.messages.findLast(row => row.role === 'tool')?.content)
        planningReply(response, label)
      }
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Complete the next workspace capability step.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await pending?.()
      await expect(page.getByText(label, { exact: true })).toBeVisible()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      return result
    }
    try {
      let page = await f.launch()
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await normalTranscript(page)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const visible = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      await presetSurface(page).getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^PTC mode/ }).click()
      await expect(presetSurface(page).getByRole('button', { name: 'PTC mode', exact: true })).toBeVisible()
      const conversation = (await page.evaluate(() => window.rove.state())).sessionId
      const definition = { plugin: { kind: 'new', idPrefix: 'ptc' }, name: 'PTC counter', purpose: 'An interactive capability created through PTC', code: { host, client: client('First PTC version') } }
      const first = JSON.parse(await run(page, `
        await tools.cordis_inspect_query({platform:'client',provider:'Slots',method:'listSubTree',input:{root:'rove.workspace'}});
        await tools.write({file_path:'ptc-proof.txt',content:'PTC workspace evidence'});
        const p = await tools.cordis_define(${JSON.stringify(definition)});
        await tools.cordis_run({...p,mode:'run'}); return p;
      `, () => pluginAction(page, 'PTC counter', 'Allow future versions of this plugin'))) as { pluginId: string; packageId: string }
      expect(requests.flatMap(request => request.tools!.map(tool => tool.function.name)).every(name => name === 'run_code')).toBe(true)
      expect(JSON.stringify(requests[0]!.messages)).toContain('continuable child conversations support images')
      expect(await readFile(join(f.root, 'ptc-proof.txt'), 'utf8')).toBe('PTC workspace evidence')
      const view = page.getByRole('region', { name: 'PTC counter', exact: true })
      await expect(view).toContainText('First PTC version')
      await view.getByRole('button', { name: 'Increment PTC counter' }).click()
      await expect(view.locator('output')).toHaveText('1')
      const update = { ...definition, plugin: { kind: 'existing', pluginId: first.pluginId }, code: { host, client: client('Revised PTC version') } }
      const second = JSON.parse(await run(page, `const p = await tools.cordis_define(${JSON.stringify(update)}); await tools.cordis_run({...p,mode:'update'}); return p;`)) as typeof first
      expect(second.pluginId).toBe(first.pluginId)
      expect(second.packageId).not.toBe(first.packageId)
      await expect(view).toContainText('Revised PTC version')
      await view.getByRole('button', { name: 'Increment PTC counter' }).click()
      await expect(view.locator('output')).toHaveText('1')
      await mkdir('.artifacts/ptc', { recursive: true })
      await page.screenshot({ path: `.artifacts/ptc/${executable ? 'packaged' : managed ? 'installed' : 'source'}-plugin.png` })
      const saved = JSON.parse(await run(page, `const draft = await tools.module_save_plugin(${JSON.stringify({ ...second, name: 'ptc-counter' })}); await tools.cordis_stop({pluginId:${JSON.stringify(first.pluginId)}}); return draft;`)) as { id: string }
      const savedPath = join(f.root, '.rove/module-drafts', `${saved.id}.json`)
      const draftSource = await readFile(savedPath, 'utf8')
      expect(JSON.parse(draftSource)).toMatchObject({ source: host, clientSource: client('Revised PTC version'), status: 'pending' })
      await expect(view).toHaveCount(0)
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(visible)
      const count = requests.length
      await page.reload()
      await waitForNativeStartup(page)
      await expect(presetSurface(page)).toContainText('PTC mode')
      expect(requests).toHaveLength(count)
      await f.stop()
      page = await f.launch()
      page.on('pageerror', error => errors.push(error.message))
      await expect(presetSurface(page)).toContainText('PTC mode')
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(conversation)
      expect((await page.evaluate(() => window.rove.state())).drafts).toContainEqual(expect.objectContaining({ id: saved.id, status: 'pending' }))
      expect(await readFile(savedPath, 'utf8')).toBe(draftSource)
      expect(requests).toHaveLength(count)
      expect(await run(page, 'return await tools.read({file_path:"ptc-proof.txt"});')).toContain('PTC workspace evidence')
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(presetSurface(page).getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      expect(errors).toEqual([])
    } finally { await f.close() }
  })
}
