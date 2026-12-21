import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('suggested edits retain private drafts, publish without editing, apply in another profile, undo completely and refuse changed passages', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-suggested-edits-')), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes')); await mkdir(evidence, { recursive: true })
  const path = join(root, 'Notes/suggestions.rove.json'), at = '2026-12-15T01:00:00.000Z'
  const unrelatedId = crypto.randomUUID(), unrelatedComment = crypto.randomUUID()
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Suggested writing', createdAt: at, updatedAt: at, tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A ', styles: {} }, { type: 'text', text: 'useful', styles: { bold: true } }, { type: 'text', text: ' passage for discussion.', styles: {} }] },
      { id: 'second', type: 'paragraph', content: [{ type: 'text', text: 'A second paragraph.', styles: {} }] }],
    comments: { [unrelatedId]: { id: unrelatedId, initialCommentId: unrelatedComment, createdAt: at, quote: 'discussion', anchors: [{ blockId: 'body', from: 22, to: 32, text: 'discussion' }],
      comments: { [unrelatedComment]: { id: unrelatedComment, userId: crypto.randomUUID(), createdAt: at, updatedAt: at, body: [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text: 'Keep this unrelated comment attached.', styles: {} }] }] } } } } }
  await writeFile(path, JSON.stringify(original))
  let profile = join(root, '.profile-a'), app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = [], read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const shell = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const panel = () => shell().getByRole('complementary', { name: 'Document comments', exact: true })
  const body = () => shell().locator('[data-id="body"] .bn-inline-content').first()
  const show = async () => { if (!await panel().isVisible()) await shell().getByRole('button', { name: 'Document comments', exact: true }).click() }
  const stop = async () => { await app!.close(); app = undefined }
  const launch = async (fresh = false) => {
    await mkdir(profile, { recursive: true }); const settings = join(profile, 'settings.json')
    if (fresh) await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true })
    if (await enable.isVisible()) await enable.click({ timeout: 1500 }).catch(async error => {
      // Saved module activation can complete between observing Enable and clicking.
      if (!await page.getByRole('button', { name: 'Open view', exact: true }).isEnabled()) throw error
    })
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(shell()).toBeVisible()
  }
  const select = async (word: string) => {
    if (await panel().isVisible()) await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    const point = await body().evaluate((element, word) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode, start = node.textContent!.indexOf(word); if (start < 0) continue
        const range = document.createRange(); range.setStart(node, start); range.setEnd(node, start + word.length)
        const box = range.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }
      throw new Error('Missing selection text')
    }, word)
    await page.mouse.dblclick(point.x, point.y); expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(word)
    await page.keyboard.press('Control+Alt+m'); await expect(panel()).toBeVisible()
  }
  try {
    await launch(true); await select('useful')
    await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await expect(panel().getByRole('button', { name: 'Post suggestion', exact: true })).toBeDisabled()
    await panel().getByRole('textbox', { name: 'Replacement text 1', exact: true }).fill('clearer')
    await panel().locator('.bn-editor[contenteditable=true]').fill('A more precise word.')
    await expect(panel()).toContainText('Comment draft saved on this device.')
    expect((await read()).blocks).toEqual(original.blocks); expect(Object.keys((await read()).comments!)).toHaveLength(1)
    await stop(); await launch(); await show()
    await expect(panel().getByRole('textbox', { name: 'Replacement text 1', exact: true })).toHaveValue('clearer')
    await expect(panel().locator('.bn-editor[contenteditable=true]')).toHaveText('A more precise word.')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments!).length).toBe(2)
    expect((await read()).blocks).toEqual(original.blocks)
    const threadId = Object.keys((await read()).comments!).find(id => id !== unrelatedId)!, commentId = (await read()).comments![threadId]!.initialCommentId!
    const suggestion = () => panel().locator(`[data-thread-id="${threadId}"]`).getByRole('region', { name: 'Suggested edit', exact: true })
    await suggestion().scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '01-published-review.png') })
    await stop(); profile = join(root, '.profile-b'); await launch(true); await show()
    await expect(suggestion()).toContainText('clearer')
    await suggestion().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect(body()).toHaveText('A clearer passage for discussion.')
    await expect(body().locator('strong')).toHaveText('clearer')
    await expect.poll(async () => (await read()).comments![threadId]!.comments[commentId]!.suggestion!.decision?.accepted).toBe(true)
    expect((await read()).comments![unrelatedId]!.anchors).toEqual([{ blockId: 'body', from: 23, to: 33, text: 'discussion' }])
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect(body()).toHaveText('A useful passage for discussion.')
    await expect.poll(async () => (await read()).comments![threadId]!.comments[commentId]!.suggestion!.decision).toBeUndefined()
    expect((await read()).blocks).toEqual(original.blocks)
    expect((await read()).comments![unrelatedId]!.anchors).toEqual(original.comments![unrelatedId]!.anchors)
    await suggestion().getByRole('button', { name: 'Reject suggestion', exact: true }).click()
    await expect.poll(async () => (await read()).comments![threadId]!.comments[commentId]!.suggestion!.decision?.accepted).toBe(false)
    expect((await read()).blocks).toEqual(original.blocks)
    // An empty replacement is a deliberate deletion, even without explanatory text.
    await select('passage'); await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await panel().getByRole('textbox', { name: 'Replacement text 1', exact: true }).fill('')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments!).length).toBe(3)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect(body()).toHaveText('A useful  for discussion.')
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect(body()).toHaveText('A useful passage for discussion.')
    await panel().getByRole('button', { name: 'Reject suggestion', exact: true }).click()
    // Actual pointer selection spans two paragraphs; replacements keep their boundaries.
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    const points = await shell().evaluate(element => {
      const locate = (id: string, text: string) => {
        const target = element.querySelector(`[data-id="${id}"] .bn-inline-content`)!, walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          const node = walker.currentNode, from = node.textContent!.indexOf(text); if (from < 0) continue
          const range = document.createRange(); range.setStart(node, from); range.setEnd(node, from + text.length)
          const box = range.getBoundingClientRect(); return { left: box.left, right: box.right, y: box.y + box.height / 2 }
        }
        throw new Error('Missing pointer selection target')
      }
      return { start: locate('body', 'useful'), end: locate('second', 'A second') }
    })
    await page.mouse.move(points.start.left + 1, points.start.y); await page.mouse.down()
    await page.mouse.move(points.end.right - 1, points.end.y, { steps: 12 }); await page.mouse.up()
    expect(await page.evaluate(() => window.getSelection()?.toString())).toContain('A second')
    await page.keyboard.press('Control+Alt+m'); await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await expect(panel().getByRole('textbox', { name: 'Replacement text 1', exact: true })).toHaveValue('useful passage for discussion.')
    await expect(panel().getByRole('textbox', { name: 'Replacement text 2', exact: true })).toHaveValue('A second')
    await panel().getByRole('textbox', { name: 'Replacement text 1', exact: true }).fill('better first paragraph.')
    await panel().getByRole('textbox', { name: 'Replacement text 2', exact: true }).fill('Improved second')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments!).length).toBe(4)
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).click()
    await expect(body()).toHaveText('A better first paragraph.')
    await expect(shell().locator('[data-id="second"] .bn-inline-content').first()).toHaveText('Improved second paragraph.')
    await shell().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect.poll(async () => (await read()).blocks).toEqual(original.blocks)
    await panel().getByRole('button', { name: 'Reject suggestion', exact: true }).click()
    await select('passage'); await panel().getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
    await panel().getByRole('textbox', { name: 'Replacement text 1', exact: true }).fill('section')
    await panel().getByRole('button', { name: 'Post suggestion', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments!).length).toBe(5)
    await stop()
    const changed = await read(); changed.blocks[0]!.content = [{ type: 'text', text: 'A useful passage for another discussion.', styles: {} }]; await writeFile(path, JSON.stringify(changed))
    await launch(); await show()
    await expect(panel()).toContainText('The suggested passage changed. Post a new suggestion for the current text.')
    await expect(panel().getByRole('button', { name: 'Apply suggested edit', exact: true })).toBeDisabled()
    await panel().getByRole('button', { name: 'Apply suggested edit', exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(evidence, '02-changed-passage.png') })
    const settings = join(profile, 'settings.json'), prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 900) }))
    const localized = page.getByRole('complementary', { name: zh['Document comments'], exact: true })
    await localized.getByRole('button', { name: zh['Apply suggested edit'], exact: true }).scrollIntoViewIfNeeded()
    await expect(localized.getByRole('button', { name: zh['Apply suggested edit'], exact: true })).toBeDisabled()
    await expect.poll(() => localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '03-chinese-light-review.png') })
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, final: await read() }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
