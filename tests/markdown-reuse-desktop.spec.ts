import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import { markdownReuse } from '../packages/editor/src/shared/markdown-reuse.js'
import { markdownTree, type MarkdownNode } from '../packages/editor/src/shared/markdown-links.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown templates and fragments retain files, media, exact undo and saving preferences through desktop reuse', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-reuse-desktop-')), profile = join(root, '.profile'), artifacts = test.info().outputPath('evidence')
  for (const path of [profile, artifacts, join(root, 'docs'), join(root, 'drafts')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), sourcePath = join(root, 'docs/original.md'), destinationPath = join(root, 'drafts/destination.md')
  const paragraph = '**Reusable text** and ![Picture][pic], [Other](other.md) and [Section](#original).'
  const original = '\ufeff---\r\ntags: [reference]\nkeep: "unchanged"\r\n---\n# Original\r\n\n' + paragraph + '\r\n\n**Before ![Second picture][pic] after**.\n\n[pic]: image.svg "Caption"\n'
  const destination = '\ufeff# Destination\r\n\nExisting [pic].\r\n\n[pic]: https://example.com/existing\n\n'
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70"><rect width="120" height="70" fill="#48a0bd"/></svg>'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(sourcePath, original)
  await writeFile(destinationPath, destination); await writeFile(join(root, 'docs/image.svg'), image); await writeFile(join(root, 'docs/other.md'), '# Other\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = '', succeeded = false
  const errors: string[] = [], consoleErrors: string[] = [], shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const action = async (name: string) => { await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const files = async (folder: string) => (await readdir(join(root, folder))).filter(path => path.endsWith('.md')).map(path => folder + '/' + path)
  const read = (path: string) => readFile(join(root, path), 'utf8')
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await shell().isVisible())) {
      const note = page.getByRole('region', { name: 'Document editor', exact: true }); await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    await expect(shell()).toBeVisible(); first = false
  }
  const capture = async (kind: 'template' | 'fragment', name: string) => {
    const title = kind === 'template' ? 'Save as template' : 'Save as fragment'
    await action(title); const dialog = page.getByRole('dialog', { name: title, exact: true })
    await dialog.getByRole('textbox', { name: 'Reusable content name', exact: true }).fill(name)
    await dialog.getByRole('button', { name: kind === 'template' ? 'Save template' : 'Save fragment', exact: true }).click(); await expect(dialog).toHaveCount(0)
  }
  const choose = async (kind: 'template' | 'fragment', name: string) => {
    const title = kind === 'template' ? 'New from template' : 'Insert fragment'
    await action(title); const dialog = page.getByRole('dialog', { name: title, exact: true })
    await dialog.getByRole('searchbox', { name: 'Find reusable content', exact: true }).fill(name)
    await dialog.getByRole('navigation', { name: kind === 'template' ? 'Templates' : 'Fragments', exact: true }).getByRole('button').filter({ hasText: name }).click()
    await expect(dialog.getByRole('button', { name: kind === 'template' ? 'Create document' : 'Insert fragment', exact: true })).toBeEnabled()
    return dialog
  }
  const preference = async (enabled: boolean) => {
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const panel = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await panel.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(panel).toContainText('Editor preferences applied.')
    await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
  }
  try {
    await launch(); await openSourceFile(page, 'docs/original.md'); await capture('template', 'Technical starter')
    const templatePath = (await files('Notes/Templates'))[0]!, template = await read(templatePath)
    expect(markdownReuse(template)).toEqual({ kind: 'template', title: 'Technical starter' }); expect(template).toContain('../../docs/image.svg')
    expect(await readFile(sourcePath, 'utf8')).toBe(original)
    let picker = await choose('template', 'Technical starter')
    await expect(picker.locator('.bn-editor strong')).toHaveText(['Reusable text', 'Before ', ' after'])
    await expect(picker.locator('.bn-editor img')).toHaveCount(2)
    await expect.poll(() => picker.locator('.bn-editor img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    expect(await readFile(sourcePath, 'utf8')).toBe(original); expect(await read(templatePath)).toBe(template)
    await page.screenshot({ path: join(artifacts, '01-template-dark.png') })
    await picker.getByText('Markdown source', { exact: true }).click(); await expect(picker.locator('pre')).toContainText('keep: "unchanged"')
    await picker.getByText('Markdown source', { exact: true }).click()
    await picker.getByRole('textbox', { name: 'New file name', exact: true }).fill('First copy')
    await picker.getByRole('button', { name: 'Create document', exact: true }).click(); await expect(picker).toHaveCount(0)
    const instancePath = (await files('Notes')).find(path => path.includes('First copy'))!, instance = await read(instancePath)
    expect(markdownReuse(instance)).toBeUndefined(); expect(instance).toContain('# Original'); expect(instance).toContain('../docs/image.svg')
    await expect(text()).toContainText('# Original'); await expect.poll(() => shell().locator('.cm-content [data-markdown-embed] img').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)

    picker = await choose('template', 'Technical starter'); await picker.getByRole('button', { name: 'Edit reusable content', exact: true }).click(); await expect(picker).toHaveCount(0)
    await text().press('Control+End'); await page.keyboard.insertText('\nFuture template content.\n')
    await expect.poll(() => read(templatePath)).toContain('Future template content.'); expect(await read(instancePath)).toBe(instance)
    picker = await choose('template', 'Technical starter'); await picker.getByRole('textbox', { name: 'New file name', exact: true }).fill('Second copy')
    await picker.getByRole('button', { name: 'Create document', exact: true }).click(); await expect(picker).toHaveCount(0)
    const secondPath = (await files('Notes')).find(path => path.includes('Second copy'))!; expect(await read(secondPath)).toContain('Future template content.')
    picker = await choose('template', 'Technical starter')
    await writeFile(join(root, templatePath), (await read(templatePath)) + '\nChanged after preview.\n')
    await picker.getByRole('button', { name: 'Create document', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    expect((await files('Notes')).length).toBe(2); await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()

    await openSourceFile(page, 'docs/original.md'); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text().press('Control+Home')
    for (let i = 0; i < original.slice(0, original.indexOf(paragraph)).replace(/\r\n/g, '\n').length; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Shift'); for (let i = 0; i < paragraph.length; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift')
    expect(await page.evaluate(() => getSelection()?.toString())).toBe(paragraph)
    await capture('fragment', 'Useful passage')
    const fragmentPath = (await files('Notes/Fragments'))[0]!, fragment = await read(fragmentPath)
    expect(fragment).toContain('**Reusable text**'); expect(fragment).toContain('../../docs/image.svg'); expect(fragment).not.toContain('# Original')
    await openSourceFile(page, 'drafts/destination.md'); await text().press('Control+End')
    picker = await choose('fragment', 'Useful passage'); await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await expect.poll(() => readFile(destinationPath, 'utf8')).toContain('**Reusable text**')
    const inserted = await readFile(destinationPath, 'utf8'); expect(inserted.startsWith(destination)).toBe(true)
    expect(inserted).toContain('../docs/other.md'); expect(inserted).toContain('../docs/original.md#original'); expect(inserted).toContain('../docs/image.svg')
    const definitions: MarkdownNode[] = [], references: MarkdownNode[] = []
    const visit = (node: MarkdownNode) => { if (node.type === 'definition') definitions.push(node); if (node.type === 'imageReference') references.push(node); node.children?.forEach(visit) }; visit(markdownTree(inserted))
    expect(definitions.find(node => node.identifier === 'pic')?.url).toBe('https://example.com/existing')
    expect(references).toHaveLength(1); expect(references[0]!.identifier).not.toBe('pic')
    expect(definitions.find(node => node.identifier === references[0]!.identifier)?.url).toBe('../docs/image.svg')
    await text().press('Control+z'); await expect.poll(() => readFile(destinationPath, 'utf8')).toBe(destination)
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(destinationPath, 'utf8')).toBe(inserted)
    await text().press('Control+z'); await expect.poll(() => readFile(destinationPath, 'utf8')).toBe(destination)

    await preference(false); await text().press('Control+End'); picker = await choose('fragment', 'Useful passage')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await expect(text()).toContainText('Reusable text'); await page.waitForTimeout(1200); expect(await readFile(destinationPath, 'utf8')).toBe(destination)
    await text().press('Control+s'); await expect.poll(() => readFile(destinationPath, 'utf8')).toContain('**Reusable text**')
    await text().press('Control+z'); await text().press('Control+s'); await expect.poll(() => readFile(destinationPath, 'utf8')).toBe(destination); await preference(true)

    await text().press('Control+End'); picker = await choose('fragment', 'Useful passage')
    await writeFile(destinationPath, destination + 'Changed insertion target.\n')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    expect(await readFile(destinationPath, 'utf8')).toBe(destination + 'Changed insertion target.\n')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    await expect(text()).toContainText('Changed insertion target.')
    await openSourceFile(page, templatePath); const beforeRemoval = await read(templatePath)
    await action('Remove from reusable content'); await expect.poll(async () => markdownReuse(await read(templatePath))).toBeUndefined()
    await text().press('Control+z'); await expect.poll(() => read(templatePath)).toBe(beforeRemoval)
    const library = shell().getByRole('navigation', { name: 'Document library', exact: true })
    if (!(await library.isVisible())) await shell().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await library.getByRole('button', { name: 'Search filters', exact: true }).click()
    await library.getByRole('combobox', { name: 'Content type', exact: true }).selectOption('template')
    await expect(library.getByRole('button').filter({ has: page.getByText(templatePath, { exact: true }) })).toBeVisible()
    await library.getByRole('combobox', { name: 'Content type', exact: true }).selectOption('fragment')
    await library.getByRole('button').filter({ has: page.getByText(fragmentPath, { exact: true }) }).click()
    await expect(shell().getByRole('tab').filter({ hasText: fragmentPath.split('/').at(-1)! })).toHaveAttribute('aria-selected', 'true')
    await expect(text()).toContainText('Reusable text'); expect(markdownReuse(await read(fragmentPath))?.title).toBe('Useful passage')
    if (!(await library.isVisible())) await shell().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    if (!(await library.getByRole('combobox', { name: 'Content type', exact: true }).isVisible())) await library.getByRole('button', { name: 'Search filters', exact: true }).click()
    await library.getByRole('combobox', { name: 'Content type', exact: true }).selectOption('')
    await library.getByRole('button', { name: 'Search filters', exact: true }).click()
    await openSourceFile(page, 'drafts/destination.md'); picker = await choose('fragment', 'Useful passage')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    const localized = page.getByRole('dialog', { name: zh['Insert fragment'], exact: true }); await expect(localized).toBeVisible()
    await expect.poll(() => localized.evaluate(node => { const r = node.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && node.scrollWidth <= node.clientWidth + 1 })).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-fragment-chinese-light.png') }); await localized.getByRole('button', { name: zh['Close reusable content'], exact: true }).click()
    await writeFile(settings, JSON.stringify(prefs)); await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(1440, 900))); await expect(shell()).toBeVisible()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    picker = await choose('fragment', 'Useful passage'); await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    await app!.close(); app = undefined; await launch(); picker = await choose('template', 'Technical starter')
    await expect(picker).toContainText('Future template content.'); await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    expect(await readFile(sourcePath, 'utf8')).toBe(original); expect(await read('docs/image.svg')).toBe(image); expect(await read(instancePath)).toBe(instance)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([]); expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ templatePath, fragmentPath, instancePath, secondPath, inserted, originalPreserved: true, assetPreserved: true, errors, consoleErrors }, null, 2))
    succeeded = true
  } catch (error) {
    const run = Date.now().toString()
    await page?.screenshot({ path: join(artifacts, 'failure-' + run + '.png') }).catch(() => {}); if (page) await writeFile(join(artifacts, 'failure-' + run + '.txt'), await page.locator('body').innerText().catch(() => ''))
    if (page) await writeFile(join(artifacts, 'failure-' + run + '.html'), await page.content().catch(() => ''))
    await writeFile(join(artifacts, 'failure-' + run + '.json'), JSON.stringify({ error: String(error), errors, consoleErrors, stderr, source: await readFile(sourcePath, 'utf8'), destination: await readFile(destinationPath, 'utf8') }, null, 2)); throw error
  } finally { await app?.close(); if (succeeded) await rm(root, { recursive: true, force: true }); else await writeFile(join(artifacts, 'workspace.txt'), root) }
})
