import { openModules, selectModule, returnToWorkspace } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { pluginAction } from './plugin-panel.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const host = 'let value = 0; harness.handle("increment", () => ++value); return () => {}\n'
  + Array.from({ length: 60 }, (_, index) => `// Review line ${index + 1}: ${'retained source bytes '.repeat(9)}`).join('\n')
const client = (label: string) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'rove.workspace', id: 'persisted-counter' }, function Counter() {
    const [value, setValue] = React.useState(0);
    return React.createElement('section', { 'aria-label': 'Saved counter' },
      React.createElement('strong', null, ${JSON.stringify(label)}),
      React.createElement('output', null, String(value)),
      React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment saved counter'));
  });
} }`

test('interactive modules promote a live plugin, save runtime changes, and reopen both source halves after restart', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-persist-client-'))
  const artifacts = resolve('.artifacts/module-review'); await mkdir(artifacts, { recursive: true })
  type Call = { name: string; arguments: Record<string, unknown> }
  let receipt = { pluginId: '', packageId: '' }
  const define = (label: string): Call => ({ name: 'cordis_define', arguments: {
    plugin: receipt.pluginId ? { kind: 'existing', pluginId: receipt.pluginId } : { kind: 'new', idPrefix: 'keep' },
    name: 'live-counter', purpose: 'A counter to keep in the project', code: { host, client: client(label) },
  } })
  const activate = (mode: string): Call => ({ name: 'cordis_run', arguments: { ...receipt, mode } })
  let queue = [() => define('Original counter'), () => activate('run')]
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    const last = payload.messages.findLast((message: { role: string }) => message.role === 'tool')?.content
    const parsed = typeof last === 'string' ? /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last) : null
    if (parsed) receipt = { pluginId: parsed[1]!, packageId: parsed[2]! }
    const call = queue.shift()?.()
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] } : { content: 'The counter is ready.' } }] })
  })
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: root, ROVE_MODEL: 'saved-plugin-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
    delete env.ELECTRON_RUN_AS_NODE
    const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app = await launch()
    let page = await app.firstWindow()
    await openModules(page)
    const resize = async (width: number) => {
      await app!.evaluate(({ BrowserWindow }, width) => {
        const window = BrowserWindow.getAllWindows()[0]!
        window.setMinimumSize(320, 360); window.setContentSize(width, 720)
      }, width)
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
    }
    const ask = async (text: string) => {
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
      await page.getByRole('button', { name: 'Run task' }).click()
    }
    await ask('Create a counter that I can save')
    await selectModule(page, 'live-counter')
    const temporary = page.getByRole('region', { name: 'Temporary plugins' })
    const card = temporary.getByRole('article', { name: 'Plugin live-counter' })
    await pluginAction(page, 'live-counter', 'Allow future versions of this plugin')
    const counter = () => page.getByRole('region', { name: 'Saved counter', includeHidden: true })
    await expect(counter()).toContainText('Original counter')
    await returnToWorkspace(page)
    await counter().getByRole('button', { name: 'Increment saved counter' }).click()
    await expect(counter().locator('output')).toHaveText('1')
    const originalRun = (await page.evaluate(() => window.rove.state())).plugins[0]!.activeRun
    await openModules(page)
    await card.getByRole('button', { name: 'Source and save' }).click()
    const source = page.getByRole('dialog', { name: 'Plugin source' })
    await expect(source.getByLabel('Module name')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(source).toHaveCount(0)
    await expect(card.getByRole('button', { name: 'Source and save' })).toBeFocused()
    await card.getByRole('button', { name: 'Source and save' }).click()
    for (const width of [1100, 620]) {
      await resize(width)
      await expect(source.getByRole('button', { name: 'Save draft', exact: true })).toBeInViewport()
      await expect(source.getByLabel('Host source', { exact: true })).toHaveText(host)
      await source.locator('.source-review-body').evaluate(element => { element.scrollTop = element.scrollHeight })
      await expect(source.getByRole('heading', { name: 'live-counter', exact: true })).toBeInViewport()
      await expect(source.getByRole('button', { name: 'Close', exact: true })).toBeInViewport()
      await source.locator('.source-review-body').evaluate(element => { element.scrollTop = 0 })
      await page.screenshot({ path: join(artifacts, `save-${width}.png`) })
    }
    await resize(1100)
    await source.getByLabel('Module name').fill('saved-counter')
    await source.getByRole('button', { name: 'Save draft' }).click()
    await page.getByRole('button', { name: 'Review draft', exact: true }).click()
    const review = page.getByRole('dialog', { name: 'Review draft' })
    await expect(review.getByLabel('Proposed source', { exact: true })).toHaveText(host)
    await expect(review.getByLabel('Proposed Client source')).toHaveText(client('Original counter'))
    await review.getByText('module.json', { exact: true }).click()
    await expect(review.getByLabel('Proposed manifest', { exact: true })).toBeVisible()
    await expect(review.getByLabel('Proposed manifest', { exact: true })).toContainText('"name": "saved-counter"')
    await review.getByText('module.json', { exact: true }).click()
    await review.getByRole('button', { name: 'Install and run' }).click()
    await expect(review).toHaveCount(0)
    const project = () => page.getByRole('article', { name: /^(?:Saved|Project) module saved-counter$/, exact: true })
    await expect(project().locator('.module-status')).toHaveText('active')
    await expect(page.getByRole('navigation', { name: 'Choose a module' }).getByRole('button').filter({ has: page.getByText('saved-counter', { exact: true }) })).toHaveAttribute('aria-current', 'true')
    await expect(card).toHaveCount(0)
    expect((await page.evaluate(() => window.rove.state())).plugins).toMatchObject([{ pluginId: receipt.pluginId, projectName: 'saved-counter', activeRun: originalRun }])
    await returnToWorkspace(page)
    await counter().getByRole('button', { name: 'Increment saved counter' }).click()
    await expect(counter().locator('output')).toHaveText('2')
    await openModules(page)

    queue = [() => define('Updated counter'), () => activate('update')]
    await ask(`Update @${receipt.pluginId} with a new label`)
    await expect(counter()).toContainText('Updated counter')
    await expect(project()).toContainText('Running changes are not saved')
    await project().getByRole('button', { name: 'Source and save' }).click()
    await expect(source.getByLabel('Module name')).toHaveValue('saved-counter')
    await source.getByRole('button', { name: 'Save draft' }).click()
    await page.getByRole('button', { name: 'Review draft', exact: true }).click()
    await expect(review.getByLabel('Current Client source')).toHaveText(client('Original counter'))
    await expect(review.getByLabel('Proposed Client source')).toHaveText(client('Updated counter'))
    for (const width of [1100, 620]) {
      await resize(width)
      await expect(review.getByRole('button', { name: 'Save without running', exact: true })).toBeInViewport()
      await expect(review.getByRole('button', { name: 'Install and run', exact: true })).toBeInViewport()
      expect(await review.getByLabel('Proposed source', { exact: true }).evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true)
      await review.locator('.source-review-body').evaluate(element => { element.scrollTop = element.scrollHeight })
      await expect(review.getByRole('heading', { name: 'saved-counter', exact: true })).toBeInViewport()
      await expect(review.getByRole('button', { name: 'Install and run', exact: true })).toBeInViewport()
      await review.locator('.source-review-body').evaluate(element => { element.scrollTop = 0 })
      await page.screenshot({ path: join(artifacts, `update-${width}.png`) })
    }
    await resize(1100)
    await review.getByRole('button', { name: 'Install and run' }).click()
    await expect(review).toHaveCount(0)
    await expect(project()).not.toContainText('Running changes are not saved')
    expect((await page.evaluate(() => window.rove.state())).plugins[0]!.packages).toHaveLength(2)
    expect(await readFile(join(root, '.rove/modules/saved-counter/index.js'), 'utf8')).toBe(host)
    expect(await readFile(join(root, '.rove/modules/saved-counter/client.js'), 'utf8')).toBe(client('Updated counter'))
    await app.close(); app = undefined
    app = await launch(); page = await app.firstWindow()
    await selectModule(page, 'saved-counter')
    await expect(project().locator('.module-status')).toHaveText('available')
    await expect(counter()).toHaveCount(0)
    await project().getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(counter()).toContainText('Updated counter')
    await returnToWorkspace(page)
    await counter().getByRole('button', { name: 'Increment saved counter' }).click()
    await expect(counter().locator('output')).toHaveText('1')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-saved-client-module.png' })
    await openModules(page)
    await moduleAction(page, project(), 'Disable')
    await expect(counter()).toHaveCount(0)
    await expect(project().locator('.module-status')).toHaveText('disabled')
    await app.close(); app = undefined
    app = await launch(); page = await app.firstWindow()
    await selectModule(page, 'saved-counter')
    await expect(project().locator('.module-status')).toHaveText('disabled')
    await expect(counter()).toHaveCount(0)
    queue = [() => ({ name: 'module_propose', arguments: {
      name: 'saved-failure', description: 'Show a Client load failure', summary: 'Exercise recovery after saving Client-only files',
      clientSource: 'throw new Error("Saved Client failed to load")', capabilities: [], baseDigest: null,
    } })]
    await ask('Propose a Client-only module that fails during loading')
    await selectModule(page, 'saved-failure')
    await page.getByRole('button', { name: 'Review draft', exact: true }).click()
    const failedReview = page.getByRole('dialog', { name: 'Review draft' })
    await failedReview.getByRole('button', { name: 'Install and run' }).click()
    await expect(failedReview).toContainText('Saved Client failed to load')
    await expect(failedReview.locator('.module-status')).toHaveText('Saved · activation failed')
    await expect(failedReview.getByLabel('Saved Client source', { exact: true })).toHaveText('throw new Error("Saved Client failed to load")')
    await expect(failedReview.getByRole('button', { name: 'Install and run' })).toHaveCount(0)
    await expect(failedReview.getByRole('alert')).toBeInViewport()
    await expect(failedReview.getByRole('button', { name: 'Close', exact: true })).toBeInViewport()
    await page.screenshot({ path: join(artifacts, 'activation-failure.png') })
    await failedReview.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module saved-failure$/, exact: true }).locator('.module-status')).toHaveText('error')
    expect(await readFile(join(root, '.rove/modules/saved-failure/client.js'), 'utf8')).toBe('throw new Error("Saved Client failed to load")')
    const base = await page.evaluate(() => window.rove.modules.inspect('saved-failure'))
    queue = [() => ({ name: 'module_propose', arguments: {
      name: 'saved-failure', description: 'A Client-only workspace view', summary: 'Repair the saved Client source',
      clientSource: 'return { inject: ["slots"], apply(ctx) { ctx.slots.register({ name: "rove.workspace", id: "client-only" }, () => React.createElement("section", { "aria-label": "Client-only view" }, "Recovered saved interface")) } }',
      capabilities: [], baseDigest: base.digest,
    } })]
    await ask('Propose a fix for the saved interface')
    await selectModule(page, 'saved-failure')
    await page.getByRole('button', { name: 'Review draft', exact: true }).click()
    await page.getByRole('dialog', { name: 'Review draft' }).getByRole('button', { name: 'Install and run' }).click()
    await expect(page.getByRole('dialog', { name: 'Review draft' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Client-only view', exact: true, includeHidden: true })).toHaveText('Recovered saved interface')
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module saved-failure$/, exact: true }).locator('.module-status')).toHaveText('active')
    expect((await page.evaluate(() => window.rove.modules.inspect('saved-failure'))).source).toBeUndefined()
  } catch (error) {
    if (app) {
      const page = await app.firstWindow()
      console.error('Review focus:', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 1000)))
      await page.screenshot({ path: join(artifacts, 'client-failure.png') })
    }
    throw error
  } finally {
    try { await app?.close() } finally {
      server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
