import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('document library searches full text, restores navigation and compares and restores history', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-library-desktop-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-library-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes'))
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const note = (title: string): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z', blocks: [{ id: crypto.randomUUID(), type: 'paragraph', content: [{ type: 'text', text: title + ' body', styles: {} }] }], tags: [], properties: {} })
  const alpha = note('Alpha note'), beta = note('Beta note'), gamma = note('Gamma note')
  alpha.tags = ['reference']
  alpha.blocks.push({ id: 'first-section', type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'First section', styles: {} }] })
  for (let i = 0; i < 25; i++) alpha.blocks.push({ id: 'paragraph-' + i, type: 'paragraph', content: [{ type: 'text', text: 'Paragraph ' + i + ': ' + 'A working note with useful details. '.repeat(5), styles: {} }] })
  alpha.blocks.push({ id: 'deep-section', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'Deep section', styles: {} }] }, { id: 'deep-text', type: 'paragraph', content: [{ type: 'text', text: 'deep-needle 中文全文 buried far beyond the excerpt', styles: { bold: true } }] })
  await writeFile(join(root, 'Notes/alpha.rove.json'), JSON.stringify(alpha)); await writeFile(join(root, 'Notes/beta.rove.json'), JSON.stringify(beta)); await writeFile(join(root, 'Notes/gamma.rove.json'), JSON.stringify(gamma))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  }
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => editor().getByRole('navigation', { name: 'Document library', exact: true })
  const title = () => editor().getByRole('textbox', { name: 'Document title', exact: true })
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().getByRole('button', { name, exact: true }).click() }
  const openEditor = async () => { await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Open view', exact: true }).click() }
  const showLibrary = async () => {
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (!await library().isVisible()) await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await expect(library()).toBeVisible()
  }
  const readAlpha = async () => JSON.parse(await readFile(join(root, 'Notes/alpha.rove.json'), 'utf8')) as NoteDocument
  try {
    await launch(); await page!.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page!, 'Text editor'); await page!.getByRole('button', { name: 'Enable', exact: true }).click(); await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(title()).toHaveValue('Alpha note'); await showLibrary()
    await library().getByRole('searchbox', { name: 'Find a document', exact: true }).fill('deep-needle 中文全文')
    await expect(library().getByRole('status')).toHaveText('1 matching documents')
    await expect(library().locator('small').filter({ hasText: 'deep-needle' })).toBeVisible()
    await expect(library().getByRole('button').filter({ has: page!.getByText('Beta note', { exact: true }) })).toHaveCount(0)
    await library().getByRole('button', { name: 'Search filters', exact: true }).click()
    await library().getByLabel('Tag', { exact: true }).fill('reference')
    await expect(library().getByRole('status')).toHaveText('1 matching documents')
    await library().getByLabel('Tag', { exact: true }).fill('missing')
    await expect(library().getByRole('status')).toHaveText('0 matching documents')
    await library().getByRole('button', { name: 'Clear filters', exact: true }).click()
    await library().getByRole('button', { name: 'Search filters', exact: true }).click()
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Add to favorites', exact: true }).click()
    await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await expect(library().locator('button[aria-current=page]')).toContainText('Alpha note')
    await title().press('Control+p')
    const switcher = page!.getByRole('dialog', { name: 'Switch document', exact: true })
    await switcher.getByRole('combobox').fill('Beta'); await switcher.getByRole('combobox').press('Enter')
    await expect(title()).toHaveValue('Beta note')
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Previous document', exact: true }).click(); await expect(title()).toHaveValue('Alpha note')
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Next document', exact: true }).click(); await expect(title()).toHaveValue('Beta note')
    await library().getByLabel('Show documents', { exact: true }).selectOption('recent')
    await expect(library().locator('strong').first()).toHaveText('Beta note')
    await title().press('Alt+ArrowLeft'); await expect(title()).toHaveValue('Alpha note')
    await action('Document outline')
    const firstHeading = editor().getByRole('complementary', { name: 'Document outline', exact: true }).getByRole('button', { name: 'First section', exact: true })
    await firstHeading.focus(); await firstHeading.press('Enter')
    await expect(editor().locator('[data-id="first-section"] h1')).toBeInViewport()
    await expect(library().getByLabel('Show documents', { exact: true })).toHaveValue('recent')
    await action('Document outline')
    await editor().getByRole('complementary', { name: 'Document outline', exact: true }).getByRole('button', { name: 'Deep section', exact: true }).click()
    await expect(editor().locator('[data-id="deep-section"] h2')).toBeInViewport()
    await expect(editor().locator('.bn-editor')).toBeFocused()
    await page!.screenshot({ path: join(artifacts, '01-outline.png') })
    await title().fill('Alpha revised')
    await expect.poll(async () => (await readAlpha()).title).toBe('Alpha revised')
    await editor().locator('[data-id="deep-text"] .bn-inline-content').fill('Revised paragraph text')
    await expect.poll(async () => JSON.stringify((await readAlpha()).blocks)).toContain('Revised paragraph text')
    await action('Version history')
    const history = () => editor().getByRole('dialog', { name: 'Version history', exact: true })
    await history().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').filter({ has: page!.getByText('Alpha note', { exact: true }) }).first().click()
    await expect(history().locator('[data-history-kind=changed]').first()).toBeVisible()
    await expect(history().getByText('Revised paragraph text', { exact: true })).toBeVisible()
    await expect(history().getByRole('button', { name: 'Restore this version', exact: true })).toBeEnabled()
    await page!.screenshot({ path: join(artifacts, '02-history-comparison.png') })
    // Another writer changes the actual file after this preview: restoration must fail.
    const outside = { ...await readAlpha(), title: 'Outside title' }
    await writeFile(join(root, 'Notes/alpha.rove.json'), JSON.stringify(outside))
    await history().getByRole('button', { name: 'Restore this version', exact: true }).click()
    await expect(history().getByRole('alert')).toContainText('changed outside')
    expect((await readAlpha()).title).toBe('Outside title')
    await history().getByRole('button', { name: 'Close document panel', exact: true }).click()
    // Reopening refreshes the observed version, without losing either saved history.
    await title().press('Control+p'); await switcher.getByRole('combobox').fill('Beta'); await switcher.getByRole('combobox').press('Enter')
    await expect(title()).toHaveValue('Beta note'); await expect(title()).toBeEnabled()
    await title().press('Alt+ArrowLeft'); await expect(title()).toHaveValue('Outside title')
    await action('Version history')
    await history().getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').filter({ has: page!.getByText('Alpha note', { exact: true }) }).first().click()
    await history().getByRole('button', { name: 'Restore this version', exact: true }).click()
    await expect(history().getByRole('status')).toHaveText('Document version restored.')
    expect((await readAlpha()).title).toBe('Alpha note')
    expect((await readAlpha()).blocks).toEqual(alpha.blocks)
    await expect(history().getByRole('navigation').getByText('Outside title', { exact: true })).toBeVisible()
    await history().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await title().press('Control+p'); await switcher.getByRole('combobox').fill('Beta'); await switcher.getByRole('combobox').press('Enter')
    await app!.close(); app = undefined
    await launch(); await openEditor(); await showLibrary()
    await expect(title()).toHaveValue('Beta note')
    await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await expect(library().locator('strong')).toHaveText('☆ Alpha note')
    await title().press('Alt+ArrowLeft'); await expect(title()).toHaveValue('Alpha note')
    const settings = JSON.parse(await readFile(settingsPath, 'utf8')); settings.locale = { preference: 'zh' }
    await writeFile(settingsPath, JSON.stringify(settings))
    const translated = page!.getByRole('region', { name: zh['Document editor'], exact: true })
    await translated.getByLabel(zh['Document actions'], { exact: true }).click(); await translated.getByRole('button', { name: zh['Version history'], exact: true }).click()
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 760)))
    await expect(translated.getByRole('dialog', { name: zh['Version history'], exact: true })).toBeVisible()
    await page!.screenshot({ path: join(artifacts, '03-chinese-narrow-history.png') })
    await translated.getByRole('button', { name: zh['Close document panel'], exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
