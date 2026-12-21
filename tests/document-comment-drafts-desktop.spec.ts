import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('private rich comment drafts survive navigation, two panes, module stop and restart with guarded targets and storage failure', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-comment-drafts-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/discussion.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Draft discussion', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z', blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful passage for discussion.', styles: {} }] }], tags: [], properties: {} }
  await writeFile(path, JSON.stringify(native))
  await writeFile(join(root, 'Notes/other.rove.json'), JSON.stringify({ ...native, id: crypto.randomUUID(), title: 'Another note' }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = [], read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const shell = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const pane = (index = 0) => shell().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const panel = (index = 0) => pane(index).getByRole('complementary', { name: 'Document comments', exact: true })
  const body = (index = 0) => pane(index).locator('[data-id="body"] .bn-inline-content').first()
  const composer = (index = 0) => panel(index).locator('.bn-editor[contenteditable=true]')
  const pending = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.documents.pending.v2.')).flatMap(key => Object.values(JSON.parse(localStorage.getItem(key)!).commentDrafts ?? {})))
  const open = async (name: string) => {
    await shell().getByRole('button', { name: 'Switch document', exact: true }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await dialog.getByRole('combobox').fill(name); await page.keyboard.press('Enter')
    await expect(pane().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(name)
  }
  const selectWord = async (index = 0) => {
    const point = await body(index).evaluate(element => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) { const node = walker.currentNode, start = node.textContent!.indexOf('useful'); if (start < 0) continue
        const range = document.createRange(); range.setStart(node, start); range.setEnd(node, start + 6)
        const box = range.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }
      throw new Error('Missing target text')
    })
    await page.mouse.dblclick(point.x, point.y); expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('useful')
  }
  const show = async (index = 0) => { if (!await panel(index).isVisible()) await pane(index).getByRole('button', { name: 'Document comments', exact: true }).click() }
  const launch = async (first = false) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(shell()).toBeVisible()
  }
  try {
    await launch(true); await open(native.title)
    await selectWord(); await page.keyboard.press('Control+Alt+m')
    await composer().click(); await page.keyboard.press('Control+b'); await page.keyboard.type('Private rich draft.'); await page.keyboard.press('Control+b')
    await expect(panel()).toContainText('Comment draft saved on this device.')
    await expect.poll(async () => JSON.stringify(await pending())).toContain('Private rich draft.')
    expect((await read()).comments).toBeUndefined()
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await open('Another note'); await open(native.title); await show(); await expect(composer()).toHaveText('Private rich draft.')
    await expect(composer().locator('strong')).toHaveText('Private rich draft.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await shell().getByRole('button', { name: 'Close document ' + native.title, exact: true }).click(); await open(native.title); await show()
    await expect(composer()).toHaveText('Private rich draft.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await shell().getByLabel('Document actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Open in other pane', exact: true }).click()
    await selectWord(1); await page.keyboard.press('Control+Alt+m'); await composer(1).fill('Independent second draft.')
    await expect.poll(async () => (await pending()).length).toBe(2)
    await show(0); await expect(composer(0)).toHaveText('Private rich draft.'); await expect(composer(1)).toHaveText('Independent second draft.')
    for (const index of [0, 1]) await expect.poll(() => panel(index).evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '01-independent-drafts.png') })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await show(0); await show(1); await expect(composer(0)).toHaveText('Private rich draft.'); await expect(composer(1)).toHaveText('Independent second draft.')
    await app!.close(); app = undefined; await launch()
    await show(0); await show(1); await expect(composer(0)).toHaveText('Private rich draft.'); await expect(composer(1)).toHaveText('Independent second draft.')
    expect((await read()).comments).toBeUndefined()
    await panel(0).getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments ?? {}).length).toBe(1)
    await expect.poll(async () => (await pending()).length).toBe(1)
    await panel(1).getByRole('button', { name: 'Close document panel', exact: true }).click()
    await pane(1).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await panel().getByRole('button', { name: 'Continue draft from other pane', exact: true }).click()
    await expect(composer()).toHaveText('Independent second draft.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await body().click(); await page.keyboard.press('End'); await page.keyboard.type(' Changed context.')
    await show(); await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(panel().getByRole('alert')).toHaveText('The selected passage changed. Select it again before commenting.')
    await expect(composer()).toHaveText('Independent second draft.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click(); await selectWord(); await show()
    await panel().getByRole('button', { name: 'Use current selection', exact: true }).click(); await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.keys((await read()).comments ?? {}).length).toBe(2)
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).first().click(); await composer().fill('Unposted reply.')
    await app!.close(); app = undefined; await launch(); await show(); await expect(composer()).toHaveText('Unposted reply.'); await expect(composer()).toBeInViewport()
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect.poll(async () => Object.values((await read()).comments!).reduce((sum, thread) => sum + Object.keys(thread.comments).length, 0)).toBe(3)
    await panel().getByRole('button', { name: 'Edit comment', exact: true }).first().click(); await composer().fill('Private replacement.')
    await app!.close(); app = undefined
    const changed = await read(), thread = Object.values(changed.comments!)[0]!, comment = Object.values(thread.comments)[0]!
    comment.body = [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text: 'Newer outside comment.', styles: {} }] }]; comment.updatedAt = new Date().toISOString()
    await writeFile(path, JSON.stringify(changed)); await launch(); await show()
    await expect(composer()).toHaveText('Private replacement.'); await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(panel().getByRole('alert')).toHaveText('This comment changed while you were editing. Your draft has been kept.')
    expect(JSON.stringify(await read())).toContain('Newer outside comment.')
    await page.screenshot({ path: join(evidence, '02-restored-stale-edit.png') })
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      Reflect.set(window, 'restoreCommentStorage', () => { Storage.prototype.setItem = original })
      Storage.prototype.setItem = function (key, value) { if (key.startsWith('rove.documents.pending.')) throw new DOMException('Recovery storage full', 'QuotaExceededError'); return original.call(this, key, value) }
      Reflect.set(window, 'commentCloseChecks', 0)
      addEventListener('beforeunload', () => Reflect.set(window, 'commentCloseChecks', Reflect.get(window, 'commentCloseChecks') + 1))
    })
    await composer().fill('Only remaining copy while storage fails.')
    await expect(panel()).toContainText('Comment draft is not saved on this device. Keep Rove open.')
    await expect(shell().getByRole('alert').filter({ hasText: 'including private comment drafts' })).toBeVisible()
    await app!.browserWindow(page).then(window => window.evaluate(win => win.close()))
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'commentCloseChecks'))).toBe(1)
    await expect(composer()).toHaveText('Only remaining copy while storage fails.')
    await composer().fill('Still editable after refused close.')
    await page.screenshot({ path: join(evidence, '03-refused-close.png') })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await show()
    await expect(composer()).toHaveText('Still editable after refused close.')
    await expect(panel()).toContainText('Comment draft is not saved on this device. Keep Rove open.')
    await page.evaluate(() => Reflect.get(window, 'restoreCommentStorage')())
    await composer().fill('Recovered local draft.')
    await expect(panel()).toContainText('Comment draft saved on this device.')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 850) }))
    const localized = page.getByRole('complementary', { name: zh['Document comments'], exact: true })
    await expect(localized).toContainText(zh['Comment draft saved on this device.'])
    await localized.locator('[data-comment-composer]').scrollIntoViewIfNeeded()
    await expect(localized.locator('[data-comment-composer] .bn-editor')).toBeInViewport()
    await expect.poll(() => localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '04-chinese-light-draft.png') })
    await localized.getByRole('button', { name: zh['Discard comment'], exact: true }).click(); await expect.poll(async () => (await pending()).length).toBe(0)
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, final: await read() }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await page?.evaluate(() => Reflect.get(window, 'restoreCommentStorage')?.()).catch(() => {})
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
