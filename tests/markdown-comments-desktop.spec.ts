import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window { markdownCommentStorage?: typeof Storage.prototype.setItem } }

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown discussions retain private rich drafts, save ordinary files, undo exactly and support independent review and stale passages', async () => {
  test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses actual filesystem permissions')
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-comments-')), evidence = test.info().outputPath('evidence')
  await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'docs'))
  const path = join(root, 'docs/writing.md'), original = '\ufeff# Markdown discussions\r\n\nA useful passage for discussion.\r\n\nAnother paragraph stays untouched.\n'
  await writeFile(path, original)
  let profile = join(root, '.profile-a'), app: ElectronApplication | undefined, page!: Page, succeeded = false, chinese = false
  const errors: string[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const panel = () => editor().getByRole('complementary', { name: t('Document comments'), exact: true })
  const content = () => editor().locator('.cm-content')
  const composer = () => panel().locator('[data-comment-composer] .bn-editor[contenteditable=true]')
  const action = async (name: keyof typeof en) => { await editor().getByLabel(t('Editor actions'), { exact: true }).click(); await editor().getByRole('button', { name: t(name), exact: true }).click() }
  const show = async () => { if (!await panel().isVisible()) await action('Document comments') }
  const close = async () => { if (await panel().isVisible()) await panel().getByRole('button', { name: t('Close document panel'), exact: true }).click() }
  const stop = async () => { await app!.close(); app = undefined }
  const launch = async (fresh = false) => {
    await mkdir(profile, { recursive: true }); const settings = join(profile, 'settings.json')
    if (fresh) await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); const enable = page.getByRole('button', { name: 'Enable', exact: true })
    const open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) {
      try { await enable.click({ timeout: 3000 }) }
      catch (error) { if (!await open.isEnabled()) throw error }
    }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (fresh) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'docs/writing.md')
    }
    await expect(content()).toBeVisible()
  }
  const select = async (text: string) => {
    await close(); await content().press('Control+Home'); await content().press('Control+f')
    await page.getByRole('dialog', { name: t('Search Rove'), exact: true }).getByRole('button', { name: t('Advanced find'), exact: true }).click()
    const find = editor().getByRole('textbox', { name: t('Find'), exact: true })
    await find.fill(''); await find.pressSequentially(text); await find.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toHaveText(text)
    await find.press('Escape')
  }
  try {
    await launch(true); await select('useful'); await page.keyboard.press('Control+Alt+m'); await expect(composer()).toBeVisible()
    await composer().fill('Private rich writing'); await composer().press('Control+a'); await composer().press('Control+b')
    await expect(composer().locator('strong')).toHaveText('Private rich writing')
    await expect(panel()).toContainText('Comment draft saved on this device.'); expect(await disk()).toBe(original)
    await editor().getByRole('button', { name: 'Close document docs/writing.md', exact: true }).click()
    const closing = page.getByRole('dialog', { name: 'Close unsaved document?', exact: true })
    await expect(closing).toContainText('Closing this file also discards its unposted comment drafts.')
    await closing.getByRole('button', { name: 'Return to comments', exact: true }).click()
    await expect(composer()).toHaveText('Private rich writing')
    await stop(); await launch(); await show(); await expect(composer()).toHaveText('Private rich writing')
    await expect(composer().locator('strong')).toHaveText('Private rich writing'); expect(await disk()).toBe(original)
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(1)
    const posted = await disk(); expect(posted.slice(0, original.length)).toBe(original)
    await close(); await content().press('Control+Home'); await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(posted)
    await content().press('Control+Home'); await expect(editor().locator('.rove-markdown-discussions')).toBeVisible()
    await expect(content()).not.toContainText('rove:discussions:v1')
    await editor().locator('.rove-markdown-discussions button').click(); await expect(panel()).toContainText('Private rich writing')
    await page.screenshot({ path: join(evidence, '01-published-discussion.png') })
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).click(); await composer().fill('A reply in the ordinary file.')
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads).flatMap(thread => Object.values(thread.comments)).length).toBe(2)
    const replied = await disk()
    await panel().getByRole('button', { name: 'Edit comment', exact: true }).last().click(); await composer().fill('An edited reply.')
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(disk).toContain('An edited reply.')
    await close(); await content().press('Control+z'); await expect.poll(disk).toBe(replied)
    await action('Export document')
    const exporting = page.getByRole('dialog', { name: 'Export document', exact: true })
    await expect(exporting.getByLabel('Export format', { exact: true })).toBeEnabled()
    await exporting.getByLabel('Export format', { exact: true }).selectOption('html')
    await expect(exporting.getByRole('button', { name: 'Download package', exact: true })).toBeEnabled()
    await expect(exporting.getByRole('region', { name: 'Export preview', exact: true })).not.toContainText('Private rich writing')
    const archive = join(evidence, 'ordinary-markdown-and-reading-copy.zip')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => {
      win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path))
    }, archive))
    await exporting.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect.poll(async () => { try { return (await readFile(archive)).length } catch { return 0 } }).toBeGreaterThan(100)
    const entries = readDocumentArchive(new Uint8Array(await readFile(archive)))
    expect(Buffer.from(entries['files/docs/writing.md']!).toString()).toBe(replied)
    const html = Buffer.from(entries['document.html']!).toString()
    expect(html).not.toContain('Private rich writing'); expect(html).not.toContain('rove:discussions'); expect(html).toContain('A useful passage')
    const reading = join(evidence, 'reading.html'); await writeFile(reading, html)
    const opening = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, reading)
    const consumer = await opening
    expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await expect(consumer.locator('body')).toContainText('Another paragraph stays untouched.')
    await expect(consumer.locator('body')).not.toContainText('Private rich writing')
    await consumer.screenshot({ path: join(evidence, '04-independent-reading-copy.png') }); await consumer.close()
    await app!.browserWindow(page).then(window => window.evaluate(win => win.focus()))
    await exporting.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await stop(); profile = join(root, '.profile-b'); await launch(true); await show()
    await expect(panel()).toContainText('A reply in the ordinary file.'); await expect(panel()).toContainText('Local author')
    await panel().getByRole('button', { name: 'Resolve discussion', exact: true }).click()
    await expect(panel().locator('[data-thread-id]')).toHaveCount(0)
    await panel().getByLabel('Show discussions', { exact: true }).selectOption('resolved')
    await expect(panel()).toContainText('Resolved discussion')
    await panel().getByRole('button', { name: 'Reopen discussion', exact: true }).click()
    await panel().getByLabel('Show discussions', { exact: true }).selectOption('all')
    await expect.poll(async () => Object.values(readMarkdownComments(await disk()).threads)[0]!.resolution?.resolved).toBe(false)
    const review = await disk()
    await close(); await editor().getByLabel('Markdown view', { exact: true }).selectOption('reading'); await show()
    await expect(panel().getByRole('button', { name: 'Reply to discussion', exact: true })).toBeDisabled()
    await expect(panel().getByRole('button', { name: 'Resolve discussion', exact: true })).toBeDisabled()
    expect(await disk()).toBe(review)
    await close(); await editor().getByLabel('Markdown view', { exact: true }).selectOption('source'); await content().press('Control+End')
    await expect(content()).toContainText('rove:discussions:v1')
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await select('passage'); await page.keyboard.press('Control+Alt+m'); await composer().fill('Keep this private through an outside change.')
    const beforeChange = await disk(); await writeFile(path, beforeChange.replace('A useful passage', 'A useful changed passage'))
    await expect(panel()).toContainText('The selected passage changed. Select it again before commenting.')
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(panel()).toContainText('The selected passage changed. Select it again before commenting.'); await expect(composer()).toHaveText('Keep this private through an outside change.')
    expect(await disk()).not.toContain('Keep this private through an outside change.')
    await select('changed'); await show(); await panel().getByRole('button', { name: 'Use current selection', exact: true }).click()
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.keys(readMarkdownComments(await disk()).threads).length).toBe(2)
    await expect(panel()).toContainText('The referenced passage is no longer attached.')
    await page.screenshot({ path: join(evidence, '02-retained-stale-passage.png') })
    await select('Another'); await page.keyboard.press('Control+Alt+m'); await composer().fill('A recoverable comment when saving fails.')
    const beforeFailure = await disk(); await chmod(join(root, 'docs'), 0o555)
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(editor().getByRole('button', { name: 'Retry file save', exact: true })).toBeVisible()
    expect(await disk()).toBe(beforeFailure)
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).last().click(); await composer().fill('Private composing remains available.')
    await expect(panel().getByRole('button', { name: 'Post comment', exact: true })).toBeDisabled()
    await chmod(join(root, 'docs'), 0o755); await editor().getByRole('button', { name: 'Retry file save', exact: true }).click()
    await expect.poll(disk).toContain('A recoverable comment when saving fails.')
    await expect(composer()).toHaveText('Private composing remains available.')
    await page.evaluate(() => {
      window.markdownCommentStorage = Storage.prototype.setItem
      Storage.prototype.setItem = function(key, value) { if (key.startsWith('rove.editor.draft.v1.')) return; return window.markdownCommentStorage!.call(this, key, value) }
    })
    await composer().fill('Retained even when recovery storage is denied.')
    await expect(panel()).toContainText('Comment draft is not saved on this device. Keep Rove open.')
    await expect(editor()).toContainText('Pending changes, including private comment drafts, are not saved for recovery. Keep this window open.')
    await page.evaluate(() => { Storage.prototype.setItem = window.markdownCommentStorage!; delete window.markdownCommentStorage })
    await composer().press('End'); await composer().press('Space')
    await expect(panel()).toContainText('Comment draft saved on this device.')
    await panel().getByRole('button', { name: 'Discard comment', exact: true }).click()
    const settings = join(profile, 'settings.json'), prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 900) }))
    await expect(panel()).toBeVisible(); await expect(panel()).toContainText(zh['Published discussions are stored in this Markdown file. Unposted drafts stay on this device.'])
    await expect.poll(() => panel().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-chinese-light-discussions.png') })
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, source: await disk(), parsed: readMarkdownComments(await disk()) }, null, 2)); succeeded = true
  } finally {
    await chmod(join(root, 'docs'), 0o755)
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}); await writeFile(join(evidence, 'failure.md'), await disk()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
