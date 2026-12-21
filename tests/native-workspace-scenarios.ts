import { openWorkspacePicker } from './workbench-actions.js'
import { openModules } from './module-manager.js'
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type ServerResponse } from 'node:http'
import { respondCompletion } from './model-fixture.js'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { nativeWorkspaceLauncher } from './native-workspace-launcher.js'
import { pluginAction } from './plugin-panel.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { dataInventory, legacyFamilies } from '../apps/desktop/electron/application-data-files.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
async function dialogs(app: ElectronApplication, path: string | null, accept = true) {
  await writeFile((await app.evaluate(() => process.env.ROVE_TEST_PICKER_FILE))!, JSON.stringify(path))
  await app.evaluate(({ dialog }, { path, accept }) => {
    dialog.showOpenDialog = async () => ({ canceled: path === null, filePaths: path === null ? [] : [path] })
    dialog.showMessageBox = async () => ({ response: accept ? 0 : 1, checkboxChecked: false })
  }, { path, accept })
}
async function choose(app: ElectronApplication, page: Page, path: string) {
  let stderr = ''
  const capture = (chunk: Buffer) => { stderr += chunk.toString() }
  app.process().stderr?.on('data', capture)
  try {
    await dialogs(app, path)
    await openWorkspacePicker(page)
    await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
    // Healthy folder navigation keeps the original Host and Client alive.
    await expect(page.locator('.workspace-chip')).toHaveText(path, { timeout: 15000 })
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    expect(stderr).not.toMatch(/Saved session not found:|This session belongs to a different workspace/)
  } finally { app.process().stderr?.off('data', capture) }
}
async function recent(page: Page, path: string) {
  await openWorkspacePicker(page)
  await page.locator('.workspaces-dialog .session-row').filter({ has: page.locator('.workspace-path', { hasText: path }) }).getByRole('button').first().click()
  await expect(page.locator('.workspace-chip')).toHaveText(path)
  await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
}
async function alive(pid: number) {
  try {
    process.kill(pid, 0)
    if (process.platform === 'linux') return !/\) Z /.test(await readFile(`/proc/${pid}/stat`, 'utf8'))
    return true
  } catch (error) {
    if (['ESRCH', 'ENOENT'].includes((error as NodeJS.ErrnoException).code ?? '')) return false
    throw error
  }
}

