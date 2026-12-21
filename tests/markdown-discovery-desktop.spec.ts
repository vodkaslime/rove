import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown exclusions persist through UI, external configuration and restart while direct editing and undo stay intact', async ({}, testInfo) => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-discovery-desktop-')), profile = join(root, '.profile'), evidence = testInfo.outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native retained note', createdAt: '2026-12-16T00:00:00Z', updatedAt: '2026-12-16T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'original', type: 'paragraph', content: [{ type: 'text', text: 'Discovery needle native.', styles: {} }] }] }
  const files: Record<string, string> = {
    'Notes/native.rove.json': JSON.stringify(original),
    'Archive/hidden.md': '# Archived note\n\nDiscovery needle hidden.\n',
    'Archive/nested/deep.md': '# Nested archive\n\nDiscovery needle nested.\n',
    'Archives/kept.md': '# Prefix sibling\n\nDiscovery needle sibling.\n',
    'exact.md': '# Exact exclusion\n\nDiscovery needle exact.\n',
    'visible.md': '# Visible note\n\nDiscovery needle visible.\n',
  }
  for (const [path, text] of Object.entries(files)) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), text) }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false, namespace = ''
  const errors: string[] = [], pids: number[] = []
  const label = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const native = () => page.getByRole('region', { name: label('Document editor'), exact: true })
  const source = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const library = () => page.getByRole('navigation', { name: label('Document library'), exact: true })
  const preferences = () => page.getByRole('complementary', { name: label('Editor settings'), exact: true })
  const action = async (name: keyof typeof en) => {
    const isNative = await native().isVisible(), region = isNative ? native() : source()
    await region.getByLabel(label(isNative ? 'Document actions' : 'Editor actions'), { exact: true }).click()
    await region.getByRole('button', { name: label(name), exact: true }).click()
  }
  const apply = async () => {
    await preferences().getByRole('button', { name: label('Apply editor preferences'), exact: true }).click()
    await expect(preferences().getByRole('status')).toHaveText(label('Editor preferences applied.'))
  }
  const closePreferences = async () => preferences().getByRole('button', { name: label('Close editor panel'), exact: true }).click()
  const outside = async (paths: string[]) => {
    const value = JSON.parse(await readFile(settingsPath, 'utf8')); value[namespace].markdownExcludedPaths = paths
    await writeFile(settingsPath, JSON.stringify(value))
  }
  const disk = () => readFile(join(root, 'Archive/hidden.md'), 'utf8')
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1280, 900)))
    if (first) await page.getByRole('button', { name: label('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: label('Enable'), exact: true }).click()
    await page.getByRole('button', { name: label('Open view'), exact: true }).click()
    const terminal = page.getByRole('button', { name: 'Close Terminal 1', exact: true })
    if (await terminal.isVisible()) await terminal.click()
    first = false
  }
  try {
    await launch()
    await expect(native().getByLabel(label('Document title'), { exact: true })).toHaveValue(original.title)
    await expect(library().getByText('Archive/hidden.md', { exact: true })).toBeVisible()
    await action('Editor settings')
    await preferences().getByLabel(label('Exclude Markdown paths'), { exact: true }).fill('Archive\nexact.md\nNotes')
    await apply()
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    namespace = Object.keys(settings).find(key => key.startsWith('rove-builtin-editor-'))!
    expect(settings[namespace].markdownExcludedPaths).toEqual(['Archive', 'exact.md', 'Notes'])
    await preferences().getByLabel(label('Exclude Markdown paths'), { exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(evidence, '01-dark-preferences.png') })
    await closePreferences()
    await library().getByLabel(label('Find a document'), { exact: true }).fill('Discovery needle')
    await expect(library().getByText('visible.md', { exact: true })).toBeVisible()
    await expect(library().getByText('Archives/kept.md', { exact: true })).toBeVisible()
    await expect(library().getByText(original.title, { exact: true })).toBeVisible()
    for (const path of ['Archive/hidden.md', 'Archive/nested/deep.md', 'exact.md']) await expect(library().getByText(path, { exact: true })).toHaveCount(0)
    await page.screenshot({ path: join(evidence, '02-filtered-library.png') })
    await library().getByLabel(label('Find a document'), { exact: true }).fill('')

    await action('Open source editor'); await action('Browse files')
    const browser = source().getByRole('complementary', { name: label('Browse files'), exact: true })
    await browser.getByLabel(label('File path'), { exact: true }).fill('Archive/hidden.md')
    await browser.getByRole('button', { name: label('Open'), exact: true }).click()
    await expect(browser).toHaveCount(0)
    await source().getByLabel(label('Markdown view'), { exact: true }).selectOption('source')
    const content = () => source().locator('.cm-content')
    await content().press('Control+End'); await page.keyboard.insertText('Saved while excluded.')
    await expect.poll(disk).toBe(files['Archive/hidden.md'] + 'Saved while excluded.')
    await action('Editor settings')
    await outside(['Archive', 'exact.md'])
    await expect(preferences().getByText(label('Editor settings changed elsewhere. Reload to use the latest values.'), { exact: true })).toBeVisible()
    await preferences().getByRole('button', { name: label('Apply editor preferences'), exact: true }).click()
    await expect(preferences().getByRole('alert')).toContainText(label('Reload before trying again.'))
    expect(JSON.parse(await readFile(settingsPath, 'utf8'))[namespace].markdownExcludedPaths).toEqual(['Archive', 'exact.md'])
    await preferences().getByRole('button', { name: label('Reload'), exact: true }).click()
    await expect(preferences().getByLabel(label('Exclude Markdown paths'), { exact: true })).toHaveValue('Archive\nexact.md')
    await closePreferences()
    await content().press('Control+z'); await expect.poll(disk).toBe(files['Archive/hidden.md'])
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(files['Archive/hidden.md'] + 'Saved while excluded.')
    await source().getByRole('tab', { name: original.title, exact: true }).click()
    await expect(library().getByText('Archive/hidden.md', { exact: true })).toHaveCount(0)
    await native().getByRole('tab', { name: 'hidden.md', exact: true }).click()
    await expect(content()).toContainText('Saved while excluded.')
    await app!.close(); app = undefined; await launch()
    await expect(content()).toContainText('Saved while excluded.')
    await action('Editor settings')
    await expect(preferences().getByLabel(label('Exclude Markdown paths'), { exact: true })).toHaveValue('Archive\nexact.md')
    await closePreferences()
    await outside([])
    await expect(library().getByText('Archive/hidden.md', { exact: true })).toBeVisible()
    await expect(library().getByText('Archive/nested/deep.md', { exact: true })).toBeVisible()
    await expect(library().getByText('exact.md', { exact: true })).toBeVisible()

    const latest = JSON.parse(await readFile(settingsPath, 'utf8'))
    await writeFile(settingsPath, JSON.stringify({ ...latest, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await action('Editor settings')
    await preferences().getByLabel(label('Exclude Markdown paths'), { exact: true }).fill('../invalid')
    await preferences().getByRole('button', { name: label('Apply editor preferences'), exact: true }).click()
    await expect(preferences().getByRole('alert')).toContainText(label('Use up to 64 unique workspace-relative file or folder paths for Markdown exclusions.'))
    await preferences().getByRole('alert').scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(evidence, '03-chinese-validation.png') })
    await preferences().getByRole('button', { name: label('Reload'), exact: true }).click()
    await preferences().getByLabel(label('Exclude Markdown paths'), { exact: true }).fill('Archive')
    await apply()
    await preferences().getByLabel(label('Exclude Markdown paths'), { exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(evidence, '04-chinese-preferences.png') })
    const overflow = await preferences().evaluate(node => node.scrollWidth > node.clientWidth + 2)
    expect(overflow).toBe(false)
    for (const [path, text] of Object.entries(files)) expect(await readFile(join(root, path), 'utf8')).toBe(text + (path === 'Archive/hidden.md' ? 'Saved while excluded.' : ''))
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, pids, localAutosave: true, originalUndo: true, directOpen: true, librarySearch: true, externalConfiguration: true, staleRefusal: true, restart: true, chineseNarrow: true, filesPreserved: Object.keys(files) }, null, 2))
    succeeded = true
  } finally {
    if (!succeeded && page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure-aria.txt'), await page.locator('body').ariaSnapshot().catch(() => 'unavailable')) }
    await app?.close().catch(() => {})
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
