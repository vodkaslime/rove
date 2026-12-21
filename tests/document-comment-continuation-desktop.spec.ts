import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile, chmod } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('comment drafts retain clipboard links, continue changed or deleted targets and remain editable through actual file failure', async () => {
  test.setTimeout(240000)
  test.skip(process.platform !== 'linux' || process.getuid?.() === 0, 'Uses actual filesystem permissions')
  const root = await mkdtemp(join(tmpdir(), 'rove-comment-continuation-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/discussion.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const threadId = crypto.randomUUID(), commentId = crypto.randomUUID(), author = crypto.randomUUID(), at = '2026-12-15T00:00:00.000Z'
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Continuing discussion', createdAt: at, updatedAt: at, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful passage for discussion.', styles: {} }] }], tags: [], properties: {}, comments: {
    [threadId]: { id: threadId, createdAt: at, initialCommentId: commentId, quote: 'useful', anchors: [{ blockId: 'body', from: 3, to: 9, text: 'useful' }], comments: {
      [commentId]: { id: commentId, userId: author, createdAt: at, updatedAt: at, body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text: 'Original comment.', styles: {} }] }] },
    } },
  } }
  await writeFile(path, JSON.stringify(native))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = [], read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const shell = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const panel = () => shell().getByRole('complementary', { name: 'Document comments', exact: true })
  const body = () => shell().locator('[data-id="body"] .bn-inline-content').first()
  const composer = () => panel().locator('.bn-editor[contenteditable=true]')
  const post = () => panel().getByRole('button', { name: 'Post comment', exact: true }).click()
  const pending = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.documents.pending.v2.')).flatMap(key => Object.values(JSON.parse(localStorage.getItem(key)!).commentDrafts ?? {})))
  const show = async () => { if (!await panel().isVisible()) await shell().getByRole('button', { name: 'Document comments', exact: true }).click() }
  const launch = async (first = false) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(shell()).toBeVisible()
    await show()
  }
  const stop = async () => { await app!.close(); app = undefined }
  const selectPassage = async () => {
    const point = await body().evaluate(element => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) { const node = walker.currentNode, start = node.textContent!.indexOf('passage'); if (start < 0) continue
        const range = document.createRange(); range.setStart(node, start); range.setEnd(node, start + 7)
        const box = range.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }
      throw new Error('Missing passage')
    })
    await page.mouse.dblclick(point.x, point.y); expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('passage')
  }
  try {
    await launch(true)
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).click()
    await app!.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({ 'text/html': new Blob(['<p>Call <a href="tel:+15550100"><strong>Support</strong></a> or visit <a href="https://example.com">the docs</a>.</p>'], { type: 'text/html' }), 'text/plain': new Blob(['Call Support or visit the docs.'], { type: 'text/plain' }) })]))
    await composer().click(); await page.keyboard.press('Control+v')
    await expect(composer().locator('a[href="tel:+15550100"]')).toHaveText('Support')
    await expect(panel()).toContainText('Comments support HTTP, HTTPS and email links. Change other links before posting.')
    await expect(panel().getByRole('button', { name: 'Post comment', exact: true })).toBeDisabled()
    await expect.poll(async () => JSON.stringify(await pending())).toContain('tel:+15550100')
    await expect(panel()).toContainText('Comment draft saved on this device.')
    expect(Object.keys((await read()).comments![threadId]!.comments)).toHaveLength(1)
    await page.screenshot({ path: join(evidence, '01-private-link-limit.png') })
    await stop(); await launch()
    await expect(composer().locator('a[href="tel:+15550100"]')).toHaveText('Support')
    await panel().getByRole('button', { name: 'Keep unsupported links as text', exact: true }).click()
    await expect(composer().locator('a[href^="tel:"]')).toHaveCount(0)
    await expect(composer().locator('strong')).toContainText('Support'); await expect(composer().locator('a[href="https://example.com"]')).toHaveText('the docs')
    // Place the caret in the plain-text prefix; the editor's center can be a link.
    await composer().locator('.bn-inline-content').first().click({ position: { x: 2, y: 8 } })
    await expect(composer()).toBeFocused()
    await page.keyboard.press('Control+z'); await expect(composer().locator('a[href^="tel:"]')).toHaveCount(1)
    await page.keyboard.press('Control+Shift+z'); await expect(composer().locator('a[href^="tel:"]')).toHaveCount(0)
    await post(); await expect.poll(async () => Object.keys((await read()).comments![threadId]!.comments).length).toBe(2)
    await panel().getByRole('button', { name: 'Edit comment', exact: true }).first().click(); await composer().fill('My independent response.')
    await expect(composer()).toHaveText('My independent response.')
    await stop()
    const changed = await read(); changed.comments![threadId]!.comments[commentId]!.body = [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text: 'Updated outside.', styles: {} }] }]
    changed.comments![threadId]!.comments[commentId]!.updatedAt = new Date().toISOString(); await writeFile(path, JSON.stringify(changed))
    await launch(); await expect(composer()).toHaveText('My independent response.')
    await expect(panel()).toContainText('The original comment has changed. Continue your draft as a reply or select a new passage.')
    await page.screenshot({ path: join(evidence, '02-stale-edit-continuation.png') })
    await panel().getByRole('button', { name: 'Continue as reply', exact: true }).click()
    await expect(panel().getByRole('region', { name: 'Reply to discussion', exact: true })).toContainText('My independent response.')
    await post(); await expect.poll(async () => Object.keys((await read()).comments![threadId]!.comments).length).toBe(3)
    expect(JSON.stringify((await read()).comments![threadId]!.comments[commentId]!.body)).toContain('Updated outside.')
    await panel().getByRole('button', { name: 'Edit comment', exact: true }).first().click(); await composer().fill('Response after deletion.')
    await expect(composer()).toHaveText('Response after deletion.')
    await stop()
    const deleted = await read(), original = deleted.comments![threadId]!.comments[commentId]!
    delete original.body; original.deletedAt = original.updatedAt = new Date().toISOString(); await writeFile(path, JSON.stringify(deleted))
    await launch(); await expect(panel()).toContainText('The original comment was deleted. Continue your draft as a reply or select a new passage.')
    await panel().getByRole('button', { name: 'Continue as reply', exact: true }).click(); await post()
    await expect.poll(async () => Object.keys((await read()).comments![threadId]!.comments).length).toBe(4)
    expect((await read()).comments![threadId]!.comments[commentId]!.deletedAt).toBeTruthy()
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).click(); await composer().fill('Continue at a new passage.')
    await stop()
    const missing = await read(); missing.comments![threadId]!.deletedAt = new Date().toISOString(); await writeFile(path, JSON.stringify(missing))
    await launch(); await expect(panel()).toContainText('This discussion is unavailable. Select a passage to continue your draft as a new discussion.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click(); await selectPassage(); await show()
    await panel().getByRole('button', { name: 'Start a new discussion from selection', exact: true }).click()
    await expect(composer()).toHaveText('Continue at a new passage.'); await expect(panel().locator('[data-comment-composer] blockquote')).toHaveText('passage')
    await page.screenshot({ path: join(evidence, '03-new-passage.png') })
    await post(); await expect.poll(async () => Object.values((await read()).comments!).filter(thread => !thread.deletedAt).length).toBe(1)
    await expect.poll(async () => Object.keys((await read()).comments!).length).toBe(2)
    const nextId = Object.keys((await read()).comments!).find(id => id !== threadId)!
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).click(); await composer().fill('Before file failure.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await chmod(join(root, 'Notes'), 0o555)
    await body().click(); await page.keyboard.press('End'); await page.keyboard.type(' Pending document text.')
    await expect(shell().getByRole('button', { name: 'Retry save', exact: true })).toBeVisible()
    await show(); await composer().fill('Private writing continues during file failure.')
    await expect(panel().getByRole('button', { name: 'Post comment', exact: true })).toBeDisabled()
    await expect.poll(async () => JSON.stringify(await pending())).toContain('Private writing continues during file failure.')
    await stop(); await launch(); await expect(composer()).toHaveText('Private writing continues during file failure.')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 850) }))
    const localized = page.getByRole('complementary', { name: zh['Document comments'], exact: true })
    await localized.locator('[data-comment-composer]').scrollIntoViewIfNeeded()
    await expect(localized.getByRole('button', { name: zh['Post comment'], exact: true })).toBeDisabled()
    await expect(localized).toContainText(zh['Comment draft saved on this device.'])
    await expect.poll(() => localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '04-private-during-file-failure.png') })
    await writeFile(settings, JSON.stringify(prefs)); await chmod(join(root, 'Notes'), 0o755)
    await shell().getByRole('button', { name: 'Retry save', exact: true }).click()
    await expect(panel().getByRole('button', { name: 'Post comment', exact: true })).toBeEnabled(); await post()
    await expect.poll(async () => Object.keys((await read()).comments![nextId]!.comments).length).toBe(2)
    await expect.poll(async () => (await pending()).length).toBe(0)
    expect(JSON.stringify(await read())).toContain('Private writing continues during file failure.')
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, final: await read() }, null, 2)); succeeded = true
  } finally {
    await chmod(join(root, 'Notes'), 0o755)
    if (!succeeded && page) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
