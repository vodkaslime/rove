import { openModules } from './module-manager.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pluginAction, pluginRow } from './plugin-panel.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original global panel groups conversations and preserves project enablement through stop, run, remove and restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-plugin-panel-'))
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID
  let app: ElectronApplication | undefined
  const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
  const disabled = async () => JSON.parse(await readFile(join(root, '.rove/module-state.json'), 'utf8')).disabled as string[]
  try {
    app = await launch()
    let page = await app.firstWindow()
    await openModules(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByRole('button', { name: 'Cordis plugins', exact: true })).toHaveCount(0)
    const createNote = async (name: string) => {
      await page.getByLabel('Module name', { exact: true }).fill(name)
      await page.getByLabel('Module template').selectOption('note')
      await page.getByRole('button', { name: 'Create module', exact: true }).click()
      await expect(page.getByRole('article', { name: new RegExp(`^(?:Saved|Project) module ${name}$`), exact: true }).locator('.module-status')).toHaveText('active')
    }
    await createNote('first-note')
    const firstOwner = (await page.evaluate(() => window.rove.state())).sessionId
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(firstOwner)
    await createNote('second-note')
    await pluginRow(page, 'first-note')
    const panel = page.getByRole('region', { name: 'Cordis plugins', exact: true })
    await expect(panel.locator('section').filter({ has: page.getByRole('heading', { name: 'This session', exact: true }) })).toContainText('second-note')
    await expect(panel.locator('section').filter({ has: page.getByRole('heading', { name: 'Other sessions', exact: true }) })).toContainText('first-note')
    await expect(page.getByRole('button', { name: 'Cordis plugins', exact: true })).toContainText('2 running')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1000, 680))
    await expect.poll(() => panel.evaluate(element => {
      const rect = element.getBoundingClientRect()
      return rect.left >= 0 && rect.top >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight
    })).toBe(true)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-global-plugin-panel.png' })
    await pluginAction(page, 'first-note', 'Stop')
    await expect.poll(disabled).toContain('first-note')
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module first-note$/, exact: true }).locator('.module-status')).toHaveText('disabled')
    await pluginAction(page, 'first-note', 'Run')
    await expect.poll(disabled).not.toContain('first-note')
    const running = (await page.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.name === 'first-note')!
    expect(running.sessionId).toBe(firstOwner)
    expect(running.activeRun).toBeDefined()
    expect(errors).toEqual([])

    await app.close(); app = await launch(); page = await app.firstWindow()

    await openModules(page)
    const first = () => page.getByRole('article', { name: /^(?:Saved|Project) module first-note$/, exact: true })
    await expect(first().locator('.module-status')).toHaveText('active')
    await pluginAction(page, 'first-note', 'Stop')
    await expect.poll(disabled).toContain('first-note')
    await app.close(); app = await launch(); page = await app.firstWindow()
    await openModules(page)
    await expect(first().locator('.module-status')).toHaveText('disabled')
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module second-note$/, exact: true }).locator('.module-status')).toHaveText('active')
    await first().getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(first().locator('.module-status')).toHaveText('active')
    await pluginAction(page, 'first-note', 'Remove')
    await expect.poll(disabled).toContain('first-note')
    await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.plugins.some(plugin => plugin.name === 'first-note')))).toBe(false)
    expect(await readFile(join(root, '.rove/modules/first-note/index.js'), 'utf8')).not.toBe('')
    await app.close(); app = await launch(); page = await app.firstWindow()
    await openModules(page)
    await expect(first().locator('.module-status')).toHaveText('disabled')
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module second-note$/, exact: true }).locator('.module-status')).toHaveText('active')
    await app.evaluate(({ ipcMain }) => {
      const bus = ipcMain as typeof ipcMain & { _invokeHandlers: Map<string, (...args: any[]) => any>; fixtureOriginal?: (...args: any[]) => any }
      bus.fixtureOriginal = bus._invokeHandlers.get('rove:remote:request')!
      ipcMain.removeHandler('rove:remote:request')
      ipcMain.handle('rove:remote:request', (event, id, path, message) => {
        if (message.method === 'session/list') throw new Error('Fixture history read failure')
        return bus.fixtureOriginal!(event, id, path, message)
      })
    })
    // Refresh an already open conversation through the actual Session Remote.
    // The previous fixture intercepted the retired synthetic summary adapter.
    await page.evaluate(async () => { const state = await window.rove.state(); await window.rove.sessions.rename(state.sessionId, 'Retained conversation') })
    await expect(page.getByRole('alert')).toContainText('Fixture history read failure')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(await pluginRow(page, 'second-note')).toHaveAttribute('data-cordis-status', 'running')
    await app.evaluate(({ ipcMain }) => {
      const bus = ipcMain as typeof ipcMain & { fixtureOriginal?: (...args: any[]) => any }
      ipcMain.removeHandler('rove:remote:request')
      ipcMain.handle('rove:remote:request', bus.fixtureOriginal!)
      delete bus.fixtureOriginal
    })
    await page.getByRole('button', { name: 'Retry conversation list', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
