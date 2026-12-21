import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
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
test('automatic local retention is opt-in, protects writing and changed copies, persists and runs after restart', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-automatic-retention-desktop-')), root = join(directory, 'workspace'), profile = join(directory, 'profile')
  const settings = join(profile, 'settings.json'), evidence = test.info().outputPath('evidence')
  for (const path of [root, profile, evidence]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const seed = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(directory, 'seed') })
  const repo = new DocumentRepository(seed.ctx.fs, seed.ctx.attachments, root, () => seed.ctx.sandboxPolicy.resolve())
  const library = await prepareRetentionLibrary(repo, root); await seed.dispose()
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const before = { native: await read(library.native.path), markdown: await read(library.markdown), asset: await read('Notes/assets/keep.txt') }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const pids: number[] = [], errors: string[] = [], consoleErrors: string[] = []
  const label = (key: MessageKey) => chinese ? zh[key] : key
  const editor = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const preferences = () => page.getByRole('complementary', { name: label('Editor settings'), exact: true })
  const controls = () => page.getByRole('region', { name: label('Automatic cleanup settings'), exact: true })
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
  try {
    await launch(); await openSettings()
    await expect(controls().getByLabel('Automatically remove old history versions', { exact: true })).not.toBeChecked()
    await expect(controls().getByLabel('Automatically remove old document Trash', { exact: true })).not.toBeChecked()
    await expect(controls().getByRole('status')).toHaveText('Automatic cleanup is off')
    for (const path of library.histories.flat()) expect(existsSync(join(root, path))).toBe(true)
    await controls().getByLabel('Automatically remove old history versions', { exact: true }).check()
    await controls().getByLabel('History age (days)', { exact: true }).fill('30')
    await controls().getByLabel('Keep latest versions', { exact: true }).fill('1')
    await controls().getByLabel('Automatically remove old document Trash', { exact: true }).check()
    await controls().getByLabel('Trash age (days)', { exact: true }).fill('30')
    await controls().getByRole('button', { name: 'Apply cleanup policy', exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText('Automatic cleanup finished', { timeout: 20000 })
    await expect(controls()).toContainText('3 old Trash copies need manual review.')
    await expect(controls()).toContainText('Removed 6 history versions and 2 Trash entries.')
    for (const namespace of library.namespaces) expect((await readdir(join(root, namespace))).filter(name => /^[a-f\d]{64}\.json$/.test(name))).toHaveLength(1)
    for (const name of ['old-native', 'old-markdown']) expect(existsSync(join(root, library.trash[name]!))).toBe(false)
    for (const name of ['legacy-native', 'changed-native', 'changed-markdown', 'recent-native']) expect(existsSync(join(root, library.trash[name]!))).toBe(true)
    expect(await read(library.native.path)).toBe(before.native); expect(await read(library.markdown)).toBe(before.markdown); expect(await read('Notes/assets/keep.txt')).toBe(before.asset)
    await controls().scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '01-automatic-policy-dark.png') })
    await controls().locator('summary').filter({ hasText: 'Review retained copies' }).click()
    const review = controls().getByRole('region', { name: 'Manage document Trash', exact: true })
    await review.getByRole('button', { name: 'Review document Trash', exact: true }).click()
    await expect(review).toContainText('New writing after deletion')
    await controls().locator('summary').filter({ hasText: 'Review retained copies' }).click()
    await preferences().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText(library.markdown, { exact: true }) }).click()
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const text = editor().getByRole('textbox', { name: 'Editor text', exact: true })
    await text.click(); await page.keyboard.press('Control+End')
    await app!.evaluate(({ clipboard }) => clipboard.writeText('\nWriting after cleanup.\n')); await page.keyboard.press('Control+v')
    const written = before.markdown + '\nWriting after cleanup.\n'
    await expect.poll(() => read(library.markdown)).toBe(written)
    await page.keyboard.press('Control+z'); await expect.poll(() => read(library.markdown)).toBe(before.markdown)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(() => read(library.markdown)).toBe(written)
    await app!.close(); app = undefined

    const next = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(directory, 'next-seed') })
    let restartPath: string
    try {
      const repository = new DocumentRepository(next.ctx.fs, next.ctx.attachments, root, () => next.ctx.sandboxPolicy.resolve())
      const note = await repository.create('Old copy on restart'); await repository.trashDocument(note.path, note.version)
      restartPath = '.rove/documents/trash/' + (await repository.trash()).entries.find(entry => entry.documentId === note.document.id)!.key
      const record = JSON.parse(await read(restartPath + '/entry.json')); record.deletedAt = new Date(Date.now() - 90 * 86400000).toISOString()
      await writeFile(join(root, restartPath, 'entry.json'), JSON.stringify(record))
    } finally { await next.dispose() }
    await launch(); await openSettings()
    await expect(controls().getByLabel('Automatically remove old document Trash', { exact: true })).toBeChecked()
    await expect(controls().getByLabel('Keep latest versions', { exact: true })).toHaveValue('1')
    expect(existsSync(join(root, restartPath!))).toBe(true)
    await expect.poll(() => existsSync(join(root, restartPath!)), { timeout: 45000 }).toBe(false)
    await expect(controls().getByRole('status')).toHaveText('Automatic cleanup finished')
    expect(await read(library.markdown)).toBe(written)
    const saved = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(saved).find(key => key.endsWith('-retention'))!
    expect(namespace).toBeTruthy()
    await writeFile(settings, JSON.stringify({ ...saved, [namespace]: { ...saved[namespace], historyDays: 45, trashEnabled: false } }))
    await expect(controls()).toContainText('Editor settings changed elsewhere. Reload to use the latest values.')
    await controls().getByRole('button', { name: 'Apply cleanup policy', exact: true }).click()
    await expect(controls().getByRole('alert')).toBeVisible()
    await controls().getByRole('button', { name: 'Reload', exact: true }).click()
    await expect(controls().getByLabel('History age (days)', { exact: true })).toHaveValue('45')
    await expect(controls().getByLabel('Automatically remove old document Trash', { exact: true })).not.toBeChecked()
    const current = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...current, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(700, 840) }))
    await controls().scrollIntoViewIfNeeded()
    await expect.poll(() => controls().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-policy-chinese-light-narrow.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'evidence.json'), JSON.stringify({ pids, errors, consoleErrors, namespace, original: before, finalMarkdown: await read(library.markdown) }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally { await app?.close(); await rm(directory, { recursive: true, force: true }) }
})