export function nativeWorkspaceScenarios(managed: boolean) {
test.beforeEach(() => test.skip(process.platform !== 'linux', 'These scenarios exercise the original Linux picker command'))
test('native Workspace navigation retains independent modules, conversations, drafts, layouts and live PTY trees', async () => {
  test.skip(process.platform === 'win32', 'The descendant cleanup fixture uses POSIX shell traps')
  test.setTimeout(managed ? 240000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-workspace-switch-'))
  const a = join(root, 'project-a'), b = join(root, 'project-b')
  await mkdir(a); await mkdir(b)
  // Draft editing follows the original model-ready input gate. This scenario
  // tests draft persistence with a configured route, without submitting a turn.
  const model = await planningFixture()
  let app: ElectronApplication | undefined
  const desktop = await nativeWorkspaceLauncher(root, managed)
  const launch = (workspace?: string) => desktop.launch(workspace, { ROVE_MODEL: 'workspace-fixture', ROVE_PROVIDER: 'fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
  try {
    app = await launch(a)
    let page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const aSession = await page.evaluate(async () => (await window.rove.state()).sessionId)
    await page.evaluate(id => window.rove.sessions.rename(id, 'Conversation in A'), aSession)
    await page.evaluate(() => window.rove.modules.create({ name: 'only-a', description: 'A project module', template: 'note' }))
    await openModules(page)
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module only-a$/, exact: true })).toBeVisible()
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Unsent work in A')
    const oldId = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    const childFile = join(root, 'child.pid'), shellFile = join(root, 'shell.pid')
    const child = `process.on('SIGTERM', () => {}); require('fs').writeFileSync(${JSON.stringify(childFile)}, String(process.pid)); setInterval(() => {}, 1000)`
    await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: oldId,
      command: `trap '' HUP TERM; printf '%s' "$$" > ${quote(shellFile)}; ${quote(process.execPath)} -e ${quote(child)} &\n` })
    await expect.poll(async () => { try { return await readFile(childFile, 'utf8') } catch { return '' } }).not.toBe('')
    const pids = [Number(await readFile(childFile, 'utf8')), Number(await readFile(shellFile, 'utf8'))]
    await page.getByRole('button', { name: 'New terminal', exact: false }).click()
    await page.getByRole('button', { name: 'Save layout', exact: true }).click()
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    await page.getByRole('button', { name: 'New terminal', exact: false }).click()
    await expect(page.locator('.terminal-session')).toHaveCount(3)
    await dialogs(app, null)
    await openWorkspacePicker(page)
    await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Open folder…', exact: true })).toBeEnabled()
    await page.getByRole('dialog', { name: 'Workspaces', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
    expect((await page.evaluate(() => window.rove.state())).workspace.rootDir).toBe(a)
    expect(await alive(pids[0]!)).toBe(true)

    await choose(app, page, b)
    for (const pid of pids) expect(await alive(pid)).toBe(true)
    expect((await page.evaluate(() => window.rove.terminal.list())).some(row => row.id === oldId)).toBe(false)
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module only-a$/, exact: true })).toHaveCount(0)
    await expect(page.locator('.terminal-session')).toHaveCount(1)
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText('')
    const bSession = await page.evaluate(async () => (await window.rove.state()).sessionId)
    expect(bSession).not.toBe(aSession)
    await page.evaluate(() => window.rove.modules.create({ name: 'only-b', description: 'B project module', template: 'note' }))
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Unsent work in B')
    await recent(page, a)
    expect((await page.evaluate(() => window.rove.terminal.list())).some(row => row.id === oldId)).toBe(true)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(aSession)
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Unsent work in A')
    await expect(page.locator('.conversation-controls')).toContainText('Conversation in A')
    await openModules(page)
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module only-a$/, exact: true })).toBeVisible()
    await expect(page.getByRole('article', { name: /^(?:Saved|Project) module only-b$/, exact: true })).toHaveCount(0)
    await expect(page.locator('.terminal-session')).toHaveCount(3)
    await openWorkspacePicker(page)
    await expect(page.getByRole('dialog', { name: 'Workspaces', exact: true })).toContainText(b)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: `.artifacts/rove-workspaces-${managed ? 'installed' : 'source'}.png` })
    await app.close(); app = undefined
    for (const pid of pids) await expect.poll(() => alive(pid)).toBe(false)
    app = await launch(); page = await app.firstWindow()
    await expect(page.locator('.workspace-chip')).toHaveText(a)
    await expect(page.locator('.terminal-session')).toHaveCount(2)
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Unsent work in A')
    await choose(app, page, b)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(bSession)
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Unsent work in B')
  } finally { try { await app?.close() } finally { await model.close(); await desktop.close(); await rm(root, { recursive: true, force: true }) } }
})

