import { moduleAction } from './workbench-actions.js'
import { openModules, selectModule } from './module-manager.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime } from '../packages/runtime/dist/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('installed source follows live package removal and registration without stale module cards', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-export-live-'))
  let app: ElectronApplication | undefined
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  try {
    const source = join(root, 'author')
    const target = join(root, 'target')
    const installed = join(root, 'installed')
    await mkdir(source); await mkdir(target); await mkdir(installed)
    runtime = await createRoveRuntime({ rootDir: source, profile: null })
    // This test spans Host and Client, whose Cordis modules services have
    // separate process contracts despite sharing the Context augmentation key.
    const modules = runtime.ctx.modules as unknown as import('../packages/runtime/dist/modules.js').ModuleRegistry
    await modules.createGenerated({ name: 'shared-note', description: 'Owned by the installed package', template: 'note' })
    const item = await modules.inspect('shared-note')
    const archive = join(root, 'note.tgz')
    await modules.exportPackage(item.key, item.digest, { name: 'rove-shared-note', version: '1.0.0' }, archive)
    await runtime.dispose(); runtime = undefined
    const tar = createRequire(resolve('packages/runtime/package.json'))('tar') as typeof import('../packages/runtime/node_modules/tar/dist/esm/index.js')
    await tar.x({ file: archive, cwd: installed })
    const boot = await import(createRequire(resolve('packages/runtime/package.json')).resolve('@deepseek-ai/dsh-app-boot'))
    const profile = join(root, 'profiles', 'live')
    await boot.healProfilesModuleFallback({ home: root, installAnchor: resolve('apps/desktop/package.json') })
    boot.initProfile(profile, ['@rove/runtime', '@rove/desktop'], 'live')
    const config = join(profile, 'cordis.patch.yml')
    const entries = JSON.stringify([{ insert: [{ id: 'shared-note', name: join(installed, 'package/plugin.js') }] }])
    await writeFile(config, entries)
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: target, ROVE_PLUGIN_PROFILE: profile, ROVE_MODEL: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR; delete env.ROVE_PLUGIN_DEV; delete env.ROVE_PLUGIN_CONFIG; delete env.ROVE_CONFIG_PATCH
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await openModules(page)
    const installedModule = (await page.evaluate(() => window.rove.state())).modules.find(module => module.packageName === 'rove-shared-note')!
    await selectModule(page, installedModule.displayName ?? installedModule.name)
    const card = page.getByRole('article', { name: 'Installed module rove-shared-note', exact: true })
    await expect(card.locator('.module-status')).toHaveText('available')
    await card.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(card.locator('.module-status')).toHaveText('active')
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).views.some(view => view.module === 'shared-note'))).toBe(true)
    const runId = (await page.evaluate(() => window.rove.state())).modules.find(module => module.packageName === 'rove-shared-note')!.runId
    const exportedDirectory = join(root, 'shared-modules', ...Array.from({ length: 4 }, (_, index) => `saved-tools-${index}-` + 'a'.repeat(65)))
    await mkdir(exportedDirectory, { recursive: true })
    const exported = join(exportedDirectory, 'shared-note.tgz')
    await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' }) })
    await moduleAction(page, card, 'Export plugin')
    const exportDialog = page.getByRole('dialog', { name: 'Export plugin', exact: true })
    await expect(exportDialog.getByLabel('Package name', { exact: true })).toBeFocused()
    await exportDialog.getByLabel('Package name', { exact: true }).press('Enter')
    await expect(exportDialog.getByRole('button', { name: 'Export package…', exact: true })).toBeEnabled()
    await expect(exportDialog.getByRole('status')).toHaveCount(0)
    await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, exported)
    await exportDialog.getByRole('button', { name: 'Export package…', exact: true }).click()
    await expect(exportDialog.getByRole('status')).toContainText(`Exported to ${exported}`)
    for (const [width, height] of [[1100, 720], [560, 480]]) {
      await page.setViewportSize({ width, height })
      await page.screenshot({ path: test.info().outputPath(`export-${width}.png`) })
      await expect(exportDialog.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 })
      await expect(exportDialog.getByRole('button', { name: 'Export package…', exact: true })).toBeInViewport({ ratio: 1 })
      expect(await exportDialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
      await exportDialog.getByText('Sharing details', { exact: true }).click()
      await page.screenshot({ path: test.info().outputPath(`export-details-${width}.png`) })
      await expect(exportDialog.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 })
      await expect(exportDialog.getByRole('heading', { name: 'Export shared-note', exact: true })).toBeInViewport({ ratio: 1 })
      await exportDialog.getByText('Sharing details', { exact: true }).click()
    }
    await page.keyboard.press('Escape')
    await expect(exportDialog).toHaveCount(0)
    await expect(card.getByRole('button', { name: 'Actions for shared-note', exact: true })).toBeFocused()
    const exportedContents = join(root, 'exported'); await mkdir(exportedContents)
    await tar.x({ file: exported, cwd: exportedContents })
    expect(await readFile(join(exportedContents, 'package/index.js'), 'utf8')).toBe(item.source)
    expect((await page.evaluate(() => window.rove.state())).modules.find(module => module.packageName === 'rove-shared-note')!.runId).toBe(runId)
    await page.setViewportSize({ width: 1100, height: 720 })
    await writeFile(config, '[]\n')
    await expect(card).toHaveCount(0)
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).views.some(view => view.module === 'shared-note'))).toBe(false)
    // Separate editor saves beyond the original Chokidar change-throttle window.
    await delay(150)
    await writeFile(config, entries)
    await expect(card.locator('.module-status')).toHaveText('available')
    await moduleAction(page, card, 'Review source')
    const review = page.getByRole('dialog', { name: 'Review module', exact: true })
    await review.getByRole('button', { name: 'Run module', exact: true }).click()
    await expect(card.locator('.module-status')).toHaveText('active')
  } finally { await app?.close(); await runtime?.dispose(); await rm(root, { recursive: true, force: true }) }
})
