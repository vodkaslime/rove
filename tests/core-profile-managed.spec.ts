import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(resolve('apps/desktop/package.json'))

test('core configuration retains drafts, refuses conflicts and busy work, rolls back failed checks, and repairs failed startup', async () => {
  test.setTimeout(300_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-core-profile-ui-'))
  const workspace = join(root, 'workspace'), userData = join(root, 'data')
  await mkdir(workspace)
  const patch = join(userData, 'profiles/desktop/cordis.patch.yml')
  const model = createServer(async request => { for await (const _chunk of request) { /* Keep the actual Agent busy until cancelled. */ } })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const address = model.address()
  if (!address || typeof address === 'string') throw new Error('Model fixture did not start')
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)),
    ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG']) delete env[key]
  let app: ElectronApplication | undefined
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, resolve('apps/desktop')], env, timeout: 60_000 })
    return app.firstWindow()
  }
  const openManager = async () => {
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
    return opened
  }
  try {
    let page = await launch()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    const session = await page.evaluate(async () => (await window.rove.state()).sessionId)
    const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    let manager = await openManager()
    const editor = () => manager.getByRole('textbox', { name: 'Core configuration YAML', exact: true })
    const apply = () => manager.getByRole('button', { name: 'Apply and restart', exact: true })
    const error = () => manager.locator('#profile-error')
    const complete = async () => {
      await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed', { timeout: 60_000 })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
      await expect(apply()).toBeDisabled()
    }
    const inventory = () => page.evaluate(async () => {
      const id = crypto.randomUUID(), method = 'pluginInventory/list'
      const response = await window.rove.remote.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args: {} } }) as { result: { ok: boolean; value: { entries: Array<{ entryId: string; enabled: boolean }> } } }
      if (!response.result.ok) throw new Error(JSON.stringify(response))
      return response.result.value.entries
    })
    await expect(editor()).toHaveValue('[]\n')
    await expect(apply()).toBeDisabled()
    await editor().fill('- id: [')
    await apply().click()
    await expect(error()).toContainText('failed to parse', { timeout: 60_000 })
    await expect(editor()).toHaveValue('- id: [')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
    await manager.close()
    manager = await openManager()
    await expect(editor()).toHaveValue('- id: [')
    await manager.reload()
    await expect(editor()).toHaveValue('- id: [')

    const source = '- id: system\n  disabled: true\n'
    const external = '# Saved in another editor\n[]\n'
    await writeFile(patch, external)
    await editor().fill(source)
    await apply().click()
    await expect(error()).toContainText('installed packages changed')
    expect(await readFile(patch, 'utf8')).toBe(external)
    await manager.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await manager.getByRole('button', { name: 'Keep editing', exact: true }).click()
    await expect(editor()).toHaveValue(source)
    await manager.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await manager.getByRole('button', { name: 'Discard edits and reload', exact: true }).click()
    await expect(editor()).toHaveValue(external)

    await page.evaluate(endpoint => window.rove.model.configure({ provider: 'openai', model: 'fixture-model', endpoint }), `http://127.0.0.1:${address.port}`)
    const running = page.evaluate(() => window.rove.agent.run('Wait until I cancel.')).catch(() => undefined)
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(true)
    await editor().fill(source)
    await apply().click()
    await expect(error()).toContainText('Finish or cancel all agent tasks')
    expect(await readFile(patch, 'utf8')).toBe(external)
    await page.evaluate(() => window.rove.agent.cancel())
    await running
    await apply().click()
    await complete()
    expect((await inventory()).find(entry => entry.entryId === 'include:system')?.enabled).toBe(false)
    expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    expect(await readFile(patch, 'utf8')).toBe(source)
    await expect(page.locator('.terminal-session')).not.toHaveAttribute('data-terminal-id', terminal!)

    const invalid = '- id: terminal\n  config:\n    maxOutputBytes: -1\n'
    await editor().fill(invalid)
    await apply().click()
    await expect(error()).toContainText('maxOutputBytes must be a positive integer', { timeout: 60_000 })
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect(await readFile(patch, 'utf8')).toBe(source)
    expect((await inventory()).find(entry => entry.entryId === 'include:system')?.enabled).toBe(false)
    await expect(editor()).toHaveValue(invalid)
    await mkdir('.artifacts', { recursive: true })
    await manager.screenshot({ path: '.artifacts/rove-core-profile-editor-failure.png', fullPage: true })
    await editor().fill('[]\n')
    await apply().click()
    await complete()
    expect((await inventory()).find(entry => entry.entryId === 'include:system')?.enabled).toBe(true)
    await manager.screenshot({ path: '.artifacts/rove-core-profile-editor.png', fullPage: true })

    await app!.close(); app = undefined
    await writeFile(patch, invalid)
    page = await launch()
    await expect(page.getByRole('heading', { name: 'Rove could not start', exact: true })).toBeVisible({ timeout: 60_000 })
    manager = await openManager()
    await expect(editor()).toHaveValue(invalid)
    await editor().fill('[]\n')
    await apply().click()
    await complete()
    await expect(page.getByRole('heading', { name: 'Rove could not start', exact: true })).not.toBeVisible()
    await app!.close(); app = undefined
    page = await launch()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    expect(await readFile(patch, 'utf8')).toBe('[]\n')
  } finally {
    await app?.close()
    model.closeAllConnections()
    await new Promise<void>(done => model.close(() => done()))
    await rm(root, { recursive: true, force: true })
  }
})
