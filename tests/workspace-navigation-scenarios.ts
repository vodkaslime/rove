import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const plugin = '@rove-example/workspace-navigation'

/** Ordinary plugin navigation uses the original Workspace and Session services. */
export function workspaceNavigationScenario(managed: boolean) {
  test('original Workspace navigation owns selection, cancellation, terminal evidence and restart', async () => {
    test.setTimeout(managed ? 300000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-workspace-navigation-'))
    const workspace = join(root, 'workspace'), otherWorkspace = join(root, 'other workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace); await mkdir(otherWorkspace)
    await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: plugin, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'navigation-example', name: plugin }] }]))
    await writeFile(join(source, 'client.js'), `window.__ModuleLoader__.load({ id: ${JSON.stringify(plugin)}, factory(require) {
      const React = require('react');
      return { inject: ['slots', 'sessions', 'workspaces', 'uiWorkspace', 'layout'], apply(ctx) {
        function Navigation({ useWorkspaces }) {
          const sessions = React.useSyncExternalStore(ctx.sessions.list.subscribe, ctx.sessions.list.getSnapshot);
          const workspaces = useWorkspaces(value => value);
          const [target, setTarget] = React.useState(''), [result, setResult] = React.useState(''), [path, setPath] = React.useState('');
          const workspace = workspaces.items.find(row => row.sessionIds.includes(sessions.current));
          const run = work => { setResult('Working'); Promise.resolve().then(work).then(() => setResult('Done'), error => setResult(error.message)); };
          return React.createElement('section', { 'aria-label': 'Original workspace navigation' },
            React.createElement('output', { 'data-testid': 'original-session' }, sessions.current || 'none'),
            React.createElement('output', { 'data-testid': 'workspace-session-count' }, workspace?.sessionIds.length || 0),
            React.createElement('select', { 'aria-label': 'Navigation conversation', value: target, onChange: event => setTarget(event.target.value) },
              React.createElement('option', { value: '' }, 'Choose conversation'),
              sessions.ids.map(id => React.createElement('option', { key: id, value: id }, id))),
            React.createElement('button', { disabled: !target, onClick: () => ctx.uiWorkspace.openSession(target) }, 'Open through Workspace'),
            React.createElement('input', { 'aria-label': 'Navigation directory', value: path, onChange: event => setPath(event.target.value) }),
            React.createElement('button', { disabled: !path, onClick: () => run(async () => {
              const created = await ctx.workspaces.create({ path });
              await ctx.uiWorkspace.openWorkspace(created.workspaceId);
            }) }, 'Create through Workspace'),
            React.createElement('button', { onClick: () => run(() => ctx.uiWorkspace.forkSession(sessions.current)) }, 'Fork through Workspace'),
            React.createElement('button', { disabled: !workspace, onClick: () => run(() => {
              const pending = ctx.uiWorkspace.openWorkspace(workspace.workspaceId);
              ctx.layout.selectPanel(null);
              return pending;
            }) }, 'Cancel Workspace navigation'),
            React.createElement('button', { disabled: !workspace, onClick: () => run(() => ctx.uiWorkspace.openWorkspace(workspace.workspaceId)) }, 'Open blank through Workspace'),
            React.createElement('button', { disabled: !sessions.current, onClick: () => run(() => ctx.uiWorkspace.archiveSession(sessions.current)) }, 'Archive through Workspace'),
            React.createElement('output', { 'data-testid': 'navigation-result' }, result));
        }
        ctx.slots.inject('rove.terminal.toolbar', () => ctx.slots.register({ name: 'rove.terminal.toolbar', id: 'original-navigation' }, Navigation));
      } };
    } });\n`)
    const patch = join(root, 'navigation.patch.yml')
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    } else await writeFile(patch, JSON.stringify([{ insert: [{ id: 'navigation-example', name: join(source, 'index.js') }] }]))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: 'workspace-navigation', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page!: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') stderr += '\n' + message.text() })
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    }
    const send = async (text: string) => {
      const before = model.requests.length
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBeGreaterThan(before)
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    }
    try {
      await launch()
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${plugin}@1.0.0`)
        await manager.getByRole('button', { name: 'Install', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 120000 })
        await manager.close()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      }
      const navigation = () => page.getByRole('region', { name: 'Original workspace navigation' })
      const open = async (session: string) => {
        await navigation().getByLabel('Navigation conversation').selectOption(session)
        await navigation().getByRole('button', { name: 'Open through Workspace' }).click()
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      }
      const graph = await page.evaluate(async () => (await window.rove.client.boot()).find(row => row.kind === 'global' && row.name === '__DSH_BOOT__'))
      if (graph?.kind !== 'global') throw new Error('Missing original Client graph')
      const names = (graph.value as { entries: Array<{ id: string }> }).entries.map(row => row.id)
      expect(names).toContain(plugin)
      expect(names).toContain('@deepseek-ai/dsh-client-ui-workspace')
      expect(names).toContain('@deepseek-ai/dsh-api-workspace-controller')
      await expect(navigation()).toBeVisible()
      const first = await navigation().getByTestId('original-session').textContent()
      expect(first).toMatch(/^session-/)
      await send('Remember navigation-first-marker for this conversation.')
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(navigation().getByTestId('original-session')).not.toHaveText(first!)
      const second = await navigation().getByTestId('original-session').textContent()
      await send('Remember navigation-second-marker for the other conversation.')
      await navigation().getByLabel('Navigation conversation').selectOption(first!)
      await navigation().getByRole('button', { name: 'Open through Workspace' }).click()
      await expect(navigation().getByTestId('original-session')).toHaveText(first!)
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(first)
      const terminal = page.locator('.terminal-session').first()
      const id = (await terminal.getAttribute('data-terminal-id'))!
      await page.evaluate(({ id }) => window.rove.terminal.write(id, "export ROVE_NAV_MARKER=terminal-owner; printf 'nav-%s\\n' \"$ROVE_NAV_MARKER\"\r"), { id })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('nav-terminal-owner')
      await terminal.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await send('Read this captured terminal in the first conversation.')
      const firstRequest = JSON.stringify(model.requests.at(-1)!.messages)
      expect(firstRequest).toContain('navigation-first-marker')
      expect(firstRequest).toContain('nav-terminal-owner')
      expect(firstRequest).not.toContain('navigation-second-marker')
      // Different directories share the original Host while each retains its own presentation and PTYs.
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(page.locator('.terminal-session')).toHaveCount(2)
      await expect(page.locator('.terminal-session').nth(1)).toHaveAttribute('data-phase', 'ready')
      const projectATerminals = await page.locator('.terminal-session').evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')))
      await page.evaluate(() => window.rove.modules.create({ name: 'shared-view', description: 'Project A module' }))
      await expect(page.locator('.workspace-module-view')).toContainText('Project A module')
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Unsent project A draft')
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'project-a-draft.txt', mimeType: 'text/plain', buffer: Buffer.from('PROJECT_A_DRAFT') })
      await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
      await navigation().getByLabel('Navigation directory').fill(otherWorkspace)
      await navigation().getByRole('button', { name: 'Create through Workspace' }).click()
      await expect(navigation().getByTestId('navigation-result')).toHaveText('Done')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).workspace.rootDir).toBe(otherWorkspace)
      await expect(page.locator('.terminal-session')).toHaveCount(1)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const projectBSession = (await navigation().getByTestId('original-session').textContent())!
      const projectBTerminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      expect(projectATerminals).not.toContain(projectBTerminal)
      expect((await page.evaluate(() => window.rove.terminal.list())).map(row => row.id)).toEqual([projectBTerminal])
      expect((await page.evaluate(id => window.rove.terminal.capture(id), projectBTerminal)).terminal.initialCwd).toBe(otherWorkspace)
      await page.evaluate(id => window.rove.terminal.write(id, 'export ROVE_NAV_MARKER=project-b; printf "project-%s\\n" "$ROVE_NAV_MARKER"\n'), projectBTerminal)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, projectBTerminal)).toContain('project-project-b')
      await page.reload()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', projectBTerminal)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await open(first!)
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      expect(await page.locator('.terminal-session').evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')))).toEqual(projectATerminals)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout changed')
      await open(projectBSession)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', projectBTerminal)
      await page.evaluate(() => window.rove.modules.create({ name: 'shared-view', description: 'Project B module' }))
      await expect(page.locator('.workspace-module-view')).toContainText('Project B module')
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await send('Remember project-B-conversation for this workspace.')
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Unsent project B draft')
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'project-b-draft.txt', mimeType: 'text/plain', buffer: Buffer.from('PROJECT_B_DRAFT') })
      await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
      await open(first!)
      await expect(page.locator('.terminal-session')).toHaveCount(2)
      expect(await page.locator('.terminal-session').evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')))).toEqual(projectATerminals)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout changed')
      await expect(page.locator('.workspace-module-view')).toContainText('Project A module')
      await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Unsent project A draft')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('project-a-draft.txt')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).not.toContainText('project-b-draft.txt')
      // The original settings revision is shared: changing B cannot silently overwrite A's stale save.
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Replace saved layout', exact: true })).toBeVisible()
      // Delay one real carrier response past navigation, as in the terminal-capture fixture.
      await app!.evaluate(({ ipcMain }) => {
        const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
        const original = handlers.get('rove:layout:save')!
        ipcMain.removeHandler('rove:layout:save')
        ipcMain.handle('rove:layout:save', async (...args) => {
          ipcMain.removeHandler('rove:layout:save'); ipcMain.handle('rove:layout:save', original)
          const result = await original(...args)
          await new Promise<void>(resolve => { (globalThis as unknown as { releaseLayoutSave: () => void }).releaseLayoutSave = resolve })
          return result
        })
      })
      await page.getByRole('button', { name: 'Replace saved layout', exact: true }).click()
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { releaseLayoutSave?: () => void }).releaseLayoutSave)).toBe('function')
      await open(projectBSession)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', projectBTerminal)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await app!.evaluate(() => (globalThis as unknown as { releaseLayoutSave: () => void }).releaseLayoutSave())
      await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Unsent project B draft')
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "still-%s\\n" "$ROVE_NAV_MARKER"\n'), projectBTerminal)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, projectBTerminal)).toContain('still-project-b')
      await page.evaluate(id => window.rove.terminal.saveOutput(id), projectBTerminal)
      await open(first!)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await mkdir('.artifacts/workspace-terminals', { recursive: true })
      await page.screenshot({ path: `.artifacts/workspace-terminals/${managed ? 'installed' : 'source'}-retained.png` })
      await navigation().getByRole('button', { name: 'Cancel Workspace navigation' }).click()
      await expect(navigation().getByTestId('navigation-result')).toHaveText('Done')
      await expect(navigation().getByTestId('original-session')).toHaveText(first!)
      await navigation().getByRole('button', { name: 'Open blank through Workspace' }).click()
      await expect(navigation().getByTestId('original-session')).not.toHaveText(first!)
      await expect(navigation().getByTestId('original-session')).not.toHaveText(second!)
      await send('This blank conversation was created by the original Workspace service.')
      const beforeFork = await navigation().getByTestId('original-session').textContent()
      await navigation().getByRole('button', { name: 'Fork through Workspace' }).click()
      await expect(navigation().getByTestId('navigation-result')).toHaveText('Done')
      await expect(navigation().getByTestId('original-session')).not.toHaveText(beforeFork!)
      const fork = await navigation().getByTestId('original-session').textContent()
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(fork)
      await page.evaluate(({ id }) => window.rove.terminal.write(id, "printf 'retained-%s\\n' \"$ROVE_NAV_MARKER\"\r"), { id })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('retained-terminal-owner')
      await page.screenshot({ path: `.artifacts/application-composition/${managed ? 'installed' : 'source'}-navigation.png` })
      if (registry) applicationPath = await realpath(join(await app!.evaluate(({ app }) => app.getPath('userData')), 'profiles/desktop/node_modules/@rove/desktop'))
      await app!.close(); app = undefined
      await launch()
      await expect(navigation().getByTestId('original-session')).toHaveText(fork!)
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toHaveCount(0)
      await open(first!)
      await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Unsent project A draft')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('project-a-draft.txt')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).not.toContainText('project-b-draft.txt')
      await open(projectBSession)
      await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toHaveText('Unsent project B draft')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).toContainText('project-b-draft.txt')
      await expect(page.getByRole('group', { name: 'Pending attachments' })).not.toContainText('project-a-draft.txt')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const reopenedB = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      expect(reopenedB).not.toBe(projectBTerminal)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, reopenedB)).toContain('still-project-b')
      await expect(page.locator('.workspace-module-view')).toContainText('Project B module')
      await send('Continue the second workspace after reopening the application.')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('project-B-conversation')
      await open(fork!)
      await send('Continue the fork after reopening the application.')
      expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('This blank conversation was created')
      await navigation().getByRole('button', { name: 'Archive through Workspace' }).click()
      await expect(navigation().getByTestId('original-session')).toHaveText('none')
      await expect(page.getByText('No conversation selected', { exact: true })).toBeVisible()
      await app!.close(); app = undefined
      await launch()
      // Original Workspace reconciliation excludes archived Sessions on boot.
      await expect(navigation().getByTestId('original-session')).not.toHaveText(fork!)
      const afterArchive = await navigation().getByTestId('original-session').textContent()
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(navigation().getByTestId('original-session')).not.toHaveText('none')
      await expect(navigation().getByTestId('original-session')).not.toHaveText(afterArchive!)
      await expect(page.locator('.conversation-controls').getByRole('button', { name: 'New conversation', exact: true })).toBeEnabled()
      await send('Continue working after archiving the previous conversation.')
      expect(errors).toEqual([])
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
    } catch (error) { console.error(stderr, errors); throw error }
    finally {
      try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
