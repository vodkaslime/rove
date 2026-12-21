import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('real terminal snapshots and connected blocks retain local files, explicit saves, undo, provider fallback and restart behavior', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-terminal-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-terminal-desktop')
  for (const path of [profile, artifacts, join(root, 'Notes')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/output.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Terminal notebook', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {},
    blocks: [{ id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Notes beside the running shell.', styles: {} }] }] }
  await writeFile(path, JSON.stringify(note))
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const live = () => editor().getByRole('region', { name: 'Terminal output block', exact: true })
  const capture = () => page.getByRole('region', { name: 'Terminal to editor', exact: true })
  const open = async (name: string) => { await selectModule(page, name); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const exportHtml = async (name: string) => {
    await actions('Export document'); const transfer = page.getByRole('dialog', { name: 'Export document', exact: true })
    await transfer.getByLabel('Export format', { exact: true }).selectOption('html')
    const exported = join(root, name + '.zip'), native = await app!.browserWindow(page)
    await native.evaluate((window, destination) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, exported)
    await transfer.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect.poll(async () => { try { return (await readFile(exported)).length } catch { return 0 } }).toBeGreaterThan(0)
    const files = readDocumentArchive(new Uint8Array(await readFile(exported))), html = Object.entries(files).find(([name]) => name.endsWith('.html'))![1]
    await transfer.getByRole('button', { name: 'Close document panel', exact: true }).click()
    const htmlPath = join(root, name + '.html'); await writeFile(htmlPath, html)
    const opening = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => {
      const window = new BrowserWindow({ width: 1000, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
      void window.loadFile(path)
    }, htmlPath)
    const consumer = await opening
    try {
      await expect(consumer.getByRole('heading', { name: note.title, exact: true })).toBeVisible()
      expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
      await consumer.screenshot({ path: join(artifacts, name + '.png') })
      return await consumer.locator('body').innerText()
    } finally { await consumer.close(); await page.bringToFront() }
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) }); await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(note.title)
  }
  try {
    await launch()
    const terminal = (await page.evaluate(root => window.rove.terminal.list(root), root))[0]!.id
    await page.evaluate(id => window.rove.terminal.write(id, "bash -c 'printf \"phase-one\\n\"; while [ ! -f .terminal-release ]; do sleep 0.1; done; printf \"phase-two\\n\"'\n"), terminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.commands(id)).some(command => command.command.includes('phase-one')), terminal)).toBe(true)
    const command = (await page.evaluate(id => window.rove.terminal.commands(id), terminal)).find(command => command.command.includes('phase-one'))!
    await openModules(page); await page.getByRole('button', { name: 'New module', exact: true }).click(); await page.getByText('Start from a template', { exact: true }).click()
    const moduleName = page.getByLabel('Module name', { exact: true })
    await moduleName.fill('invalid module'); expect(await moduleName.evaluate(input => (input as HTMLInputElement).validity.patternMismatch)).toBe(true)
    await moduleName.fill('output-link'); expect(await moduleName.evaluate(input => (input as HTMLInputElement).validity.valid)).toBe(true)
    await page.getByLabel('Module template', { exact: true }).selectOption('terminal-to-editor')
    await page.getByRole('button', { name: 'Create module', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await capture().getByLabel('Terminal source', { exact: true }).selectOption(terminal)
    await capture().getByLabel('Command', { exact: true }).selectOption(command.id)
    await capture().getByLabel('Editor module', { exact: true }).selectOption({ index: 1 })
    await capture().getByLabel('Editor surface', { exact: true }).selectOption('document')
    await capture().getByLabel('Destination document', { exact: true }).selectOption(note.id)
    await capture().getByRole('button', { name: 'Preview insertion', exact: true }).click()
    await expect(capture().locator('[data-editor-insertion-preview]')).toContainText('phase-one')
    await capture().getByRole('button', { name: 'Insert into editor', exact: true }).click()
    await expect(capture().getByRole('status')).toContainText('Inserted into the editor')
    await expect.poll(async () => (await disk()).blocks.length).toBe(2)
    const snapshot = (await disk()).blocks[1]!
    expect(snapshot.type).toBe('codeBlock'); expect(snapshot.props!.terminalCapture).toBeTruthy()
    await open('Text editor'); await expect(editor().locator('.bn-editor pre')).toContainText('phase-one')
    await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks).toEqual(note.blocks)
    await open('output-link'); await capture().getByRole('button', { name: 'Preview insertion', exact: true }).click()
    await open('Text editor'); await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Edited after preview')
    await expect.poll(async () => (await disk()).title).toBe('Edited after preview')
    await open('output-link'); await capture().getByRole('button', { name: 'Insert into editor', exact: true }).click()
    await expect(capture().getByRole('alert')).toContainText('The insertion did not finish.')
    expect((await disk()).blocks).toEqual(note.blocks)
    await open('Text editor'); await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill(note.title)
    await expect.poll(async () => (await disk()).title).toBe(note.title)
    await open('output-link'); await capture().getByLabel('Output behavior', { exact: true }).selectOption('connected')
    await capture().getByRole('button', { name: 'Preview insertion', exact: true }).click(); await capture().getByRole('button', { name: 'Insert into editor', exact: true }).click()
    await expect(capture().getByRole('status')).toContainText('Inserted into the editor')
    await open('Text editor'); await expect(live().locator('[data-terminal-document-output]')).toContainText('phase-one')
    await expect(live().getByRole('status')).toHaveText('Connected terminal output')
    await expect.poll(async () => (await disk()).blocks[1]?.type).toBe('rove.terminal-output.output-link')
    const savedBefore = await readFile(path, 'utf8')
    await writeFile(join(root, '.terminal-release'), 'continue')
    await expect.poll(() => page.evaluate(async ({ terminal, command }) => (await window.rove.terminal.commands(terminal)).find(row => row.id === command)?.status, { terminal, command: command.id })).toBe('completed')
    await expect(live().locator('[data-terminal-document-output]')).toContainText('\nphase-two')
    await expect(live().getByText('New output has not been saved to this document.', { exact: true })).toBeVisible()
    expect(await readFile(path, 'utf8')).toBe(savedBefore)
    await page.screenshot({ path: join(artifacts, '01-live-unsaved.png') })
    await actions('Reading mode')
    await expect(live().locator('[data-terminal-document-output]')).toContainText('\nphase-two')
    await expect(live().getByRole('button', { name: 'Save latest output', exact: true })).toHaveCount(0)
    await expect(live().getByLabel('Terminal output actions', { exact: true })).toHaveCount(0)
    expect(await readFile(path, 'utf8')).toBe(savedBefore)
    await actions('Edit document')
    const unsavedHtml = await exportHtml('before-saving-output')
    expect(unsavedHtml).toContain('phase-one'); expect(unsavedHtml).not.toContain('\nphase-two')
    await actions('Version history'); const history = page.getByRole('dialog', { name: 'Version history', exact: true })
    await history.getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').first().click()
    await expect(history.locator('[data-version=after]')).toContainText('phase-one')
    await expect(history.locator('[data-version=after] [data-terminal-document-output]')).toHaveText(JSON.parse(savedBefore).blocks[1].props.terminalOutput.saved.text)
    await expect(history.getByRole('button', { name: 'Save latest output', exact: true })).toHaveCount(0)
    await history.getByRole('button', { name: 'Close document panel', exact: true }).click()
    expect(await readFile(path, 'utf8')).toBe(savedBefore)
    await actions('Open in other pane'); await expect(live()).toHaveCount(2)
    for (const block of await live().all()) await expect(block.locator('[data-terminal-document-output]')).toContainText(/\nphase-two$/)
    await live().first().getByRole('button', { name: 'Pause terminal output', exact: true }).click()
    for (const block of await live().all()) {
      await expect(block.getByRole('status')).toHaveText('Terminal output paused')
      await expect(block.locator('[data-terminal-document-output]')).toContainText(/\nphase-two$/)
    }
    await editor().getByRole('group', { name: 'Second editor pane', exact: true }).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await expect(live().getByRole('status')).toHaveText('Terminal output paused')
    await expect(live().locator('[data-terminal-document-output]')).toContainText(/\nphase-two$/)
    await expect.poll(async () => ((await disk()).blocks[1]!.props!.terminalOutput as { following: boolean }).following).toBe(false)
    expect(((await disk()).blocks[1]!.props!.terminalOutput as { saved: unknown }).saved).toEqual(JSON.parse(savedBefore).blocks[1].props.terminalOutput.saved)
    await expect(live().getByText('New output has not been saved to this document.', { exact: true })).toBeVisible()
    await page.screenshot({ path: join(artifacts, '04-paused-unsaved.png') })
    await live().getByRole('button', { name: 'Save latest output', exact: true }).click()
    await expect.poll(async () => JSON.stringify((await disk()).blocks[1]?.props)).toContain('completed')
    await live().getByRole('button', { name: 'Resume terminal output', exact: true }).click()
    await expect.poll(async () => ((await disk()).blocks[1]!.props!.terminalOutput as { following: boolean }).following).toBe(true)
    const savedComplete = await readFile(path, 'utf8')
    await live().getByRole('button', { name: 'Pause terminal output', exact: true }).click()
    await expect(live().getByRole('status')).toHaveText('Terminal output paused')
    await live().getByRole('button', { name: 'Resume terminal output', exact: true }).click()
    await expect(live().getByRole('status')).toHaveText('Connected terminal output')
    await live().getByLabel('Terminal output actions', { exact: true }).click()
    await live().getByRole('button', { name: 'Convert to editable text', exact: true }).click()
    await expect(live()).toHaveCount(0); await expect(editor().locator('.bn-editor pre')).toContainText('phase-two')
    await expect.poll(async () => (await disk()).blocks[1]?.type).toBe('codeBlock')
    await editor().getByRole('button', { name: 'Undo accepted changes', exact: true }).click()
    await expect(live()).toBeVisible(); await expect.poll(async () => JSON.stringify((await disk()).blocks[1]?.props)).toContain('completed')
    await expect.poll(async () => (await disk()).blocks[1]?.props).toEqual(JSON.parse(savedComplete).blocks[1].props)
    await actions('Open in other pane'); await expect(live()).toHaveCount(2)
    for (const block of await live().all()) await expect(block.locator('[data-terminal-document-output]')).toContainText('\nphase-two')
    await editor().getByRole('group', { name: 'Second editor pane', exact: true }).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    expect(await exportHtml('completed-output')).toContain('\nphase-two')
    const beforeStop = (await disk()).blocks
    await selectModule(page, 'output-link'); await moduleAction(page, page.getByRole('article', { name: 'Saved module output-link', exact: true }), 'Disable')
    await open('Text editor'); await expect(editor()).toContainText('Unavailable content block'); await expect(editor()).toContainText('phase-two')
    expect((await disk()).blocks).toEqual(beforeStop)
    await selectModule(page, 'output-link'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await open('Text editor')
    await expect(live().getByRole('status')).toHaveText('Connected terminal output')
    await app!.close(); app = undefined; await launch()
    await selectModule(page, 'output-link'); const enable = page.getByRole('button', { name: 'Enable', exact: true }); if (await enable.count()) await enable.click()
    await open('Text editor'); await expect(live().getByRole('status')).toHaveText('Terminal source unavailable')
    await expect(live().locator('[data-terminal-document-output]')).toContainText('\nphase-two')
    expect((await disk()).blocks).toEqual(beforeStop)
    await live().getByLabel('Terminal output actions', { exact: true }).click()
    await live().getByRole('button', { name: 'Reconnect terminal output', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Connect terminal output', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Close terminal connection', exact: true }).click()
    expect((await disk()).blocks).toEqual(beforeStop)
    const nextTerminal = (await page.evaluate(root => window.rove.terminal.list(root), root))[0]!.id
    await page.evaluate(id => window.rove.terminal.write(id, "printf 'reconnected-output\\n'\n"), nextTerminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.commands(id)).some(command => command.command.includes('reconnected-output') && command.status === 'completed'), nextTerminal)).toBe(true)
    const nextCommand = (await page.evaluate(id => window.rove.terminal.commands(id), nextTerminal)).find(command => command.command.includes('reconnected-output'))!
    const connect = async () => {
      const picker = page.getByRole('dialog', { name: 'Connect terminal output', exact: true })
      await picker.getByLabel('Terminal source', { exact: true }).selectOption(nextTerminal)
      await picker.getByLabel('Command', { exact: true }).selectOption(nextCommand.id)
      await picker.getByRole('button', { name: 'Preview output', exact: true }).click()
      await expect(picker.locator('pre')).toContainText('\nreconnected-output')
      await picker.getByRole('button', { name: 'Connect output', exact: true }).click()
      await expect(picker).toHaveCount(0)
    }
    await live().getByLabel('Terminal output actions', { exact: true }).click()
    await live().getByRole('button', { name: 'Reconnect terminal output', exact: true }).click(); await connect()
    await expect.poll(async () => JSON.stringify((await disk()).blocks[1]?.props)).toContain(nextCommand.id)
    await expect(live().locator('[data-terminal-document-output]')).toContainText('\nreconnected-output')
    // The provider is independently available through the ordinary block menu.
    await editor().locator('[data-id=intro] .bn-inline-content').click(); await page.keyboard.press('End'); await page.keyboard.press('Enter')
    await page.keyboard.type('/rove.terminal-output.output-link'); await expect(page.locator('.bn-suggestion-menu')).toBeVisible(); await page.keyboard.press('Enter')
    await expect(live()).toHaveCount(2)
    const unbound = live().filter({ has: page.getByRole('button', { name: 'Connect terminal output', exact: true }) })
    await unbound.getByRole('button', { name: 'Connect terminal output', exact: true }).click(); await connect()
    await expect.poll(async () => (await disk()).blocks.filter(block => block.type === 'rove.terminal-output.output-link').length).toBe(2)
    for (const block of await live().all()) await expect(block.locator('[data-terminal-document-output]')).toContainText('\nreconnected-output')
    await page.screenshot({ path: join(artifacts, '03-reconnected-dark.png') })
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await app!.close(); app = undefined
    const config = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...config, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) }); await waitForNativeStartup(page)
    await page.getByRole('button', { name: zh['Modules'], exact: true }).click()
    await page.getByRole('navigation', { name: zh['Choose a module'], exact: true }).getByRole('button').filter({ has: page.getByText(zh['Text editor'], { exact: true }) }).click()
    await page.getByRole('button', { name: zh['Open view'], exact: true }).click()
    await expect(page.getByRole('tab', { name: zh['Text editor'], exact: true })).toHaveAttribute('aria-selected', 'true')
    const translated = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(translated).toBeVisible()
    const nativeWindow = await app.browserWindow(page)
    await nativeWindow.evaluate(window => { window.setMinimumSize(420, 500); window.setSize(520, 740) })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    await translated.getByLabel(zh['Terminal output actions'], { exact: true }).first().click()
    await page.getByRole('button', { name: zh['Reconnect terminal output'], exact: true }).click()
    const dialog = page.getByRole('dialog', { name: zh['Connect terminal output'], exact: true })
    await expect(dialog.getByLabel(zh['Terminal source'], { exact: true })).toBeEnabled()
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    const close = dialog.getByRole('button', { name: zh['Close terminal connection'], exact: true }), bounds = (await close.boundingBox())!
    expect(bounds.width).toBeGreaterThanOrEqual(28); expect(bounds.height).toBeLessThanOrEqual(36)
    await page.screenshot({ path: join(artifacts, '02-chinese-narrow.png') }); await close.click()
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }); await writeFile(join(artifacts, 'failure.html'), await page.content()) }
    throw error
  } finally { await app?.close(); await writeFile(join(artifacts, 'errors.json'), JSON.stringify(errors, null, 2)); await rm(root, { recursive: true, force: true }) }
})
