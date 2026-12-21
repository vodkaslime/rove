import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import type { DocumentViewport, SavedDocumentViews } from '../packages/editor/src/shared/document-views.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('reading mode protects content, retains semantic positions across delayed media and layout changes, and shows live statistics', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-reading-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-reading-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="1200"><rect width="640" height="1200" fill="#90ad55"/><path d="M0 1200 640 0" stroke="#22332a" stroke-width="100"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/illustration.svg'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), picture)
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Reading notes', createdAt: '2026-12-11T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', tags: [], properties: {}, blocks: [
    { id: 'illustration', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#' + encodeURIComponent('image/svg+xml'), name: 'illustration.svg', caption: 'A tall local illustration', previewWidth: 280 } },
    ...Array.from({ length: 60 }, (_, i) => ({ id: 'passage-' + i, type: 'paragraph', content: [{ type: 'text', text: 'Passage ' + i + '. ' + 'Readable paragraphs keep their place as the surrounding layout changes. '.repeat(4), styles: {} }] })),
  ] }
  const folded = note.blocks.splice(31, 10)
  note.blocks.splice(31, 0, { id: 'reading-section', type: 'toggleListItem', content: [{ type: 'text', text: 'A collapsible reading section', styles: {} }], children: folded })
  const introduction = note.blocks[1]!.content
  if (Array.isArray(introduction)) introduction.push({ type: 'link', href: 'rove-note:' + note.id + '#passage-30', content: [{ type: 'text', text: 'Jump to the reading section', styles: {} }] })
  const path = join(root, 'Notes/reading.rove.json'); await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const pane = (index = 0) => editor().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const title = (index = 0) => pane(index).getByRole('textbox', { name: 'Document title', exact: true })
  const block = (id: string, index = 0) => pane(index).locator('[data-id="' + id + '"] .bn-inline-content').first()
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('rove.documents.views.'))!)!) as SavedDocumentViews)
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    // Hold only local image DOM publication, then allow the real Blob to decode.
    await page.evaluate(() => {
      const original = Element.prototype.setAttribute, pending: (() => void)[] = []
      const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!
      Object.defineProperty(HTMLImageElement.prototype, 'src', { ...source, set(value: string) {
        if (value.startsWith('blob:')) pending.push(() => source.set!.call(this, value))
        else source.set!.call(this, value)
      } })
      Element.prototype.setAttribute = function(name, value) {
        if (this instanceof HTMLImageElement && name === 'src' && value.startsWith('blob:')) pending.push(() => original.call(this, name, value))
        else original.call(this, name, value)
      }
      ;(window as unknown as { releaseReadingImages(): void }).releaseReadingImages = () => { Element.prototype.setAttribute = original; Object.defineProperty(HTMLImageElement.prototype, 'src', source); pending.splice(0).forEach(apply => apply()) }
    })
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false; await expect(title()).toBeEnabled()
  }
  const releaseImages = () => page.evaluate(() => (window as unknown as { releaseReadingImages(): void }).releaseReadingImages())
  const top = (anchor: DocumentViewport, index = 0) => block(anchor.blockId, index).evaluate((node, anchor) => {
    const scroller = node.closest('[role=tabpanel]')!, walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    let offset = anchor.textOffset ?? 0
    while (walker.nextNode()) {
      const text = walker.currentNode as Text
      if (offset <= text.length) { const range = document.createRange(); range.setStart(text, offset); range.collapse(true); return range.getBoundingClientRect().top - scroller.getBoundingClientRect().top }
      offset -= text.length
    }
    return NaN
  }, anchor)
  const stable = async (anchor: DocumentViewport, index = 0) => expect.poll(async () => Math.abs(await top(anchor, index) - anchor.offset)).toBeLessThan(2)
  try {
    await launch(); await actions('Reading mode')
    await expect(pane().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false'); await expect(title()).toHaveAttribute('readonly', '')
    const initial = await readFile(path, 'utf8')
    await block('passage-0').click(); await page!.keyboard.type('/should not edit'); await page!.keyboard.press('Control+z')
    expect(await readFile(path, 'utf8')).toBe(initial); await expect(page!.locator('.bn-suggestion-menu')).toHaveCount(0)
    const previousClipboard = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length).map(async item =>
      new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await block('passage-0').evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range) })
      await page!.keyboard.press('Control+c')
      await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('Passage 0.')
    } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), previousClipboard); await previousClipboard.dispose() }
    await block('passage-0').locator('a').click()
    await expect(block('passage-30')).toBeInViewport()
    await expect(pane().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await pane().locator('.bn-editor').press('Control+h')
    const search = editor().getByRole('region', { name: 'Find in document', exact: true })
    await search.getByRole('textbox', { name: 'Find in document', exact: true }).fill('Passage 30.')
    await expect(search.getByRole('status')).toContainText('1 of 1'); await expect(search.getByLabel('Show replacement', { exact: true })).toHaveCount(0)
    await search.getByRole('button', { name: 'Close document search', exact: true }).click()
    await expect(search).toHaveCount(0)
    await page!.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await block('passage-30').evaluate(node => { const scroller = node.closest('[role=tabpanel]')!; scroller.scrollTop += node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 10 })
    await expect.poll(async () => (await saved()).tabs[0]?.positions?.[0]?.viewport?.blockId).toBe('passage-30')
    const anchor = (await saved()).tabs[0]!.positions![0]!.viewport!
    expect(anchor.textOffset).toBeDefined(); await stable(anchor)
    await expect(pane().locator('img')).toHaveCount(1); expect(await pane().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(0)
    await releaseImages(); await expect.poll(() => pane().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(640)
    await stable(anchor)
    await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click(); await stable(anchor)
    await actions('Editor settings')
    const preferences = editor().getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.getByLabel('Font size', { exact: true }).fill('20')
    await preferences.getByLabel('Line height', { exact: true }).fill('1.8')
    await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await expect.poll(() => pane().locator('[data-reading]').evaluate(node => getComputedStyle(node).fontSize)).toBe('20px')
    await stable(anchor); await page!.screenshot({ path: join(artifacts, '01-reading-position.png') })
    await app!.close(); app = undefined; await launch()
    await expect(pane().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await stable(anchor); await releaseImages(); await expect.poll(() => pane().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(640); await stable(anchor)
    await actions('Open in other pane')
    await expect(pane(0).locator('.bn-editor')).toHaveAttribute('contenteditable', 'false'); await expect(pane(1).locator('.bn-editor')).toHaveAttribute('contenteditable', 'true')
    await block('passage-0', 1).click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' Added from the editing pane. '.repeat(20))
    await expect.poll(async () => JSON.stringify(await read())).toContain('Added from the editing pane.')
    await expect(block('passage-0', 0)).toContainText('Added from the editing pane.'); await stable(anchor, 0)
    await actions('Document statistics')
    const statistics = editor().getByRole('complementary', { name: 'Document statistics', exact: true })
    await expect(statistics.locator('dl > div').filter({ has: page!.getByText('Content blocks', { exact: true }) }).locator('dd')).toHaveText('62')
    await expect(statistics.locator('dl > div').filter({ has: page!.getByText('Attachments', { exact: true }) }).locator('dd')).toHaveText('1')
    const oldWords = await statistics.locator('dl > div').filter({ has: page!.getByText('Words', { exact: true }) }).locator('dd').textContent()
    await block('passage-1', 1).click(); await page!.keyboard.press('End'); await page!.keyboard.insertText(' Additional words update the count.')
    await expect(statistics.locator('dl > div').filter({ has: page!.getByText('Words', { exact: true }) }).locator('dd')).not.toHaveText(oldWords!)
    await statistics.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await actions('Reading mode'); await expect(pane(1).locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await actions('Edit document'); await expect(pane(1).locator('.bn-editor')).toHaveAttribute('contenteditable', 'true')
    await pane(1).locator('.bn-editor').focus(); await page!.keyboard.press('Control+z')
    await expect(block('passage-1', 1)).not.toContainText('Additional words')
    await pane(1).getByRole('button', { name: 'Close editor pane', exact: true }).click(); await stable(anchor)
    const currentPrefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...currentPrefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 780)))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true }); await expect(chinese).toBeVisible()
    await chinese.getByLabel('文档操作', { exact: true }).click(); await chinese.getByRole('button', { name: '文档统计', exact: true }).click()
    await expect(chinese.getByRole('complementary', { name: '文档统计', exact: true })).toBeVisible()
    await page!.screenshot({ path: join(artifacts, '02-statistics-chinese-light.png') })
    await chinese.getByRole('button', { name: '关闭文档面板', exact: true }).click()
    const toggle = chinese.locator('[data-id="reading-section"] .bn-toggle-button').first()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true'); await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(1100, 780)))
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}); await writeFile(join(artifacts, 'views.json'), JSON.stringify(await saved(), null, 2)).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
