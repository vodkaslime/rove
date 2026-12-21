import { openModules, selectModule } from './module-manager.js'
import { pluginAction } from './plugin-panel.js'
import { moduleAction } from './workbench-actions.js'
import { respondCompletion } from './model-fixture.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, rm, mkdir, readFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'

const require = createRequire(resolve('apps/desktop/package.json'))

test('temporary plugins update, switch versions, stop independently, and save exact source as a reusable module', async () => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-desktop-plugins-'))
  let pluginId = ''
  let requests = 0
  const source = (label: string) => `return { inject: ['moduleViews'], apply(ctx) {
    ctx.moduleViews.publish({ module: 'scratch-panel', title: 'Scratch panel', text: ${JSON.stringify(label)}, values: { Version: ${JSON.stringify(label)} } });
  } }`
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    requests++
    let call: { name: string; arguments: string } | undefined
    if (requests === 1) call = { name: 'cordis_inspect_query', arguments: JSON.stringify({ platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'moduleViews' } }) }
    if (requests === 2 || requests === 5) call = { name: 'cordis_define', arguments: JSON.stringify({
      plugin: requests === 2 ? { kind: 'new', idPrefix: 'desk' } : { kind: 'existing', pluginId },
      name: 'scratch-panel', purpose: 'A capability created while working', code: { host: source(requests === 2 ? 'First version' : 'Second version') },
    }) }
    if (requests === 3 || requests === 6) {
      const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(payload.messages.findLast((message: { role: string }) => message.role === 'tool').content)
      if (!receipt) throw new Error('Expected the Harness definition receipt')
      pluginId = receipt[1]!
      call = { name: 'cordis_run', arguments: JSON.stringify({ pluginId, packageId: receipt[2], mode: requests === 3 ? 'run' : 'update' }) }
    }
    respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `dynamic-${requests}`, type: 'function', function: call }] } : { content: 'The temporary panel is running.' } }] })
  })
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: root, ROVE_MODEL: 'plugin-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
    delete env.ELECTRON_RUN_AS_NODE
    const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'electron-profile')}`, resolve('apps/desktop')], env })
    app = await launch()
    let page = await app.firstWindow()
    await openModules(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const ask = async (text: string) => {
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
      await page.getByRole('button', { name: 'Run task' }).click()
      await expect(page.getByRole('button', { name: 'Run task' })).toBeVisible()
    }
    await ask('Create a temporary panel')
    await selectModule(page, 'scratch-panel')
    const card = page.getByRole('article', { name: 'Plugin scratch-panel', exact: true })
    await card.getByText('Versions and runtime', { exact: true }).click()
    await expect(card).toContainText('First version')
    await card.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Scratch panel view', exact: true })).toContainText('First version')
    await openModules(page)
    const first = (await page.evaluate(() => window.rove.state())).plugins[0]!.currentPackageId!
    await expect(access(join(root, '.rove/modules/scratch-panel'))).rejects.toThrow()
    await ask(`Update @${pluginId} to a second version`)
    await expect(card).toContainText('Second version')
    const second = (await page.evaluate(() => window.rove.state())).plugins[0]!.currentPackageId!
    expect(second).not.toBe(first)
    await card.getByRole('combobox').selectOption(first)
    await pluginAction(page, 'scratch-panel', 'Run', first)
    await expect(card).toContainText('First version')
    await card.getByRole('button', { name: 'Source and save' }).click()
    const dialog = page.getByRole('dialog', { name: 'Plugin source' })
    await expect(dialog.locator('pre')).toHaveText(source('First version'))
    await dialog.getByLabel('Module name').fill('saved-panel')
    await dialog.getByRole('button', { name: 'Save draft' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.draft-card')).toContainText('saved-panel')
    await expect(card).toContainText('First version')
    await page.getByRole('button', { name: 'New module', exact: true }).click()
    await page.getByText('Start from a template', { exact: true }).click()
    await page.getByLabel('Module name', { exact: true }).fill('project-note')
    await page.getByLabel('Module template').selectOption('note')
    await page.getByLabel('Module description').fill('Project card')
    await page.getByRole('button', { name: 'Create module' }).click()
    const note = page.getByRole('article', { name: 'Saved module project-note', exact: true })
    await moduleAction(page, note, 'Disable')
    expect((await page.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.pluginId === pluginId)!.activeRun).toBeTruthy()
    await selectModule(page, 'scratch-panel')
    await card.getByRole('button', { name: 'Disable', exact: true }).click()
    await expect(page.locator('.library-facts')).toContainText('stopped')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).views.length).toBe(0)
    await card.getByText('Versions and runtime', { exact: true }).click()
    await card.getByRole('combobox').selectOption(second)
    await pluginAction(page, 'scratch-panel', 'Run', second)
    await expect(card).toContainText('Second version')
    await mkdir(test.info().outputPath(''), { recursive: true })
    await card.getByText('Versions and runtime', { exact: true }).click()
    await page.screenshot({ path: test.info().outputPath('temporary-module.png') })
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]!
      window.setMinimumSize(320, 360); window.setContentSize(620, 760)
    })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(620)
    await expect(card.getByRole('button', { name: 'Source and save', exact: true })).toBeInViewport()
    await page.screenshot({ path: test.info().outputPath('temporary-module-narrow.png') })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1100, 760))
    await pluginAction(page, 'scratch-panel', 'Stop')
    await expect(page.locator('.library-facts')).toContainText('stopped')
    await page.getByRole('button', { name: 'Review draft' }).click()
    await page.getByRole('dialog', { name: 'Review draft' }).getByRole('button', { name: 'Install and run' }).click()
    await selectModule(page, 'saved-panel')
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Scratch panel view', exact: true })).toContainText('First version')
    await selectModule(page, 'saved-panel')
    // Installation promotes the existing definition into the project controls.
    await expect(page.getByRole('region', { name: 'Temporary plugins' }).getByRole('article', { name: 'Plugin scratch-panel' })).toHaveCount(0)
    expect((await page.evaluate(() => window.rove.state())).plugins.filter(plugin => plugin.projectName === 'saved-panel')).toHaveLength(1)
    expect(await readFile(join(root, '.rove/modules/saved-panel/index.js'), 'utf8')).toBe(source('First version'))
    expect(requests).toBe(7)
    await app.close(); app = undefined
    app = await launch(); page = await app.firstWindow()
    await openModules(page)
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('article', { name: 'Plugin scratch-panel' })).toHaveCount(0)
    await selectModule(page, 'saved-panel')
    const saved = page.getByRole('article', { name: 'Saved module saved-panel', exact: true })
    await expect(saved.locator('.module-status')).toHaveText('available')
    await saved.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Scratch panel view', exact: true })).toContainText('First version')
    expect(errors).toEqual([])
  } finally {
    try { await app?.close() } finally {
      server.closeAllConnections()
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
