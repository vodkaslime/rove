import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
async function seedInterruptedMove(root: string) {
  const child = spawn(process.execPath, ['--import', 'tsx/esm', resolve('packages/editor/test/fixtures/markdown-move-crash.ts'), root], { stdio: ['ignore', 'ignore', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject) })
  try {
    await expect.poll(async () => {
      if (child.exitCode !== null) throw new Error(diagnostics)
      return readFile(join(root, 'captured.json'), 'utf8').then(() => true).catch(() => false)
    }, { timeout: 20000 }).toBe(true)
  } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited }
}
test('reviewed Markdown moves retain live media, backlinks, open buffers, originals and navigation through restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-moves-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/markdown-moves-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs'))
  const settings = join(profile, 'settings.json'), from = 'docs/guide.md', to = 'Writing/new guide.md'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Guide\r\n\n![Local picture](./picture.svg "Caption")\r\n\nA paragraph.\n\n![Second picture](./picture.svg)\n'
  await writeFile(join(root, from), original)
  await writeFile(join(root, 'docs/picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#a5bd24"/></svg>')
  await writeFile(join(root, 'index.md'), '# Index\n[Guide](docs/guide.md)\n[[guide|Wiki guide]]\n')
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native links', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {}, blocks: [{ id: 'ref', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId(from) }), content: [{ type: 'text', text: 'Read the guide', styles: {} }] }] }] }
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const showLibrary = async (visible: boolean) => {
    if (await library().isVisible() !== visible) await shell().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    if (visible) await expect(library()).toBeVisible(); else await expect(library()).not.toBeVisible()
  }
  const openDocument = async (path: string) => { await showLibrary(true); await row(path).click(); await showLibrary(false) }
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const action = async (name: string) => { await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const cursorPosition = async () => {
    const visible = shell().getByRole('button', { name: /^Ln \d+, Col \d+$/ })
    if (await visible.isVisible()) return visible.innerText()
    const menu = shell().getByLabel('Editor actions', { exact: true })
    await menu.click()
    const position = await shell().locator('details[open]').getByText(/^Ln \d+, Col \d+$/).innerText()
    await menu.click()
    return position
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  try {
    await seedInterruptedMove(root)
    await launch()
    await openDocument('Notes/native.rove.json'); await openDocument('index.md'); await openDocument(from)
    await action('Add to favorites')
    await text().press('Control+End'); await page.keyboard.insertText('Saved addition.')
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await shell().locator('.cm-line').filter({ hasText: /^A paragraph\.$/ }).click()
    await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); await page.keyboard.insertText('Edited paragraph.')
    const caret = await cursorPosition()
    const source = original.replace('A paragraph.', 'Edited paragraph.') + 'Saved addition.'
    await expect.poll(() => readFile(join(root, from), 'utf8')).toBe(source)
    await action('Move or rename Markdown')
    const dialog = page.getByRole('dialog', { name: 'Move or rename Markdown', exact: true })
    await dialog.getByLabel('New file location').fill(to)
    await dialog.getByRole('button', { name: 'Preview move', exact: true }).click()
    await expect(dialog).toContainText('3 affected files')
    await expect(dialog).toContainText('Notes/native.rove.json')
    await page.screenshot({ path: join(artifacts, '01-preview-dark.png') })
    // A modification after preview must not be overwritten by the approval.
    const outside = '# Index\nOutside addition\n[Guide](docs/guide.md)\n[[guide|Wiki guide]]\n'
    await writeFile(join(root, 'index.md'), outside)
    await dialog.getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(dialog.getByRole('alert')).toHaveText('The file changed. Refresh the move preview.')
    expect(await readFile(join(root, from), 'utf8')).toBe(source)
    await expect.poll(() => readFile(join(root, to), 'utf8').catch(() => null)).toBe(null)
    await dialog.getByRole('button', { name: 'Preview move', exact: true }).click()
    await dialog.getByRole('button', { name: 'Move and update links', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    const moved = source.replaceAll('./picture.svg', '../docs/picture.svg')
    await expect.poll(() => readFile(join(root, to), 'utf8')).toBe(moved)
    await expect.poll(() => readFile(join(root, from), 'utf8').catch(() => null)).toBe(null)
    expect(await readFile(join(root, 'index.md'), 'utf8')).toBe(outside.replace('docs/guide.md', 'Writing/new%20guide.md').replace('[[guide|', '[[Writing/new guide.md|'))
    expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toContain(documentLink({ documentId: libraryFileId(to) }))
    expect(await cursorPosition()).toBe(caret)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    const picture = shell().getByRole('img', { name: 'Local picture', exact: true })
    await expect(picture).toBeVisible(); await expect.poll(() => picture.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await showLibrary(true); await expect(row(to)).toHaveAttribute('aria-current', 'page'); await showLibrary(false)
    await text().press('Control+z')
    await expect.poll(() => readFile(join(root, to), 'utf8')).toBe(original.replaceAll('./picture.svg', '../docs/picture.svg') + 'Saved addition.')
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(join(root, to), 'utf8')).toBe(moved)
    await shell().getByRole('tab', { name: 'index.md', exact: true }).click()
    await expect(text()).toContainText('Outside addition'); await expect(text()).toContainText('Writing/new%20guide.md')
    await shell().locator('[data-markdown-link="Writing/new%20guide.md"]').click({ modifiers: ['Control'] })
    await expect(text()).toContainText('Saved addition.')
    await showLibrary(true); await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await expect(row(to)).toBeVisible(); await expect(row(from)).toHaveCount(0)
    await showLibrary(false)
    await action('File move recovery')
    let recovery = page.getByRole('dialog', { name: 'File move recovery', exact: true })
    await recovery.getByRole('button').filter({ hasText: from + ' → ' + to }).click()
    const destination = join(root, 'reviewed-original.md'), nativeWindow = await app!.browserWindow(page)
    await nativeWindow.evaluate((window, destination) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, destination)
    await recovery.getByRole('listitem').filter({ has: page.getByText(from, { exact: true }) }).getByRole('button', { name: 'Download original', exact: true }).click()
    await expect.poll(() => readFile(destination, 'utf8').catch(() => null)).toBe(source)
    const captured = join(root, 'captured-original.md')
    await nativeWindow.evaluate((window, destination) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, captured)
    await recovery.getByRole('button', { name: 'Download captured original', exact: true }).click()
    await expect.poll(() => readFile(captured, 'utf8').catch(() => null)).toBe(source)
    await page.screenshot({ path: join(artifacts, '02-originals-dark.png') })
    await recovery.getByRole('button', { name: 'Close', exact: true }).click()
    await app!.close(); app = undefined; await launch()
    recovery = page.getByRole('dialog', { name: 'File move recovery', exact: true })
    await expect(text()).toContainText('Saved addition.'); await showLibrary(true); await expect(row(to)).toBeVisible(); await showLibrary(false)
    await action('File move recovery'); await expect(recovery).toContainText('Move completed')
    await recovery.getByRole('button').filter({ hasText: 'source.md → archive/moved.md' }).click()
    await recovery.getByRole('button', { name: 'Continue file move', exact: true }).click()
    await expect(recovery.getByRole('button', { name: 'Continue file move', exact: true })).toHaveCount(0)
    await expect(recovery.getByRole('button').filter({ hasText: 'source.md → archive/moved.md' })).toContainText('Move completed')
    expect(await readFile(join(root, 'archive/moved.md'), 'utf8')).toBe('# Source\n')
    expect(await readFile(join(root, 'backlink.md'), 'utf8')).toBe('[Source](archive/moved.md)\n')
    await recovery.getByRole('button', { name: 'Close', exact: true }).click()
    const config = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...config, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]!; win.setMinimumSize(320, 360); win.setContentSize(520, 740) })
    const localized = page.getByRole('region', { name: '文本编辑器', exact: true })
    await localized.getByLabel('编辑器操作', { exact: true }).click()
    await localized.getByRole('button', { name: '移动或重命名 Markdown', exact: true }).click()
    const narrow = page.getByRole('dialog', { name: '移动或重命名 Markdown', exact: true })
    await narrow.getByLabel('新的文件位置').fill('Notes/归档/最终文档.md')
    await narrow.getByRole('button', { name: '预览移动', exact: true }).click()
    await expect(narrow.getByRole('button', { name: '移动并更新链接', exact: true })).toBeInViewport()
    expect(await narrow.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-preview-chinese-light-narrow.png') })
    await narrow.getByRole('button', { name: '取消', exact: true }).click()
    expect(await readFile(join(root, to), 'utf8')).toBe(moved)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}) }
    console.error({ errors, consoleErrors, stderr }); throw error
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
