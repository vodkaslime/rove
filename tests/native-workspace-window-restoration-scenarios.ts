import { openWorkspacePicker, paneAction, saveWorkspaceLayout } from './workbench-actions.js'
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import { nativeWorkspaceLauncher } from './native-workspace-launcher.js'
import { planningFixture, planningReply } from './planning-fixture.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { dataInventory, legacyFamilies } from '../apps/desktop/electron/application-data-files.js'
import type { SavedWorkspaceWindow, WindowBounds } from '../apps/desktop/electron/window-state.js'

async function expectWorkspace(page: Page, path: string) {
  await expect.poll(() => page.evaluate(() => document.querySelector('.workspace-location')?.getAttribute('title')
    ?? document.querySelector('.workspace-chip')?.textContent).catch(error => {
      if (String(error).includes('Execution context was destroyed')) return null
      throw error
    }), { timeout: 15000 }).toBe(path)
}

async function openWindow(app: ElectronApplication, from: Page, workspace: string) {
  const created = app.waitForEvent('window')
  await from.evaluate(path => window.rove.workspaces.openWindow(path), workspace).catch(error => {
    if (!String(error).includes('Execution context was destroyed')) throw error
  })
  const page = await created
  await expectWorkspace(page, workspace)
  await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
  return page
}
async function projectPage(app: ElectronApplication, workspace: string) {
  for (const page of app.windows()) if ((await page.evaluate(() => window.rove.workspaces.list())).current === workspace) return page
  throw new Error(`No native window owns ${workspace}`)
}
async function windowSet(root: string) {
  return JSON.parse(await readFile(join(root, 'profile/settings.json'), 'utf8'))['rove-windows'].windows as SavedWorkspaceWindow[]
}

