import { openModules } from './module-manager.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const host = 'let count = 0; harness.handle("increment", () => ++count); return () => {}'
const client = (label: string) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'rove.workspace', id: 'delivered-counter', label: 'Delivered counter' }, function Counter() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { 'aria-label': 'Delivered counter', style: { display: 'grid', gap: '1rem', padding: '1.5rem', justifyItems: 'start' } },
      React.createElement('strong', null, ${JSON.stringify(label)}),
      React.createElement('output', null, String(count)),
      React.createElement('button', { onClick: async () => setCount(await host.call('increment')) }, 'Increment delivered counter'));
  });
} }`
const reply = (response: ServerResponse, content: string) => respondCompletion(response, { choices: [{ message: { content } }] })
const call = (response: ServerResponse, name: string, args: unknown) => respondCompletion(response, { choices: [{ message: {
  tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }],
} }] })

export function childModuleScenario(managed: boolean) {
  test('a child delivers exact module source, releases naturally, and revises a durable workspace module after restart', async () => {
    test.setTimeout(180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-child-module-'))
    const workspace = join(root, 'workspace')
    await mkdir(workspace)
    const registry = managed ? await registryFixture(root) : undefined
    let stage = 0, delegated = false, finish = false, revisionStage = 0
    let childResponse: ServerResponse | undefined, fixtureError: unknown
    const server = createServer(async (request, response) => {
      try {
        let text = ''; for await (const part of request) text += part
        const body = JSON.parse(text) as { messages: Array<{ role: string; content?: unknown }> }
        const users = body.messages.filter(row => row.role === 'user').map(row => JSON.stringify(row.content))
        const lastTool = body.messages.findLast(row => row.role === 'tool')?.content
        if (users.some(text => text.includes('REVISION_MARKER'))) {
          if (revisionStage === 0) { revisionStage++; call(response, 'module_inspect', { name: 'delivered-counter' }) }
          else if (revisionStage === 1) {
            const inspected = JSON.parse(String(lastTool)) as { digest: string }
            expect(inspected.digest).toMatch(/^[a-f0-9]{64}$/)
            revisionStage++
            call(response, 'module_propose', { name: 'delivered-counter', description: 'A reusable child-authored counter', summary: 'Update the workspace counter label.',
              source: host, clientSource: client('Revised by the child'), capabilities: [], baseDigest: inspected.digest })
          } else reply(response, 'Saved the revised module for review.')
        } else if (users.some(text => text.includes('CHILD_MODULE_MARKER'))) {
          if (stage === 0) {
            stage++
            call(response, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'child' }, name: 'child-counter', purpose: 'A reusable child-authored counter', code: { host, client: client('Created by the child') } })
          } else if (stage === 1) {
            const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(String(lastTool))
            expect(receipt, String(lastTool)).not.toBeNull()
            stage++
            call(response, 'module_save_plugin', { pluginId: receipt![1], packageId: receipt![2], name: 'delivered-counter' })
          } else if (finish) reply(response, 'Saved the interactive counter for workspace review.')
          else childResponse = response
        } else if (!delegated) {
          delegated = true
          call(response, 'subagent', { description: 'Build a reusable counter', prompt: 'CHILD_MODULE_MARKER build and save the counter' })
        } else reply(response, 'The child is preparing the workspace module.')
      } catch (error) { fixtureError = error; response.statusCode = 500; response.end('Fixture failed') }
    })
    let app: ElectronApplication | undefined
    try {
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
      const port = (server.address() as { port: number }).port
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'child-module-fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      const launch = async () => {
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
        const page = await app.firstWindow()
        await openModules(page)
        page.setDefaultTimeout(10000)
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        return page
      }
      let page = await launch()
      const parentId = (await page.evaluate(() => window.rove.state())).sessionId
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Delegate a reusable counter')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      const drafts = () => page.getByRole('region', { name: 'Module drafts', exact: true })
      await expect(drafts().getByText('Created by a subagent · saved for workspace review', { exact: true })).toBeVisible()
      await expect.poll(() => Boolean(childResponse)).toBe(true)
      expect(fixtureError).toBeUndefined()
      const initial = await page.evaluate(() => window.rove.state())
      const childId = initial.drafts[0]!.author!.sessionId
      const childPlugin = initial.plugins.find(row => row.sessionId === childId)!
      expect(childPlugin.parentSessionId).toBe(parentId)
      expect(initial.modules.some(row => row.name === 'delivered-counter')).toBe(false)
      await page.getByRole('article', { name: 'Plugin child-counter', exact: true }).getByRole('button', { name: 'Open owning conversation', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Back to parent', exact: true })).toBeVisible()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(parentId)
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await drafts().getByRole('button', { name: 'Review draft', exact: true }).click()
      const review = page.getByRole('dialog', { name: 'Review draft', exact: true })
      await expect(review).toContainText('Installing creates a workspace run with fresh state')
      await expect(review.getByLabel('Proposed source', { exact: true })).toHaveText(host)
      await expect(review.getByLabel('Proposed Client source', { exact: true })).toHaveText(client('Created by the child'))
      await review.getByRole('button', { name: 'Install and run', exact: true }).click()
      await expect(review).toHaveCount(0)
      const counter = () => page.getByRole('region', { name: 'Delivered counter', exact: true })
      const project = () => page.getByRole('article', { name: /^(?:Saved|Project) module delivered-counter$/, exact: true })
      await expect(counter()).toContainText('Created by the child')
      await counter().getByRole('button', { name: 'Increment delivered counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('1')
      const installed = (await page.evaluate(() => window.rove.state())).modules.find(row => row.name === 'delivered-counter')!
      expect(installed.sessionId).toBe(parentId)
      expect(installed.pluginId).not.toBe(childPlugin.pluginId)
      finish = true; reply(childResponse!, 'Saved the interactive counter for workspace review.')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).plugins.some(row => row.sessionId === childId)).toBe(false)
      await counter().getByRole('button', { name: 'Increment delivered counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('2')
      await app!.close(); app = undefined
      page = await launch()
      await expect(project().locator('.module-status')).toHaveText('available')
      await project().getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('0')
      await drafts().getByText('Draft history (1)', { exact: true }).click()
      await drafts().getByRole('button', { name: 'Open author conversation', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Back to parent', exact: true })).toBeVisible()
      await expect(page.getByText('Saved the interactive counter for workspace review.', { exact: true })).toBeVisible()
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('REVISION_MARKER update the counter label')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(drafts().getByRole('button', { name: 'Review draft', exact: true })).toBeVisible()
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      expect(fixtureError).toBeUndefined()
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await drafts().getByRole('button', { name: 'Review draft', exact: true }).click()
      await page.getByRole('dialog', { name: 'Review draft', exact: true }).getByRole('button', { name: 'Install and run', exact: true }).click()
      await expect(counter()).toContainText('Revised by the child')
      await counter().getByRole('button', { name: 'Increment delivered counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('1')
      expect(await readFile(join(workspace, '.rove/modules/delivered-counter/client.js'), 'utf8')).toBe(client('Revised by the child'))
      await mkdir('.artifacts', { recursive: true })
      const diagnostics = await page.evaluate(() => window.rove.diagnostics.read())
      await writeFile(`.artifacts/rove-child-module${managed ? '-managed' : ''}-diagnostics.json`, JSON.stringify(diagnostics, null, 2))
      expect(diagnostics.entries).toEqual([])
      await page.screenshot({ path: `.artifacts/rove-child-module${managed ? '-managed' : ''}.png` })
      await project().getByRole('button', { name: 'Disable', exact: true }).click()
      await expect(counter()).toHaveCount(0)
      await app!.close(); app = undefined
      page = await launch()
      await expect(project().locator('.module-status')).toHaveText('disabled')
      await expect(counter()).toHaveCount(0)
    } finally {
      await app?.close(); server.closeAllConnections()
      await new Promise<void>(resolve => server.close(() => resolve()))
      await registry?.close(); await rm(root, { recursive: true, force: true })
    }
  })
}
