import { openWorkspacePicker, saveWorkspaceLayout, paneAction } from './workbench-actions.js'
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nativeWorkspaceLauncher } from './native-workspace-launcher.js'
import { waitForNativeStartup } from './native-startup.js'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import type { ServerResponse } from 'node:http'
import { pluginAction } from './plugin-panel.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const read = (path: string) => readFile(path, 'utf8').catch(() => '')

async function expectWorkspace(page: Page, path: string) {
  await expect.poll(() => page.evaluate(() => document.querySelector('.workspace-location')?.getAttribute('title')
    ?? document.querySelector('.workspace-chip')?.textContent).catch(error => {
      if (String(error).includes('Execution context was destroyed')) return null
      throw error
    })).toBe(path)
}

async function openWindow(app: ElectronApplication, page: Page, path: string) {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, path)
  await openWorkspacePicker(page)
  const created = app.waitForEvent('window')
  await page.getByRole('button', { name: 'Open in new window…', exact: true }).click()
  const next = await created
  await waitForNativeStartup(next)
  try { await expectWorkspace(next, path) }
  catch (error) {
    for (const view of app.windows()) console.log('Window snapshot', await view.evaluate(async () => ({
      current: await window.rove.sessions.current(), state: await window.rove.state(), text: document.body.innerText,
    })).catch(error => String(error)))
    throw error
  }
  await expect(next.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  return next
}