export function nativeWorkspaceWindowRestorationScenarios(managed: boolean, executable?: string) {
for (const display of ['x11', 'wayland'] as const) test(`application restart restores windows, retained projects, conversations, drafts and saved layouts (${display})`, async () => {
  test.skip(process.platform !== 'linux' || !(display === 'x11' ? process.env.DISPLAY : process.env.WAYLAND_DISPLAY), `Requires a native ${display} display`)
  test.setTimeout(managed ? 240000 : 150000)
  const root = await mkdtemp(join(tmpdir(), 'rove-window-restoration-'))
  const a = join(root, 'a'), b = join(root, 'b'), c = join(root, 'retained')
  await mkdir(a); await mkdir(b); await mkdir(c)
  const model = await planningFixture(), desktop = await nativeWorkspaceLauncher(root, managed, { linuxDisplay: display, executable })
  // Wayland does not expose or accept global coordinates; transient setBounds
  // values must not be mistaken for compositor-confirmed window placement.
  const geometry = ({ x, y, width, height }: WindowBounds) => display === 'x11' ? { x, y, width, height } : { width, height }
  const env = { ROVE_MODEL: 'restoration', ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a, env)
    let first = await app.firstWindow()
    await expectWorkspace(first, a)
    const aid = (await first.evaluate(() => window.rove.state())).sessionId
    await first.getByRole('textbox', { name: 'Message to agent' }).fill('A retained draft')
    await paneAction(first, 'Terminal 1', 'Split right')
    await saveWorkspaceLayout(first)
    await expect(first.locator('.layout-save-status')).toHaveText('Layout saved')
    let second = await openWindow(app, first, b)
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('B retained draft')
    await saveWorkspaceLayout(second)
    await expect(second.locator('.layout-save-status')).toHaveText('Layout saved')
    await writeFile((await app.evaluate(() => process.env.ROVE_TEST_PICKER_FILE))!, JSON.stringify(c))
    await openWorkspacePicker(first)
    await first.getByRole('button', { name: 'Open folder…', exact: true }).click()
    await expectWorkspace(first, c)
    const cid = (await first.evaluate(() => window.rove.state())).sessionId
    for (const [page, bounds] of [
      [first, { x: 80, y: 90, width: 1100, height: 720 }],
      [second, { x: 240, y: 120, width: 1150, height: 760 }],
    ] as const) {
      const native = await app.browserWindow(page)
      // Mutter can maximize large new windows. Wait for its normal resize
      // before setting the rectangle that this scenario must restore.
      await native.evaluate(window => window.unmaximize())
      await expect.poll(() => native.evaluate(window => window.isMaximized())).toBe(false)
      await expect.poll(() => native.evaluate(window => {
        const bounds = window.getBounds(), normal = window.getNormalBounds()
        return bounds.width === normal.width && bounds.height === normal.height
      })).toBe(true)
      await native.evaluate((window, bounds) => window.setBounds(bounds), bounds)
      await expect.poll(async () => geometry(await native.evaluate(window => window.getBounds()))).toEqual(geometry(bounds))
      await expect.poll(async () => geometry(await native.evaluate(window => window.getNormalBounds()))).toEqual(geometry(bounds))
    }
    await (await app.browserWindow(second)).evaluate(window => window.focus())
    const firstBounds = await (await app.browserWindow(first)).evaluate(window => window.getNormalBounds())
    const secondBounds = await (await app.browserWindow(second)).evaluate(window => window.getNormalBounds())
    await expect.poll(async () => (await windowSet(root))[0]?.workspace).toBe(b)
    await app.close(); app = undefined
    expect((await windowSet(root)).map(window => window.workspace)).toEqual([b, c])
    app = await desktop.launch(undefined, env)
    await expect.poll(() => app!.windows().length).toBe(2)
    first = await projectPage(app, c); second = await projectPage(app, b)
    await expectWorkspace(first, c)
    await expectWorkspace(second, b)
    expect((await first.evaluate(() => window.rove.state())).sessionId).toBe(cid)
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    expect(geometry(await (await app.browserWindow(first)).evaluate(window => window.getNormalBounds()))).toEqual(geometry(firstBounds))
    expect(geometry(await (await app.browserWindow(second)).evaluate(window => window.getNormalBounds()))).toEqual(geometry(secondBounds))
    await expect(second.getByRole('textbox', { name: 'Message to agent' })).toHaveText('B retained draft')
    await second.evaluate(path => window.rove.workspaces.openWindow(path), a)
    await expectWorkspace(first, a)
    expect(app.windows()).toHaveLength(2)
    expect((await first.evaluate(() => window.rove.state())).sessionId).toBe(aid)
    await expect(first.getByRole('textbox', { name: 'Message to agent' })).toHaveText('A retained draft')
    await expect(first.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
    await second.close()
    await expect.poll(async () => (await windowSet(root)).map(window => window.workspace)).toEqual([a])
    await (await app.browserWindow(first)).evaluate(window => window.maximize())
    await expect.poll(async () => (await windowSet(root))[0]?.maximized).toBe(true)
    await app.close(); app = undefined
    app = await desktop.launch(undefined, env)
    expect(app.windows()).toHaveLength(1)
    await expectWorkspace(await app.firstWindow(), a)
    const restored = await app.browserWindow(await app.firstWindow())
    await expect.poll(() => restored.evaluate(window => window.isMaximized())).toBe(true)
    await restored.evaluate(window => window.unmaximize())
    await expect.poll(async () => geometry(await restored.evaluate(window => window.getBounds()))).toEqual(geometry(firstBounds))
    await expect.poll(async () => geometry(await restored.evaluate(window => window.getNormalBounds()))).toEqual(geometry(firstBounds))
    await app.close(); app = undefined
    // An explicit launch is a deliberate single-project selection.
    app = await desktop.launch(b, env)
    expect(app.windows()).toHaveLength(1)
    await expectWorkspace(await app.firstWindow(), b)
  } finally { await app?.close(); await desktop.close(); await model.close(); console.log(`Window restoration evidence: ${root}`) }
})

test('unavailable restored projects and conversations keep other windows usable and retry without restarting their shells', async () => {
  test.setTimeout(managed ? 240000 : 150000)
  const root = await mkdtemp(join(tmpdir(), 'rove-window-recovery-'))
  const a = join(root, 'a'), b = join(root, 'b'), moved = join(root, 'b-moved')
  await mkdir(a); await mkdir(b)
  const desktop = await nativeWorkspaceLauncher(root, managed, { executable })
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a)
    const first = await app.firstWindow()
    const aid = (await first.evaluate(() => window.rove.state())).sessionId
    const second = await openWindow(app, first, b)
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    await app.close(); app = undefined
    await rename(b, moved)
    app = await desktop.launch()
    await expect.poll(() => app!.windows().length).toBe(2)
    const healthy = await projectPage(app, a), recovery = await projectPage(app, b)
    await expect(recovery.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await expect(healthy.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = (await healthy.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await healthy.evaluate(id => window.rove.terminal.write(id, 'export ROVE_RESTORED=retained\n'), terminal)
    await rename(moved, b)
    await recovery.getByRole('button', { name: 'Retry', exact: true }).click()
    await expectWorkspace(recovery, b)
    expect((await recovery.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    await expect(healthy.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal)
    await (await app.browserWindow(recovery)).evaluate(window => window.focus())
    await app.close(); app = undefined
    const path = join(root, 'profile/settings.json'), settings = JSON.parse(await readFile(path, 'utf8'))
    settings['rove-windows'].windows.find((window: SavedWorkspaceWindow) => window.workspace === b).sessionId = 'missing-window-conversation'
    await writeFile(path, JSON.stringify(settings))
    app = await desktop.launch()
    const active = await projectPage(app, a), broken = await projectPage(app, b)
    await expectWorkspace(active, a)
    await expect(broken.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    expect((await active.evaluate(() => window.rove.state())).sessionId).toBe(aid)
    const kept = (await active.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await broken.getByRole('button', { name: 'Retry with a new conversation', exact: true }).click()
    await expectWorkspace(broken, b)
    const next = (await broken.evaluate(() => window.rove.state())).sessionId
    expect(next).not.toBe(bid); expect(next).not.toBe('missing-window-conversation')
    expect((await broken.evaluate(() => window.rove.sessions.list())).some(session => session.id === bid)).toBe(true)
    await expect(active.locator('.terminal-session')).toHaveAttribute('data-terminal-id', kept)
    await expect.poll(async () => (await windowSet(root)).find(window => window.workspace === b)?.sessionId).toBe(next)
  } finally { await app?.close(); await desktop.close(); console.log(`Window recovery evidence: ${root}`) }
})

test('new-window legacy import reviews cancellation and busy state, retains existing windows and recovers a conflicting import', async () => {
  test.setTimeout(managed ? 240000 : 180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-new-window-import-'))
  const a = join(root, 'a'), b = join(root, 'b'), legacy = join(root, 'legacy'), conflict = join(root, 'conflict')
  for (const directory of [a, b, legacy, conflict]) await mkdir(directory)
  const old = await createDesktopRuntime({ rootDir: legacy, profile: null })
  const oldId = old.ctx.agent.native().id
  await old.ctx.agent.rename(oldId, 'Legacy window conversation'); await old.dispose()
  const original = await dataInventory(join(legacy, '.rove'), legacyFamilies)
  const model = await planningFixture(), desktop = await nativeWorkspaceLauncher(root, managed, { executable })
  let app: ElectronApplication | undefined, held: ServerResponse | undefined
  try {
    app = await desktop.launch(a, { ROVE_MODEL: 'import', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    const first = await app.firstWindow(), second = await openWindow(app, first, b)
    const aid = (await first.evaluate(() => window.rove.state())).sessionId
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    const terminal = (await first.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async (ownerOrOptions: unknown, options?: unknown) => {
        ;(globalThis as unknown as { importReview: unknown }).importReview = options ?? ownerOrOptions
        return { response: 1, checkboxChecked: false }
      }
    })
    expect(await first.evaluate(path => window.rove.workspaces.openWindow(path), legacy)).toEqual({ changed: false })
    expect(await app.evaluate(() => (globalThis as unknown as { importReview: unknown }).importReview)).toMatchObject({
      buttons: ['Import and open', 'Cancel'], defaultId: 1, detail: expect.stringContaining('all workspace windows'),
    })
    expect(app.windows()).toHaveLength(2)
    await expect(first.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal)
    model.respond((_body, response) => { held = response })
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('Hold work while import is refused')
    await second.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => Boolean(held)).toBe(true)
    expect(await first.evaluate(path => window.rove.workspaces.openWindow(path).catch(error => String(error)), legacy)).toContain('Finish or cancel all agent tasks')
    model.respond((_body, response) => planningReply(response)); planningReply(held!); held = undefined
    await expect(second.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    const imported = await openWindow(app, first, legacy)
    await expectWorkspace(first, a)
    await expectWorkspace(second, b)
    expect((await first.evaluate(() => window.rove.state())).sessionId).toBe(aid)
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    expect((await imported.evaluate(() => window.rove.sessions.list())).some(session => session.id === oldId)).toBe(true)
    expect(await dataInventory(join(legacy, '.rove'), legacyFamilies)).toEqual(original)
    const home = (await app.evaluate(() => process.env.ROVE_DATA_HOME))!
    await mkdir(join(conflict, '.rove/storage'), { recursive: true })
    await writeFile(join(conflict, '.rove/storage/window-conflict.json'), '{"source":true}')
    await writeFile(join(home, 'storage/window-conflict.json'), '{"existing":true}')
    await first.evaluate(path => window.rove.workspaces.openWindow(path).catch(error => String(error)), conflict).catch(error => {
      if (!String(error).includes('Execution context was destroyed')) throw error
    })
    await expectWorkspace(first, a)
    await expect(first.getByRole('alert').filter({ hasText: 'Could not open' })).toBeVisible()
    await expectWorkspace(second, b)
    await expectWorkspace(imported, legacy)
    expect(app.windows()).toHaveLength(3)
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    expect(await readFile(join(home, 'storage/window-conflict.json'), 'utf8')).toBe('{"existing":true}')
    expect(await readFile(join(conflict, '.rove/storage/window-conflict.json'), 'utf8')).toBe('{"source":true}')
  } finally {
    if (held) planningReply(held, 'Released during cleanup')
    await app?.close(); await desktop.close(); await model.close(); console.log(`New-window import evidence: ${root}`)
  }
})

test('updater relaunch restores the window set despite inherited native project and Session selection', async () => {
  test.skip(process.platform !== 'linux', 'Uses the original Linux AppImage restart marker')
  test.setTimeout(managed ? 240000 : 150000)
  const root = await mkdtemp(join(tmpdir(), 'rove-window-update-relaunch-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const model = await planningFixture(), desktop = await nativeWorkspaceLauncher(root, managed, { executable })
  const env = { ROVE_MODEL: 'update-restoration', ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a, env)
    const first = await app.firstWindow()
    const aid = (await first.evaluate(() => window.rove.state())).sessionId
    await first.getByRole('textbox', { name: 'Message to agent' }).fill('Retain A through updater relaunch')
    await saveWorkspaceLayout(first)
    await expect(first.locator('.layout-save-status')).toHaveText('Layout saved')
    const second = await openWindow(app, first, b)
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('Retain B through updater relaunch')
    await saveWorkspaceLayout(second)
    await expect(second.locator('.layout-save-status')).toHaveText('Layout saved')
    await (await app.browserWindow(second)).evaluate(window => window.focus())
    await expect.poll(() => app!.evaluate(() => process.env.ROVE_SESSION_ID)).toBe(bid)
    const inherited = await app.evaluate(() => ({ ROVE_WORKSPACE: process.env.ROVE_WORKSPACE!, ROVE_SESSION_ID: process.env.ROVE_SESSION_ID!, ROVE_SETTINGS_PATH: process.env.ROVE_SETTINGS_PATH! }))
    expect(inherited.ROVE_WORKSPACE).toBe(b)
    const requests = model.allRequests.length
    await app.close(); app = undefined
    expect((await windowSet(root)).map(window => window.workspace).sort()).toEqual([a, b])
    // Simulate only the original updater's inherited environment. Separate
    // AppImage release journeys exercise actual replacement and automatic spawn.
    app = await desktop.launch(undefined, { ...env, ...inherited, APPIMAGE_SILENT_INSTALL: 'true' })
    await expect.poll(() => app!.windows().length).toBe(2)
    for (const [workspace, session, draft] of [[a, aid, 'Retain A through updater relaunch'], [b, bid, 'Retain B through updater relaunch']]) {
      const page = await projectPage(app, workspace!)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText(draft!)
    }
    expect(await app.evaluate(() => process.env.APPIMAGE_SILENT_INSTALL)).toBeUndefined()
    expect(model.allRequests).toHaveLength(requests)
    await app.close(); app = undefined
    // A later explicit launch keeps its ordinary single-project meaning.
    app = await desktop.launch(a, env)
    expect(app.windows()).toHaveLength(1)
    const explicit = await app.firstWindow()
    await expectWorkspace(explicit, a)
    expect((await explicit.evaluate(() => window.rove.state())).sessionId).toBe(aid)
    expect(model.allRequests).toHaveLength(requests)
  } finally { await app?.close(); await desktop.close(); await model.close(); console.log(`Updater window restoration evidence: ${root}`) }
})
}
