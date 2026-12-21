import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { exportModulePackage, readModulePackage } from '../packages/runtime/dist/module-packages.js'
import { registryFixture } from './registry-fixture.js'
import { openModules } from './module-manager.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar')
const packageName = '@rove-example/local-archive'

test('unpublished plugin archives retain exact sources through replacement, registry changes, core reinstall and removal', async () => {
  test.setTimeout(360_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-local-archives-'))
  const workspace = join(root, 'workspace'), data = join(root, 'data'), profile = join(data, 'profiles/desktop')
  const source = join(root, 'author project'), downloads = join(root, 'received packages')
  await Promise.all([workspace, source, downloads].map(path => mkdir(path)))
  const registry = await registryFixture(root)
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: registry.runtime, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
  let app: ElectronApplication | undefined, page: Page | undefined, manager: Page | undefined
  let diagnostics = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${data}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', value => { diagnostics = (diagnostics + value).slice(-20000) })
    page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
  }
  const controls = async () => {
    const pending = app!.waitForEvent('window')
    await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
    manager = await pending
    await expect(manager.getByRole('button', { name: 'Install from file…', exact: true })).toBeEnabled()
    return manager
  }
  const choose = async (file?: string) => app!.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async () => ({ canceled: !selected, filePaths: selected ? [selected] : [] })
  }, file)
  const completed = async () => {
    await expect(manager!.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 120_000 })
    await expect(manager!.getByRole('button', { name: 'Install from file…', exact: true })).toBeEnabled()
  }
  const installedRow = () => manager!.locator('#plugins li').filter({ hasText: packageName })
  const enabledCounter = async (value: string) => {
    await openModules(page!)
    const module = page!.getByRole('article', { name: `Installed module ${packageName}`, exact: true })
    await expect(module.getByRole('button', { name: 'Enable', exact: true })).toBeVisible()
    await module.getByRole('button', { name: 'Enable', exact: true }).click()
    const view = page!.getByRole('region', { name: 'Archive counter', exact: true })
    await expect(view.locator('output')).toHaveText('0')
    await view.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(view.locator('output')).toHaveText(value)
  }
  try {
    await writeFile(join(source, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'archive-counter', version: '1.0.0', description: 'A shared local counter', entry: 'index.js', clientEntry: 'client.js', source: 'generated', scope: 'workspace', capabilities: [] }))
    await writeFile(join(source, 'client.js'), `return { inject: ['slots'], apply(ctx) {
      ctx.slots.register({ name: 'rove.workspace', id: 'archive-counter', label: 'Archive counter' }, function Counter() {
        const [value, setValue] = React.useState(0);
        return React.createElement('section', { 'aria-label': 'Archive counter' }, React.createElement('h2', null, 'Archive counter'), React.createElement('output', null, String(value)),
          React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment'));
      });
    } }`)
    const archives: string[] = []
    for (const [version, step, name] of [['1.0.0', 1, packageName], ['2.0.0', 10, packageName], ['1.0.0', 1, '@rove-example/other-archive']] as const) {
      await writeFile(join(source, 'index.js'), `let count = 0; harness.handle('increment', () => count += ${step}); return () => {};`)
      const archive = join(downloads, `counter 文件 ${archives.length}.tgz`)
      await exportModulePackage(await readModulePackage(source), { name, version }, archive)
      archives.push(archive)
    }
    await rm(source, { recursive: true })
    const badPackage = join(root, 'broken/package'); await mkdir(badPackage, { recursive: true })
    await writeFile(join(badPackage, 'package.json'), JSON.stringify({ name: packageName, version: '3.0.0', type: 'module', main: './index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    await writeFile(join(badPackage, 'index.js'), "export function apply() { throw new Error('Archive candidate cannot activate') }")
    await writeFile(join(badPackage, 'cordis.patch.yml'), JSON.stringify([{ insert: [{ name: packageName }] }]))
    const broken = join(downloads, 'broken.tgz')
    await tar.c({ file: broken, gzip: true, cwd: join(root, 'broken') }, ['package'])
    await launch(); await controls()
    const originalTerminal = await page!.locator('.terminal-session').getAttribute('data-terminal-id')
    await choose()
    await manager!.getByRole('button', { name: 'Install from file…', exact: true }).click()
    await expect(manager!.getByRole('status')).toHaveText('No package selected.')
    await expect(page!.locator('.terminal-session')).toHaveAttribute('data-terminal-id', originalTerminal!)
    await choose(archives[0])
    await manager!.getByRole('button', { name: 'Install from file…', exact: true }).click()
    await completed()
    await expect(installedRow()).toContainText('Local archive')
    await expect(installedRow()).toContainText('1.0.0')
    await expect(installedRow().getByRole('textbox')).toHaveCount(0)
    const manifest = () => readFile(join(profile, 'package.json'), 'utf8').then(JSON.parse)
    expect((await manifest()).dependencies[packageName]).toMatch(/^file:(\.\/)?desktop-plugin-packages\/[a-f0-9]{64}\.tgz$/)
    expect(registry.requests.some(path => path === packageName)).toBe(false)
    await rm(archives[0]!)
    await manager!.close(); manager = undefined
    await enabledCounter('1')
    await controls(); await choose(archives[2])
    await installedRow().getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await expect(manager!.getByRole('status')).toContainText('not ' + packageName)
    await expect(installedRow()).toContainText('1.0.0')
    await choose(broken)
    await installedRow().getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await expect(manager!.getByRole('status')).toContainText('Archive candidate cannot activate', { timeout: 120_000 })
    await expect(installedRow()).toContainText('1.0.0')
    await choose(archives[1])
    await installedRow().getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await completed()
    await expect(installedRow()).toContainText('2.0.0')
    await rm(downloads, { recursive: true })
    await expect.poll(() => readdir(join(profile, 'desktop-plugin-packages'))).toHaveLength(1)
    // Registry transactions copy and retain local sources without publishing them.
    await manager!.getByRole('textbox', { name: 'npm package', exact: true }).fill('@rove-example/focus-timer@0.1.0')
    await manager!.getByRole('button', { name: 'Install', exact: true }).click(); await completed()
    const registryRow = manager!.locator('#plugins li').filter({ hasText: '@rove-example/focus-timer' })
    await registryRow.getByRole('button', { name: 'Remove', exact: true }).click(); await completed()
    await expect(installedRow()).toContainText('Local archive')
    await mkdir('.artifacts/local-plugin-archives', { recursive: true })
    await manager!.screenshot({ path: '.artifacts/local-plugin-archives/manager.png', fullPage: true })
    await manager!.close(); manager = undefined
    await enabledCounter('10')
    await app!.close(); app = undefined

    // Exercise the original applyRelease path after the received files and author directory are gone.
    const managerUrl = pathToFileURL(resolve('vendor/harness-desktop/lib/project-manager.js')).href
    const pathsUrl = pathToFileURL(resolve('vendor/harness-desktop/lib/paths.js')).href
    const hostUrl = pathToFileURL(resolve('vendor/harness-desktop/lib/host-process.js')).href
    const node = join(registry.runtime, 'node', 'node')
    const { version } = JSON.parse(await readFile(join(registry.runtime, 'seed/desktop-release.json'), 'utf8')) as { version: string }
    const script = `import { DesktopProjectManager } from ${JSON.stringify(managerUrl)};
      import { resolveDesktopPaths } from ${JSON.stringify(pathsUrl)};
      import { DesktopHostProcess } from ${JSON.stringify(hostUrl)};
      const paths = resolveDesktopPaths(${JSON.stringify(data)});
      const manager = new DesktopProjectManager(paths, { node: ${JSON.stringify(node)}, pnpm: ${JSON.stringify(join(registry.runtime, 'pnpm/bin/pnpm.mjs'))} });
      const check = async project => { const host = new DesktopHostProcess(${JSON.stringify(node)}, project); try { await host.start() } finally { await host.stop() } };
      const changed = await manager.applyRelease(${JSON.stringify(join(registry.runtime, 'seed'))}, ${JSON.stringify(version)}, { requiresRelease: () => true, healthCheck: check, async beforeActivate() {}, afterActivate: () => check(paths.profile) });
      if (!changed || !manager.listPlugins().some(plugin => plugin.name === ${JSON.stringify(packageName)} && plugin.version === '2.0.0' && plugin.archive)) throw new Error('Local archive lost during core reinstall');`
    const result = await promisify(execFile)(node, ['--input-type=module', '--eval', script], { env, timeout: 120_000, maxBuffer: 1024 * 1024 })
    await writeFile('.artifacts/local-plugin-archives/core-reinstall.log', result.stdout + result.stderr)
    await launch()
    await enabledCounter('10')
    await page!.screenshot({ path: '.artifacts/local-plugin-archives/workspace.png' })
    await controls()
    await installedRow().getByRole('button', { name: 'Remove', exact: true }).click(); await completed()
    await expect(installedRow()).toHaveCount(0)
    await manager!.close(); manager = undefined
    await openModules(page!)
    await expect(page!.getByRole('article', { name: `Installed module ${packageName}`, exact: true })).toHaveCount(0)
    await expect(page!.getByRole('region', { name: 'Archive counter', exact: true })).toHaveCount(0)
    expect(await readdir(join(profile, 'desktop-plugin-packages'))).toEqual([])
    expect(registry.requests.some(path => path === packageName)).toBe(false)
  } catch (error) {
    console.error(diagnostics, await readFile(join(root, 'pnpm.log'), 'utf8').catch(() => 'No package output'))
    throw error
  } finally { try { await app?.close() } finally { await registry.close(); await rm(root, { recursive: true, force: true }) } }
})