export function nativeWorkspaceWindowScenarios(managed: boolean, executable?: string) {
const delivery = executable ? 'packaged' : managed ? 'managed' : 'source'
const artifacts = process.env.ROVE_TEST_WORKSPACE_WINDOWS_ARTIFACTS ?? '.artifacts/workspace-windows/restoration'
test('two native windows retain independent projects, drafts, modules and live shells through reload and closure', async () => {
  test.skip(process.platform !== 'linux', 'Uses native Linux shells and canonical directory aliases')
  test.setTimeout(managed ? 240000 : 150000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-windows-'))
  const a = join(root, 'a'), b = join(root, 'b'), c = join(root, 'c'), alias = join(root, 'b-alias')
  await mkdir(a); await mkdir(b); await mkdir(c); await symlink(b, alias)
  const model = await planningFixture()
  const desktop = await nativeWorkspaceLauncher(root, managed, { executable })
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a, { ROVE_MODEL: 'windows-fixture', ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    const first = await app.firstWindow()
    await expect(first.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const aid = (await first.evaluate(() => window.rove.state())).sessionId
    await first.getByRole('textbox', { name: 'Message to agent' }).fill('Draft owned by project A')
    const at = (await first.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await first.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: at, command: `export ROVE_WINDOW=A; printf '%s|%s' "$$" "$ROVE_WINDOW" > ${quote(join(root, 'a-before'))}\n` })
    await expect.poll(() => read(join(root, 'a-before'))).toContain('|A')
    const second = await openWindow(app, first, b)
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    expect(bid).not.toBe(aid)
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('Draft owned by project B')
    const bt = (await second.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await second.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: bt, command: `export ROVE_WINDOW=B; printf '%s|%s' "$$" "$ROVE_WINDOW" > ${quote(join(root, 'b-before'))}\n` })
    await expect.poll(() => read(join(root, 'b-before'))).toContain('|B')
    await first.evaluate(() => window.rove.modules.create({ name: 'same-name', description: 'Module from A', template: 'note' }))
    await second.evaluate(() => window.rove.modules.create({ name: 'same-name', description: 'Module from B', template: 'note' }))
    expect((await first.evaluate(() => window.rove.modules.inspect('same-name'))).manifest.description).toBe('Module from A')
    expect((await second.evaluate(() => window.rove.modules.inspect('same-name'))).manifest.description).toBe('Module from B')
    // Both pages opened the same Settings namespace before either saved.
    // Saving one project must not invalidate the other project's layout.
    for (const page of [first, second]) {
      await expect(page.getByRole('region', { name: 'same-name view', exact: true })).toBeVisible()
      await saveWorkspaceLayout(page)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    }
    const otherLayout = (await second.evaluate(() => window.rove.layout.read())).layout
    await first.evaluate(async () => {
      const saved = await window.rove.layout.read()
      const changed = JSON.parse(saved.layout!)
      changed.hiddenViews.push('module:external-editor')
      await window.rove.layout.save(JSON.stringify(changed), saved.revision)
    })
    await paneAction(first, 'Terminal 1', 'Rename')
    const rename = first.getByRole('dialog', { name: /^Rename (terminal|view)$/ })
    await rename.getByRole('textbox').fill('Project A pane')
    await rename.getByRole('button', { name: 'Save name', exact: true }).click()
    await saveWorkspaceLayout(first)
    await expect(first.getByRole('alert').filter({ hasText: 'Workspace layout conflict' })).toBeVisible()
    await first.getByRole('button', { name: 'Replace saved layout', exact: true }).click()
    await expect(first.getByRole('alert').filter({ hasText: 'Workspace layout conflict' })).toHaveCount(0)
    await expect(first.locator('.layout-save-status')).toHaveText('Layout saved')
    expect((await second.evaluate(() => window.rove.layout.read())).layout).toBe(otherLayout)
    const firstWindowId = await (await app.browserWindow(first)).evaluate(window => window.id)
    await app.evaluate(({ dialog }, id) => {
      dialog.showSaveDialog = async (owner: unknown) => {
        if ((owner as { id?: number }).id !== id) throw new Error('Export dialog has the wrong native owner')
        return { canceled: true, filePath: '' }
      }
    }, firstWindowId)
    const reviewed = await first.evaluate(() => window.rove.modules.inspect('same-name'))
    expect(await first.evaluate(digest => window.rove.modules.export('same-name', digest, { name: 'rove-window-export', version: '1.0.0' }), reviewed.digest)).toBeNull()
    await expectWorkspace(first, a)
    await expect(first.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Draft owned by project A')
    expect(await first.evaluate(id => window.rove.terminal.capture(id).then(() => 'accepted', error => String(error)), bt)).toContain('another window')
    await first.evaluate(path => window.rove.workspaces.openWindow(path), alias)
    expect(app.windows()).toHaveLength(2)
    await first.evaluate(id => window.rove.sessions.select(id), bid)
    expect((await first.evaluate(() => window.rove.state())).sessionId).toBe(aid)
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)

    // Retained projects belong to their existing window even when hidden.
    await writeFile((await app.evaluate(() => process.env.ROVE_TEST_PICKER_FILE))!, JSON.stringify(c))
    await openWorkspacePicker(first)
    await first.getByRole('button', { name: 'Open folder…', exact: true }).click()
    await expectWorkspace(first, c)
    await second.evaluate(path => window.rove.workspaces.openWindow(path), a)
    await expectWorkspace(first, a)
    expect(app.windows()).toHaveLength(2)
    await expect(first.locator('.terminal-session')).toHaveAttribute('data-terminal-id', at)
    await second.reload()
    await expect(second.locator('.terminal-session')).toHaveAttribute('data-terminal-id', bt)
    await expect(second.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Draft owned by project B')
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    await second.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: bt, command: `printf '%s|%s' "$$" "$ROVE_WINDOW" > ${quote(join(root, 'b-after'))}\n` })
    await expect.poll(() => read(join(root, 'b-after'))).toBe(await read(join(root, 'b-before')))
    const bpid = Number((await read(join(root, 'b-before'))).split('|')[0])
    const nextWindow = app.waitForEvent('window')
    await second.close()
    // Reopen immediately: the new window must wait for the old terminal owner.
    await first.evaluate(path => window.rove.workspaces.openWindow(path), b)
    const reopened = await nextWindow
    await expectWorkspace(reopened, b)
    await expect(reopened.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect.poll(() => { try { process.kill(bpid, 0); return false } catch { return true } }).toBe(true)
    await first.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: at, command: `printf '%s|%s' "$$" "$ROVE_WINDOW" > ${quote(join(root, 'a-after'))}\n` })
    await expect.poll(() => read(join(root, 'a-after'))).toBe(await read(join(root, 'a-before')))
    expect((await reopened.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    await expect(reopened.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Draft owned by project B')
    await mkdir(artifacts, { recursive: true })
    await first.screenshot({ path: join(artifacts, `${delivery}-a.png`) })
    await reopened.screenshot({ path: join(artifacts, `${delivery}-b.png`) })
  } finally { await app?.close(); await desktop.close(); await model.close(); console.log(`Native windows evidence: ${root}`) }
})

test('a shared conversation-deletion transaction drains and restores both native selections', async () => {
  test.setTimeout(managed ? 240000 : 120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-window-transaction-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const desktop = await nativeWorkspaceLauncher(root, managed, { executable })
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a)
    const first = await app.firstWindow()
    const aid = (await first.evaluate(() => window.rove.state())).sessionId
    const second = await openWindow(app, first, b)
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    // The original deletion deliberately restarts the shared Host.
    await first.evaluate(id => window.rove.sessions.delete(id), aid).catch(error => {
      if (!String(error).includes('Execution context was destroyed')) throw error
    })
    await expectWorkspace(first, a)
    await expectWorkspace(second, b)
    await expect(first.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(second.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect.poll(async () => (await first.evaluate(() => window.rove.state())).sessionId).not.toBe(aid)
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    expect(await first.evaluate(() => window.rove.sessions.deleted())).toContain(aid)
    await second.evaluate(() => window.rove.modules.create({ name: 'after-restart', description: 'Still in B', template: 'note' }))
    expect((await second.evaluate(() => window.rove.state())).workspace.rootDir).toBe(b)
    expect((await first.evaluate(() => window.rove.state())).modules.some(module => module.name === 'after-restart')).toBe(false)
  } finally { await app?.close(); await desktop.close(); console.log(`Window transaction evidence: ${root}`) }
})

test('concurrent Agents and original Client plugin approval survive another window renderer crash and closure', async () => {
  test.skip(process.platform !== 'linux', 'Uses native renderer process termination')
  test.setTimeout(managed ? 240000 : 150000)
  const root = await mkdtemp(join(tmpdir(), 'rove-window-clients-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const model = await planningFixture()
  let held: ServerResponse | undefined, step = 0, pluginId = '', inspection = ''
  model.respond((body, response) => {
    if (body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('Hold project A'))) { held = response; return }
    const last = body.messages.findLast(message => message.role === 'tool')?.content
    if (step === 0) {
      step++
      planningTool(response, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'window' }, name: 'window-counter', purpose: 'A generated window counter', code: {
        host: "let value = 0; harness.handle('increment', () => ({ value: ++value })); return () => {}",
        client: `return { inject: ['slots'], apply(ctx) {
          ctx.slots.register({ name: 'rove.workspace', id: 'window-counter' }, function Counter() {
            const [value, setValue] = React.useState(0);
            return React.createElement('section', { 'aria-label': 'Window counter' },
              React.createElement('output', null, String(value)),
              React.createElement('button', { onClick: async () => setValue((await host.call('increment')).value) }, 'Increment window counter'));
          });
        } }`,
      } })
    } else if (step === 1) {
      step++
      const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(String(last))!
      pluginId = receipt[1]!
      planningTool(response, 'cordis_run', { pluginId, packageId: receipt[2], mode: 'run' })
    } else if (step === 3) {
      step++
      planningTool(response, 'cordis_inspect_query', { platform: 'client', provider: 'Slots', method: 'listSubTree', input: { root: 'rove.workspace' } })
    } else {
      if (step === 4) inspection = String(last)
      step++
      planningReply(response, 'Project B is ready.')
    }
  })
  const desktop = await nativeWorkspaceLauncher(root, managed, { executable })
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a, { ROVE_MODEL: 'windows-fixture', ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    const first = await app.firstWindow()
    await expect(first.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const firstNativeId = await first.evaluate(() => window.rove.sessions.current())
    const second = await openWindow(app, first, b)
    const bid = (await second.evaluate(() => window.rove.state())).sessionId
    await first.getByRole('textbox', { name: 'Message to agent' }).fill('Hold project A')
    await first.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => Boolean(held)).toBe(true)
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('Build a counter in project B')
    await second.getByRole('button', { name: 'Run task', exact: true }).click()
    // Original approval delivery opens the panel; a concurrent manual toggle can close it.
    const approval = second.locator('[data-cordis-panel] [data-cordis-row]').filter({ hasText: 'window-counter' })
      .getByRole('button', { name: 'Allow future versions of this plugin', exact: true })
    await expect(approval).toBeVisible()
    await approval.click()
    const counter = second.getByRole('region', { name: 'Window counter', exact: true })
    await expect(counter).toBeVisible()
    await counter.getByRole('button').click()
    await expect(counter.locator('output')).toHaveText('1')
    const run = (await second.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.pluginId === pluginId)!.activeRun
    const contents = await app.evaluate(async ({ BrowserWindow }, sessionId) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (await window.webContents.executeJavaScript('window.rove.sessions.current()') !== sessionId) continue
        const page = window.webContents
        const id = page.id, pid = page.getOSProcessId()
        const reloaded = new Promise<void>(resolve => page.once('did-finish-load', () => resolve()))
        process.kill(pid, 'SIGKILL')
        await reloaded
        return { id, pid }
      }
      throw new Error('First native window not found')
    }, firstNativeId)
    await expect(counter).toBeVisible()
    await counter.getByRole('button').click()
    await expect(counter.locator('output')).toHaveText('2')
    expect((await second.evaluate(() => window.rove.state())).sessionId).toBe(bid)
    const restored = () => app!.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find(window => window.webContents.id === id)!.webContents.executeJavaScript('window.rove.state().then(state => ({ sessionId: state.sessionId, phase: state.agent.phase }))'), contents.id)
    await expect.poll(restored).toEqual({ sessionId: firstNativeId, phase: 'running' })
    planningReply(held!, 'Project A finished once.'); held = undefined
    await expect.poll(restored).toEqual({ sessionId: firstNativeId, phase: 'completed' })
    expect((await second.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.pluginId === pluginId)!.activeRun).toEqual(run)
    await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find(window => window.webContents.id === id)!.close(), contents.id)
    await expect.poll(() => app!.windows().length).toBe(1)
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('Inspect the remaining Client slots')
    await second.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => inspection).toContain('rove.workspace')
    expect(JSON.parse(inspection)).toMatchObject({ data: { requestedRoot: { name: 'rove.workspace', available: true } } })
    await counter.getByRole('button').click()
    await expect(counter.locator('output')).toHaveText('3')
    await pluginAction(second, 'window-counter', 'Stop')
    await expect(counter).toHaveCount(0)
    await mkdir(artifacts, { recursive: true })
    await second.screenshot({ path: join(artifacts, `${delivery}-client-survivor.png`) })
  } finally {
    if (held) planningReply(held, 'Released during cleanup')
    await app?.close(); await desktop.close(); await model.close(); console.log(`Native Client windows evidence: ${root}`)
  }
})
}
