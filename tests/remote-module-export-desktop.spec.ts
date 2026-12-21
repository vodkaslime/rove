import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { openModules } from './module-manager.js'

const tar = createRequire(resolve('packages/runtime/package.json'))('tar') as typeof import('../packages/runtime/node_modules/tar/dist/esm/index.js')
const hostSource = `let count = 0; harness.handle('increment', () => ++count); return () => {};\n`
const clientSource = `return { inject: ['slots'], apply(ctx) {
  ctx.slots.register({ name: 'rove.workspace', id: 'downloaded-counter', title: 'Downloaded counter' }, function Counter() {
    const [count, setCount] = React.useState(0);
    return React.createElement('section', { 'aria-label': 'Downloaded counter' },
      React.createElement('h2', null, 'Downloaded counter'), React.createElement('output', null, String(count)),
      React.createElement('button', { onClick: async () => setCount(await host.call('increment', null)) }, 'Increment downloaded counter'));
  });
} };\n`

test('a reviewed remote module downloads through native export and installs in an independent managed workspace', async () => {
  test.setTimeout(240000)
  const evidence = resolve('.artifacts/remote-module-export')
  await mkdir(evidence, { recursive: true })
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-export-window-'))
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  let target: Awaited<ReturnType<typeof attachmentFixture>> | undefined
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let remote: Page | undefined
  const archive = join(evidence, 'downloaded-counter.tgz')
  try {
    const directory = join(root, '.rove/modules/downloaded-counter')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'downloaded-counter', version: '0.1.0', description: 'A module shared from a remote workspace', entry: 'index.js', clientEntry: 'client.js', source: 'generated', scope: 'workspace', capabilities: [] }))
    await writeFile(join(directory, 'index.js'), hostSource)
    await writeFile(join(directory, 'client.js'), clientSource)
    await writeFile(join(directory, 'private-data.txt'), 'Excluded auxiliary bytes')
    host = await remoteWorkspaceHost(root)
    const local = await f.launch()
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const connection = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await connection.getByLabel('Host sign-in URL').fill(host.loginUrl)
    const opening = f.app.waitForEvent('window')
    await connection.getByRole('button', { name: 'Connect', exact: true }).click()
    remote = await opening
    await openModules(remote)
    const module = remote.getByRole('article', { name: /^(?:Saved|Project) module downloaded-counter$/, exact: true })
    await expect(module.locator('.module-status')).toHaveText('available')
    await module.getByRole('button', { name: 'Export plugin', exact: true }).click()
    const dialog = remote.getByRole('dialog', { name: 'Export plugin', exact: true })
    await dialog.getByLabel('Package name', { exact: true }).fill('@rove-example/downloaded-counter')
    await dialog.getByLabel('Package version', { exact: true }).fill('1.0.0')
    await writeFile(archive, 'previous destination')
    await f.app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' }) })
    await dialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Export package…', exact: true })).toBeEnabled()
    await expect(dialog.getByRole('status')).toHaveCount(0)
    expect(await readFile(archive, 'utf8')).toBe('previous destination')
    await f.app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, archive)
    await writeFile(join(directory, 'index.js'), hostSource + '// changed after review\n')
    await dialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('Module changed after inspection')
    expect(await readFile(archive, 'utf8')).toBe('previous destination')
    await writeFile(join(directory, 'index.js'), hostSource)
    await dialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText(`Exported to ${archive}`)
    await remote.screenshot({ path: join(evidence, 'exported.png') })
    expect((await readdir(evidence)).filter(name => name.startsWith('.rove-download-'))).toEqual([])
    const extracted = join(root, 'extracted')
    await mkdir(extracted)
    await tar.x({ file: archive, cwd: extracted })
    expect((await readdir(join(extracted, 'package'))).sort()).toEqual(['README.md', 'client.js', 'cordis.patch.yml', 'index.js', 'module.json', 'package.json', 'plugin.js'])
    expect(await readFile(join(extracted, 'package/index.js'), 'utf8')).toBe(hostSource)
    expect(await readFile(join(extracted, 'package/client.js'), 'utf8')).toBe(clientSource)
    expect(JSON.parse(await readFile(join(extracted, 'package/package.json'), 'utf8'))).toMatchObject({ name: '@rove-example/downloaded-counter', version: '1.0.0', dsh: { bundle: { patch: './cordis.patch.yml' } } })
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(module.locator('.module-status')).toHaveText('available')
    await remote.close(); remote = undefined
    await f.stop(); await host.stop(); host = undefined
    await rm(root, { recursive: true, force: true })

    // The receiving application has only the downloaded archive; the Host and
    // its source project no longer exist. Use the original managed installer.
    target = await attachmentFixture(true, (_, response) => response.writeHead(500).end())
    const page = await target.launch()
    const management = target.app.waitForEvent('window')
    await target.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
    const plugins = await management
    await target.app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, archive)
    await plugins.getByRole('button', { name: 'Install from file…', exact: true }).click()
    await expect(plugins.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 120000 })
    await plugins.close()
    await openModules(page)
    const installed = page.getByRole('article', { name: 'Installed module @rove-example/downloaded-counter', exact: true })
    await expect(installed.locator('.module-status')).toHaveText('available')
    await installed.getByRole('button', { name: 'Enable', exact: true }).click()
    const panel = page.getByRole('region', { name: 'Downloaded counter', exact: true })
    await expect(panel.locator('output')).toHaveText('0')
    await panel.getByRole('button', { name: 'Increment downloaded counter', exact: true }).click()
    await expect(panel.locator('output')).toHaveText('1')
    await page.screenshot({ path: join(evidence, 'installed.png') })
    await installed.getByRole('button', { name: 'Disable', exact: true }).click()
    await expect(panel).toHaveCount(0)
    await target.stop()
    const restarted = await target.launch()
    await openModules(restarted)
    await expect(restarted.getByRole('article', { name: 'Installed module @rove-example/downloaded-counter', exact: true }).locator('.module-status')).toHaveText('disabled')
  } catch (error) {
    if (remote && !remote.isClosed()) await remote.screenshot({ path: join(evidence, 'failure.png') }).catch(() => undefined)
    if (host) console.error(host.diagnostics())
    throw error
  } finally {
    try { await f.close() } finally { try { await target?.close() } finally { await host?.stop(); await rm(root, { recursive: true, force: true }) } }
  }
})
