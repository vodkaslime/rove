import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openModules, libraryAction, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const hostSource = `let count = 0; harness.handle('increment', () => ++count); return () => {};\n`
  + Array.from({ length: 55 }, (_, index) => `// Import line ${index + 1}: ${'exact source bytes '.repeat(12)}`).join('\n')
const clientSource = `return { inject: ['slots'], apply(ctx) {
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'imported-counter', label: 'Imported counter' }, function Counter() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { 'aria-label': 'Imported counter' }, React.createElement('output', null, count),
      React.createElement('button', { onClick: async () => setCount(await host.call('increment')) }, 'Increment imported counter'));
  }));
} }`

test('saved source imports locally and into a remote project, stays disabled until enabled, and installed copies stay independent', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-module-reuse-ui-'))
  const source = join(root, 'source-kit'), target = join(root, 'target'), remoteRoot = join(root, 'remote')
  for (const directory of [source, target, remoteRoot]) await mkdir(directory)
  await writeFile(join(source, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'source-kit', version: '2.3.4', description: 'Saved reusable counter', entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(source, 'index.js'), hostSource)
  await writeFile(join(source, 'client.js'), clientSource)
  await writeFile(join(source, 'private-settings.json'), '{"credential":"fixture-only-value"}')
  const plugin = join(root, 'installed.mjs')
  await writeFile(plugin, `export const inject = ['modules']; export async function apply(ctx) { await ctx.modules.registerPackage({ name: '@fixture/source-kit', version: '2.3.4', directory: ${JSON.stringify(source)} }); }`)
  const config = join(root, 'plugins.cordis.yml'); await writeFile(config, JSON.stringify([{ name: plugin }]))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: target, ROVE_PLUGIN_CONFIG: config, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
  const artifacts = resolve('.artifacts/module-reuse'); await mkdir(artifacts, { recursive: true })
  let app: ElectronApplication | undefined
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let diagnostics = ''
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-20000) })
    const page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await openModules(page)
    return page
  }
  const chooseFile = async (path?: string) => app!.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: !path, filePaths: path ? [path] : [] })
  }, path)
  const prepare = async (page: Page, name: string, changeAfterSelection = false) => {
    await chooseFile(join(source, 'module.json'))
    await libraryAction(page, 'Import module source…')
    const dialog = page.getByRole('dialog', { name: 'Import module source', exact: true })
    if (changeAfterSelection) {
      await dialog.getByText('Source to import', { exact: true }).click()
      await page.screenshot({ path: join(artifacts, '03-import-source-wide.png') })
      await expect(dialog.getByRole('button', { name: 'Create review draft', exact: true })).toBeInViewport()
      const host = dialog.getByLabel('Host source', { exact: true })
      await expect(host).toHaveText(hostSource)
      await host.focus(); await page.keyboard.press('ArrowRight')
      await expect.poll(() => host.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
      await app!.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]!
        window.setMinimumSize(320, 360); window.setContentSize(620, 640)
      })
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(620)
      await dialog.getByLabel('Client source', { exact: true }).scrollIntoViewIfNeeded()
      await expect(dialog.getByLabel('Client source', { exact: true })).toHaveText(clientSource)
      await expect(dialog.getByRole('button', { name: 'Create review draft', exact: true })).toBeInViewport()
      await expect(dialog.getByRole('heading', { name: 'Import module', exact: true })).toBeInViewport()
      await dialog.getByText('module.json', { exact: true }).click()
      await expect(dialog.getByLabel('Module manifest', { exact: true })).toContainText('"name": "source-kit"')
      await page.screenshot({ path: join(artifacts, '04-import-source-narrow.png') })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1100, 760))
    }
    await dialog.getByLabel('Module name', { exact: true }).fill(name)
    if (changeAfterSelection) await writeFile(join(source, 'index.js'), 'throw new Error("Changed after selection")')
    await dialog.getByRole('button', { name: 'Create review draft', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Workspace modules', exact: true }).getByRole('heading', { name, exact: true })).toBeVisible()
  }
  const save = async (page: Page) => {
    await page.getByRole('button', { name: 'Review draft', exact: true }).click()
    const review = page.getByRole('dialog', { name: 'Review draft', exact: true })
    await expect(review.getByLabel('Proposed source', { exact: true })).toHaveText(hostSource)
    await expect(review.getByLabel('Proposed Client source', { exact: true })).toHaveText(clientSource)
    await review.getByRole('button', { name: 'Save without running', exact: true }).click()
    await expect(review).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Workspace modules', exact: true }).getByRole('button', { name: 'Enable', exact: true })).toBeVisible()
  }
  try {
    let page = await launch()
    const originalSession = (await page.evaluate(root => window.rove.terminal.list(root), target))[0]!.id
    await chooseFile()
    await libraryAction(page, 'Import module source…')
    await expect(page.getByRole('button', { name: 'Library actions', exact: true })).toBeFocused()
    await expect(page.getByRole('dialog', { name: 'Import module source', exact: true })).toHaveCount(0)
    await chooseFile(join(source, 'private-settings.json'))
    await libraryAction(page, 'Import module source…')
    await expect(page.getByRole('region', { name: 'Workspace modules', exact: true }).getByRole('alert')).toContainText('Choose the module.json file')
    await prepare(page, 'project-kit', true)
    await writeFile(join(source, 'index.js'), hostSource)
    expect((await page.evaluate(() => window.rove.state())).plugins).toHaveLength(0)
    await save(page)
    expect((await page.evaluate(() => window.rove.state())).plugins).toHaveLength(0)
    expect((await page.evaluate(root => window.rove.terminal.list(root), target))[0]!.id).toBe(originalSession)
    const copied = join(target, '.rove/modules/project-kit')
    expect((await readdir(copied)).sort()).toEqual(['client.js', 'index.js', 'module.json'])
    expect(await readFile(join(copied, 'index.js'), 'utf8')).toBe(hostSource)
    expect(JSON.parse(await readFile(join(copied, 'module.json'), 'utf8')).version).toBe('2.3.4')
    expect(await page.evaluate(async root => {
      const item = await window.rove.modules.inspect('project-kit')
      try { await window.rove.modules.importSource(item, 'wrong-destination', root); return '' }
      catch (error) { return String(error) }
    }, remoteRoot)).toContain('The workspace changed')
    await page.screenshot({ path: join(artifacts, '01-saved-module.png') })

    await selectModule(page, 'source-kit')
    const installed = page.getByRole('article', { name: 'Installed module @fixture/source-kit', exact: true })
    await moduleAction(page, installed, 'Make editable copy…')
    const copying = page.getByRole('dialog', { name: 'Import module source', exact: true })
    await expect(copying.getByLabel('Module name', { exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(copying).toHaveCount(0)
    await expect(installed.getByRole('button', { name: 'Actions for source-kit', exact: true })).toBeFocused()
    await moduleAction(page, installed, 'Make editable copy…')
    await copying.getByLabel('Module name', { exact: true }).fill('project-kit')
    await expect(copying.getByRole('button', { name: 'Create review draft', exact: true })).toBeDisabled()
    await copying.getByLabel('Module name', { exact: true }).fill('editable-kit')
    await expect(copying).toContainText('View IDs, settings namespaces and paths inside its code stay unchanged')
    await page.screenshot({ path: join(artifacts, '02-editable-copy.png') })
    await copying.getByRole('button', { name: 'Create review draft', exact: true }).click()
    await save(page)
    await writeFile(join(target, '.rove/modules/editable-kit/index.js'), '// local changes\n' + hostSource)
    expect(await readFile(join(source, 'index.js'), 'utf8')).toBe(hostSource)
    await app!.close(); app = undefined
    page = await launch()
    await selectModule(page, 'project-kit')
    await expect(page.locator('.library-facts')).toContainText('Disabled')
    expect((await page.evaluate(() => window.rove.state())).plugins).toHaveLength(0)
    await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const counter = page.getByRole('region', { name: 'Imported counter', exact: true })
    await counter.getByRole('button', { name: 'Increment imported counter', exact: true }).click()
    await expect(counter.locator('output')).toHaveText('1')
    await selectModule(page, 'project-kit')
    await moduleAction(page, page.getByRole('article', { name: /^(?:Saved|Project) module project-kit$/, exact: true }), 'Disable')
    await expect(counter).toHaveCount(0)

    host = await remoteWorkspaceHost(remoteRoot)
    const opening = app!.waitForEvent('window')
    await page.evaluate(url => window.rove.connections.connect(url), host.loginUrl)
    const remote = await opening; remote.on('pageerror', error => errors.push(error.message))
    await openModules(remote)
    await prepare(remote, 'remote-kit')
    await save(remote)
    expect(await readFile(join(remoteRoot, '.rove/modules/remote-kit/client.js'), 'utf8')).toBe(clientSource)
    await expect(readFile(join(target, '.rove/modules/remote-kit/module.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    await remote.getByRole('button', { name: 'Enable', exact: true }).click()
    await remote.getByRole('button', { name: 'Open view', exact: true }).click()
    const remoteCounter = remote.getByRole('region', { name: 'Imported counter', exact: true })
    await remoteCounter.getByRole('button', { name: 'Increment imported counter', exact: true }).click()
    await expect(remoteCounter.locator('output')).toHaveText('1')
    expect(errors).toEqual([])
  } catch (error) {
    if (app) for (const [index, page] of app.windows().entries()) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, `failure-${index}.png`) }) }
    console.error(diagnostics); throw error
  } finally { try { await app?.close() } finally { await host?.stop(); await rm(root, { recursive: true, force: true }) } }
})
