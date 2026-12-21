import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { libraryFilters } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('creation follows mixed-library folders and root while native tabs retain identifiable documents and writing', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-creation-context-')), profile = join(root, '.profile')
  const artifacts = await mkdtemp(resolve('.artifacts/creation-context-desktop-')), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(join(root, 'Notes/Left'), { recursive: true }); await mkdir(join(root, 'Notes/Right'))
  await mkdir(join(root, 'Guides/深入'), { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, 'Guides/深入/existing.md'), '# Existing guide\n')
  await writeFile(join(root, 'README.md'), '# Workspace notes\n')
  const title = 'A useful guide to writing with local documents', now = new Date().toISOString()
  for (const side of ['Left', 'Right']) {
    const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: now, updatedAt: now,
      tags: [], properties: {}, blocks: [{ id: side, type: 'paragraph', content: [{ type: 'text', text: side + ' original content.', styles: {} }] }] }
    await writeFile(join(root, `Notes/${side}/guide.rove.json`), JSON.stringify(note))
  }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const pids: number[] = [], errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const source = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const folder = () => library().getByLabel('Folder', { exact: true })
  const disk = async (path: string) => readFile(join(root, path), 'utf8').catch(error => { if (error.code === 'ENOENT') return null; throw error })
  const action = async (name: string) => {
    await shell().getByLabel(await source().count() ? 'Editor actions' : 'Document actions', { exact: true }).click()
    await shell().getByRole('button', { name, exact: true }).click()
  }
  const choose = async (path: string) => {
    await libraryFilters(page); await folder().selectOption('')
    await library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1440, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  try {
    await launch(); await libraryFilters(page); await folder().selectOption('Guides/深入')
    await action('New Markdown note')
    await expect.poll(() => disk('Guides/深入/Untitled.md')).toBe('')
    expect(await disk('Notes/Untitled.md')).toBeNull(); await expect(source()).toBeFocused()
    await source().fill('# Nested note\n\nKeep this exact text.\n')
    await expect.poll(() => disk('Guides/深入/Untitled.md')).toBe('# Nested note\n\nKeep this exact text.\n')
    await source().press('Control+z'); await expect.poll(() => disk('Guides/深入/Untitled.md')).toBe('')
    await source().press('Control+Shift+z'); await expect.poll(() => disk('Guides/深入/Untitled.md')).toContain('Keep this exact text.')
    await expect(folder()).toHaveValue('Guides/深入')
    await folder().selectOption('Guides'); await shell().locator('[data-editor-toolbar]').getByRole('button', { name: 'New Markdown note', exact: true }).click()
    await expect(shell().getByRole('tab').and(shell().getByTitle('Guides/Untitled.md', { exact: true }))).toHaveAttribute('aria-selected', 'true')
    await expect(source()).toBeFocused()
    await source().fill('Parent directory note.'); await expect.poll(() => disk('Guides/Untitled.md')).toBe('Parent directory note.')
    await folder().selectOption('.'); await expect(folder()).toHaveValue('.')
    await shell().locator('[data-editor-toolbar]').getByRole('button', { name: 'New Markdown note', exact: true }).click()
    await expect(shell().getByRole('tab').and(shell().getByTitle('Untitled.md', { exact: true }))).toHaveAttribute('aria-selected', 'true')
    await expect(source()).toBeFocused()
    await source().fill('Workspace root note.'); await expect.poll(() => disk('Untitled.md')).toBe('Workspace root note.')
    await expect(folder()).toHaveValue('.'); await expect(shell().getByRole('tab', { name: 'Untitled.md · .', exact: true })).toHaveAttribute('aria-selected', 'true')
    const bytes = clipboardPng(), asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/root.png'
    await source().press('Control+End'); await source().press('Enter')
    const chooser = page.waitForEvent('filechooser'); await action('Insert attachments')
    await (await chooser).setFiles({ name: 'root.png', mimeType: 'image/png', buffer: bytes })
    await expect.poll(() => disk('Untitled.md')).toContain('root.png')
    expect(await readFile(join(root, asset))).toEqual(bytes)
    const rootText = await disk('Untitled.md')
    await expect.poll(() => shell().getByRole('img', { name: 'root.png', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await source().press('Control+z'); await expect.poll(() => disk('Untitled.md')).not.toContain('root.png')
    await source().press('Control+Shift+z'); await expect.poll(() => disk('Untitled.md')).toBe(rootText)
    await shell().locator('[data-editor-toolbar]').getByRole('button', { name: 'New Markdown note', exact: true }).click()
    await expect(shell().getByRole('tab').and(shell().getByTitle('Untitled 2.md', { exact: true }))).toHaveAttribute('aria-selected', 'true')
    await expect(source()).toBeFocused()
    await source().fill('Root collision gets another name.'); await expect.poll(() => disk('Untitled 2.md')).toBe('Root collision gets another name.')
    await page.screenshot({ path: join(artifacts, '01-root-creation-dark.png') })

    await choose('Notes/Left/guide.rove.json'); await choose('Notes/Right/guide.rove.json')
    const left = shell().getByRole('tab', { name: title + ' · Notes/Left', exact: true })
    const right = shell().getByRole('tab', { name: title + ' · Notes/Right', exact: true })
    await expect(left).toHaveAttribute('title', title + '\nNotes/Left/guide.rove.json')
    await expect(right).toHaveAttribute('title', title + '\nNotes/Right/guide.rove.json')
    await left.click(); await shell().locator('[data-id=Left] .bn-inline-content').fill('Left keeps its own edit.')
    await expect.poll(() => disk('Notes/Left/guide.rove.json')).toContain('Left keeps its own edit.')
    await left.focus(); await left.press('ArrowRight'); await expect(right).toBeFocused()
    await expect(shell().locator('[data-id=Right] .bn-inline-content')).toHaveText('Right original content.')
    await expect(right).toHaveAttribute('aria-disabled', 'false')
    await right.press('ArrowLeft'); await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+z')
    await expect.poll(() => disk('Notes/Left/guide.rove.json')).toContain('Left original content.')
    await page.keyboard.press('Control+Shift+z'); await expect.poll(() => disk('Notes/Left/guide.rove.json')).toContain('Left keeps its own edit.')
    await page.screenshot({ path: join(artifacts, '02-native-tabs-dark.png') })
    await libraryFilters(page); await folder().selectOption('Guides')
    const nativePlus = shell().locator('[data-editor-toolbar]').getByRole('button', { name: 'New document', exact: true })
    await expect(nativePlus).toHaveAttribute('title', 'New document in Notes')
    await nativePlus.click(); await expect(folder()).toHaveValue('Notes')
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Untitled')
    expect((await readdir(join(root, 'Notes'))).filter(path => path.endsWith('.rove.json'))).toHaveLength(1)
    expect((await readdir(join(root, 'Guides'))).some(path => path.endsWith('.rove.json'))).toBe(false)

    await choose('Untitled.md')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(source()).toContainText('Workspace root note.')
    await app!.close(); app = undefined; await launch(); await expect(source()).toContainText('Workspace root note.')
    await expect.poll(() => shell().getByRole('img', { name: 'root.png', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    expect(await disk('Untitled.md')).toBe(rootText); expect(await readFile(join(root, asset))).toEqual(bytes)
    expect(await disk('Guides/深入/Untitled.md')).toBe('# Nested note\n\nKeep this exact text.\n')
    expect(await disk('Guides/Untitled.md')).toBe('Parent directory note.')
    expect(await disk('README.md')).toBe('# Workspace notes\n')
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(1040, 800) }))
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await localized.getByRole('button', { name: zh['Toggle document library'], exact: true }).click()
    const localLibrary = localized.getByRole('navigation', { name: zh['Document library'], exact: true })
    await localLibrary.getByRole('button', { name: zh['Search filters'], exact: true }).click()
    await localLibrary.getByLabel(zh['Folder'], { exact: true }).selectOption('.')
    await localLibrary.getByRole('button', { name: zh['Close document library'], exact: true }).click()
    await localized.locator('[data-editor-toolbar]').getByRole('button', { name: zh['New Markdown note'], exact: true }).click()
    const writing = localized.getByRole('textbox', { name: zh['Editor text'], exact: true })
    await expect(writing).toBeFocused(); await writing.fill('在工作区根目录继续写作。')
    await expect.poll(() => disk('未命名.md')).toBe('在工作区根目录继续写作。')
    expect(await localized.locator('[data-editor-toolbar]').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-root-creation-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ pids, errors, consoleErrors, rootNote: await disk('Untitled.md'), nestedNote: await disk('Guides/深入/Untitled.md') }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    if (page && !page.isClosed()) await writeFile(join(artifacts, 'focus.json'), JSON.stringify(await page.evaluate(() => ({ active: document.activeElement?.outerHTML })), null, 2)).catch(() => {})
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ pids, errors, consoleErrors }, null, 2)); throw error
  } finally { console.log('Creation context evidence: ' + artifacts); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
