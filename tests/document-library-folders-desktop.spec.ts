import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('document library folders configure internally and externally without moving documents or losing their assets and views', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-library-folders-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-library-folders-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Original note', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'original', type: 'paragraph', content: [{ type: 'text', text: 'Original local writing.', styles: {} }] }] }
  const originalBytes = JSON.stringify(original)
  await writeFile(join(root, 'Notes/original.rove.json'), originalBytes)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true, namespace = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => editor().getByRole('navigation', { name: 'Document library', exact: true })
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const prefs = () => editor().getByRole('complementary', { name: 'Editor settings', exact: true })
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    if (first) await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1280, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const terminalTab = page.getByRole('button', { name: 'Close Terminal 1', exact: true })
    if (await terminalTab.isVisible()) await terminalTab.click()
    await expect(title()).toBeEnabled()
  }
  const configureOutside = async (folders: string[]) => {
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    settings[namespace].libraryFolders = folders
    await writeFile(settingsPath, JSON.stringify(settings))
  }
  const noteFiles = async (folder: string) => (await readdir(join(root, folder)).catch(() => [] as string[])).filter(name => name.endsWith('.rove.json')).map(name => folder + '/' + name)
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  try {
    await launch(); await expect(title()).toHaveValue('Original note')
    await action('Editor settings')
    await expect(prefs().getByLabel('Library folders', { exact: true })).toHaveValue('Notes')
    await prefs().getByLabel('Library folders', { exact: true }).fill('Writing/个人\nNotes')
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs().getByRole('status')).toHaveText('Editor preferences applied.')
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    namespace = Object.keys(settings).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(settings[namespace].libraryFolders).toEqual(['Writing/个人', 'Notes'])
    await prefs().evaluate(element => { element.scrollTop = 0 })
    await page!.screenshot({ path: join(artifacts, '01-library-settings-dark.png') })
    await prefs().getByLabel('Library folders', { exact: true }).fill('../escape')
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs().getByRole('alert')).toContainText('valid location')
    expect(JSON.parse(await readFile(settingsPath, 'utf8'))[namespace].libraryFolders).toEqual(['Writing/个人', 'Notes'])
    await prefs().getByRole('button', { name: 'Reload', exact: true }).click()
    await editor().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await editor().getByRole('button', { name: 'New document', exact: true }).click()
    await title().fill('Custom library note')
    await editor().locator('.bn-inline-content').first().fill('Writing in my own folder. 自动保存。')
    await expect.poll(async () => (await noteFiles('Writing/个人')).length).toBe(1)
    const customPath = (await noteFiles('Writing/个人'))[0]!
    await expect.poll(async () => JSON.stringify((await read(customPath)).blocks)).toContain('自动保存')
    expect(await readFile(join(root, 'Notes/original.rove.json'), 'utf8')).toBe(originalBytes)

    const picture = clipboardPng(), transfer = await page!.evaluateHandle(data => {
      const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], 'diagram.png', { type: 'image/png' })); return value
    }, picture.toString('base64'))
    const target = editor().locator('.bn-inline-content').first(), rect = (await target.boundingBox())!
    await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 12, clientY: rect.y + 8 }); await transfer.dispose()
    await expect.poll(async () => (await read(customPath)).blocks.some(block => block.type === 'image' && String(block.props?.url).startsWith('rove-asset:'))).toBe(true)
    const imagePath = documentAsset(String((await read(customPath)).blocks.find(block => block.type === 'image')!.props!.url))!.path
    expect(imagePath.startsWith('Writing/个人/assets/')).toBe(true)
    expect(await readFile(join(root, imagePath))).toEqual(picture)
    const imageLoaded = () => editor().locator('.bn-editor img').evaluateAll(images => images.some(image => (image as HTMLImageElement).naturalWidth > 0))
    await expect.poll(imageLoaded).toBe(true)
    await library().getByLabel('Find a document', { exact: true }).fill('Original local')
    await expect(library().getByRole('button').filter({ has: page!.getByText('Original note', { exact: true }) })).toBeVisible()
    await library().getByLabel('Find a document', { exact: true }).fill('')
    await action('Export document')
    const exportDialog = page!.getByRole('dialog', { name: 'Export document', exact: true }), exportedPath = join(root, '.export.zip')
    await exportDialog.getByLabel('Export format', { exact: true }).selectOption('markdown')
    await app!.browserWindow(page!).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), exportedPath))
    await exportDialog.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect(exportDialog.getByRole('status')).toContainText('package is ready')
    await expect.poll(async () => (await readFile(exportedPath).catch(() => Buffer.alloc(0))).length).toBeGreaterThan(200)
    const archive = readDocumentArchive(new Uint8Array(await readFile(exportedPath)))
    expect(Buffer.from(archive['assets/' + imagePath.split('/').slice(-2).join('/')]!)).toEqual(picture)
    expect(JSON.parse(new TextDecoder().decode(archive['document.rove.json']))).toEqual(await read(customPath))
    await exportDialog.getByRole('button', { name: 'Close document panel', exact: true }).click()

    await action('Editor settings')
    await configureOutside(['From file', 'Writing/个人', 'Notes'])
    await expect(prefs().getByText('Editor settings changed elsewhere. Reload to use the latest values.', { exact: true })).toBeVisible()
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs().getByRole('alert')).toContainText('Reload before trying again')
    await prefs().getByRole('button', { name: 'Reload', exact: true }).click()
    await expect(prefs().getByLabel('Library folders', { exact: true })).toHaveValue('From file\nWriting/个人\nNotes')
    await editor().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await openModules(page!)
    await page!.getByRole('button', { name: 'New module', exact: true }).click()
    await page!.getByText('Start from a template', { exact: true }).click()
    await page!.getByLabel('Module name', { exact: true }).fill('library-preferences')
    await page!.getByLabel('Module template', { exact: true }).selectOption('editor-preferences')
    await page!.getByRole('button', { name: 'Create module', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    const external = page!.getByRole('region', { name: 'Editor preferences', exact: true })
    await external.getByLabel('Editor module', { exact: true }).selectOption({ label: 'text-editor' })
    await external.getByRole('combobox', { name: 'Editor surface', exact: true }).selectOption('documents')
    await external.getByLabel('Library folders', { exact: true }).fill('Elsewhere\nWriting/个人\nNotes')
    await external.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(external.getByRole('status')).toHaveText('Editor preferences applied.')
    expect(JSON.parse(await readFile(settingsPath, 'utf8'))[namespace].libraryFolders).toEqual(['Elsewhere', 'Writing/个人', 'Notes'])
    await selectModule(page!, 'library-preferences')
    await moduleAction(page!, page!.getByRole('article', { name: 'Saved module library-preferences', exact: true }), 'Disable')
    await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await editor().getByRole('button', { name: 'New document', exact: true }).click(); await title().fill('Another destination')
    await expect.poll(async () => (await noteFiles('Elsewhere')).length).toBe(1)
    await action('Import document')
    const importDialog = page!.getByRole('dialog', { name: 'Import document', exact: true })
    await importDialog.getByLabel('Document and attachments', { exact: true }).setInputFiles(exportedPath)
    await expect(importDialog.getByLabel('Import preview')).toContainText('Original block data will be preserved.')
    await importDialog.getByRole('button', { name: 'Import as new document', exact: true }).click()
    await expect(title()).toHaveValue('Custom library note'); await title().fill('Imported copy')
    await expect.poll(async () => (await noteFiles('Elsewhere')).length).toBe(2)
    await expect.poll(async () => (await Promise.all((await noteFiles('Elsewhere')).map(read))).some(note => note.title === 'Imported copy')).toBe(true)
    const imported = (await Promise.all((await noteFiles('Elsewhere')).map(read))).find(note => note.title === 'Imported copy')!
    const importedImage = documentAsset(String(imported.blocks.find(block => block.type === 'image')!.props!.url))!.path
    expect(importedImage.startsWith('Elsewhere/assets/')).toBe(true)
    expect(await readFile(join(root, importedImage))).toEqual(picture)
    await editor().getByRole('tab', { name: 'Custom library note', exact: true }).click()
    await configureOutside(['Elsewhere'])
    await expect(library().getByText('Custom library note', { exact: true })).toHaveCount(0)
    await expect(title()).toHaveValue('Custom library note'); await expect.poll(imageLoaded).toBe(true)
    await page!.screenshot({ path: join(artifacts, '02-retained-document.png') })
    await selectModule(page!, 'Text editor')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click(); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(title()).toHaveValue('Custom library note'); await expect.poll(imageLoaded).toBe(true)
    await app!.close(); app = undefined; await launch()
    await expect(title()).toHaveValue('Custom library note'); await expect.poll(imageLoaded).toBe(true)
    await configureOutside(['Elsewhere', 'Writing/个人', 'Notes'])
    await expect(library().getByText('Custom library note', { exact: true })).toBeVisible()
    expect(await readFile(join(root, imagePath))).toEqual(picture)
    expect(await readFile(join(root, 'Notes/original.rove.json'), 'utf8')).toBe(originalBytes)

    const hiddenFrom = 'Writing/.drafts/guide.md', hiddenTo = 'build/notes/guide.md'
    const hiddenSource = '# Hidden guide\n\n![Diagram](picture.png)\n'
    await mkdir(join(root, 'Writing/.drafts'), { recursive: true })
    await writeFile(join(root, hiddenFrom), hiddenSource)
    await writeFile(join(root, 'Writing/.drafts/picture.png'), picture)
    await writeFile(join(root, 'index.md'), '[Guide](Writing/.drafts/guide.md)\n')
    await configureOutside(['Elsewhere', 'Writing/个人', 'Notes', 'Writing', 'Writing/.drafts', 'build/notes'])
    await library().getByRole('button').filter({ has: page!.getByText(hiddenFrom, { exact: true }) }).click()
    const sourceEditor = () => page!.getByRole('region', { name: 'Text editor', exact: true })
    const sourceAction = async (name: string) => { await sourceEditor().getByLabel('Editor actions', { exact: true }).click(); await sourceEditor().getByRole('button', { name, exact: true }).click() }
    await expect(sourceEditor().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible()
    await sourceAction('Move or rename Markdown')
    const move = page!.getByRole('dialog', { name: 'Move or rename Markdown', exact: true })
    await move.getByLabel('New file location').fill(hiddenTo)
    await move.getByRole('button', { name: 'Preview move', exact: true }).click()
    await expect(move).toContainText('2 affected files')
    await page!.screenshot({ path: join(artifacts, '04-hidden-markdown-move.png') })
    await move.getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(move).toHaveCount(0)
    expect(await readFile(join(root, hiddenTo), 'utf8')).toBe(hiddenSource.replace('picture.png', '../../Writing/.drafts/picture.png'))
    expect(await readFile(join(root, 'index.md'), 'utf8')).toBe('[Guide](build/notes/guide.md)\n')
    expect(await readFile(join(root, hiddenFrom), 'utf8').catch(() => null)).toBe(null)
    await expect.poll(() => sourceEditor().getByRole('img', { name: 'Diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await configureOutside(['Elsewhere', 'Writing/个人', 'Notes'])
    await sourceEditor().getByRole('tab', { name: 'Custom library note', exact: true }).click()
    await app!.close(); app = undefined; await launch()
    await editor().getByRole('tab', { name: 'guide.md', exact: true }).click()
    await sourceAction('File move recovery')
    const recovery = page!.getByRole('dialog', { name: 'File move recovery', exact: true })
    await expect(recovery).toContainText('Move completed')
    await expect(recovery).toContainText(hiddenFrom + ' → ' + hiddenTo)
    await recovery.getByRole('button', { name: 'Close', exact: true }).click()
    await sourceEditor().getByRole('tab', { name: 'Custom library note', exact: true }).click()

    const finalSettings = JSON.parse(await readFile(settingsPath, 'utf8'))
    await writeFile(settingsPath, JSON.stringify({ ...finalSettings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true })
    await chinese.getByLabel('文档操作', { exact: true }).click(); await chinese.getByRole('button', { name: '编辑器设置', exact: true }).click()
    await app!.browserWindow(page!).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 900) }))
    const chinesePrefs = chinese.getByRole('complementary', { name: '编辑器设置', exact: true })
    await expect(chinesePrefs.getByLabel('文档库目录', { exact: true })).toHaveValue('Elsewhere\nWriting/个人\nNotes')
    expect(await chinesePrefs.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page!.screenshot({ path: join(artifacts, '03-library-settings-chinese-light.png') })
    await chinese.getByRole('button', { name: '关闭编辑器面板', exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'verified.json'), JSON.stringify({ customPath, imagePath, settings: finalSettings[namespace].libraryFolders, rootsKeptInPlace: true, moduleRestart: true, appRestart: true, hiddenMarkdownMove: { from: hiddenFrom, to: hiddenTo, recoveryAfterRemovedRootsAndRestart: true } }, null, 2))
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
