import { saveWorkspaceLayout, moduleAction } from './workbench-actions.js'
import { terminalLayoutScenarios } from './terminal-layout-scenarios.js'
import { openModules } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { remotePackageFixture } from './remote-package-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
async function counterStats(page: Page) {
  return page.evaluate(async () => {
    const rpcId = crypto.randomUUID()
    const response = await window.rove.remote.request(rpcId, '/api/remoteCounter/stats', {
      type: 'client-request', rpcId, method: 'remoteCounter/stats', payload: { args: {} },
    }) as { result: { ok: boolean; value: { watching: number; completed: number } } }
    if (!response.result.ok) throw new Error(JSON.stringify(response))
    return response.result.value
  })
}

terminalLayoutScenarios(false)

test('plugin views dock with retained terminals, close independently, save and recover when their provider returns', async () => {
  test.skip(process.platform === 'win32', 'The shell-state fixture uses POSIX shell syntax')
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-mixed-layout-'))
  let app: ElectronApplication | undefined
  try {
    const fixture = await remotePackageFixture(root)
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/sh', ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: fixture.config, ROVE_MODEL: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR
    const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    app = await launch()
    let page = await app.firstWindow(); await waitForNativeStartup(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const panel = page.getByRole('region', { name: 'Remote counter', exact: true })
    await expect(panel).toBeVisible()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('0')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminalId = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, "export ROVE_LAYOUT_PROOF=retained; printf 'layout-shell-%s\\n' \"$$\"\n"), terminalId)
    await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), terminalId)).text).toMatch(/layout-shell-\d+/)
    const pid = /layout-shell-(\d+)/.exec((await page.evaluate(id => window.rove.terminal.capture(id), terminalId)).text)![1]!
    await panel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await panel.getByRole('button', { name: 'Pause stream', exact: true }).click()
    await expect.poll(async () => (await counterStats(page)).watching).toBe(0)
    const beforeMove = await counterStats(page)
    const maximize = page.locator('.terminal-tabset').filter({ has: page.locator('.terminal-session') }).getByRole('button', { name: 'Maximize pane', exact: true })
    await maximize.click()
    expect(await panel.evaluate(element => Boolean(element.closest('[inert]')))).toBe(true)
    await page.locator('[data-workspace-maximized]').getByRole('button', { name: 'Maximize pane', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    expect(await counterStats(page)).toEqual(beforeMove)
    const source = page.getByRole('tab', { name: 'remote-counter', exact: true })
    const target = page.getByRole('tab', { name: 'Terminal 1', exact: true })
    const from = (await source.boundingBox())!, to = (await target.boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width - 8, to.y + to.height / 2, { steps: 15 })
    await page.mouse.up()
    await expect.poll(() => source.evaluate(tab => tab.closest('[data-tab-list]')?.contains(document.querySelector('[role="tab"][aria-label="Terminal 1"]')))).toBe(true)
    await expect(panel.getByRole('status', { name: 'Connection', exact: true })).toHaveText('Paused')
    await target.click()
    await expect(panel).not.toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminalId)
    await page.evaluate(id => window.rove.terminal.write(id, "printf 'preserved-%s-%s\\n' \"$ROVE_LAYOUT_PROOF\" \"$$\"\n"), terminalId)
    await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), terminalId)).text).toContain(`preserved-retained-${pid}`)
    await source.click()
    await expect(panel.getByRole('button', { name: 'Resume stream', exact: true })).toBeVisible()
    expect(await counterStats(page)).toEqual(beforeMove)
    await panel.getByRole('button', { name: 'Resume stream', exact: true }).click()
    await expect.poll(async () => (await counterStats(page)).watching).toBe(1)
    await source.focus(); await page.keyboard.press('F2')
    await page.getByLabel('View name', { exact: true }).fill('Build dashboard')
    await page.getByRole('button', { name: 'Save name', exact: true }).click()
    await page.getByRole('button', { name: 'Close Build dashboard', exact: true }).click()
    await expect(panel).toHaveCount(0)
    await expect.poll(async () => (await counterStats(page)).watching).toBe(0)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminalId)
    // The pane's + opens a tab in that pane. The library opens beside the shell.
    await openModules(page)
    await page.getByRole('button', { name: /^Available views/ }).click()
    await page.getByRole('button', { name: 'Open remote-counter view', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await expect.poll(async () => (await counterStats(page)).watching).toBe(1)
    // Reopened views dock beside the terminal; their Host state survives closing.
    await expect(page.locator('.terminal-session:visible')).toHaveCount(1)
    const reopened = page.getByRole('tab', { name: 'remote-counter', exact: true })
    await reopened.click()
    await reopened.press('F2')
    await page.getByLabel('View name', { exact: true }).fill('Build dashboard')
    await page.getByRole('button', { name: 'Save name', exact: true }).click()
    const divider = page.getByRole('separator', { name: 'Resize terminal split', exact: true })
    const beforeResize = (await page.locator('.terminal-session').boundingBox())!.width
    await divider.focus(); await divider.press('ArrowRight'); await divider.press('ArrowRight')
    await expect.poll(async () => (await page.locator('.terminal-session').boundingBox())!.width).not.toBe(beforeResize)
    const savedWidth = (await page.locator('.terminal-session').boundingBox())!.width
    await saveWorkspaceLayout(page)
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    const saved = await page.evaluate(() => window.rove.layout.read())
    expect(saved.layout).toContain('Build dashboard')
    expect(saved.layout).not.toContain(terminalId)
    expect(saved.layout).not.toContain('ROVE_LAYOUT_PROOF')
    await mkdir('.artifacts/ui-redesign', { recursive: true })
    await page.screenshot({ path: '.artifacts/ui-redesign/rove-mixed-workspace.png' })
    expect(errors).toEqual([])
    await app.close(); app = undefined
    // A missing installed view leaves its saved pane recoverable.
    await writeFile(fixture.config, '[]\n')
    app = await launch(); page = await app.firstWindow(); await waitForNativeStartup(page)
    await expect(page.getByRole('tab', { name: 'Build dashboard', exact: true })).toBeVisible()
    await expect(page.getByText('Build dashboard is not available', { exact: true })).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).not.toBe(terminalId)
    expect(Math.abs((await page.locator('.terminal-session').boundingBox())!.width - savedWidth)).toBeLessThan(3)
    expect((await page.evaluate(() => window.rove.layout.read())).layout).toBe(saved.layout)
    await app.close(); app = undefined
    await writeFile(fixture.config, '- id: counter\n  name: "@rove-fixture/remote-counter"\n')
    app = await launch(); page = await app.firstWindow(); await waitForNativeStartup(page)
    await expect(page.getByRole('tab', { name: 'Build dashboard', exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Remote counter', exact: true })).toBeVisible()
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    await page.getByRole('button', { name: 'Close Build dashboard', exact: true }).click()
    await saveWorkspaceLayout(page)
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    await app.close(); app = undefined
    app = await launch(); page = await app.firstWindow(); await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByRole('region', { name: 'Remote counter', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Add to workspace', exact: true }).first().click()
    await expect(page.getByRole('button', { name: 'Open remote-counter view', exact: true })).toBeVisible()
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})

test('malformed saved layouts remain recoverable and a save failure leaves the live workspace intact', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-layout-recovery-'))
  let app: ElectronApplication | undefined
  try {
    const settingsPath = join(root, 'data', 'settings.json')
    await mkdir(join(root, 'data'))
    await writeFile(settingsPath, JSON.stringify({ 'rove-layouts': { workspaces: { [root]: '{broken' } } }))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR; delete env.ROVE_PLUGIN_CONFIG
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow(); await waitForNativeStartup(page)
    await expect(page.getByRole('alert')).toContainText('Saved layout could not open')
    await expect(page.locator('.terminal-session')).toHaveCount(0)
    await page.getByRole('button', { name: 'Start with a new layout', exact: true }).click()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const id = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    expect(JSON.parse(await readFile(settingsPath, 'utf8'))['rove-layouts'].workspaces[root]).toBe('{broken')
    await app.evaluate(({ ipcMain }) => {
      const original = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get('rove:layout:save')!
      ipcMain.removeHandler('rove:layout:save')
      ipcMain.handle('rove:layout:save', (...args) => {
        ipcMain.removeHandler('rove:layout:save'); ipcMain.handle('rove:layout:save', original)
        throw new Error('Fixture layout write failed')
      })
    })
    await saveWorkspaceLayout(page)
    await expect(page.getByRole('alert')).toContainText('Fixture layout write failed')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id!)
    await saveWorkspaceLayout(page)
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    await expect(page.getByRole('alert')).toHaveCount(0)
    // Another writer changes the document after the UI's last read.
    await page.evaluate(async () => {
      const snapshot = await window.rove.layout.read()
      await window.rove.layout.save(snapshot.layout! + ' ', snapshot.revision)
    })
    await page.getByRole('button', { name: 'Add to workspace', exact: true }).first().click()
    await page.getByRole('button', { name: /^New terminal/ }).click()
    await saveWorkspaceLayout(page)
    await expect(page.getByRole('alert')).toContainText(/revision|conflict/i)
    await page.getByRole('button', { name: 'Replace saved layout', exact: true }).click()
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    await expect(page.locator('.terminal-session')).toHaveCount(2)
    await openModules(page)
    await page.getByRole('button', { name: 'New module', exact: true }).click()
    await page.getByText('Start from a template', { exact: true }).click()
    await page.getByLabel('Module name', { exact: true }).fill('layout-note')
    await page.getByLabel('Module template', { exact: true }).selectOption('note')
    await page.getByLabel('Module description', { exact: true }).fill('A dockable project note')
    await page.getByRole('button', { name: 'Create module', exact: true }).click()
    const module = page.getByRole('article', { name: /^(?:Saved|Project) module layout-note$/, exact: true })
    await expect(module.locator('.module-status').first()).toHaveText('Running')
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const view = page.getByRole('region', { name: 'layout-note view', exact: true })
    await expect(view).toContainText('A dockable project note')
    await openModules(page)
    await moduleAction(page, module, 'Disable')
    await page.getByRole('navigation', { name: 'Application' }).getByRole('button', { name: 'Workspace', exact: true }).click()
    await expect(view).toContainText('layout-note is not available')
    await openModules(page)
    await module.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('navigation', { name: 'Application' }).getByRole('button', { name: 'Workspace', exact: true }).click()
    await expect(view).toContainText('A dockable project note')
    await expect(view).not.toContainText('is not available')
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
