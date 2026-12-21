import { openSourceFile, saveSourceAs } from './editor-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('editor modules save, compose, undo and recover drafts without overwriting external changes', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-editor-desktop-'))
  const artifacts = resolve('.artifacts/editor-modules'); await mkdir(artifacts, { recursive: true })
  const profile = join(root, 'profile'); await mkdir(profile)
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, 'notes.md'), '# Notes\nOriginal text\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page | undefined
  const errors: string[] = []; let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-14000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  }
  const sourceMode = async () => {
    await expect(page!.getByRole('region', { name: /^(Document editor|Text editor)$/ })).toBeVisible()
    if (await page!.getByRole('region', { name: 'Text editor', exact: true }).isVisible()) return
    const documents = page!.getByRole('region', { name: 'Document editor', exact: true })
    await documents.getByLabel('Document actions', { exact: true }).click()
    await documents.getByRole('button', { name: 'Open source editor', exact: true }).click()
  }
  const create = async (name: string, template: string) => {
    await openModules(page!)
    await page!.getByRole('button', { name: 'New module', exact: true }).click()
    await page!.getByText('Start from a template', { exact: true }).click()
    await page!.getByLabel('Module name', { exact: true }).fill(name)
    await page!.getByLabel('Module template', { exact: true }).selectOption(template)
    await page!.getByRole('button', { name: 'Create module', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    if (template === 'text-editor') await sourceMode()
  }
  const open = async (name: string) => { await selectModule(page!, name); await page!.getByRole('button', { name: 'Open view', exact: true }).click(); if (name === 'my-editor') await sourceMode() }
  const disable = async (name: string) => { await selectModule(page!, name); await moduleAction(page!, page!.getByRole('article', { name: `Saved module ${name}`, exact: true }), 'Disable') }
  const editor = () => page!.getByRole('region', { name: 'Text editor', exact: true })
  const text = () => editor().getByRole('textbox', { name: 'Editor text', exact: true })
  const noModel = async () => {
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await expect(page!.getByText('NO_ADAPTER', { exact: true })).toHaveCount(0)
  }
  try {
    await launch()
    await page!.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    const terminal = (await page!.evaluate(root => window.rove.terminal.list(root), root))[0]!.id
    await create('my-editor', 'text-editor')
    await editor().getByRole('button', { name: 'Editor settings', exact: true }).click()
    await editor().getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await editor().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(editor().getByText('Editor preferences applied.', { exact: true })).toBeVisible()
    await editor().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await openSourceFile(page!, 'notes.md')
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await expect(text()).toContainText('Original text')
    await text().fill('# Notes\nUser edit\n')
    await text().press('Control+s')
    await expect.poll(() => readFile(join(root, 'notes.md'), 'utf8')).toBe('# Notes\nUser edit\n')
    await page!.screenshot({ path: join(artifacts, '01-editor.png') })
    await create('editor-style', 'editor-preferences')
    const prefs = page!.getByRole('region', { name: 'Editor preferences', exact: true })
    await prefs.getByLabel('Editor module', { exact: true }).selectOption({ label: 'my-editor' })
    await prefs.getByLabel('Font size', { exact: true }).fill('18')
    await prefs.getByLabel('Wrap lines', { exact: true }).uncheck()
    await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs.getByRole('status')).toHaveText('Editor preferences applied.')
    await open('my-editor')
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '18px')
    await expect(text()).toContainText('User edit')
    const editedSettings = JSON.parse(await readFile(settingsPath, 'utf8'))
    const namespace = Object.keys(editedSettings).find(key => key.startsWith('rove-editor-'))!
    editedSettings[namespace].fontSize = 19
    await writeFile(settingsPath, JSON.stringify(editedSettings))
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '19px')
    await open('editor-style')
    await prefs.getByLabel('Font size', { exact: true }).fill('20')
    await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs.getByRole('alert')).toContainText('Reload before trying again')
    await prefs.getByRole('button', { name: 'Reload', exact: true }).click()
    await expect(prefs.getByLabel('Font size', { exact: true })).toHaveValue('19')
    await prefs.getByLabel('Font size', { exact: true }).fill('18')
    await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs.getByRole('status')).toHaveText('Editor preferences applied.')
    await disable('editor-style')
    await open('my-editor')
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '18px')

    await page!.evaluate(id => window.rove.terminal.write(id, "printf 'command-alpha\\ncommand-beta\\n'\n"), terminal)
    await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.commands(id)).some(row => row.command.includes('command-alpha') && row.status !== 'running'), terminal)).toBe(true)
    await create('command-filter', 'output-filter')
    const filter = page!.getByRole('region', { name: 'Output filter', exact: true })
    await filter.getByLabel('Include text', { exact: true }).fill('command-')
    await filter.getByLabel('Exclude text', { exact: true }).fill('printf')
    await filter.getByRole('button', { name: 'Save filter', exact: true }).click()
    await expect(filter.getByRole('status')).toHaveText('Filter saved.')
    await create('insert-output', 'terminal-to-editor')
    const capture = () => page!.getByRole('region', { name: 'Terminal to editor', exact: true })
    await capture().getByLabel('Terminal source', { exact: true }).selectOption(terminal)
    const command = (await page!.evaluate(id => window.rove.terminal.commands(id), terminal)).find(row => row.command.includes('command-alpha'))!
    await capture().getByLabel('Command', { exact: true }).selectOption(command.id)
    await capture().getByLabel('Editor module', { exact: true }).selectOption({ label: 'my-editor' })
    await capture().getByLabel('Output filter', { exact: true }).selectOption({ label: 'command-filter' })
    await capture().getByRole('button', { name: 'Preview insertion', exact: true }).click()
    await expect(capture().locator('[data-editor-insertion-preview]')).toContainText('command-alpha')
    await expect(capture().locator('[data-editor-insertion-preview]')).not.toContainText('printf')
    // An edit after preview must invalidate the proposed insertion.
    await open('my-editor')
    await text().fill('# Notes\nChanged after preview\n')
    await open('insert-output')
    await capture().getByRole('button', { name: 'Insert into editor', exact: true }).click()
    await expect(capture().getByRole('alert')).toContainText('document changed')
    await capture().getByRole('button', { name: 'Preview insertion', exact: true }).click()
    await page!.screenshot({ path: join(artifacts, '02-insertion-preview.png') })
    await capture().getByRole('button', { name: 'Insert into editor', exact: true }).click()
    await expect(capture().getByRole('status')).toContainText('Inserted into the editor')
    expect(await readFile(join(root, 'notes.md'), 'utf8')).toBe('# Notes\nUser edit\n')
    await open('my-editor')
    await expect(text()).toContainText('command-alpha')
    await text().press('Control+z')
    await expect(text()).not.toContainText('command-alpha')
    await expect(text()).toContainText('Changed after preview')
    await text().press('Control+Shift+z')
    await expect(text()).toContainText('command-alpha')
    await writeFile(join(root, 'notes.md'), 'External writer\n')
    await text().press('Control+s')
    await expect(editor().getByRole('alert')).toContainText('current text is retained')
    expect(await readFile(join(root, 'notes.md'), 'utf8')).toBe('External writer\n')
    await page!.screenshot({ path: join(artifacts, '03-file-conflict.png') })
    // Explicitly preserve the current buffer in a new file instead of overwriting.
    await saveSourceAs(page!, 'recovered.md')
    await expect.poll(() => readFile(join(root, 'recovered.md'), 'utf8')).toContain('command-alpha')
    await text().fill('Unsaved draft survives closure\n')
    await page!.getByRole('button', { name: 'Close Text editor · my-editor', exact: true }).click()
    await open('my-editor')
    await expect(text()).toContainText('Unsaved draft survives closure')
    await disable('my-editor')
    await open('insert-output')
    await capture().getByRole('button', { name: 'Preview insertion', exact: true }).click()
    await expect(capture().getByRole('alert')).toContainText('editor is unavailable')
    await selectModule(page!, 'my-editor'); await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await open('my-editor')
    await expect(text()).toContainText('Unsaved draft survives closure')
    await noModel()
    await app!.close(); app = undefined
    await launch(); await open('my-editor')
    await expect(text()).toContainText('Unsaved draft survives closure')
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '18px')
    await text().press('Control+s')
    await expect.poll(() => readFile(join(root, 'recovered.md'), 'utf8')).toBe('Unsaved draft survives closure\n')
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    await writeFile(settingsPath, JSON.stringify({ ...settings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page!.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(page!.getByRole('textbox', { name: '文档文本', exact: true })).toContainText('Unsaved draft survives closure')
    await expect(page!.locator('body')).not.toHaveAttribute('data-ds-dark-theme', '')
    await page!.screenshot({ path: join(artifacts, '04-editor-zh-light.png') })
    await app!.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.setMinimumSize(320, 360); window.setContentSize(680, 680) })
    const narrow = page!.getByRole('region', { name: zh['Text editor'], exact: true })
    const settingsAction = narrow.getByRole('button', { name: zh['Editor settings'], exact: true })
    if (!(await settingsAction.isVisible())) await narrow.getByLabel(zh['Editor actions'], { exact: true }).click()
    await expect(settingsAction).toBeInViewport()
    await settingsAction.click()
    await expect(narrow.getByLabel(zh['Font size'], { exact: true })).toHaveValue('18')
    await narrow.getByRole('button', { name: zh['Close editor panel'], exact: true }).click()
    await expect(narrow.getByRole('textbox', { name: zh['Editor text'], exact: true })).toContainText('Unsaved draft survives closure')
    await page!.screenshot({ path: join(artifacts, '05-editor-narrow.png') })
    await noModel(); expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'failure.png') }) }
    console.error({ errors, stderr }); throw error
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
