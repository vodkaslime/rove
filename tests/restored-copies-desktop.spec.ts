import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { prepareRestoredCopies } from './fixtures/restored-copies.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('restoration copies support exact downloads, reviewed disposal, independent automatic retention and restart without changing live notes', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-restored-copies-desktop-')), root = join(directory, 'workspace'), profile = join(directory, 'profile')
  const settings = join(profile, 'settings.json'), evidence = test.info().outputPath('evidence')
  for (const path of [root, profile, evidence]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const seed = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(directory, 'seed') })
  const repo = new DocumentRepository(seed.ctx.fs, seed.ctx.attachments, root, () => seed.ctx.sandboxPolicy.resolve())
  const copies = await prepareRestoredCopies(repo, root); await seed.dispose()
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const original = Object.fromEntries(await Promise.all(Object.values(copies).map(async copy => [copy.restoredPath, await read(copy.restoredPath)])))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const pids: number[] = [], errors: string[] = [], consoleErrors: string[] = []
  const t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const editor = () => page.getByRole('region', { name: new RegExp('^(' + t('Document editor') + '|' + t('Text editor') + ')$') })
  const preferences = () => page.getByRole('complementary', { name: t('Editor settings'), exact: true })
  const controls = () => page.getByRole('region', { name: t('Automatic cleanup settings'), exact: true })
  const review = () => controls().getByRole('region', { name: t('Manage document Trash'), exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
  }
  const openSettings = async () => {
    await editor().getByLabel(new RegExp('^(' + t('Editor actions') + '|' + t('Document actions') + ')$')).click()
    await editor().getByRole('button', { name: t('Editor settings'), exact: true }).click()
    await preferences().locator('summary').filter({ hasText: t('Automatic cleanup') }).click()
  }
  const checkCopies = async () => {
    for (const [path, value] of Object.entries(original)) expect(await read(path)).toBe(value)
    expect(await read('Notes/assets/keep.txt')).toBe('Attachment remains after restoration cleanup\n')
  }
  try {
    await launch()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText(copies.clean!.restoredPath, { exact: true }) }).click()
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await openSettings()
    await expect(controls().getByLabel('Automatically remove completed restoration copies', { exact: true })).not.toBeChecked()
    await controls().locator('summary').filter({ hasText: 'Review retained copies' }).click()
    await review().getByLabel('Copies to review', { exact: true }).selectOption('restored')
    await review().getByRole('button', { name: 'Review restoration copies', exact: true }).click()
    await expect(review()).toContainText('Restoration date unavailable')
    const captured = copies['captured-change']!, checkbox = review().getByRole('checkbox', { name: 'Select Trash copy of ' + captured.path, exact: true })
    const row = checkbox.locator('..')
    await expect(row).toContainText('Some retained restoration copies changed or are unavailable.')
    await row.locator('summary').filter({ hasText: 'Download copies' }).focus(); await page.keyboard.press('Enter')
    await writeFile(join(root, captured.base, 'captured.md'), '# Latest captured writing\n')
    await row.getByRole('button', { name: 'Download captured original', exact: true }).click()
    await expect(review().getByRole('alert')).toHaveText('The retained document copy changed. Review it again before downloading.')
    await review().getByRole('button', { name: 'Review restoration copies', exact: true }).click()
    await row.locator('summary').filter({ hasText: 'Download copies' }).click()
    const downloads: Record<string, string> = {}
    for (const [variant, label] of [['original', 'Download original'], ['captured', 'Download captured original'], ['restored', 'Download restored copy']] as const) {
      const target = join(evidence, variant + '.md')
      await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), target))
      await row.getByRole('button', { name: label, exact: true }).click()
      const expected = await read(captured.base + '/' + variant + '.md')
      await expect.poll(() => readFile(target, 'utf8').catch(() => '')).toBe(expected); downloads[variant] = expected
    }
    await row.locator('summary').filter({ hasText: 'Download copies' }).click()
    await row.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '01-restoration-review-dark.png') })
    await checkbox.check(); await review().getByRole('checkbox', { name: 'Select Trash copy of ' + copies.legacy!.path, exact: true }).check()
    await review().getByRole('button', { name: 'Delete selected document copies…', exact: true }).click()
    await expect(review()).toContainText('Current notes stay intact.')
    await review().getByRole('button', { name: 'Delete document copies permanently', exact: true }).click()
    await expect.poll(() => existsSync(join(root, captured.base))).toBe(false)
    expect(existsSync(join(root, copies.legacy!.base))).toBe(false); await checkCopies()
    await controls().locator('summary').filter({ hasText: 'Review retained copies' }).click()
    await controls().getByLabel('Automatically remove completed restoration copies', { exact: true }).check()
    await controls().getByRole('button', { name: 'Apply cleanup policy', exact: true }).click()
    await expect(controls()).toContainText('Completed restorations cleaned: 1.', { timeout: 20000 })
    await expect(controls()).toContainText('Restorations requiring manual review: 1.')
    expect(existsSync(join(root, copies.clean!.base))).toBe(false); await checkCopies()
    await preferences().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await editor().getByRole('textbox', { name: 'Editor text', exact: true }).click(); await page.keyboard.press('Control+End')
    await app!.evaluate(({ clipboard }) => clipboard.writeText('\nStill writing after cleanup.\n')); await page.keyboard.press('Control+v')
    // Existing source bytes stay exact; new lines use this file's CRLF preference.
    const written = original[copies.clean!.restoredPath] + '\r\nStill writing after cleanup.\r\n'
    await expect.poll(() => read(copies.clean!.restoredPath)).toBe(written)
    await page.keyboard.press('Control+z'); await expect.poll(() => read(copies.clean!.restoredPath)).toBe(original[copies.clean!.restoredPath])
    await page.keyboard.press('Control+Shift+z'); await expect.poll(() => read(copies.clean!.restoredPath)).toBe(written)
    original[copies.clean!.restoredPath] = written
    await app!.close(); app = undefined
    const recent = copies.recent!, manifest = JSON.parse(await read(recent.base + '/entry.json'))
    manifest.restore.completedAt = new Date(Date.now() - 90 * 86400000).toISOString()
    await writeFile(join(root, recent.base, 'entry.json'), JSON.stringify(manifest))
    await launch(); await openSettings()
    await expect(controls().getByLabel('Automatically remove completed restoration copies', { exact: true })).toBeChecked()
    expect(existsSync(join(root, recent.base))).toBe(true)
    await expect.poll(() => existsSync(join(root, recent.base)), { timeout: 45000 }).toBe(false); await checkCopies()
    await app!.close(); app = undefined
    const saved = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(saved).find(key => key.endsWith('-retention'))!
    delete saved[namespace].restoredEnabled; delete saved[namespace].restoredDays
    saved[namespace].trashEnabled = true
    await writeFile(settings, JSON.stringify(saved))
    await launch(); await openSettings()
    await expect(controls().getByLabel('Automatically remove old document Trash', { exact: true })).toBeChecked()
    await expect(controls().getByLabel('Automatically remove completed restoration copies', { exact: true })).not.toBeChecked()
    await expect(controls().getByLabel('Days after restoration', { exact: true })).toHaveValue('30')
    await rm(join(root, copies['stage-change']!.base, 'captured.md'))
    const current = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...current, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(700, 840) }))
    await controls().locator('summary').filter({ hasText: t('Review retained copies') }).click()
    await review().getByLabel(t('Copies to review'), { exact: true }).selectOption('restored')
    await review().getByRole('button', { name: t('Review restoration copies'), exact: true }).click()
    await expect(review()).toContainText(copies['stage-change']!.restoredPath)
    await review().locator('summary').filter({ hasText: t('Download copies') }).click()
    await expect(review().getByRole('button', { name: t('Download captured original'), exact: true })).toHaveCount(0)
    await expect(review().getByRole('button', { name: t('Download restored copy'), exact: true })).toBeVisible()
    await review().scrollIntoViewIfNeeded(); await expect.poll(() => review().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-restoration-review-chinese-light.png') }); await checkCopies()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'evidence.json'), JSON.stringify({ pids, errors, consoleErrors, downloads, finalFiles: original, namespace }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally { await app?.close(); await rm(directory, { recursive: true, force: true }) }
})
