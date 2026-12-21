import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('one library searches and navigates Markdown and structured notes without converting files or losing drafts', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-mixed-library-desktop-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-mixed-library-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'docs'))
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Shared title', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-11T00:00:00.000Z', blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Shared search phrase in a structured document.', styles: {} }] }], tags: [], properties: {} }
  const native = JSON.stringify(note)
  const original = '\uFEFF---\r\ncustom: [keep, exactly]\n---\r\n# Shared title\r\n\nShared search phrase in Markdown.\r\n' + 'unchanged paragraph\n'.repeat(25) + '\nneedle-deep 中文\r\n[[opaque syntax]]\n'
  await writeFile(join(root, 'Notes/native.rove.json'), native)
  await writeFile(join(root, 'docs/README.md'), original)
  await writeFile(join(root, 'README.md'), '# Shared title\nShared search phrase in root.\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const action = async (name: string) => { await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => { errors.push(error.message); console.error(error.stack) }); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (!await library().isVisible()) await shell().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await expect(library()).toBeVisible()
  }
  try {
    await launch()
    await expect(row('docs/README.md')).toBeVisible(); await expect(row('README.md')).toBeVisible()
    await library().getByRole('searchbox').fill('Shared search phrase')
    await expect(library().getByRole('status')).toHaveText('3 matching documents')
    await library().getByRole('searchbox').fill('needle-deep 中文')
    await expect(library().getByRole('status')).toHaveText('1 matching documents')
    await expect(row('docs/README.md')).toContainText('needle-deep 中文')
    await row('docs/README.md').click(); await expect(text()).toContainText('# Shared title')
    await expect(shell().getByRole('tablist', { name: 'Open documents', exact: true })).toHaveCount(1)
    await expect(library().getByRole('searchbox')).toHaveValue('needle-deep 中文')
    expect(await readFile(join(root, 'docs/README.md'), 'utf8')).toBe(original)
    await library().getByRole('searchbox').fill('')
    await expect(row('docs/README.md')).toHaveAttribute('aria-current', 'page')
    await action('Add to favorites')
    await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await expect(row('docs/README.md')).toBeVisible(); await expect(row('README.md')).toHaveCount(0)
    await library().getByLabel('Show documents', { exact: true }).selectOption('all')
    await text().press('Control+End'); await page.keyboard.insertText('automatic-tail')
    await shell().getByRole('tab', { name: 'Shared title', exact: true }).click()
    await expect(shell().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Shared title')
    await expect.poll(() => readFile(join(root, 'docs/README.md'), 'utf8')).toBe(original + 'automatic-tail')
    expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toBe(native)
    await shell().getByRole('textbox', { name: 'Document title', exact: true }).press('Alt+ArrowLeft')
    await expect(text()).toContainText('automatic-tail')
    await text().press('Control+z')
    await expect.poll(() => readFile(join(root, 'docs/README.md'), 'utf8')).toBe(original)
    await text().press('Control+p')
    const switcher = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await switcher.getByRole('combobox').fill('README.md')
    await expect(switcher.getByRole('option')).toHaveCount(2)
    await switcher.getByRole('option').filter({ has: page.getByText('README.md', { exact: true }) }).click()
    await expect(text()).toContainText('in root.')
    // Search discovers a newly created file before the periodic list refresh.
    await writeFile(join(root, 'docs/newly-created.md'), '# Fresh discovery\nnewly-created-token\n')
    await library().getByRole('searchbox').fill('newly-created-token')
    await expect(row('docs/newly-created.md')).toBeVisible()
    await row('docs/newly-created.md').click(); await expect(text()).toContainText('Fresh discovery')
    await action('Add to favorites')
    await library().getByRole('searchbox').fill('')
    await row('docs/README.md').click()
    // Disable autosave, then switch twice. Library navigation must not reload a dirty source buffer.
    await action('Editor settings')
    const preferences = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(preferences.getByRole('status')).toHaveText('Editor preferences applied.')
    await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text().press('Control+End'); await page.keyboard.insertText('retained-draft')
    await row('Notes/native.rove.json').click(); await row('docs/README.md').click()
    await expect(text()).toContainText('retained-draft'); expect(await readFile(join(root, 'docs/README.md'), 'utf8')).toBe(original)
    // Remount while source focus/selection work is queued. A detached canvas
    // must never dispatch into a newly mounted document view.
    for (let attempt = 0; attempt < 10; attempt++) {
      await text().press('Control+End')
      await row('Notes/native.rove.json').click(); await row('docs/README.md').click()
      await expect(text()).toContainText('retained-draft')
    }
    await page.screenshot({ path: join(artifacts, '01-mixed-library-dark.png') })
    await app!.close(); app = undefined; await launch()
    await expect(text()).toContainText('retained-draft')
    await library().getByLabel('Show documents', { exact: true }).selectOption('favorites')
    await expect(row('docs/README.md')).toBeVisible()
    await text().press('Control+s')
    await expect.poll(() => readFile(join(root, 'docs/README.md'), 'utf8')).toBe(original + 'retained-draft')
    await writeFile(join(root, 'docs/README.md'), '# Updated outside\nexternal-library-token\n')
    await expect(text()).toContainText('Updated outside')
    await library().getByRole('searchbox').fill('external-library-token')
    await expect(row('docs/README.md')).toContainText('Updated outside')
    const config = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...config, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]!; win.setMinimumSize(320, 360); win.setContentSize(900, 740) })
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await localized.getByLabel(zh['Editor actions'], { exact: true }).click()
    const switchCommand = localized.getByRole('button', { name: zh['Switch document'], exact: true })
    await expect(switchCommand).toBeInViewport(); await switchCommand.click()
    const narrowSwitcher = page.getByRole('dialog', { name: zh['Switch document'], exact: true })
    await expect(narrowSwitcher).toBeVisible(); await narrowSwitcher.getByRole('combobox').press('Escape')
    await expect(narrowSwitcher).toHaveCount(0)
    await expect(localized.getByRole('textbox', { name: zh['Editor text'], exact: true })).toBeVisible()
    await expect.poll(() => localized.getByRole('tablist').evaluate(node => { const strip = node.getBoundingClientRect(), active = node.querySelector('[data-selected=true]')!.getBoundingClientRect(); return active.left >= strip.left - 1 && active.right <= strip.right + 1 })).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-mixed-library-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}) }
    console.error({ errors, consoleErrors, stderr }); throw error
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
