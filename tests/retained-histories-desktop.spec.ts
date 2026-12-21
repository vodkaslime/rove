import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { prepareRetentionLibrary } from './fixtures/retention-library.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { MessageKey } from '../packages/runtime/src/i18n/index.js'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('retained histories are reviewable after moves, preserve latest versions and need a separate automatic opt-in', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-retained-histories-desktop-')), root = join(directory, 'workspace'), profile = join(directory, 'profile')
  const settings = join(profile, 'settings.json'), evidence = test.info().outputPath('evidence')
  for (const path of [root, profile, evidence]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const seed = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(directory, 'seed') })
  const repo = new DocumentRepository(seed.ctx.fs, seed.ctx.attachments, root, () => seed.ctx.sandboxPolicy.resolve())
  const library = await prepareRetentionLibrary(repo, root)
  const nativeReview = await repo.previewHistoryRetention(library.native.path, { olderThanDays: 30, keepLatest: 1 })
  const sourceReview = await repo.previewHistoryRetention(library.markdown, { olderThanDays: 30, keepLatest: 1 })
  await mkdir(join(root, 'Archive'))
  await rename(join(root, library.native.path), join(root, 'Archive/moved.rove.json'))
  await rename(join(root, library.markdown), join(root, 'Archive/moved.md'))
  await repo.saveSourceFile('Notes/still-writing.md', '# Write after cleanup\n', null)
  const listings = await repo.retainedHistories()
  const nativeTitle = listings.entries.find(row => row.namespace === library.namespaces[0])!.title
  const sourceTitle = listings.entries.find(row => row.namespace === library.namespaces[1])!.title
  await seed.dispose()
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const before = { native: await read('Archive/moved.rove.json'), markdown: await read('Archive/moved.md'), asset: await read('Notes/assets/keep.txt') }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const pids: number[] = [], errors: string[] = [], consoleErrors: string[] = []
  const label = (key: MessageKey) => chinese ? zh[key] : key
  const editor = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const preferences = () => page.getByRole('complementary', { name: label('Editor settings'), exact: true })
  const controls = () => page.getByRole('region', { name: label('Automatic cleanup settings'), exact: true })
  const histories = () => controls().getByRole('region', { name: label('Retained version history'), exact: true })
  const review = () => histories().getByRole('region', { name: label('Manage version history'), exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.isVisible()) await maximize.click()
  }
  const openSettings = async () => {
    const actions = editor().getByLabel('Editor actions', { exact: true })
    await (await actions.count() ? actions : editor().getByLabel('Document actions', { exact: true })).click()
    await editor().getByRole('button', { name: 'Editor settings', exact: true }).click()
    await preferences().locator('summary').filter({ hasText: 'Automatic cleanup' }).click()
    await expect(controls().getByRole('button', { name: 'Apply cleanup policy', exact: true })).toBeVisible()
  }
  const openHistories = async () => {
    await controls().locator('summary').filter({ hasText: label('Review retained copies') }).click()
    await controls().locator('summary').filter({ hasText: label('Retained version history') }).click()
    await expect(histories().getByRole('button', { name: label('Reload'), exact: true })).toBeEnabled()
  }
  const selectHistory = async (title: string) => {
    await histories().getByRole('button').filter({ has: page.locator('strong').filter({ hasText: title }) }).click()
    await review().getByLabel('Review versions older than', { exact: true }).selectOption('30')
    await review().getByLabel('Keep latest versions', { exact: true }).fill('1')
    await review().getByRole('button', { name: 'Review old versions', exact: true }).click()
    await expect(review()).toContainText('1 version is protected by this review.')
    await review().getByLabel('Select reviewed versions', { exact: true }).check()
  }
  try {
    await launch(); await openSettings()
    await expect(controls().getByLabel('Include history at all saved locations', { exact: true })).not.toBeChecked()
    await controls().getByLabel('Automatically remove old history versions', { exact: true }).check()
    await controls().getByLabel('History age (days)', { exact: true }).fill('30')
    await controls().getByLabel('Keep latest versions', { exact: true }).fill('1')
    await controls().getByRole('button', { name: 'Apply cleanup policy', exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText('Automatic cleanup finished', { timeout: 20000 })
    for (const path of library.histories.flat()) expect(existsSync(join(root, path))).toBe(true)
    await openHistories(); await selectHistory(nativeTitle)
    await review().getByRole('button', { name: 'Delete selected versions…', exact: true }).click()
    await review().getByRole('button', { name: 'Cancel', exact: true }).click()
    for (const row of nativeReview.entries) expect(existsSync(join(root, row.files[0]!.path))).toBe(true)
    await review().getByRole('button', { name: 'Delete selected versions…', exact: true }).click()
    await review().scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '01-review-moved-native.png') })
    await review().getByRole('button', { name: 'Delete versions permanently', exact: true }).click()
    await expect(review()).toContainText('Removed 3 history versions')
    for (const row of nativeReview.entries) expect(existsSync(join(root, row.files[0]!.path))).toBe(false)
    expect((await readdir(join(root, library.namespaces[0]!))).length).toBe(1)
    await histories().getByRole('button', { name: 'Back to histories', exact: true }).click()
    await selectHistory(sourceTitle)
    const changed = sourceReview.entries[0]!.files[0]!.path, sourceBytes = await read(changed)
    await writeFile(join(root, changed), sourceBytes + ' ')
    await review().getByRole('button', { name: 'Delete selected versions…', exact: true }).click()
    await review().getByRole('button', { name: 'Delete versions permanently', exact: true }).click()
    await expect(review().getByRole('alert')).toContainText('The history selection changed')
    for (const row of sourceReview.entries) expect(existsSync(join(root, row.files[0]!.path))).toBe(true)
    await writeFile(join(root, changed), sourceBytes)
    await controls().locator('summary').filter({ hasText: 'Review retained copies' }).click()
    await controls().getByLabel('Include history at all saved locations', { exact: true }).check()
    await controls().getByRole('button', { name: 'Apply cleanup policy', exact: true }).click()
    await expect.poll(async () => (await readdir(join(root, library.namespaces[1]!))).length).toBe(1)
    await expect(controls().getByRole('status')).toHaveText('Automatic cleanup finished')
    expect(await read('Archive/moved.rove.json')).toBe(before.native); expect(await read('Archive/moved.md')).toBe(before.markdown); expect(await read('Notes/assets/keep.txt')).toBe(before.asset)
    await page.screenshot({ path: join(evidence, '02-all-location-policy.png') })
    await preferences().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText('Notes/still-writing.md', { exact: true }) }).click()
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const text = editor().getByRole('textbox', { name: 'Editor text', exact: true })
    await text.click(); await page.keyboard.press('Control+End')
    await app!.evaluate(({ clipboard }) => clipboard.writeText('\nWriting survives history cleanup.\n')); await page.keyboard.press('Control+v')
    const written = '# Write after cleanup\n\nWriting survives history cleanup.\n'
    await expect.poll(() => read('Notes/still-writing.md')).toBe(written)
    await page.keyboard.press('Control+z'); await expect.poll(() => read('Notes/still-writing.md')).toBe('# Write after cleanup\n')
    await page.keyboard.press('Control+Shift+z'); await expect.poll(() => read('Notes/still-writing.md')).toBe(written)
    await app!.close(); app = undefined
    await launch(); await openSettings()
    await expect(controls().getByLabel('Include history at all saved locations', { exact: true })).toBeChecked()
    expect(await read('Notes/still-writing.md')).toBe(written)
    for (const namespace of library.namespaces) expect((await readdir(join(root, namespace))).length).toBe(1)
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(700, 840) }))
    await openHistories(); await histories().scrollIntoViewIfNeeded()
    await expect(histories()).toContainText(sourceTitle)
    await expect.poll(() => histories().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-retained-chinese-light-narrow.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'evidence.json'), JSON.stringify({ pids, errors, consoleErrors, before, final: { native: await read('Archive/moved.rove.json'), markdown: await read('Archive/moved.md'), asset: await read('Notes/assets/keep.txt'), written: await read('Notes/still-writing.md') }, nativeReview, sourceReview, remaining: await Promise.all(library.namespaces.map(async namespace => ({ namespace, files: await readdir(join(root, namespace)) }))) }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally { await app?.close(); await rm(directory, { recursive: true, force: true }) }
})
