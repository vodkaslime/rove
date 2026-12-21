import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('external native and Markdown renames retain writing, assets, undo, source drafts, history and restart recovery', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(resolve('.artifacts/external-location-workspace-')), profile = join(root, 'profile')
  const settings = join(profile, 'settings.json'), artifacts = test.info().outputPath('evidence')
  for (const directory of [profile, artifacts, join(root, 'Notes/Source'), join(root, 'Notes/Native')]) await mkdir(directory, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Moving note', createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {},
    blocks: Array.from({ length: 35 }, (_, i) => ({ id: 'p' + i, type: 'paragraph', content: [{ type: 'text', text: 'Paragraph ' + i + ': keep this writing.', styles: {} }] })) }
  await writeFile(join(root, 'Notes/note.rove.json'), JSON.stringify(note))
  const markdown = '# Moving Markdown\n\n![Local picture](image.svg)\n\nRetain the exact original source.\n'
  await writeFile(join(root, 'Notes/Source/writing.md'), markdown)
  await writeFile(join(root, 'Notes/Source/image.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#7d9b51"/></svg>')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false
  const errors: string[] = [], pids: number[] = []
  const documents = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const editorText = () => source().getByRole('textbox', { name: 'Editor text', exact: true })
  const pane = (index: number) => documents().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const block = (index: number) => pane(index).locator('[data-id=p0] .bn-inline-content').first()
  const native = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8')) as NoteDocument
  const action = async (name: string) => { await documents().getByLabel('Document actions', { exact: true }).click(); await documents().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const sourceAction = async (name: string) => {
    const button = source().getByRole('button', { name, exact: true })
    if (!await button.isVisible()) await source().getByLabel('Editor actions', { exact: true }).click()
    await button.click()
  }
  const autoSave = async (enabled: boolean) => {
    await sourceAction('Editor settings')
    const panel = source().getByRole('complementary', { name: 'Editor settings', exact: true })
    await panel.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(panel.getByRole('status')).toHaveText('Editor preferences applied.')
    await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
  }
  const selectedFile = (name: string) => source().getByRole('tab', { name, exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack || error.message))
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  try {
    await launch(); await expect(pane(0).getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(note.title)
    await block(0).click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Original local edit.')
    await expect.poll(async () => JSON.stringify(await native('Notes/note.rove.json'))).toContain('Original local edit.')
    const retained = await pane(0).locator('.bn-editor').elementHandle()
    await action('Edit document source')
    const draft = page.getByRole('dialog', { name: 'Document source', exact: true })
    await draft.getByRole('textbox', { name: 'Document source text', exact: true }).fill('{ "unfinished":')
    await draft.getByRole('button', { name: 'Close document source', exact: true }).click()
    await rename(join(root, 'Notes/note.rove.json'), join(root, 'Notes/renamed.rove.json'))
    await expect(documents().locator('footer')).toContainText('Notes/renamed.rove.json', { timeout: 15000 })
    expect(await retained!.evaluate(node => node.isConnected)).toBe(true)
    await documents().getByRole('button', { name: 'Resume source editing', exact: true }).click()
    await expect(draft.getByRole('textbox', { name: 'Document source text', exact: true })).toHaveText('{ "unfinished":')
    await draft.getByRole('textbox', { name: 'Document source text', exact: true }).fill(JSON.stringify({ ...await native('Notes/renamed.rove.json'), title: 'Source after rename' }))
    await draft.getByRole('button', { name: 'Apply source', exact: true }).click()
    await expect.poll(async () => (await native('Notes/renamed.rove.json')).title).toBe('Source after rename')
    await documents().getByRole('button', { name: 'Undo source changes', exact: true }).click()
    await expect.poll(async () => (await native('Notes/renamed.rove.json')).title).toBe(note.title)
    await action('Open in other pane'); await block(1).click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Continue after moving.')
    await rename(join(root, 'Notes/renamed.rove.json'), join(root, 'Notes/Native/moved.rove.json'))
    await expect(documents().locator('footer')).toContainText('Notes/Native/moved.rove.json', { timeout: 15000 })
    await expect.poll(async () => JSON.stringify(await native('Notes/Native/moved.rove.json'))).toContain('Continue after moving.')
    await expect(block(0)).toContainText('Continue after moving.')
    await pane(1).locator('.bn-editor').focus(); await page.keyboard.press('Control+z')
    await expect(block(0)).not.toContainText('Continue after moving.')
    await page.keyboard.press('Control+Shift+z'); await expect(block(0)).toContainText('Continue after moving.')
    await assertMissing('Notes/note.rove.json'); await assertMissing('Notes/renamed.rove.json')
    await page.screenshot({ path: join(artifacts, '01-native-followed.png') })
    await action('Open source editor'); await openSourceFile(page, 'Notes/Source/writing.md')
    await expect.poll(() => source().getByRole('img', { name: 'Local picture' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await source().getByRole('combobox', { name: 'Markdown view', exact: true }).selectOption('source')
    const retainedSource = await editorText().elementHandle()
    await editorText().press('Control+End'); await page.keyboard.insertText('Saved before rename.\n')
    const savedMarkdown = markdown + 'Saved before rename.\n'
    await expect.poll(() => readFile(join(root, 'Notes/Source/writing.md'), 'utf8')).toBe(savedMarkdown)
    await rename(join(root, 'Notes/Source/writing.md'), join(root, 'Notes/Source/renamed.md'))
    await expect(selectedFile('renamed.md')).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await expect(source().getByRole('navigation', { name: 'Document library', exact: true }).getByText('Notes/Source/writing.md', { exact: true })).toHaveCount(0)
    expect(await retainedSource!.evaluate(node => node.isConnected)).toBe(true)
    await editorText().focus(); await page.keyboard.press('Control+z')
    await expect.poll(() => readFile(join(root, 'Notes/Source/renamed.md'), 'utf8')).toBe(markdown)
    await page.keyboard.press('Control+Shift+z')
    await expect.poll(() => readFile(join(root, 'Notes/Source/renamed.md'), 'utf8')).toBe(savedMarkdown)
    await sourceAction('Version history')
    const history = page.getByRole('dialog', { name: 'Version history', exact: true })
    await expect(history.getByRole('navigation', { name: 'Saved versions' }).getByRole('button').first()).toBeVisible()
    await history.getByRole('button', { name: 'Close version history', exact: true }).click()
    await autoSave(false)
    await editorText().press('Control+End'); await page.keyboard.insertText('Manual draft survives.\n')
    await rename(join(root, 'Notes/Source'), join(root, 'Notes/Destination'))
    await expect(source().getByRole('tab').and(source().getByTitle('Notes/Destination/renamed.md', { exact: true }))).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await expect(editorText()).toContainText('Manual draft survives.')
    expect(await readFile(join(root, 'Notes/Destination/renamed.md'), 'utf8')).toBe(savedMarkdown)
    await source().getByRole('combobox', { name: 'Markdown view', exact: true }).selectOption('live')
    await expect.poll(() => source().getByRole('img', { name: 'Local picture' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await page.screenshot({ path: join(artifacts, '02-markdown-folder-followed.png') })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editorText()).toContainText('Manual draft survives.')
    await app!.close(); app = undefined
    await rename(join(root, 'Notes/Destination'), join(root, 'Notes/Final'))
    await launch(); await expect(source().getByRole('tab').and(source().getByTitle('Notes/Final/renamed.md', { exact: true }))).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await expect(editorText()).toContainText('Manual draft survives.')
    await expect.poll(() => source().getByRole('img', { name: 'Local picture' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await rename(join(root, 'Notes/Final/renamed.md'), join(root, 'Notes/Final/review.md'))
    await writeFile(join(root, 'Notes/Final/review.md'), savedMarkdown.replace('Moving Markdown', 'Outside title'))
    await expect(source().getByRole('button', { name: 'Compare file versions', exact: true })).toBeVisible({ timeout: 15000 })
    const currentSettings = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...currentSettings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(980, 800)))
    await page.getByRole('button', { name: zh['Compare file versions'], exact: true }).click()
    const conflict = page.getByRole('dialog', { name: zh['Compare file versions'], exact: true })
    await expect(conflict).toContainText('Notes/Final/review.md')
    await expect(conflict.getByRole('textbox', { name: zh['Your file version'], exact: true })).toHaveValue(/Manual draft survives\./)
    await expect(conflict.getByRole('textbox', { name: zh['Disk file version'], exact: true })).toHaveValue(/Outside title/)
    await page.screenshot({ path: join(artifacts, '03-renamed-conflict-chinese.png') })
    await conflict.getByRole('button', { name: zh['Merge file changes'], exact: true }).click()
    const local = page.getByRole('region', { name: zh['Text editor'], exact: true }).getByRole('textbox', { name: zh['Editor text'], exact: true })
    await expect(local).toContainText('Outside title'); await expect(local).toContainText('Manual draft survives.')
    await local.press('Control+s')
    await expect.poll(() => readFile(join(root, 'Notes/Final/review.md'), 'utf8')).toContain('Manual draft survives.')
    await assertMissing('Notes/Final/renamed.md')
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    succeeded = true
  } finally {
    if (page && !page.isClosed() && !succeeded) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(artifacts, 'result.json'), JSON.stringify({ root, succeeded, errors, pids }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
  async function assertMissing(path: string) { await expect(readFile(join(root, path))).rejects.toMatchObject({ code: 'ENOENT' }) }
})
