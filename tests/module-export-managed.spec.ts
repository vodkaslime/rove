import { moduleAction, openWorkspacePicker } from './workbench-actions.js'
import { openModules, libraryAction, selectModule, returnToWorkspace } from './module-manager.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { nativePickerEnvironment } from './native-picker-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const host = `let value = 0;
harness.handle('read', () => value);
harness.handle('increment', () => ++value);
return () => {};
`
const client = `return { inject: ['slots'], apply(ctx) {
  function Counter() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { 'aria-label': 'Shared counter' },
      React.createElement('h2', null, 'Shared counter'),
      React.createElement('p', null, 'An exported module running in a different workspace.'),
      React.createElement('output', { 'aria-label': 'Shared count' }, String(count)),
      React.createElement('button', { onClick: async () => setCount(await host.call('increment', null)) }, 'Increment shared counter'));
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'shared-counter', label: 'Shared counter' }, Counter));
} };
`

test('saved module exports through the UI and installs in an independent managed workspace with original Client controls', async () => {
  test.skip(process.platform !== 'linux', 'The navigation fixture exercises the original Linux picker command')
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-export-desktop-'))
  const picker = await nativePickerEnvironment(root)
  const source = join(root, 'source')
  const target = join(root, 'target')
  const directory = join(source, '.rove/modules/shared-counter')
  const archive = join(root, 'shared-counter.tgz')
  const updatedArchive = join(root, 'shared-counter-v2.tgz')
  await mkdir(directory, { recursive: true }); await mkdir(target)
  await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'shared-counter', version: '0.1.0', description: 'A portable counter', entry: 'index.js', clientEntry: 'client.js', source: 'generated', scope: 'workspace', capabilities: [] }))
  await writeFile(join(directory, 'index.js'), host)
  await writeFile(join(directory, 'client.js'), client)
  let app: ElectronApplication | undefined
  let registry: Awaited<ReturnType<typeof registryFixture>> | undefined
  let diagnostics = ''
  const launch = async (workspace: string, data: string, runtime?: string) => {
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ...picker, ROVE_WORKSPACE: workspace, ROVE_MODEL: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_PLUGIN_CONFIG; delete env.ROVE_PLUGIN_DEV; delete env.ROVE_RUNTIME_DIR
    if (runtime) env.ROVE_RUNTIME_DIR = runtime
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${data}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', value => { diagnostics = (diagnostics + value.toString()).slice(-16000) })
    const page = await app.firstWindow()
    await openModules(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    return page
  }
  const manager = async (page: Page) => {
    await openModules(page)
    const opened = app!.waitForEvent('window')
    await libraryAction(page, 'Install packages…')
    return opened
  }
  try {
    let page = await launch(source, join(root, 'source-data'))
    await selectModule(page, 'shared-counter')
    const local = page.getByRole('article', { name: /^(?:Saved|Project) module shared-counter$/, exact: true })
    await expect(local.locator('.module-status')).toHaveText('available')
    await moduleAction(page, local, 'Export plugin')
    const dialog = page.getByRole('dialog', { name: 'Export plugin', exact: true })
    await dialog.getByLabel('Package name', { exact: true }).fill('@rove-example/shared-counter')
    await dialog.getByLabel('Package version', { exact: true }).fill('1.0.0')
    await app!.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' }) })
    await dialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Export package…', exact: true })).toBeEnabled()
    await expect(dialog.getByRole('status')).toHaveCount(0)
    await app!.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, archive)
    await dialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText(`Exported to ${archive}`)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-module-export.png' })
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(local.locator('.module-status')).toHaveText('available')
    await writeFile(join(directory, 'index.js'), host.replace('++value', '(value += 10)'))
    await moduleAction(page, local, 'Export plugin')
    await dialog.getByLabel('Package name', { exact: true }).fill('@rove-example/shared-counter')
    await dialog.getByLabel('Package version', { exact: true }).fill('2.0.0')
    await app!.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, updatedArchive)
    await dialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText(`Exported to ${updatedArchive}`)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await app!.close(); app = undefined
    // Only the exported artifact reaches the destination runtime.
    await rm(source, { recursive: true, force: true })
    registry = await registryFixture(root)
    await registry.publishArchive(archive)
    await registry.publishArchive(updatedArchive)
    page = await launch(target, join(root, 'target-data'), registry.runtime)
    let plugins = await manager(page)
    expect(await page.evaluate(() => Object.keys(window.rove.packages))).toEqual(['open'])
    expect(await page.evaluate(() => 'dshDesktop' in window)).toBe(false)
    expect(await plugins.evaluate(() => 'rove' in window)).toBe(false)
    await plugins.getByRole('textbox', { name: 'npm package', exact: true }).fill('@rove-example/shared-counter@1.0.0')
    await plugins.getByRole('button', { name: 'Install', exact: true }).click()
    await expect(plugins.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90_000 })
    await plugins.close()
    await openModules(page)
    await selectModule(page, 'shared-counter')
    let installed = page.getByRole('article', { name: 'Installed module @rove-example/shared-counter', exact: true })
    await expect(installed).toContainText('Installed from @rove-example/shared-counter@1.0.0')
    await expect(installed.locator('.module-status')).toHaveText('available')
    await expect(page.getByRole('region', { name: 'Shared counter', exact: true })).toHaveCount(0)
    const sourceCopy = await page.evaluate(() => window.rove.modules.inspect('package:@rove-example/shared-counter'))
    expect(sourceCopy.source).toBe(host); expect(sourceCopy.clientSource).toBe(client)
    expect(sourceCopy.manifestPath).not.toContain('/source/')
    await installed.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    let panel = page.getByRole('region', { name: 'Shared counter', exact: true })
    await expect(panel).toBeVisible()
    await panel.getByRole('button', { name: 'Increment shared counter', exact: true }).click()
    await expect(panel.getByLabel('Shared count', { exact: true })).toHaveText('1')
    await selectModule(page, 'shared-counter')
    await moduleAction(page, installed, 'Disable')
    await expect(panel).toHaveCount(0)
    await app!.close(); app = undefined
    page = await launch(target, join(root, 'target-data'), registry.runtime)
    await selectModule(page, 'shared-counter')
    installed = page.getByRole('article', { name: 'Installed module @rove-example/shared-counter', exact: true })
    await expect(installed.locator('.module-status')).toHaveText('disabled')
    await moduleAction(page, installed, 'Review source')
    await page.getByRole('dialog', { name: 'Review module', exact: true }).getByRole('button', { name: 'Run and start with workspace', exact: true }).click()
    await expect(installed).toContainText('Starts with this workspace')
    await app!.close(); app = undefined
    page = await launch(target, join(root, 'target-data'), registry.runtime)
    await selectModule(page, 'shared-counter')
    installed = page.getByRole('article', { name: 'Installed module @rove-example/shared-counter', exact: true })
    await expect(installed.locator('.module-status')).toHaveText('active')
    panel = page.getByRole('region', { name: 'Shared counter', exact: true })
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await panel.getByRole('button', { name: 'Increment shared counter', exact: true }).click()
    await expect(panel.getByLabel('Shared count', { exact: true })).toHaveText('1')
    // The original installed bundle is app-owned; its enabled state belongs to each project.
    const another = join(root, 'another-workspace')
    await mkdir(another)
    await app!.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    for (const folder of [another, target]) {
      await writeFile(picker.ROVE_TEST_PICKER_FILE, JSON.stringify(folder))
      await app!.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }) }, folder)
      await openWorkspacePicker(page)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.workspace.rootDir)), { timeout: 60_000 }).toBe(folder)
      await openModules(page)
      await selectModule(page, 'shared-counter')
      await expect(installed).toContainText('Installed from @rove-example/shared-counter@1.0.0')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      if (folder === another) await expect(installed.locator('.module-status')).toHaveText('available')
    }
    // The existing management routes must still operate on the current Host after switching.
    plugins = await manager(page)
    await plugins.getByRole('textbox', { name: 'Enter the target version for @rove-example/shared-counter', exact: true }).fill('2.0.0')
    await plugins.getByRole('button', { name: 'Update', exact: true }).click()
    await expect(plugins.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 60_000 })
    await plugins.close()
    await openModules(page)
    await selectModule(page, 'shared-counter')
    await expect(installed).toContainText('Installed from @rove-example/shared-counter@2.0.0')
    await expect(installed.locator('.module-status')).toHaveText('available')
    await expect(installed).toContainText('Automatic startup is paused')
    await installed.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await panel.getByRole('button', { name: 'Increment shared counter', exact: true }).click()
    await expect(panel.getByLabel('Shared count', { exact: true })).toHaveText('10')
    await page.screenshot({ path: '.artifacts/rove-installed-module-export.png' })
    plugins = await manager(page)
    await plugins.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(plugins.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 60_000 })
    await plugins.close()
    await openModules(page)
    await expect(installed).toHaveCount(0)
    await returnToWorkspace(page)
    await expect(panel).toHaveCount(0)
  } catch (error) { console.error(diagnostics, await readFile(join(root, 'pnpm.log'), 'utf8').catch(() => 'No installer output')); throw error }
  finally { try { await app?.close() } finally { await registry?.close(); await rm(root, { recursive: true, force: true }) } }
})
