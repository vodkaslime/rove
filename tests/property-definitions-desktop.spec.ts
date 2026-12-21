import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { markdownMetadata } from '../packages/editor/src/shared/markdown-metadata.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('reusable typed properties edit native and exact Markdown, follow external settings and retain manual drafts across restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-property-definitions-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const artifacts = await mkdtemp(resolve('.artifacts/property-definitions-desktop-'))
  console.log('Property definitions evidence: ' + artifacts)
  await mkdir(profile); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const nativePath = join(root, 'Notes/native.rove.json'), markdownPath = join(root, 'Notes/properties.md')
  const original = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Property sample', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), tags: [], properties: {},
    blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Keep this writing.', styles: { bold: true } }] }] }
  const body = '# Markdown properties\n\nKeep these body bytes.\r\n', markdown = '\ufeff---\r\n# Kept header\r\nlegacy: \'not a date\' # Kept comment\ncomplex: {nested: [1, true]}\n---\r\n' + body
  await writeFile(nativePath, JSON.stringify(original)); await writeFile(markdownPath, markdown)
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = []
  const native = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const metadata = () => native().locator('[data-document-metadata]')
  const properties = () => source().getByRole('complementary', { name: 'Document properties', exact: true })
  const prefs = () => shell().getByRole('complementary', { name: 'Editor settings', exact: true })
  const disk = () => readFile(markdownPath, 'utf8')
  const nativeDisk = async () => JSON.parse(await readFile(nativePath, 'utf8'))
  const openAction = async (name: string) => {
    const button = shell().getByRole('button', { name, exact: true })
    if (!(await button.isVisible())) await shell().getByLabel(/^(Editor actions|Document actions)$/).click()
    await button.click()
  }
  const openNote = async (path: string) => { const library = await documentLibrary(page); await library.getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click() }
  const launch = async () => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const add = async (container: Locator, name: string, type: string, choices?: string, reused = false) => {
    await container.getByRole('button', { name: 'Add property', exact: true }).click()
    await container.getByLabel('New property name', { exact: true }).fill(name)
    if (reused) await expect(container.getByLabel('Property type', { exact: true })).toHaveValue(type)
    else await container.getByLabel('Property type', { exact: true }).selectOption(type)
    if (choices !== undefined) await container.getByLabel('Choice values', { exact: true }).fill(choices)
    await container.getByRole('button', { name: 'Add property', exact: true }).click()
    await expect(container.getByLabel('New property name', { exact: true })).toHaveCount(0)
  }
  try {
    await launch(); await metadata().locator(':scope > summary').click()
    await add(metadata(), 'recorded', 'date')
    const date = metadata().getByLabel('Property recorded', { exact: true })
    await expect(date).toHaveAttribute('type', 'date'); await date.fill('2026-12-15')
    await expect.poll(async () => (await nativeDisk()).properties.recorded).toBe('2026-12-15')
    await metadata().getByRole('button', { name: 'Undo properties', exact: true }).click(); await expect(date).toHaveValue('')
    await metadata().getByRole('button', { name: 'Redo properties', exact: true }).click(); await expect(date).toHaveValue('2026-12-15')
    await date.fill(''); await expect(date).toHaveAttribute('type', 'date'); await date.fill('2026-12-16')
    await add(metadata(), 'kind', 'select', 'Article\nSnippet')
    await metadata().getByLabel('Property kind', { exact: true }).selectOption('Snippet')
    await add(metadata(), 'references', 'list')
    await metadata().getByLabel('New item in references', { exact: true }).fill('Related note')
    await metadata().getByRole('button', { name: 'Add item to references', exact: true }).click()
    await expect.poll(async () => (await nativeDisk()).properties).toEqual({ recorded: '2026-12-16', kind: 'Snippet', references: ['Related note'] })
    expect((await nativeDisk()).blocks).toEqual(original.blocks)
    await page.screenshot({ path: join(artifacts, '01-native-properties.png') })

    await openNote('Notes/properties.md'); await openAction('Document properties')
    await add(properties(), 'recorded', 'date', undefined, true)
    await properties().getByLabel('Property recorded', { exact: true }).fill('2024-02-29')
    await add(properties(), 'kind', 'select', undefined, true)
    await properties().getByLabel('Property kind', { exact: true }).selectOption('Article')
    await expect.poll(async () => markdownMetadata(await disk()).properties.recorded).toBe('2024-02-29')
    expect(await disk()).toContain("legacy: 'not a date' # Kept comment")
    expect((await disk()).endsWith(body)).toBe(true); expect((await disk()).startsWith('\ufeff')).toBe(true)
    await properties().getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(properties().getByLabel('Property kind', { exact: true })).toHaveValue('')
    await properties().getByRole('button', { name: 'Redo', exact: true }).click()
    await expect.poll(async () => markdownMetadata(await disk()).properties.kind).toBe('Article')
    await page.screenshot({ path: join(artifacts, '02-markdown-properties.png') })

    await openAction('Editor settings')
    const definitions = prefs().getByRole('group', { name: 'Property definitions', exact: true })
    await definitions.getByLabel('Type for property recorded', { exact: true }).selectOption('text')
    await definitions.getByLabel('Type for property kind', { exact: true }).selectOption('text')
    await definitions.getByRole('button', { name: 'Remove property definition references', exact: true }).click()
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs()).toContainText('Editor preferences applied.')
    await openAction('Document properties')
    await expect(properties().getByLabel('Property recorded', { exact: true })).toHaveJSProperty('tagName', 'TEXTAREA')
    await expect(properties().getByLabel('Property kind', { exact: true })).toHaveJSProperty('tagName', 'TEXTAREA')
    const fileBeforeConfig = await disk(), saved = JSON.parse(await readFile(settings, 'utf8'))
    const namespace = Object.keys(saved).find(key => key.startsWith('rove-builtin-editor-') && !key.endsWith('-sync'))!
    expect(namespace).toBeTruthy()
    expect(saved[namespace].propertyDefinitions.references).toBeUndefined()
    saved[namespace].propertyDefinitions.recorded = { type: 'date' }; saved[namespace].propertyDefinitions.legacy = { type: 'date' }
    saved[namespace].propertyDefinitions.kind = { type: 'select', options: ['New kind'] }
    await writeFile(settings, JSON.stringify(saved))
    await expect(properties().getByLabel('Property recorded', { exact: true })).toHaveAttribute('type', 'date')
    await expect(properties()).toContainText('Stored value differs from its defined type. It has been kept unchanged.')
    await expect(properties().getByLabel('Property legacy', { exact: true })).toHaveValue('not a date')
    await expect(properties().getByLabel('Property kind', { exact: true })).toHaveValue('Article')
    await expect(properties().getByLabel('Property kind', { exact: true })).toHaveJSProperty('tagName', 'SELECT')
    expect(await disk()).toBe(fileBeforeConfig)

    await properties().getByRole('button', { name: 'Add property', exact: true }).click()
    await properties().getByLabel('New property name', { exact: true }).fill('stale')
    const external = JSON.parse(await readFile(settings, 'utf8')); external[namespace].propertyDefinitions.recorded = { type: 'text' }
    await writeFile(settings, JSON.stringify(external))
    await expect(properties().getByLabel('Property recorded', { exact: true })).toHaveJSProperty('tagName', 'TEXTAREA')
    await properties().getByRole('button', { name: 'Add property', exact: true }).click()
    await expect(properties().getByRole('alert')).toContainText('Close and reopen Add property')
    expect(markdownMetadata(await disk()).properties.stale).toBeUndefined()
    await properties().getByRole('button', { name: 'Cancel', exact: true }).click()
    await openAction('Editor settings')
    await prefs().getByLabel('Type for property recorded', { exact: true }).selectOption('date')
    await prefs().getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await prefs().getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(prefs()).toContainText('Editor preferences applied.'); await openAction('Document properties')
    await properties().getByLabel('Property recorded', { exact: true }).fill('2027-01-02')
    expect(await disk()).toBe(fileBeforeConfig)
    await app!.close(); app = undefined; await launch(); await openAction('Document properties')
    await expect(properties().getByLabel('Property recorded', { exact: true })).toHaveValue('2027-01-02')
    expect(await disk()).toBe(fileBeforeConfig)
    await source().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+s')
    await expect.poll(async () => markdownMetadata(await disk()).properties.recorded).toBe('2027-01-02')
    expect((await disk()).endsWith(body)).toBe(true)
    const localized = JSON.parse(await readFile(settings, 'utf8')); localized.locale = { preference: 'zh' }; localized['ui-theme'] = { preference: 'light' }
    await writeFile(settings, JSON.stringify(localized)); await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(780, 800) }))
    const translated = page.getByRole('complementary', { name: zh['Document properties'], exact: true })
    await expect(translated.getByLabel(zh['Property {name}'].replace('{name}', 'recorded'), { exact: true })).toHaveValue('2027-01-02')
    await expect.poll(() => translated.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-properties-chinese-light.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ namespace, native: (await nativeDisk()).properties, markdown: markdownMetadata(await disk()).properties, errors }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); throw error }
  finally { await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