test('native Workspace navigation keeps a background Agent running and shares the connected model', async () => {
  test.setTimeout(managed ? 180000 : 60000)
  const root = await mkdtemp(join(tmpdir(), 'rove-workspace-model-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const keys: string[] = []
  const server = createServer(async (request, response) => {
    for await (const _ of request) { /* Consume the model request body. */ }
    keys.push(request.headers.authorization ?? '')
    if (keys.length === 1) await gate
    respondCompletion(response, { choices: [{ message: { content: 'Workspace model retained.' } }] })
  })
  let app: ElectronApplication | undefined
  const desktop = await nativeWorkspaceLauncher(root, managed)
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    app = await desktop.launch(a)
    const page = await app.firstWindow()
    await expect(page.locator('.workspace-chip')).toHaveText(a)
    await page.evaluate(port => window.rove.model.configure({ provider: 'fixture', model: 'fixture', endpoint: `http://127.0.0.1:${port}`, apiKey: 'workspace-session-only-key' }), port)
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Hold this task')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => keys.length).toBe(1)
    await choose(app, page, b)
    await expect(page.getByRole('button', { name: /Running in/ })).toBeVisible()
    release()
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    expect((await page.evaluate(() => window.rove.model.profiles())).active.source).toBe('temporary')
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Use the same model')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Workspace model retained.')
    expect(keys).toEqual(['Bearer workspace-session-only-key', 'Bearer workspace-session-only-key'])
    expect(await readFile(join(root, 'profile', 'settings.json'), 'utf8')).not.toContain('workspace-session-only-key')
  } finally {
    release(); await app?.close(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await desktop.close(); await rm(root, { recursive: true, force: true })
  }
})

test('invalid native targets retain the live project and missing startup folders keep recovery navigation', async () => {
  test.setTimeout(managed ? 240000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-workspace-recovery-'))
  const a = join(root, 'a'), bad = join(root, 'bad'), missing = join(root, 'missing')
  await mkdir(a); await mkdir(bad); await writeFile(join(bad, '.rove'), 'Not a state directory')
  let app: ElectronApplication | undefined
  const desktop = await nativeWorkspaceLauncher(root, managed)
  const launch = (workspace: string) => desktop.launch(workspace)
  try {
    app = await launch(a)
    let page = await app.firstWindow()
    await expect(page.locator('.workspace-chip')).toHaveText(a)
    const id = (await page.evaluate(() => window.rove.state())).sessionId
    const absent = await page.evaluate(path => window.rove.workspaces.prepare(path).then(() => '', error => String(error)), missing)
    expect(absent).toContain('ENOENT')
    await dialogs(app, bad)
    await openWorkspacePicker(page)
    await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('not a directory')
    await expect(page.locator('.workspace-chip')).toHaveText(a)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(id)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app.close(); app = undefined
    app = await launch(missing); page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('ENOENT')
    await choose(app, page, a)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(id)
  } finally { try { await app?.close() } finally { await desktop.close(); await rm(root, { recursive: true, force: true }) } }
})

test('a missing remembered conversation fails visibly and a new conversation preserves the existing history', async () => {
  test.setTimeout(managed ? 180000 : 60000)
  const root = await mkdtemp(join(tmpdir(), 'rove-workspace-resume-'))
  const workspace = join(root, 'workspace'), data = join(root, 'profile')
  await mkdir(workspace)
  const alias = join(root, 'workspace link')
  await symlink(workspace, alias, 'dir')
  let app: ElectronApplication | undefined
  const desktop = await nativeWorkspaceLauncher(root, managed)
  const launch = () => desktop.launch(alias)
  try {
    app = await launch()
    let page = await app.firstWindow()
    await expect(page.locator('.workspace-chip')).toHaveText(workspace)
    const original = (await page.evaluate(() => window.rove.state())).sessionId
    await page.evaluate(id => window.rove.sessions.rename(id, 'Keep this conversation'), original)
    await app.close(); app = undefined
    const settingsPath = join(data, 'settings.json')
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    settings['rove-workspaces'].sessions[workspace] = 'missing-conversation'
    await writeFile(settingsPath, JSON.stringify(settings))
    app = await launch(); page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('Saved session not found: missing-conversation')
    const retryStarted = Date.now()
    await page.getByRole('button', { name: 'Retry with a new conversation', exact: true }).click()
    await expect(page.locator('.workspace-chip')).toHaveText(workspace, { timeout: 15000 })
    console.info(`Workspace recovery completed in ${Date.now() - retryStarted} ms`)
    const next = (await page.evaluate(() => window.rove.state())).sessionId
    expect(next).not.toBe(original); expect(next).not.toBe('missing-conversation')
    expect((await page.evaluate(() => window.rove.sessions.list())).find(row => row.id === original)?.title).toBe('Keep this conversation')
    expect(JSON.parse(await readFile(settingsPath, 'utf8'))['rove-workspaces'].sessions[workspace]).toBe(next)
  } finally { try { await app?.close() } finally { await desktop.close(); await rm(root, { recursive: true, force: true }) } }
})

test('native navigation retains temporary Host and Client runs, unsent captures and queued input with their conversation', async () => {
  test.setTimeout(managed ? 240000 : 120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-plugin-'))
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const model = await planningFixture(), desktop = await nativeWorkspaceLauncher(root, managed)
  let app: ElectronApplication | undefined, held: ServerResponse | undefined
  try {
    app = await desktop.launch(a, { ROVE_MODEL: 'navigation-plugin', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    const page = await app.firstWindow(), errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
    const send = async (text: string, busy = false) => {
      await input.fill(text)
      await page.getByRole('button', { name: busy ? 'Queue message' : 'Run task', exact: true }).click()
      await expect(input).toHaveText('')
    }
    let step = 0
    model.respond((body, response) => {
      if (step++ === 0) planningTool(response, 'cordis_define', {
        plugin: { kind: 'new', idPrefix: 'nav' }, name: 'navigation-counter', purpose: 'Keep the running plugin while navigating projects',
        code: {
          host: "let count = 0; harness.handle('increment', () => ({ value: ++count })); return () => {}",
          client: `let count = 0; return { inject: ['slots'], apply(ctx) {
            ctx.slots.register({ name: 'rove.workspace', id: 'navigation-counter' }, function Counter() {
              const [clientCount, setClientCount] = React.useState(count), [hostCount, setHostCount] = React.useState(0);
              return React.createElement('section', { 'aria-label': 'Retained navigation plugin' },
                React.createElement('output', { 'data-testid': 'client-count' }, String(clientCount)),
                React.createElement('output', { 'data-testid': 'host-count' }, String(hostCount)),
                React.createElement('button', { onClick: async () => { setClientCount(++count); setHostCount((await host.call('increment')).value); } }, 'Count navigation'));
            });
          } }`,
        },
      })
      else if (step === 2) {
        const last = body.messages.findLast(message => message.role === 'tool')?.content
        const receipt = typeof last === 'string' ? /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(last) : null
        if (!receipt) throw new Error('Missing original Cordis definition receipt')
        planningTool(response, 'cordis_run', { pluginId: receipt[1], packageId: receipt[2], mode: 'run' })
      } else planningReply(response)
    })
    await send('Create a temporary counter for my work.')
    await pluginAction(page, 'navigation-counter', 'Allow future versions of this plugin')
    const counter = page.getByRole('region', { name: 'Retained navigation plugin' })
    await counter.getByRole('button', { name: 'Count navigation' }).click()
    await expect(counter.getByTestId('host-count')).toHaveText('1')
    const before = await page.evaluate(() => window.rove.state())
    const plugin = before.plugins.find(row => row.name === 'navigation-counter')!
    expect(plugin.activeRun).toBeTruthy()
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, "printf '\\033[2J\\033[HNATIVE_CAPTURE_OWNER_A\\n'\n"), terminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('NATIVE_CAPTURE_OWNER_A')
    await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
    await input.fill('Unsent capture belongs to A')
    await choose(app, page, b)
    await expect(page.locator('.terminal-context-drafts')).toHaveCount(0)
    await expect(input).toHaveText('')
    model.respond((_body, response) => planningReply(response))
    await send('Independent task in B')
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    expect(JSON.stringify(model.requests.at(-1))).not.toContain('NATIVE_CAPTURE_OWNER_A')
    await recent(page, a)
    await expect(input).toHaveText('Unsent capture belongs to A')
    await expect(page.locator('.terminal-context-drafts')).toContainText('NATIVE_CAPTURE_OWNER_A')
    await expect(counter.getByTestId('client-count')).toHaveText('1')
    await counter.getByRole('button', { name: 'Count navigation' }).click()
    await expect(counter.getByTestId('client-count')).toHaveText('2')
    await expect(counter.getByTestId('host-count')).toHaveText('2')
    expect((await page.evaluate(() => window.rove.state())).plugins.find(row => row.pluginId === plugin.pluginId)?.activeRun).toEqual(plugin.activeRun)
    model.respond((_body, response) => { held = response })
    await send('Start A with its capture')
    await expect.poll(() => Boolean(held)).toBe(true)
    expect(JSON.stringify(model.requests.at(-1))).toContain('NATIVE_CAPTURE_OWNER_A')
    await send('QUEUED_NATIVE_OWNER_A', true)
    await expect(page.locator('[data-queue-dock]')).toContainText('QUEUED_NATIVE_OWNER_A')
    await recent(page, b)
    await expect(page.locator('[data-queue-dock]')).toHaveCount(0)
    await input.fill('B draft stays in B')
    await recent(page, a)
    await expect(input).toHaveText('')
    await expect(page.locator('[data-queue-dock]')).toContainText('QUEUED_NATIVE_OWNER_A')
    model.respond((_body, response) => planningReply(response))
    planningReply(held!); held = undefined
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await expect(page.locator('[data-queue-dock]')).toHaveCount(0)
    expect(JSON.stringify(model.requests.at(-1))).toContain('QUEUED_NATIVE_OWNER_A')
    expect(JSON.stringify(model.requests.at(-1))).not.toContain('Independent task in B')
    await recent(page, b)
    await expect(input).toHaveText('B draft stays in B')
    expect((await page.evaluate(id => window.rove.state(id), before.sessionId)).plugins.find(row => row.pluginId === plugin.pluginId)?.activeRun).toEqual(plugin.activeRun)
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
  } finally { try { await app?.close() } finally { await model.close(); await desktop.close(); await rm(root, { recursive: true, force: true }) } }
})

test('closing a pending native picker navigation prevents late success or failure from replacing a newer recent project', async () => {
  test.setTimeout(managed ? 240000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-supersession-'))
  const a = join(root, 'a'), b = join(root, 'b'), c = join(root, 'c')
  for (const path of [a, b, c]) await mkdir(path)
  const desktop = await nativeWorkspaceLauncher(root, managed)
  let app: ElectronApplication | undefined
  try {
    app = await desktop.launch(a)
    const page = await app.firstWindow(), errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const first = (await page.evaluate(() => window.rove.state())).sessionId
    await choose(app, page, b)
    const second = (await page.evaluate(() => window.rove.state())).sessionId
    for (const fail of [false, true]) {
      await recent(page, a)
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(first)
      await app.evaluate(({ ipcMain }, { path, fail }) => {
        const globals = globalThis as unknown as { releaseNavigation?: () => void; navigationFinished: boolean }
        globals.releaseNavigation = undefined; globals.navigationFinished = false
        const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> })._invokeHandlers
        const original = handlers.get('rove:workspaces:prepare')!
        handlers.set('rove:workspaces:prepare', async (...args) => {
          if (args[1] !== path) return original(...args)
          handlers.set('rove:workspaces:prepare', original)
          const result = await original(...args)
          await new Promise<void>(resolve => { globals.releaseNavigation = resolve })
          globals.navigationFinished = true
          if (fail) throw new Error('Superseded native preflight failure')
          return result
        })
      }, { path: c, fail })
      await dialogs(app, c)
      await openWorkspacePicker(page)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { releaseNavigation?: () => void }).releaseNavigation)).toBe('function')
      await page.getByRole('dialog', { name: 'Workspaces', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
      await recent(page, b)
      await app.evaluate(() => (globalThis as unknown as { releaseNavigation: () => void }).releaseNavigation())
      await expect.poll(() => app!.evaluate(() => (globalThis as unknown as { navigationFinished: boolean }).navigationFinished)).toBe(true)
      await expect(page.locator('.workspace-chip')).toHaveText(b)
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(second)
      // Open the next chooser after settlement; an abandoned request cannot close it or publish its error.
      await openWorkspacePicker(page)
      await expect(page.getByRole('dialog', { name: 'Workspaces', exact: true })).toBeVisible()
      await expect(page.locator('.workspaces-dialog [role="alert"]')).toHaveCount(0)
      await page.getByRole('dialog', { name: 'Workspaces', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
      expect((await page.evaluate(() => window.rove.workspaces.list())).current).toBe(b)
    }
    expect(errors).toEqual([])
  } finally { try { await app?.close() } finally { await desktop.close(); await rm(root, { recursive: true, force: true }) } }
})

test('first-visit legacy data requires explicit import, refuses busy restart and preserves both histories and original files', async () => {
  test.setTimeout(managed ? 240000 : 120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-import-'))
  const a = join(root, 'a'), b = join(root, 'legacy'), profile = join(root, 'profile')
  await mkdir(a); await mkdir(b)
  const legacy = await createDesktopRuntime({ rootDir: b, profile: null })
  let oldSession: string
  try {
    oldSession = legacy.ctx.agent.native().id
    await legacy.ctx.agent.rename(oldSession, 'Imported legacy conversation')
  } finally { await legacy.dispose() }
  const original = await dataInventory(join(b, '.rove'), legacyFamilies)
  const model = await planningFixture(), desktop = await nativeWorkspaceLauncher(root, managed)
  let app: ElectronApplication | undefined, held: ServerResponse | undefined
  try {
    app = await desktop.launch(a, { ROVE_MODEL: 'native-import', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const first = (await page.evaluate(() => window.rove.state())).sessionId
    const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await dialogs(app, b, false)
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async (...args) => {
        (globalThis as unknown as { importDialog: unknown }).importDialog = args.at(-1)
        return { response: 1, checkboxChecked: false }
      }
    })
    const open = async () => {
      await openWorkspacePicker(page)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
    }
    const close = () => page.getByRole('dialog', { name: 'Workspaces', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
    await open()
    await expect.poll(() => app!.evaluate(() => (globalThis as unknown as { importDialog: unknown }).importDialog)).toMatchObject({ title: 'Import project data', buttons: ['Import and reopen', 'Cancel'], defaultId: 1 })
    await expect(page.getByRole('button', { name: 'Open folder…', exact: true })).toBeEnabled()
    await close()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(first)
    expect((await page.evaluate(() => window.rove.sessions.list())).some(row => row.id === oldSession)).toBe(false)
    model.respond((_body, response) => { held = response })
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Keep the active task while import is refused')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => Boolean(held)).toBe(true)
    await dialogs(app, b)
    await open()
    await expect(page.locator('.workspaces-dialog [role="alert"]')).toContainText('Finish or cancel all agent tasks')
    await close()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal)
    model.respond((_body, response) => planningReply(response)); planningReply(held!); held = undefined
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await choose(app, page, b)
    await expect.poll(() => page.evaluate(() => window.rove.sessions.list())).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first }), expect.objectContaining({ id: oldSession, title: 'Imported legacy conversation' }),
    ]))
    expect(await dataInventory(join(b, '.rove'), legacyFamilies)).toEqual(original)
    const receiptPath = join(profile, 'application-data/rove-data-migration.json')
    const receipt = await readFile(receiptPath)
    expect(JSON.parse(receipt.toString()).sources.some((row: { workspace: string }) => row.workspace === b)).toBe(true)
    await recent(page, a)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(first)
    await writeFile(join(b, '.rove/storage/changed-after-import.json'), '{"oldApp":true}')
    await dialogs(app, b)
    await open()
    await expect(page.locator('.workspaces-dialog [role="alert"]')).toContainText('Legacy data changed after migration')
    await expect(page.locator('.workspace-chip')).toHaveText(a)
    expect(await readFile(receiptPath)).toEqual(receipt)
  } finally { try { await app?.close() } finally { await model.close(); await desktop.close(); await rm(root, { recursive: true, force: true }) } }
})

}
