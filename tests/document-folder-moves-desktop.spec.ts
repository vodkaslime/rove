import { libraryAction, libraryFilters } from './editor-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { chmod, mkdtemp, mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('whole folder moves retain actual resources, settings, editing, originals and restarts through the contextual library action', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-folder-moves-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-folder-moves-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes/nested'), { recursive: true }); await mkdir(join(root, 'Notes/empty/deeper'), { recursive: true }); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), picture = clipboardPng(), digest = createHash('sha256').update(picture).digest('hex'), asset = 'Notes/assets/' + digest + '/picture.png'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), picture)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Folder writing', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'text', type: 'paragraph', content: [{ type: 'text', text: 'Keep writing after moving.', styles: {} }] }, { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fpng', name: 'picture.png', alt: 'Folder picture', previewWidth: 200 } }] }
  const source = '\ufeff# A\r\n\n[Peer](b.md)\n\n![Diagram](../assets/' + digest + '/picture.png)\n\nKeep my exact source.\r\n', binary = Buffer.from([0, 255, 2, 4, 0]), script = '#!/bin/sh\nexit 0\n'
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native)); await writeFile(join(root, 'Notes/nested/a.md'), source)
  await writeFile(join(root, 'Notes/nested/b.md'), '# B\n[A](a.md)\n'); await writeFile(join(root, 'Notes/data.bin'), binary)
  await writeFile(join(root, 'Notes/run.sh'), script); await chmod(join(root, 'Notes/run.sh'), 0o751)
  await writeFile(join(root, 'index.md'), '# Index\n[A](Notes/nested/a.md)\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, writer: Awaited<ReturnType<typeof open>> | undefined
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const move = () => page.getByRole('dialog', { name: 'Move folder', exact: true })
  const recovery = () => page.getByRole('dialog', { name: 'File move recovery', exact: true })
  const action = async (name: string) => { await shell().getByLabel(/^(Document actions|Editor actions)$/).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1280, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const terminal = page.getByRole('button', { name: 'Close Terminal 1', exact: true }); if (await terminal.isVisible()) await terminal.click()
    await expect(shell()).toBeVisible()
  }
  try {
    await launch()
    await row('Notes/nested/a.md').click(); await expect(shell().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible()
    await row('Notes/nested/b.md').click(); await row('Notes/native.rove.json').click()
    await expect(shell().getByRole('img', { name: 'Folder picture', exact: true })).toBeVisible()
    await libraryFilters(page)
    await library().getByRole('combobox', { name: 'Folder', exact: true }).selectOption('Notes')
    await libraryAction(page, 'Move folder…')
    await move().getByLabel('New folder location', { exact: true }).fill('Writing')
    await move().getByRole('button', { name: 'Preview move', exact: true }).click()
    await expect(move().getByText('Library folders after move: Writing', { exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '01-folder-preview-dark.png') })
    await writeFile(join(root, 'Notes/data.bin'), Buffer.from([0, 8, 3]))
    await move().getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(move().getByRole('alert')).toContainText('Refresh the move preview')
    expect(await readFile(join(root, 'Notes/nested/a.md'), 'utf8')).toBe(source)
    await move().getByRole('button', { name: 'Preview move', exact: true }).click()
    writer = await open(join(root, 'Notes/run.sh'), 'r+')
    await move().getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(move()).toHaveCount(0); await expect(recovery()).toHaveCount(0)
    expect(await stat(join(root, 'Notes')).catch(() => null)).toBe(null)
    expect(await readFile(join(root, 'Writing/nested/a.md'), 'utf8')).toBe(source)
    expect(await readFile(join(root, 'index.md'), 'utf8')).toBe('# Index\n[A](Writing/nested/a.md)\n')
    expect(await readFile(join(root, asset.replace('Notes/', 'Writing/')))).toEqual(picture)
    expect(await readFile(join(root, 'Writing/data.bin'))).toEqual(Buffer.from([0, 8, 3]))
    expect((await stat(join(root, 'Writing/run.sh'))).mode & 0o777).toBe(0o751)
    expect((await stat(join(root, 'Writing/empty/deeper'))).isDirectory()).toBe(true)
    const config = JSON.parse(await readFile(settings, 'utf8')), namespace = Object.keys(config).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(config[namespace].libraryFolders).toEqual(['Writing'])
    expect(JSON.parse(await readFile(join(root, 'Writing/native.rove.json'), 'utf8')).id).toBe(native.id)
    await expect(shell().getByRole('img', { name: 'Folder picture', exact: true })).toBeVisible()
    await shell().getByRole('tab', { name: 'a.md', exact: true }).click(); await expect(text()).toContainText('Keep my exact source.')
    await expect(shell().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible()
    await text().press('Control+End'); await page.keyboard.insertText('Continue after folder move.')
    await expect.poll(() => readFile(join(root, 'Writing/nested/a.md'), 'utf8')).toContain('Continue after folder move.')
    await text().press('Control+z'); await expect.poll(() => readFile(join(root, 'Writing/nested/a.md'), 'utf8')).toBe(source)
    await expect(shell().getByRole('alert')).toHaveCount(0)
    await writer.write('Late outside write\n', 0, 'utf8'); await writer.truncate(19); await writer.close(); writer = undefined
    expect(await readFile(join(root, 'Writing/run.sh'), 'utf8')).toBe(script)
    await action('File move recovery'); await recovery().getByRole('button').filter({ hasText: 'Notes → Writing' }).click()
    await recovery().getByLabel('Preserved file', { exact: true }).selectOption('Notes/run.sh')
    const captured = join(root, '.captured-script.txt')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), captured))
    await recovery().getByRole('button', { name: 'Download captured original', exact: true }).click()
    await expect.poll(() => readFile(captured, 'utf8').catch(() => null)).toBe('Late outside write\n')
    await page.screenshot({ path: join(artifacts, '02-folder-recovery-dark.png') })
    await recovery().getByRole('button', { name: 'Close', exact: true }).click()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(text()).toContainText('Keep my exact source.'); await expect(shell().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible()
    await app!.close(); app = undefined; await launch()
    await expect(text()).toContainText('Keep my exact source.'); await expect(shell().getByRole('img', { name: 'Diagram', exact: true })).toBeVisible()
    await expect(shell().getByRole('alert')).toHaveCount(0)
    await libraryFilters(page)
    await library().getByRole('combobox', { name: 'Folder', exact: true }).selectOption('Writing/nested')
    await libraryAction(page, 'Move folder…')
    await move().getByLabel('New folder location', { exact: true }).fill('Writing/Archive/nested')
    await move().getByRole('button', { name: 'Preview move', exact: true }).click()
    const latest = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...latest, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 900) }))
    const localized = page.getByRole('dialog', { name: '移动文件夹', exact: true })
    await expect(localized).toBeVisible()
    expect(await localized.evaluate(element => element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-folder-preview-chinese-light.png') })
    await localized.getByRole('button', { name: '移动并更新链接', exact: true }).click()
    await expect(localized).toHaveCount(0)
    expect(await readFile(join(root, 'Writing/Archive/nested/a.md'), 'utf8')).toBe(source.replace('(../assets/', '(../../assets/'))
    expect(await readFile(join(root, 'index.md'), 'utf8')).toBe('# Index\n[A](Writing/Archive/nested/a.md)\n')
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'verified.json'), JSON.stringify({ nativeIdentity: native.id, rootSettingsPersisted: true, exactSource: true, movedAssets: true, binaryBytes: true, executableMode: true, emptyDirectories: true, staleReviewRefused: true, editableMovedViews: true, undo: true, capturedLateWriteDownloaded: true, moduleRestart: true, appRestart: true, nestedSecondMove: true, chineseNarrow: true }, null, 2))
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2)); throw error
  } finally { await writer?.close(); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
