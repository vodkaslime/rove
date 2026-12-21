import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { libraryFilters, openSourceFile } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('new Markdown notes write locally without a destination prompt and retain media, preferences and drafts through restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-create-')), profile = join(root, '.profile')
  const artifacts = await mkdtemp(resolve('.artifacts/markdown-create-desktop-')), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(join(root, 'Notes/Nested'), { recursive: true }); await mkdir(join(root, 'Notes/Locked'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '# Existing note\r\n\nKeep exact bytes.\r\n'
  await writeFile(join(root, 'Notes/Untitled.md'), original)
  const now = new Date().toISOString()
  await writeFile(join(root, 'Notes/welcome.rove.json'), JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Welcome', createdAt: now, updatedAt: now,
    tags: [], properties: {}, blocks: [{ id: 'welcome', type: 'paragraph', content: [{ type: 'text', text: 'Native writing stays here.', styles: {} }] }] }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, phase = 'startup'
  const errors: string[] = [], consoleErrors: string[] = [], pids: number[] = []
  const native = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const text = () => source().getByRole('textbox', { name: 'Editor text', exact: true })
  const disk = (path: string) => readFile(join(root, path), 'utf8')
  const action = async (name: string, document = false) => {
    phase = name
    const owner = document ? native() : source()
    await owner.getByLabel(document ? 'Document actions' : 'Editor actions', { exact: true }).click()
    await owner.getByRole('button', { name, exact: true }).click()
  }
  const plus = () => source().locator('[data-editor-toolbar]').getByRole('button', { name: 'New Markdown note', exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!)
    page = await app.firstWindow(); page.on('pageerror', error => { const detail = phase + ': ' + (error.stack || error.message); errors.push(detail); console.error(detail) }); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    if (first) { await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready'); await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click() }
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 900)))
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  try {
    await launch()
    await expect(native().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Welcome')
    await action('New Markdown note', true)
    await expect(text()).toBeFocused(); await expect(source().getByLabel('Markdown view', { exact: true })).toHaveValue('live')
    expect(await disk('Notes/Untitled 2.md')).toBe(''); await expect(page.getByRole('dialog')).toHaveCount(0)
    await text().fill('# Quick note\n\nWrite without choosing a path. 自动保存。\n')
    await expect.poll(() => disk('Notes/Untitled 2.md')).toBe('# Quick note\n\nWrite without choosing a path. 自动保存。\n')
    const bytes = clipboardPng(), imagePath = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/sketch.png'
    await text().press('Control+End')
    const chooser = page.waitForEvent('filechooser'); await action('Insert attachments')
    await (await chooser).setFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: bytes })
    await expect.poll(() => disk('Notes/Untitled 2.md')).toContain('sketch.png')
    expect(await readFile(join(root, imagePath))).toEqual(bytes)
    await expect.poll(() => source().getByRole('img', { name: 'sketch.png', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    const withImage = await disk('Notes/Untitled 2.md')
    await page.screenshot({ path: join(artifacts, '01-local-markdown-dark.png') })

    // The context plus creates the same format; the previous buffer keeps undo.
    await plus().click(); await expect(text()).toBeFocused(); expect(await disk('Notes/Untitled 3.md')).toBe('')
    await text().fill('Close immediately after typing.')
    await source().getByRole('button', { name: 'Close document Notes/Untitled 3.md', exact: true }).click()
    await expect.poll(() => disk('Notes/Untitled 3.md')).toBe('Close immediately after typing.')
    await expect(page.getByRole('dialog', { name: 'Close unsaved document?', exact: true })).toHaveCount(0)
    await source().getByRole('tab', { name: 'Untitled 2.md', exact: true }).click()
    await text().press('Control+z'); await expect.poll(() => disk('Notes/Untitled 2.md')).not.toContain('sketch.png')
    await text().press('Control+Shift+z'); await expect.poll(() => disk('Notes/Untitled 2.md')).toBe(withImage)

    const library = source().getByRole('navigation', { name: 'Document library', exact: true })
    await libraryFilters(page)
    await library.getByLabel('Folder', { exact: true }).selectOption('Notes/Nested')
    await plus().click(); await expect(library).not.toBeVisible(); await expect(text()).toBeFocused(); expect(await disk('Notes/Nested/Untitled.md')).toBe('')
    await text().fill('Selected folder note.'); await expect.poll(() => disk('Notes/Nested/Untitled.md')).toBe('Selected folder note.')
    await libraryFilters(page)
    await library.getByLabel('Folder', { exact: true }).selectOption('Notes/Locked')
    await chmod(join(root, 'Notes/Locked'), 0o555)
    await plus().click(); await expect(source().getByRole('alert')).toHaveCount(1)
    await expect(source().getByRole('alert')).toContainText('Check write permissions and retry.')
    await expect(source().getByRole('button', { name: /^(Retry file save|Retry save|Save a separate copy)$/ })).toHaveCount(0)
    expect(await readdir(join(root, 'Notes/Locked'))).toEqual([]); await expect(text()).toContainText('Selected folder note.')
    await page.screenshot({ path: join(artifacts, '02-creation-permission-failure.png') })
    await source().getByRole('button', { name: 'Dismiss', exact: true }).click(); await expect(source().getByRole('alert')).toHaveCount(0)
    await chmod(join(root, 'Notes/Locked'), 0o755)
    await plus().click(); await expect(text()).toBeFocused(); expect(await disk('Notes/Locked/Untitled.md')).toBe('')
    await text().fill('Retry succeeded.'); await expect.poll(() => disk('Notes/Locked/Untitled.md')).toBe('Retry succeeded.')
    await libraryFilters(page)
    await library.getByLabel('Folder', { exact: true }).selectOption('')
    await source().getByRole('button', { name: 'Close document library', exact: true }).click()

    await action('Editor settings')
    await expect(source().getByLabel('Editor actions', { exact: true }).locator('..')).toHaveJSProperty('open', false)
    const preferences = source().getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.getByLabel('Library folders', { exact: true }).fill('Writing/个人\nNotes')
    await preferences.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(preferences.getByRole('status')).toHaveText('Editor preferences applied.')
    await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await plus().click(); await expect(text()).toBeFocused(); expect(await disk('Writing/个人/Untitled.md')).toBe('')
    await text().fill('Explicit manual preference retains this draft.')
    await expect(source().getByText('Draft kept on this device.', { exact: true })).toBeVisible()
    expect(await disk('Writing/个人/Untitled.md')).toBe('')
    await action('New code file'); await text().fill('A separate unnamed code draft.')
    await expect(source().getByRole('tab').and(source().getByTitle('Untitled', { exact: true }))).toHaveAttribute('aria-selected', 'true')
    phase = 'module restart'
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(text()).toContainText('A separate unnamed code draft.')
    await source().getByRole('tab').and(source().getByTitle('Writing/个人/Untitled.md', { exact: true })).click()
    await expect(text()).toContainText('Explicit manual preference retains this draft.')
    expect(await disk('Writing/个人/Untitled.md')).toBe('')
    await action('Editor settings')
    await preferences.getByLabel('Automatically save workspace files', { exact: true }).check()
    await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(preferences.getByRole('status')).toHaveText('Editor preferences applied.')
    await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await expect.poll(() => disk('Writing/个人/Untitled.md')).toBe('Explicit manual preference retains this draft.')
    await openSourceFile(page, 'Notes/Untitled 2.md')
    await text().press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.insertText('Exit immediately.')
    phase = 'application restart'; await app!.close(); app = undefined
    expect(await disk('Notes/Untitled 2.md')).toBe(withImage + '\nExit immediately.')
    await launch(); await expect(text()).toContainText('Exit immediately.')
    await expect(source().getByRole('img', { name: 'sketch.png', exact: true })).toBeVisible()
    expect(await disk('Notes/Untitled.md')).toBe(original)

    phase = 'Chinese/light/narrow'; const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(540, 780) }))
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await localized.locator('[data-editor-toolbar]').getByRole('button', { name: zh['New Markdown note'], exact: true }).click()
    const writing = localized.getByRole('textbox', { name: zh['Editor text'], exact: true })
    await expect(writing).toBeFocused(); expect(await disk('Writing/个人/未命名.md')).toBe('')
    await writing.fill('# 本地笔记\n\n新建即可写作。')
    await expect.poll(() => disk('Writing/个人/未命名.md')).toBe('# 本地笔记\n\n新建即可写作。')
    await expect.poll(() => localized.locator('[data-editor-toolbar]').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-local-markdown-chinese-light-narrow.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ pids, original, withImage, imagePath, errors, consoleErrors, viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight })) }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await chmod(join(root, 'Notes/Locked'), 0o755).catch(() => {})
    try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
  }
})
