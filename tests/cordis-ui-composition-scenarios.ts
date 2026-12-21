import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { openModules } from './module-manager.js'
import { pluginAction } from './plugin-panel.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
const replacement = '@rove-example/cordis-ui-composition'

/** Replace Cordis presentation while retaining the original runners and saved modules. */
export function cordisUiCompositionScenario(managed: boolean) {
  test('Cordis UI replacement runs generated plugins and restores durable project controls', async () => {
    test.setTimeout(managed ? 300000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-cordis-ui-composition-'))
    const workspace = join(root, 'workspace'), author = join(root, 'author'), source = join(author, 'package')
    await mkdir(workspace)
    await mkdir(source, { recursive: true })
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const patch = join(root, 'cordis-ui.patch.yml')
    const composition = (name: string) => [
      { id: 'cordis-ui', disabled: true },
      { insert: [{ id: 'plugin-controls-replacement', name }] },
    ]
    await writeFile(join(source, 'package.json'), JSON.stringify({
      name: replacement, version: '1.0.0', type: 'module',
      exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
      dsh: { client: { platform: 'web', inject: [] }, bundle: { patch: './cordis.patch.yml' } },
    }))
    await writeFile(join(source, 'index.js'), 'export function apply() {}\n')
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify(composition(replacement)))
    await writeFile(join(source, 'client.js'), `window.__ModuleLoader__.load({
      id: ${JSON.stringify(replacement)},
      factory(require) {
        const React = require('react');
        return { inject: ['slots', 'remote', 'remote.dynamicCordisRunner', 'dynamicCordisRunner'], apply(ctx) {
          function PluginShelf() {
            const [rows, setRows] = React.useState([]), [error, setError] = React.useState(''), [notes, setNotes] = React.useState(0);
            const refresh = async () => {
              const result = await ctx.remote.dynamicCordisRunner.inventory();
              if (!result.ok) throw new Error(result.error.message);
              setRows(result.value);
            };
            const act = async work => { try { setError(''); await work(); await refresh(); } catch (error) { setError(String(error)); } };
            React.useEffect(() => { void act(async () => {}); }, []);
            return React.createElement('section', { 'aria-label': 'Replacement plugin controls' },
              React.createElement('button', { onClick: () => setNotes(notes + 1) }, 'Shelf notes: ' + notes),
              React.createElement('button', { onClick: () => act(async () => {}) }, 'Refresh replacement inventory'),
              error && React.createElement('p', { role: 'alert' }, error),
              ...rows.map(row => {
                const id = row.nextPackageId || row.currentPackageId || row.packages.at(-1).packageId;
                const pkg = row.packages.find(pkg => pkg.packageId === id);
                return React.createElement('div', { key: row.pluginId },
                  React.createElement('span', null, pkg.name + ': ' + (row.activeRun ? 'running' : 'defined')),
                  React.createElement('button', { disabled: Boolean(row.activeRun), onClick: () => act(() => ctx.dynamicCordisRunner.startUserRun({
                    agentId: row.agentId, pluginId: row.pluginId, packageId: id, mode: 'run', hasClientHalf: pkg.hasClientHalf,
                  })) }, 'Run ' + pkg.name));
              }));
          }
          ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name: 'sidebar.footer.action', id: 'plugin-shelf' }, PluginShelf));
        } };
      }
    });\n`)
    if (registry) {
      const archive = join(author, 'plugin.tgz')
      await tar.c({ gzip: true, file: archive, cwd: author }, ['package'])
      await registry.publishArchive(archive)
      await rm(author, { recursive: true, force: true })
    }
    await writeFile(patch, '[]\n')
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_MODEL: 'cordis-ui-composition', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    else env.ROVE_CONFIG_PATCH = patch
    let app: ElectronApplication | undefined, page: Page
    let applicationPath = resolve('apps/desktop'), stderr = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, applicationPath], cwd: registry ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-24000) })
      page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      await openModules(page)
    }
    const project = () => page.getByRole('article', { name: /^(?:Saved|Project) module shelf-note$/, exact: true })
    const disabled = async () => JSON.parse(await readFile(join(workspace, '.rove/module-state.json'), 'utf8')).disabled as string[]
    const original = async (enabled: boolean) => {
      const graph = await page.evaluate(async () => (await window.rove.client.boot()).find(row => row.kind === 'global' && row.name === '__DSH_BOOT__'))
      if (graph?.kind !== 'global') throw new Error('Missing original boot graph')
      const boot = graph.value as { entries: Array<{ id: string }> }
      expect(boot.entries.some(row => row.id === '@deepseek-ai/dsh-client-ui-cordis')).toBe(enabled)
      expect(boot.entries.some(row => row.id === replacement)).toBe(!enabled)
      await expect(page.getByRole('button', { name: 'Cordis plugins', exact: true })).toHaveCount(enabled ? 1 : 0)
      await expect(page.getByRole('region', { name: 'Replacement plugin controls', exact: true })).toHaveCount(enabled ? 0 : 1)
      const note = (await page.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.projectName === 'shelf-note')!
      const input = page.getByRole('textbox', { name: 'Message to agent', exact: true })
      await input.fill('@' + note.pluginId)
      await expect(page.getByRole('option').filter({ hasText: note.pluginId })).toHaveCount(enabled ? 1 : 0)
      await input.fill('')
    }
    const terminal = async () => {
      const id = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const token = crypto.randomUUID()
      await page.evaluate(({ id, token }) => window.rove.terminal.write(id!, `printf 'cordis-ui-%s\\n' '${token}'\n`), { id, token })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id!)).text, id)).toContain(`cordis-ui-${token}`)
      return id
    }
    const replace = async (install: boolean) => {
      if (registry) {
        const opened = app!.waitForEvent('window')
        await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
        const manager = await opened
        if (install) {
          await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`${replacement}@1.0.0`)
          await manager.getByRole('button', { name: 'Install', exact: true }).click()
        } else await manager.getByRole('button', { name: 'Remove', exact: true }).click()
        await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
        await manager.close()
        await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
        await openModules(page)
      } else {
        await app!.close(); app = undefined
        await writeFile(patch, JSON.stringify(install ? composition(join(source, 'index.js')) : []))
        await launch()
      }
    }
    const interactive = async () => {
      await original(false)
      await expect(project().locator('.module-status')).toHaveText('active')
      await expect(page.getByRole('article', { name: 'Plugin live-helper', exact: true })).toHaveCount(0)
      const id = await terminal()
      const controls = page.getByRole('region', { name: 'Replacement plugin controls', exact: true })
      await controls.getByRole('button', { name: 'Shelf notes: 0', exact: true }).click()
      model.call('cordis_define', { plugin: { kind: 'new', idPrefix: 'shelf' }, name: 'live-helper', purpose: 'A plugin generated without the standard Cordis UI', code: {
        host: `let value = 0; harness.handle('increment', () => ++value); return { inject: ['moduleViews'], apply(ctx) { ctx.moduleViews.publish({ module: 'live-helper', title: 'Replacement helper', text: 'Host plugin runs without the Cordis UI', values: { Status: 'running' } }); } }`,
        client: `return { inject: ['slots'], apply(ctx) { ctx.slots.register({ name: 'rove.workspace', id: 'replacement-counter', label: 'Replacement counter' }, function Counter() {
          const [count, setCount] = React.useState(0);
          return React.createElement('section', { 'aria-label': 'Replacement Client' },
            React.createElement('output', null, String(count)),
            React.createElement('button', { onClick: async () => setCount(await host.call('increment')) }, 'Increment replacement counter'));
        }); } }`,
      } })
      const count = model.requests.length
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Define a helper while using the replacement plugin controls.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.length).toBeGreaterThan(count)
      const helper = page.getByRole('article', { name: 'Plugin live-helper', exact: true })
      await expect(helper.locator('.module-status')).toHaveText('defined')
      await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
      await controls.getByRole('button', { name: 'Refresh replacement inventory', exact: true }).click()
      await controls.getByRole('button', { name: 'Run live-helper', exact: true }).click()
      await expect(helper.locator('.module-status')).toHaveText('running')
      await expect(page.locator('[aria-label="Replacement helper view"]')).toContainText('Host plugin runs without the Cordis UI')
      await page.getByRole('tab', { name: 'Replacement counter', exact: true }).click()
      const counter = page.getByRole('region', { name: 'Replacement Client', exact: true })
      await counter.getByRole('button', { name: 'Increment replacement counter', exact: true }).click()
      await expect(counter.locator('output')).toHaveText('1')
      await expect(controls).toContainText('live-helper: running')
      await expect(controls.getByRole('button', { name: 'Shelf notes: 1', exact: true })).toBeVisible()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id!)
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
    }
    try {
      await launch()
      await page.getByLabel('Module name', { exact: true }).fill('shelf-note')
      await page.getByLabel('Module template').selectOption('note')
      await page.getByRole('button', { name: 'Create module', exact: true }).click()
      await expect(project().locator('.module-status')).toHaveText('active')
      const savedSource = await readFile(join(workspace, '.rove/modules/shelf-note/index.js'), 'utf8')
      await original(true)
      await replace(true)
      await interactive()
      await mkdir('.artifacts/cordis-ui-composition', { recursive: true })
      await page.screenshot({ path: `.artifacts/cordis-ui-composition/${managed ? 'installed' : 'source'}-replacement.png` })
      await app!.close(); app = undefined
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      await launch()
      expect(await realpath(await app!.evaluate(({ app }) => app.getAppPath()))).toBe(await realpath(applicationPath))
      await interactive()
      await replace(false)
      await original(true)
      await pluginAction(page, 'shelf-note', 'Stop')
      await expect(project().locator('.module-status')).toHaveText('disabled')
      await expect.poll(disabled).toContain('shelf-note')
      await app!.close(); app = undefined
      await launch()
      await expect(project().locator('.module-status')).toHaveText('disabled')
      await project().getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(project().locator('.module-status')).toHaveText('active')
      await original(true)
      await pluginAction(page, 'shelf-note', 'Stop')
      await pluginAction(page, 'shelf-note', 'Run')
      await expect(project().locator('.module-status')).toHaveText('active')
      await expect.poll(disabled).not.toContain('shelf-note')
      expect(await readFile(join(workspace, '.rove/modules/shelf-note/index.js'), 'utf8')).toBe(savedSource)
      await terminal()
      await page.screenshot({ path: `.artifacts/cordis-ui-composition/${managed ? 'installed' : 'source'}-restored.png` })
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
      expect(errors).toEqual([])
    } catch (error) { console.error(stderr); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
