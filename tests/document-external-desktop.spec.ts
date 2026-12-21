import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentText, type NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const paragraph = (id: string, text: string) => ({ id, type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const note = (): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Outside changes',
  createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {},
  blocks: Array.from({ length: 45 }, (_, i) => paragraph('p' + i, 'Paragraph ' + i + '. Original writing.')) })

async function desktop(name: string, action: (context: {
  page(): Page; app(): ElectronApplication; restart(): Promise<void>; root: string; settings: string; artifacts: string;
  disk(): Promise<NoteDocument>; outside(document: NoteDocument): Promise<void>;
}) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'rove-external-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-external-desktop', name)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/observed.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, JSON.stringify(note()))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page | undefined, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor(page)).toBeVisible()
  }
  try {
    await launch()
    await action({ page: () => page!, app: () => app!, root, settings, artifacts,
      restart: async () => { await app!.close(); app = undefined; await launch() },
      disk: async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument,
      outside: async document => { await writeFile(path, JSON.stringify(document)) },
    })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
}
const editor = (page: Page) => page.getByRole('region', { name: 'Document editor', exact: true })
const pane = (page: Page, index = 0) => editor(page).getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
const block = (page: Page, id: string, index = 0) => pane(page, index).locator('[data-id="' + id + '"] .bn-inline-content').first()
async function actions(page: Page, name: string) {
  await editor(page).getByLabel('Document actions', { exact: true }).click()
  await editor(page).getByRole('button', { name, exact: true }).click()
}
async function replace(page: Page, id: string, value: string) {
  await block(page, id).click(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); await page.keyboard.insertText(value)
}
async function compare(page: Page) {
  await editor(page).getByRole('button', { name: 'Review disk version', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Compare external changes', exact: true })
  await expect(dialog).toBeVisible(); await expect(dialog.getByRole('button', { name: 'Refresh comparison', exact: true })).toBeEnabled(); return dialog
}

test('outside updates refresh existing panes, preserve local undo and carets, and retain unreadable originals', async () => {
  test.setTimeout(180000)
  await desktop('observation', async context => {
    const page = context.page(), title = () => pane(page).getByRole('textbox', { name: 'Document title', exact: true })
    await expect(title()).toHaveValue('Outside changes')
    await actions(page, 'Open in other pane')
    await block(page, 'p20').click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Local edit.')
    await expect.poll(async () => documentText((await context.disk()).blocks)).toContain('Local edit.')
    const canvas = pane(page).locator('.bn-editor')
    await canvas.evaluate(node => node.setAttribute('data-observation-marker', 'retained'))
    const scroll = await title().evaluate(node => node.closest('[role="tabpanel"]')!.scrollTop)
    const changed = await context.disk(); changed.blocks[0] = paragraph('p0', 'Changed first paragraph.'); changed.blocks[44] = paragraph('p44', 'Changed final paragraph.')
    await context.outside(changed)
    await expect(block(page, 'p0')).toHaveText('Changed first paragraph.', { timeout: 10000 })
    await expect(block(page, 'p44', 1)).toHaveText('Changed final paragraph.')
    await expect(canvas).toHaveAttribute('data-observation-marker', 'retained')
    expect(await title().evaluate(node => node.closest('[role="tabpanel"]')!.scrollTop)).toBe(scroll)
    expect(await page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe('p20')
    await page.keyboard.press('Control+z')
    await expect(block(page, 'p20', 1)).not.toContainText('Local edit.')
    await expect(block(page, 'p0')).toHaveText('Changed first paragraph.')
    await page.keyboard.press('Control+Shift+z'); await expect(block(page, 'p20', 1)).toContainText('Local edit.')
    await expect.poll(async () => documentText((await context.disk()).blocks)).toContain('Local edit.')
    await page.screenshot({ path: join(context.artifacts, '01-external-same-note-panes.png') })
    const valid = await context.disk(), path = join(context.root, 'Notes/observed.rove.json')
    await writeFile(path, '{ invalid document')
    await expect(editor(page)).toContainText('The disk document could not be read. Your version is retained.', { timeout: 10000 })
    await expect(block(page, 'p20')).toContainText('Local edit.')
    expect(await readFile(path, 'utf8')).toBe('{ invalid document')
    await context.outside({ ...valid, id: crypto.randomUUID() })
    await expect(editor(page)).toContainText('The document identity changed outside this editor.', { timeout: 10000 })
    await rm(path)
    await expect(editor(page)).toContainText('The disk document is missing. Your version is retained.', { timeout: 10000 })
    await context.outside(valid)
    const dialog = await compare(page)
    await expect(dialog).toContainText('These changes can be combined without conflicts.')
    await dialog.getByRole('button', { name: 'Apply merge', exact: true }).click()
    await expect(editor(page).getByRole('button', { name: 'Review disk version', exact: true })).toHaveCount(0)
    const malformed = structuredClone(valid)
    malformed.blocks[0] = { id: 'p0', type: 'table', content: { type: 'tableContent', rows: [{ cells: null }] } }
    await context.outside(malformed)
    await expect(editor(page)).toContainText('The disk document contains invalid block data. Your version is retained.', { timeout: 10000 })
    await expect(block(page, 'p0')).toHaveText('Changed first paragraph.')
    await context.outside(valid)
    const repair = await compare(page); await repair.getByRole('button', { name: 'Apply merge', exact: true }).click()
    const added = { ...note(), title: 'Created outside Rove' }
    await writeFile(join(context.root, 'Notes/added.rove.json'), JSON.stringify(added))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await editor(page).getByRole('button', { name: 'Switch document', exact: true }).click()
    const switcher = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await switcher.getByRole('combobox').fill('Created outside Rove')
    await expect(switcher.getByRole('option')).toContainText('Created outside Rove', { timeout: 10000 })
    await page.keyboard.press('Escape')
  })
})

test('reviewed merges combine independent edits, reject stale previews and recover both versions after restart', async () => {
  test.setTimeout(180000)
  await desktop('merge', async context => {
    let page = context.page()
    await expect(pane(page).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Outside changes')
    await actions(page, 'Open in other pane')
    const baseline = await context.disk(), external = structuredClone(baseline)
    external.blocks[1] = paragraph('p1', 'Paragraph 1. Original writing. Disk addition.'); external.properties.origin = 'outside'
    await block(page, 'p1').click(); await page.keyboard.press('Home'); await page.keyboard.insertText('Local prefix. ')
    await context.outside(external)
    let dialog = await compare(page)
    await expect(dialog).toContainText('These changes can be combined without conflicts.')
    await dialog.getByText('Merged preview', { exact: true }).click()
    await expect(dialog).toContainText('Local prefix. Paragraph 1. Original writing. Disk addition.')
    await page.screenshot({ path: join(context.artifacts, '01-independent-merge-dark.png') })
    await dialog.getByRole('button', { name: 'Apply merge', exact: true }).click()
    await expect.poll(async () => documentText((await context.disk()).blocks)).toContain('Local prefix. Paragraph 1. Original writing. Disk addition.')
    await expect(block(page, 'p1', 1)).toHaveText('Local prefix. Paragraph 1. Original writing. Disk addition.')
    expect((await context.disk()).properties.origin).toBe('outside')
    await editor(page).getByRole('button', { name: 'Undo merge', exact: true }).click()
    await expect.poll(async () => (await context.disk()).properties).toEqual({})
    await expect(block(page, 'p1')).toHaveText('Local prefix. Paragraph 1. Original writing.')
    await expect(block(page, 'p1', 1)).toHaveText('Local prefix. Paragraph 1. Original writing.')
    const overlapping = await context.disk(); overlapping.blocks[2] = paragraph('p2', 'Outside wording.')
    await replace(page, 'p2', 'My wording.'); await context.outside(overlapping)
    dialog = await compare(page)
    await expect(dialog.getByRole('button', { name: 'Apply merge', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Use my version', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Apply merge', exact: true })).toBeEnabled()
    const newer = structuredClone(overlapping); newer.blocks[2] = paragraph('p2', 'Outside wording changed again.')
    await context.outside(newer)
    await expect(dialog).toContainText('The document changed. Refresh the comparison before merging.', { timeout: 10000 })
    await expect(dialog.getByRole('button', { name: 'Apply merge', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Refresh comparison', exact: true }).click()
    await dialog.getByRole('button', { name: 'Use disk version', exact: true }).click()
    await page.screenshot({ path: join(context.artifacts, '02-overlapping-versions-dark.png') })
    await dialog.getByRole('button', { name: 'Apply merge', exact: true }).click()
    await expect(block(page, 'p2')).toHaveText('Outside wording changed again.')
    await expect.poll(async () => documentText((await context.disk()).blocks)).toContain('Outside wording changed again.')
    const conversion = await context.disk(); conversion.blocks[5] = paragraph('p5', 'Outside content during conversion.')
    await block(page, 'p5').click(); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End')
    await page.getByRole('button', { name: 'Paragraph', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Heading 2', exact: true }).click()
    await context.outside(conversion)
    dialog = await compare(page)
    await expect(dialog.getByRole('button', { name: 'Apply merge', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Use my version', exact: true }).click()
    await dialog.getByRole('button', { name: 'Apply merge', exact: true }).click()
    await expect.poll(async () => (await context.disk()).blocks[5]!.type).toBe('heading')
    await expect(pane(page, 1).locator('[data-id="p5"] [data-content-type="heading"]')).toHaveCount(1)
    expect(documentText([(await context.disk()).blocks[5]!])).toBe('Paragraph 5. Original writing.')
    const restartDisk = await context.disk(); restartDisk.blocks[3] = paragraph('p3', 'Recover outside wording.')
    await replace(page, 'p3', 'Recover my wording.'); await context.outside(restartDisk)
    await expect(editor(page).getByRole('button', { name: 'Review disk version', exact: true })).toBeVisible()
    await context.restart(); page = context.page()
    await expect(block(page, 'p3')).toHaveText('Recover my wording.')
    expect(documentText((await context.disk()).blocks)).toContain('Recover outside wording.')
    dialog = await compare(page)
    await expect(dialog).not.toContainText('This older draft has no common saved version.')
    await dialog.getByRole('button', { name: 'Use my version', exact: true }).click()
    await dialog.getByRole('button', { name: 'Apply merge', exact: true }).click()
    await expect.poll(async () => documentText((await context.disk()).blocks)).toContain('Recover my wording.')
    const last = await context.disk(); last.blocks[4] = paragraph('p4', '外部编辑的内容。')
    await replace(page, 'p4', '我正在写的内容。'); await context.outside(last)
    await compare(page)
    const settings = JSON.parse(await readFile(context.settings, 'utf8'))
    await writeFile(context.settings, JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await context.app().browserWindow(page).then(window => window.evaluate(win => win.setSize(650, 800)))
    await expect(page.getByRole('dialog', { name: zh['Compare external changes'], exact: true })).toBeVisible()
    await page.screenshot({ path: join(context.artifacts, '03-conflicts-chinese-light-narrow.png') })
    await page.keyboard.press('Escape')
  })
})
