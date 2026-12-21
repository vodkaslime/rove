import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
test('native multiline search retains rich blocks, protected boundaries, local saving, undo and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-multiline-search-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/writing.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Multiline writing', createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', tags: [], properties: {}, blocks: [
    { ...paragraph('a', ''), props: { future: { retained: true } }, content: [{ type: 'link', href: 'https://example.com/alpha', content: [{ type: 'text', text: 'alpha', styles: { bold: true } }] }] },
    paragraph('b', 'beta'), { ...paragraph('c', 'alpha'), props: { future: { retained: true } } }, paragraph('d', 'beta'),
    paragraph('before-media', 'barrier alpha'), { id: 'opaque', type: 'future.widget', props: { label: 'Protected module', values: [1, 2, 3] } }, paragraph('after-media', 'beta barrier'),
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'cell alpha', styles: {} }], [{ type: 'text', text: 'beta cell', styles: {} }]] }] } },
    { id: 'columns', type: 'roveColumns', props: { gap: 24 }, children: [
      { id: 'left', type: 'roveColumn', props: { width: 1 }, children: [paragraph('left-text', 'column alpha')] },
      { id: 'right', type: 'roveColumn', props: { width: 1 }, children: [paragraph('right-text', 'beta column')] },
    ] },
    { ...paragraph('toggle', 'Folded section'), type: 'toggleListItem', children: [paragraph('fold-a', 'fold alpha'), paragraph('fold-b', 'beta folded')] },
    paragraph('soft', 'hello\nworld'), { ...paragraph('code', 'hello\nworld'), type: 'codeBlock', props: { language: 'text' } }, paragraph('unicode', '😀a😀'),
  ] }
  await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const panel = () => editor().getByRole('region', { name: t('Find in document'), exact: true })
  const query = () => panel().getByRole('textbox', { name: t('Find in document'), exact: true })
  const replacement = () => panel().getByRole('textbox', { name: t('Replace with'), exact: true })
  const block = (id: string) => editor().locator(`[data-id="${id}"]`).first()
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const count = (value: number) => expect(panel().getByRole('status').first()).toContainText(chinese ? `共 ${value} 项` : `of ${value} matches`)
  const close = async () => { await panel().getByRole('button', { name: t('Close document search'), exact: true }).click(); await expect(editor().locator('.bn-editor')).toBeFocused() }
  const action = async (name: keyof typeof en) => { await editor().getByLabel(t('Document actions'), { exact: true }).click(); await editor().getByRole('button', { name: t(name), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await expect(editor()).toBeVisible(); await editor().locator('.bn-editor').focus(); await page.waitForTimeout(220)
  }
  try {
    await launch()
    const original = (await disk()).blocks
    await editor().locator('.bn-editor').focus(); await page.keyboard.press('Control+Home')
    await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+End')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toContain('beta')
    await page.keyboard.press('Control+h'); await expect(query()).toHaveValue('alpha\nbeta'); await count(3)
    // A real OS clipboard paste retains newlines in the search field.
    await app!.evaluate(({ clipboard }) => clipboard.writeText('alpha\nbeta'))
    await query().selectText(); await query().press('Control+v'); await expect(query()).toHaveValue('alpha\nbeta')
    await query().press('Shift+Enter'); await expect(block('fold-a').locator('.ProseMirror-active-search-match')).toContainText('alpha')
    await expect(block('toggle').locator('.bn-toggle-button').first()).toHaveAttribute('aria-expanded', 'true')
    await query().press('Enter'); await expect(block('a').locator('.ProseMirror-active-search-match')).toHaveText('alpha')
    await replacement().fill('joined'); await replacement().press('Alt+Enter'); await replacement().pressSequentially('second')
    await expect(replacement()).toHaveValue('joined\nsecond')
    await panel().getByRole('button', { name: 'Replace', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await disk()).blocks[0]!.content)).toContain('joined\\nsecond')
    expect((await disk()).blocks.some(item => item.id === 'b')).toBe(false)
    expect((await disk()).blocks.find(item => item.id === 'opaque')).toEqual(original.find(item => item.id === 'opaque'))
    await close(); await page.keyboard.press('Control+z'); await expect.poll(async () => (await disk()).blocks).toEqual(original)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => JSON.stringify((await disk()).blocks[0]!.content)).toContain('joined\\nsecond')
    await page.keyboard.press('Control+z'); await expect.poll(async () => (await disk()).blocks).toEqual(original)
    await page.keyboard.press('Control+h'); await query().fill('^(alpha\\nbeta)$'); await panel().getByRole('checkbox', { name: 'Regular expression', exact: true }).check(); await count(2)
    await replacement().fill('$1 / $1'); await panel().getByRole('button', { name: 'Replace', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks.length).toBeGreaterThan(original.length)
    const repeated = (await disk()).blocks
    expect(new Set(repeated.map(item => item.id)).size).toBe(repeated.length)
    expect(repeated.filter(item => !original.some(source => source.id === item.id) && JSON.stringify(item.content).includes('alpha'))[0]!.props!.future).toEqual({ retained: true })
    await close(); await page.keyboard.press('Control+z'); await expect.poll(async () => (await disk()).blocks).toEqual(original)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => (await disk()).blocks).toEqual(repeated)
    await page.keyboard.press('Control+z'); await expect.poll(async () => (await disk()).blocks).toEqual(original)
    await page.keyboard.press('Control+h'); await query().fill('^(alpha)\\n(beta)$'); await panel().getByRole('checkbox', { name: 'Regular expression', exact: true }).check(); await count(2)
    await replacement().fill('$1\n$2!'); await panel().getByRole('button', { name: 'Replace all', exact: true }).click()
    // Captured beta keeps its formatting; newly inserted punctuation follows
    // the existing replacement engine's initial insertion marks.
    await expect.poll(async () => (await disk()).blocks[1]!.content).toEqual([{ type: 'text', text: 'beta', styles: {} }, { type: 'text', text: '!', styles: { bold: true } }])
    expect((await disk()).blocks[0]).toEqual(original[0]); expect((await disk()).blocks.map(item => item.id)).toEqual(original.map(item => item.id))
    expect((await disk()).blocks[3]!.content).toEqual([{ type: 'text', text: 'beta!', styles: {} }])
    await panel().getByRole('checkbox', { name: 'Regular expression', exact: true }).uncheck()
    for (const text of ['barrier alpha\nbeta barrier', 'cell alpha\nbeta cell', 'column alpha\nbeta column']) {
      await query().fill(text); await expect(panel().getByRole('status').first()).toHaveText('No matches'); await expect(panel().getByRole('button', { name: 'Replace all', exact: true })).toBeDisabled()
    }
    await query().fill('hello'); await query().press('End'); await query().press('Alt+Enter'); await query().pressSequentially('world'); await count(2)
    await replacement().fill('one\ntwo'); await panel().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks.find(item => item.id === 'soft')!.content).toEqual([{ type: 'text', text: 'one\ntwo', styles: {} }])
    await expect.poll(async () => JSON.stringify((await disk()).blocks.find(item => item.id === 'code')!.content)).toContain('one\\ntwo')
    await query().fill('(?=😀|a(?=😀))'); await panel().getByRole('checkbox', { name: 'Regular expression', exact: true }).check(); await count(3)
    await replacement().fill('#'); await panel().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks.find(item => item.id === 'unicode')!.content).toEqual([{ type: 'text', text: '#😀#a#😀', styles: {} }])
    await close(); await page.keyboard.press('Control+z')
    await expect.poll(async () => (await disk()).blocks.find(item => item.id === 'unicode')!.content).toEqual([{ type: 'text', text: '😀a😀', styles: {} }])
    await page.keyboard.press('Control+h')
    await query().fill('fold alpha\nbeta folded\none\ntwo\none\ntwo'); await count(1)
    await replacement().fill('first\nsecond\nthird\nfourth')
    const matchBounds = await editor().locator('.ProseMirror-active-search-match').first().boundingBox(), panelBounds = await panel().boundingBox()
    expect(matchBounds!.y).toBeGreaterThanOrEqual(panelBounds!.y + panelBounds!.height - 1)
    await query().fill('alpha\nbeta!'); await count(2); await page.screenshot({ path: join(evidence, '01-multiline-search.png') })
    await close(); const beforeRestart = (await disk()).blocks
    await app!.close(); app = undefined; await launch(); expect((await disk()).blocks).toEqual(beforeRestart)
    await action('Reading mode'); await expect(editor().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await editor().locator('.bn-editor').press('Control+h'); await query().fill('alpha\nbeta!'); await count(2)
    await expect(replacement()).toHaveCount(0); await expect(panel().getByRole('button', { name: t('Show replacement'), exact: true })).toHaveCount(0)
    await query().press('Enter'); await expect(block('c').locator('.ProseMirror-active-search-match')).toHaveText('alpha')
    expect((await disk()).blocks).toEqual(beforeRestart); await close(); await editor().getByRole('button', { name: 'Edit document', exact: true }).click()
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await editor().locator('.bn-editor').press('Control+h'); await query().fill('alpha\nbeta!')
    await expect(panel().getByRole('status').first()).toContainText('2')
    await replacement().fill('新的一行\n第二行')
    const bounds = await panel().getByRole('button', { name: t('Replace all'), exact: true }).boundingBox()
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))
    await page.screenshot({ path: join(evidence, '02-chinese-multiline-search.png') })
    await query().press('Escape'); await expect(editor().locator('.bn-editor')).toBeFocused()
    expect((await disk()).blocks).toEqual(beforeRestart); expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')); await writeFile(join(evidence, 'final.html'), await page.content().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
