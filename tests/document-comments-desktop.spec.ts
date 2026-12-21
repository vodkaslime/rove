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

test('native discussions retain rich comments, replies, anchors, reading guards, local autosave and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-comments-desktop-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/discussion.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Design discussion', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z', blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'A useful passage for discussion.', styles: {} }] }], tags: [], properties: {} }
  await writeFile(path, JSON.stringify(native))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, succeeded = false
  const errors: string[] = [], read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const shell = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const panel = () => page.getByRole('complementary', { name: 'Document comments', exact: true })
  const body = () => shell().locator('[data-id="body"] .bn-inline-content').first()
  const composer = () => panel().locator('.bn-editor[contenteditable=true]')
  const post = async (text: string) => { await composer().click(); await page.keyboard.type(text); await panel().getByRole('button', { name: 'Post comment', exact: true }).click() }
  const launch = async (first = false) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
  }
  try {
    await launch(true)
    const word = await body().evaluate(element => {
      const text = element.firstChild!, range = document.createRange(); range.setStart(text, 2); range.setEnd(text, 8)
      const box = range.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    })
    await page.mouse.dblclick(word.x, word.y)
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('useful')
    await page.keyboard.press('Control+Alt+m'); await expect(panel()).toBeVisible()
    await composer().click(); await page.keyboard.press('Control+b'); await page.keyboard.type('Check this carefully.'); await page.keyboard.press('Control+b')
    await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(panel()).toContainText('Check this carefully.')
    await expect.poll(async () => Object.keys((await read()).comments ?? {}).length).toBe(1)
    const id = Object.keys((await read()).comments!)[0]!
    await expect.poll(async () => (await read()).comments![id]!.anchors.length).toBeGreaterThan(0)
    expect(JSON.stringify((await read()).comments![id]!.comments)).toContain('"bold":true')
    await expect(body().locator('[data-bn-thread-id]')).toContainText('useful')
    await panel().getByRole('button', { name: 'Reply to discussion', exact: true }).click(); await post('A durable reply.')
    await expect.poll(async () => Object.keys((await read()).comments![id]!.comments).length).toBe(2)
    await page.screenshot({ path: join(evidence, '01-rich-discussion.png') })
    await panel().getByRole('button', { name: 'Edit comment', exact: true }).last().click(); await composer().click(); await page.keyboard.press('Control+a'); await page.keyboard.type('A revised reply.'); await panel().getByRole('button', { name: 'Post comment', exact: true }).click()
    await expect(panel()).toContainText('A revised reply.')
    await panel().getByRole('button', { name: 'Resolve discussion', exact: true }).click()
    await panel().getByLabel('Show discussions', { exact: true }).selectOption('resolved')
    await expect(panel()).toContainText('Resolved discussion')
    await panel().getByRole('button', { name: 'Reopen discussion', exact: true }).click(); await panel().getByLabel('Show discussions', { exact: true }).selectOption('all')
    await expect(panel().getByRole('button', { name: 'Resolve discussion', exact: true })).toBeVisible()
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await body().click({ position: { x: 2, y: 8 } }); await page.keyboard.press('ArrowLeft'); await page.keyboard.type('Before: ')
    await expect.poll(async () => (await read()).comments![id]!.anchors[0]!.from).toBeGreaterThan(8)
    await page.keyboard.press('Control+z'); await expect(body()).toHaveText('A useful passage for discussion.')
    await expect.poll(async () => (await read()).comments![id]!.anchors[0]!.text).toContain('useful')
    await app!.close(); app = undefined; await launch()
    await expect(body().locator('[data-bn-thread-id]')).toContainText('useful')
    await shell().getByRole('button', { name: 'Document comments', exact: true }).click(); await expect(panel()).toContainText('A revised reply.')
    await expect(panel()).not.toContainText('The referenced passage is no longer attached.')
    await expect(panel().getByText('You (local)', { exact: true })).toHaveCount(2)
    await panel().getByRole('button', { name: 'Go to commented passage', exact: true }).click()
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await shell().getByLabel('Document actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Reading mode', exact: true }).click()
    await shell().getByRole('button', { name: 'Document comments', exact: true }).click()
    await expect(panel().getByRole('button', { name: 'Reply to discussion', exact: true })).toBeDisabled()
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click(); await shell().getByRole('button', { name: 'Edit document', exact: true }).last().click()
    await body().click(); await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace')
    await shell().getByRole('button', { name: 'Document comments', exact: true }).click(); await expect(panel()).toContainText('The referenced passage is no longer attached.')
    await expect(panel()).toContainText('A revised reply.')
    await panel().getByRole('button', { name: 'Close document panel', exact: true }).click(); await body().click(); await page.keyboard.press('Control+z')
    await expect(body().locator('[data-bn-thread-id]')).toContainText('useful')
    await shell().getByRole('button', { name: 'Document comments', exact: true }).click()
    await panel().getByRole('button', { name: 'Delete comment', exact: true }).last().click(); await expect(panel()).toContainText('Comment deleted')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(520, 640); win.setSize(620, 850) }))
    const localized = page.getByRole('complementary', { name: zh['Document comments'], exact: true })
    await expect(localized.getByRole('button', { name: zh['Reply to discussion'], exact: true })).toBeVisible()
    await expect.poll(() => localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await localized.getByRole('button', { name: zh['Reply to discussion'], exact: true }).click()
    await expect.poll(() => localized.locator('.bn-editor[contenteditable=true] .bn-block-content').evaluate(node => getComputedStyle(node, '::after').content)).toContain(zh['Write a comment…'])
    await page.screenshot({ path: join(evidence, '02-chinese-light-comments.png') })
    await localized.getByRole('button', { name: zh['Discard comment'], exact: true }).click()
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, threadId: id, final: await read() }, null, 2)); succeeded = true
  } finally {
    if (!succeeded && page) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
