import { openSourceFile } from './editor-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openModules, selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('built-in editor owns documents, tools and settings while remaining externally configurable', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-builtin-editor-'))
  const profile = join(root, 'profile'), artifacts = resolve(process.env.ROVE_TEST_EDITOR_BUILTIN_ARTIFACTS ?? '.artifacts/editor-builtin')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'src'))
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, 'notes.md'), '# Notes\nKeep this draft\n')
  await writeFile(join(root, 'src/sample.ts'), 'const alpha = 1;\nconst beta = alpha + 2;\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  }
  const editor = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const text = () => editor().getByRole('textbox', { name: 'Editor text', exact: true })
  const sourceMode = async () => {
    await expect(page.getByRole('region', { name: /^(Document editor|Text editor)$/ })).toBeVisible()
    if (await editor().isVisible()) return
    const documents = page.getByRole('region', { name: 'Document editor', exact: true })
    await documents.getByLabel('Document actions', { exact: true }).click()
    await documents.getByRole('button', { name: 'Open source editor', exact: true }).click()
  }
  const openEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await sourceMode() }
  try {
    await launch()
    await page!.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page!, 'Text editor')
    await expect(page!.getByRole('heading', { name: 'Text editor', exact: true })).toBeVisible()
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await sourceMode()
    // This journey explicitly covers manual saves and recovery; default autosave
    // and live Markdown have their own desktop journey.
    await editor().getByRole('button', { name: 'Editor settings', exact: true }).click()
    await editor().getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await editor().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(editor().getByText('Editor preferences applied.', { exact: true })).toBeVisible()
    await editor().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text().press('Control+o')
    await expect(editor().getByLabel('File path', { exact: true })).toBeFocused()
    await openSourceFile(page!, 'notes.md')
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await expect(text()).toContainText('Keep this draft')
    await text().fill('# Notes\nUnsaved, kept across documents\n')

    await editor().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const prefs = () => editor().getByRole('complementary', { name: 'Editor settings', exact: true })
    await prefs().getByLabel('Font size', { exact: true }).fill('17')
    await prefs().getByLabel('Editor background', { exact: true }).fill('#101419')
    await prefs().getByLabel('Editor text color', { exact: true }).fill('#d5dce4')
    await prefs().getByLabel('Tab width', { exact: true }).fill('4')
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs().getByRole('status')).toHaveText('Editor preferences applied.')
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '17px')
    await expect(editor().locator('.cm-editor')).toHaveCSS('background-color', 'rgb(16, 20, 25)')
    await page!.screenshot({ path: join(artifacts, '01-settings.png') })
    const external = JSON.parse(await readFile(settingsPath, 'utf8'))
    const namespace = Object.keys(external).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(namespace).toBeTruthy()
    external[namespace].fontSize = 18
    await writeFile(settingsPath, JSON.stringify(external))
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '18px')
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs().getByRole('alert')).toContainText('Reload before trying again')
    await prefs().getByRole('button', { name: 'Reload', exact: true }).click()
    await expect(prefs().getByLabel('Font size', { exact: true })).toHaveValue('18')
    await editor().getByRole('button', { name: 'Close editor panel', exact: true }).click()

    await editor().getByRole('button', { name: 'Browse files', exact: true }).click()
    const browser = editor().getByRole('complementary', { name: 'Browse files', exact: true })
    await browser.getByRole('button', { name: 'src', exact: true }).click()
    await browser.getByRole('button', { name: 'sample.ts', exact: true }).click()
    await expect(text()).toContainText('const alpha')
    await expect(editor().getByRole('tab')).toHaveCount(2)
    await expect(editor().getByRole('status')).toContainText('typescript')
    await editor().getByRole('button', { name: 'Find and replace', exact: true }).click()
    await editor().locator('.cm-search input[name=search]').fill('alpha')
    await editor().locator('.cm-search input[name=replace]').fill('gamma')
    await editor().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect(text()).toContainText('const gamma')
    await text().press('Escape'); await text().press('Control+z')
    await expect(text()).toContainText('const alpha')
    await text().press('Control+Shift+z'); await text().press('Control+s')
    await expect.poll(() => readFile(join(root, 'src/sample.ts'), 'utf8')).toBe('const gamma = 1;\nconst beta = gamma + 2;\n')
    await editor().getByRole('tab', { name: /notes.md/ }).click()
    await expect(text()).toContainText('Unsaved, kept across documents')
    await editor().getByRole('button', { name: 'Close document notes.md', exact: true }).click()
    await expect(editor().getByRole('dialog')).toBeVisible()
    await editor().getByRole('button', { name: 'Keep editing', exact: true }).click()
    await expect(text()).toContainText('Unsaved, kept across documents')
    await editor().getByLabel('Editor actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'New code file', exact: true }).click()
    await text().fill('A new document\n')
    await text().press('Control+s')
    const destination = page!.getByRole('dialog', { name: 'Save as…', exact: true })
    await expect(destination.getByLabel('File path', { exact: true })).toHaveCount(0)
    await expect(destination.getByLabel('File name', { exact: true })).toBeFocused()
    await destination.getByLabel('File name', { exact: true }).fill('notes.md')
    await destination.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(destination.getByRole('alert')).toBeVisible()
    expect(await readFile(join(root, 'notes.md'), 'utf8')).toBe('# Notes\nKeep this draft\n')
    await destination.getByRole('list', { name: 'Files', exact: true }).getByRole('button', { name: 'src', exact: true }).click()
    await expect(destination.getByRole('navigation', { name: 'Save location', exact: true }).getByRole('button', { name: 'src', exact: true })).toHaveAttribute('aria-current', 'location')
    await destination.getByRole('button', { name: 'Parent folder', exact: true }).click()
    await destination.getByLabel('File name', { exact: true }).fill('../outside.txt')
    await destination.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(destination.getByRole('alert')).toContainText('Enter a single file or folder name.')
    await destination.getByRole('list', { name: 'Files', exact: true }).getByRole('button', { name: 'src', exact: true }).click()
    await destination.getByLabel('File name', { exact: true }).fill('new.txt')
    await page!.screenshot({ path: join(artifacts, 'save-location.png') })
    await destination.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(destination).toHaveCount(0)
    await expect.poll(() => readFile(join(root, 'src/new.txt'), 'utf8').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    })).toBe('A new document\n')
    await text().press('Control+Shift+s')
    await expect(destination.getByLabel('File name', { exact: true })).toHaveValue('new.txt')
    await expect(destination.getByRole('navigation', { name: 'Save location', exact: true }).getByRole('button', { name: 'src', exact: true })).toHaveAttribute('aria-current', 'location')
    await destination.getByLabel('File name', { exact: true }).fill('cancelled.txt')
    await destination.press('Escape')
    await expect(destination).toHaveCount(0); await expect(text()).toBeFocused()
    await expect(readFile(join(root, 'src/cancelled.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
    await editor().getByRole('tab', { name: /notes.md/ }).click()
    await page!.screenshot({ path: join(artifacts, '02-documents.png') })

    // A user-named template must not share the built-in editor's view, settings or drafts.
    await openModules(page!)
    await page!.getByRole('button', { name: 'New module', exact: true }).click()
    await page!.getByText('Start from a template', { exact: true }).click()
    await page!.getByLabel('Module name', { exact: true }).fill('text-editor')
    await page!.getByLabel('Module template', { exact: true }).selectOption('text-editor')
    await page!.getByRole('button', { name: 'Create module', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await sourceMode()
    await expect(text()).toHaveText('')
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '14px')
    await text().fill('Independent template draft')
    await openEditor()
    await expect(text()).toContainText('Unsaved, kept across documents')
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '18px')

    await selectModule(page!, 'Text editor')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await sourceMode()
    await expect(text()).toContainText('Unsaved, kept across documents')
    await expect(editor().getByRole('tab')).toHaveCount(3)
    await app!.close(); app = undefined
    await launch(); await openEditor()
    await expect(text()).toContainText('Unsaved, kept across documents')
    await expect(editor().getByRole('tab')).toHaveCount(3)
    await expect(editor().locator('.cm-editor')).toHaveCSS('font-size', '18px')
    await editor().getByRole('button', { name: 'Close document notes.md', exact: true }).click()
    await editor().getByRole('button', { name: 'Discard and close', exact: true }).click()
    await expect(editor().getByRole('tab')).toHaveCount(2)
    expect(await readFile(join(root, 'notes.md'), 'utf8')).toBe('# Notes\nKeep this draft\n')
    const translated = JSON.parse(await readFile(settingsPath, 'utf8')); translated.locale = { preference: 'zh' }
    await writeFile(settingsPath, JSON.stringify(translated))
    await expect(page!.getByRole('region', { name: '文本编辑器', exact: true })).toBeVisible()
    await page!.getByRole('button', { name: '查找和替换', exact: true }).click()
    await expect(page!.locator('.cm-search input[name=replace]')).toHaveAttribute('aria-label', '替换')
    await page!.screenshot({ path: join(artifacts, '03-zh-search.png') })
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(700, 700)))
    const localized = page!.getByRole('region', { name: zh['Text editor'], exact: true })
    await localized.getByLabel(zh['Editor actions'], { exact: true }).click()
    await localized.getByRole('button', { name: zh['Editor settings'], exact: true }).click()
    await page!.screenshot({ path: join(artifacts, '04-narrow-settings.png') })
    await page!.getByRole('button', { name: '关闭编辑器面板', exact: true }).click()
    await expect(page!.getByRole('complementary', { name: '编辑器设置', exact: true })).toHaveCount(0)
    // The primary plus creates writing even after editing code. Code settings
    // remain intact; ordinary notes get their own destination and autosave.
    await expect(localized.locator('.cm-lineNumbers')).toBeVisible()
    await localized.locator('[data-editor-toolbar]').getByRole('button', { name: zh['New document'], exact: true }).click()
    const document = page!.getByRole('region', { name: zh['Document editor'], exact: true })
    const writing = document.locator('.bn-editor[contenteditable=true]')
    await expect(writing).toBeFocused()
    await expect(document.locator('.cm-lineNumbers')).toHaveCount(0)
    await expect(page!.getByRole('dialog')).toHaveCount(0)
    await page!.keyboard.insertText('直接写作，自动保存。')
    await expect.poll(async () => {
      const files = (await readdir(join(root, 'Notes'))).filter(name => name.endsWith('.rove.json'))
      return Promise.all(files.map(name => readFile(join(root, 'Notes', name), 'utf8'))).then(values => values.join('\n'))
    }).toContain('直接写作，自动保存。')
    await page!.screenshot({ path: join(artifacts, '05-default-writing.png') })
    await document.getByRole('tab', { name: /sample.ts/ }).click()
    await expect(localized.locator('.cm-lineNumbers')).toBeVisible()
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([])
  } catch (error) {
    if (page!) await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
    throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
