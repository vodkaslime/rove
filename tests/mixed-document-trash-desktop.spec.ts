import { libraryAction } from './editor-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, open as openFile, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('mixed library selection trashes and restores actual Markdown/native documents with media, guarded drafts and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-mixed-trash-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/mixed-document-trash-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), nativePath = 'Notes/native.rove.json', sourcePath = 'docs/guide.md', restoredPath = 'Archive/guide.md'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native writing', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Keep my native writing.', styles: {} }] }] }
  const nativeBytes = JSON.stringify(native), original = '\ufeff# Markdown guide\r\n\n![Diagram](picture.png)\n\nKeep my source.\r\n', image = clipboardPng()
  await writeFile(join(root, nativePath), nativeBytes); await writeFile(join(root, sourcePath), original); await writeFile(join(root, 'docs/picture.png'), image)
  await writeFile(join(root, 'index.md'), '# Untouched\n[Guide](docs/guide.md)\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  let writer: Awaited<ReturnType<typeof openFile>> | undefined
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const trash = () => shell().getByRole('complementary', { name: 'Document Trash', exact: true })
  const action = async (name: string) => { await shell().getByLabel(/^(Document actions|Editor actions)$/).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1280, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const terminal = page.getByRole('button', { name: 'Close Terminal 1', exact: true })
    if (await terminal.isVisible()) await terminal.click()
    await expect(shell()).toBeVisible()
  }
  const removeDialog = () => page.getByRole('dialog', { name: 'Move selected documents to Trash', exact: true })
  const chooseTrash = async (path: string) => { await trash().getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click() }
  try {
    await launch()
    await row(sourcePath).click(); await expect(shell().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible()
    await row(nativePath).click()
    await libraryAction(page, 'Select documents')
    await library().getByRole('checkbox', { name: 'Select ' + nativePath, exact: true }).check()
    await library().getByLabel('Find a document', { exact: true }).fill('Untouched')
    await expect(library().getByText('0 documents selected', { exact: true })).toBeVisible()
    await library().getByLabel('Find a document', { exact: true }).fill('')
    await library().getByRole('checkbox', { name: 'Select ' + nativePath, exact: true }).check()
    await library().getByRole('checkbox', { name: 'Select ' + sourcePath, exact: true }).check()
    await expect(library().getByText('2 documents selected', { exact: true })).toBeVisible()
    await library().getByRole('button', { name: 'Move selected to Trash', exact: true }).click()
    await expect(removeDialog().getByRole('button', { name: 'Move selected to Trash', exact: true })).toBeEnabled()
    await page.screenshot({ path: join(artifacts, '01-mixed-selection-dark.png') })
    const changed = original + 'Outside addition.\n'
    await writeFile(join(root, sourcePath), changed)
    await removeDialog().getByRole('button', { name: 'Move selected to Trash', exact: true }).click()
    await expect(removeDialog().getByRole('alert')).toContainText('Refresh the document selection')
    expect(await readFile(join(root, nativePath), 'utf8')).toBe(nativeBytes)
    await removeDialog().getByRole('button', { name: 'Refresh selection', exact: true }).click()
    writer = await openFile(join(root, sourcePath), 'r+')
    await removeDialog().getByRole('button', { name: 'Move selected to Trash', exact: true }).click()
    await expect(removeDialog()).toHaveCount(0)
    await expect(trash()).toBeVisible()
    expect(await readFile(join(root, sourcePath), 'utf8').catch(() => null)).toBe(null)
    expect(await readFile(join(root, nativePath), 'utf8').catch(() => null)).toBe(null)
    expect(await readFile(join(root, 'docs/picture.png'))).toEqual(image)
    await expect(shell().getByRole('tab', { name: 'guide.md', exact: true })).toHaveCount(0)
    await expect(shell().getByRole('tab', { name: 'Native writing', exact: true })).toHaveCount(0)
    await library().getByRole('button', { name: 'Done selecting', exact: true }).click()

    const late = '# Later outside write\n'
    await writer.write(late, 0, 'utf8'); await writer.truncate(Buffer.byteLength(late)); await writer.close(); writer = undefined
    await trash().getByRole('button', { name: 'Refresh Trash', exact: true }).click()
    await expect(trash()).toContainText('The captured file contains later outside changes.')
    await chooseTrash(sourcePath)
    const downloaded = join(root, '.captured.md')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), downloaded))
    await trash().getByRole('button', { name: 'Download captured original', exact: true }).click()
    await expect.poll(() => readFile(downloaded, 'utf8').catch(() => null)).toBe(late)
    await writeFile(join(root, sourcePath), '# Occupied\n')
    await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    await expect(trash().getByRole('alert')).toContainText('already exists')
    await trash().getByLabel('Restore location', { exact: true }).fill(restoredPath)
    await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    const restored = changed.replace('picture.png', '../docs/picture.png')
    await expect.poll(() => readFile(join(root, restoredPath), 'utf8').catch(() => null)).toBe(restored)
    expect(await readFile(join(root, sourcePath), 'utf8')).toBe('# Occupied\n')
    expect(await readFile(join(root, 'index.md'), 'utf8')).toBe('# Untouched\n[Guide](docs/guide.md)\n')
    await expect.poll(() => shell().getByRole('img', { name: 'Diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await chooseTrash(nativePath); await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Native writing')
    expect(await readFile(join(root, nativePath), 'utf8')).toBe(nativeBytes)
    await trash().getByRole('button', { name: 'Close document panel', exact: true }).click()

    await row(restoredPath).click()
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const prefs = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await prefs.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs.getByRole('status')).toHaveText('Editor preferences applied.')
    await prefs.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text().press('Control+End'); await page.keyboard.insertText('Manual draft retained.')
    await action('Move to Trash')
    await expect(removeDialog().getByRole('alert')).toContainText('Save or resolve')
    await removeDialog().getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(text()).toContainText('Manual draft retained.')
    expect(await readFile(join(root, restoredPath), 'utf8')).toBe(restored)
    await text().press('Control+z')
    await action('Move to Trash'); await removeDialog().getByRole('button', { name: 'Move selected to Trash', exact: true }).click()
    await expect(removeDialog()).toHaveCount(0); await expect(trash()).toBeVisible()
    await page.screenshot({ path: join(artifacts, '02-source-trash-dark.png') })
    await selectModule(page, 'Text editor')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await action('Document Trash'); await expect(trash()).toContainText(restoredPath)
    await app!.close(); app = undefined; await launch()
    await action('Document Trash'); await chooseTrash(restoredPath)
    await trash().getByRole('button', { name: 'Restore document', exact: true }).click()
    await expect.poll(() => readFile(join(root, restoredPath), 'utf8').catch(() => null)).toBe(restored)
    await expect.poll(() => shell().getByRole('img', { name: 'Diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    const config = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...config, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 900) }))
    const localized = page.getByRole('region', { name: '文本编辑器', exact: true }), localizedTrash = localized.getByRole('complementary', { name: '文档回收站', exact: true })
    await expect(localizedTrash).toBeVisible()
    expect(await localizedTrash.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-trash-chinese-light.png') })
    await localizedTrash.getByRole('button', { name: '关闭文档面板', exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'verified.json'), JSON.stringify({ nativeIdentity: native.id, nativeBytesRetained: true, sourceExact: restored, capturedLateWriteDownloaded: true, mediaBytesRetained: true, staleSelectionRefused: true, manualDraftRetained: true, moduleRestart: true, appRestart: true }, null, 2))
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2)); throw error
  } finally { await writer?.close(); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
