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
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('mixed library moves retain live views, peer links, media, exact source and recoverable originals through restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-library-moves-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-library-moves-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), nativePath = 'Notes/native.rove.json', destination = 'Notes/Archive'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native writing', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'paragraph', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId('docs/a.md') }), content: [{ type: 'text', text: 'Read A.', styles: {} }] }] }] }
  const original = '\ufeff# A\r\n\n[B](b.md)\n\n![Diagram](picture.png)\n\nKeep my source.\r\n', peer = '# B\n[Native](../Notes/native.rove.json) [A](a.md)\n', image = clipboardPng()
  await writeFile(join(root, nativePath), JSON.stringify(native)); await writeFile(join(root, 'docs/a.md'), original); await writeFile(join(root, 'docs/b.md'), peer)
  await writeFile(join(root, 'docs/picture.png'), image); await writeFile(join(root, 'index.md'), '# Index\n[A](docs/a.md)\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, writer: Awaited<ReturnType<typeof openFile>> | undefined
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const action = async (name: string) => { await shell().getByLabel(/^(Document actions|Editor actions)$/).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const move = () => page.getByRole('dialog', { name: 'Move selected documents', exact: true })
  const recovery = () => page.getByRole('dialog', { name: 'File move recovery', exact: true })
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
  const select = async (paths: string[]) => {
    await libraryAction(page, 'Select documents')
    for (const path of paths) await library().getByRole('checkbox', { name: 'Select ' + path, exact: true }).check()
    await library().getByRole('button', { name: 'Move selected…', exact: true }).click()
  }
  try {
    await launch()
    await row('docs/a.md').click(); await expect(shell().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible(); await action('Add to favorites')
    await row('docs/b.md').click(); await row(nativePath).click()
    await select([nativePath, 'docs/a.md', 'docs/b.md'])
    await move().getByLabel('Destination folder', { exact: true }).fill(destination)
    await move().getByRole('button', { name: 'Preview move', exact: true }).click()
    await expect(move().getByRole('button', { name: 'Move and update links', exact: true })).toBeEnabled()
    await page.screenshot({ path: join(artifacts, '01-mixed-review-dark.png') })
    await writeFile(join(root, 'index.md'), '# Index\n[A](docs/a.md)\nOutside update.\n')
    await move().getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(move().getByRole('alert')).toContainText('Refresh the move preview')
    expect(await readFile(join(root, 'docs/a.md'), 'utf8')).toBe(original)
    expect(JSON.parse(await readFile(join(root, nativePath), 'utf8')).id).toBe(native.id)
    await move().getByRole('button', { name: 'Preview move', exact: true }).click()
    writer = await openFile(join(root, 'docs/a.md'), 'r+')
    await move().getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(move()).toHaveCount(0)
    const movedSource = original.replace('(picture.png)', '(../../docs/picture.png)')
    expect(await readFile(join(root, destination, 'a.md'), 'utf8')).toBe(movedSource)
    expect(await readFile(join(root, destination, 'b.md'), 'utf8')).toBe(peer.replace('../Notes/native.rove.json', 'native.rove.json'))
    expect(await readFile(join(root, 'index.md'), 'utf8')).toBe('# Index\n[A](Notes/Archive/a.md)\nOutside update.\n')
    const movedNative = JSON.parse(await readFile(join(root, destination, 'native.rove.json'), 'utf8')) as NoteDocument
    expect(movedNative.id).toBe(native.id); expect(JSON.stringify(movedNative)).toContain(documentLink({ documentId: libraryFileId(destination + '/a.md') }))
    for (const path of [nativePath, 'docs/a.md', 'docs/b.md']) expect(await readFile(join(root, path)).catch(() => null)).toBe(null)
    expect(await readFile(join(root, 'docs/picture.png'))).toEqual(image)
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Native writing')
    await expect(shell().getByRole('tab', { name: 'b.md', exact: true })).toHaveAttribute('title', destination + '/b.md')
    await library().getByRole('button', { name: 'Done selecting', exact: true }).click()
    await shell().getByRole('tab', { name: 'a.md', exact: true }).click()
    await expect(shell().getByRole('alert')).toHaveCount(0)
    await expect.poll(() => shell().getByRole('img', { name: 'Diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await action('Remove from favorites')
    await text().press('Control+End'); await page.keyboard.insertText('Continue after move.')
    await expect.poll(() => readFile(join(root, destination, 'a.md'), 'utf8')).toContain('Continue after move.')
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, destination, 'a.md'), 'utf8')).toBe(movedSource)
    const late = '# Later outside write\n'
    await writer.write(late, 0, 'utf8'); await writer.truncate(Buffer.byteLength(late)); await writer.close(); writer = undefined
    await action('File move recovery'); await recovery().getByRole('button').filter({ hasText: '3 documents' }).click()
    const sourceOriginal = recovery().getByRole('listitem').filter({ has: page.getByText('docs/a.md', { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Download captured original', exact: true }) })
    const capturedPath = join(root, '.captured.md')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), capturedPath))
    await sourceOriginal.getByRole('button', { name: 'Download captured original', exact: true }).click()
    await expect.poll(() => readFile(capturedPath, 'utf8').catch(() => null)).toBe(late)
    expect(await readFile(join(root, destination, 'a.md'), 'utf8')).toBe(movedSource)
    await page.screenshot({ path: join(artifacts, '02-recovery-dark.png') })
    await recovery().getByRole('button', { name: 'Close', exact: true }).click()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(text()).toContainText('Keep my source.')
    await app!.close(); app = undefined; await launch()
    await expect(text()).toContainText('Keep my source.')
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const prefs = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await prefs.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(prefs.getByRole('status')).toHaveText('Editor preferences applied.')
    await prefs.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text().press('Control+End'); await page.keyboard.insertText('Manual draft retained.')
    await shell().getByRole('tab', { name: 'b.md', exact: true }).click()
    await select([destination + '/a.md']); await move().getByLabel('Destination folder', { exact: true }).fill('Notes/More')
    await move().getByRole('button', { name: 'Preview move', exact: true }).click()
    await expect(move().getByRole('alert')).toContainText('Save or resolve')
    await move().getByRole('button', { name: 'Cancel', exact: true }).click(); await library().getByRole('button', { name: 'Done selecting', exact: true }).click()
    await shell().getByRole('tab', { name: /a\.md$/ }).click(); await expect(text()).toContainText('Manual draft retained.')
    await expect(shell().getByRole('alert')).toHaveCount(0)
    expect(await readFile(join(root, destination, 'a.md'), 'utf8')).toBe(movedSource)
    await text().press('Control+z')
    await row('index.md').click(); await action('Move or rename Markdown')
    const single = page.getByRole('dialog', { name: 'Move or rename Markdown', exact: true })
    await single.getByLabel('New file location', { exact: true }).fill(destination + '/index.md')
    await single.getByRole('button', { name: 'Preview move', exact: true }).click()
    await single.getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(single).toHaveCount(0)
    expect(await readFile(join(root, destination, 'index.md'), 'utf8')).toBe('# Index\n[A](a.md)\nOutside update.\n')
    expect(await readFile(join(root, 'index.md')).catch(() => null)).toBe(null)
    await action('File move recovery')
    await expect(recovery().getByRole('button').filter({ hasText: 'index.md → Notes/Archive/index.md' })).toBeVisible()
    await expect(recovery().getByRole('button').filter({ hasText: '3 documents' })).toBeVisible()
    const config = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...config, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 900) }))
    const localized = page.getByRole('dialog', { name: '文件移动恢复', exact: true })
    await expect(localized).toBeVisible(); await localized.getByRole('button').filter({ hasText: '3 篇文档' }).click()
    expect(await localized.evaluate(element => element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-recovery-chinese-light.png') })
    await localized.getByRole('button', { name: '关闭', exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'verified.json'), JSON.stringify({ nativeIdentity: native.id, exactSource: movedSource, peerAndIncomingLinks: true, mediaBytesRetained: true, staleReviewRefused: true, capturedLateWriteDownloaded: true, movedViewsEditable: true, hiddenManualDraftRetained: true, combinedSingleAndBatchRecovery: true, moduleRestart: true, appRestart: true }, null, 2))
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2)); throw error
  } finally { await writer?.close(); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
