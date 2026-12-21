import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import type { LibraryQuery, LibraryResult } from '../packages/editor/src/shared/library.js'

declare global { interface Window { calendarSearchFixture?: { search(query: LibraryQuery): Promise<LibraryResult> } } }
const client = `return { inject: ['roveEditor'], apply(ctx) {
  const service = ctx.roveEditor;
  const fixture = { search(query) { const workspace = service.getSnapshot()[0]?.workspaceId;
    return service.searchDocuments(service.listEditors(workspace)[0].editorId, query); } };
  window.calendarSearchFixture = fixture;
  ctx.effect(() => () => { if (window.calendarSearchFixture === fixture) delete window.calendarSearchFixture; });
} }`

const require = createRequire(resolve('apps/desktop/package.json'))
test('calendar property filters find native and exact Markdown together through settings, outside edits and restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-calendar-search-')), profile = join(root, '.profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(profile); await mkdir(join(root, 'Notes'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff---\r\nrecorded: 2024-02-29 # retain comment\nundeclared: 2024-02-29\ntags: [journal]\n---\r\n# Leap Markdown\r\nKeep original bytes.\n'
  const native = JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Leap native', createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z', tags: ['journal'],
    properties: { recorded: '2024-02-29', undeclared: '2024-02-29' }, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Keep original bytes.', styles: {} }] }] })
  await writeFile(join(root, 'Notes/native.rove.json'), native); await writeFile(join(root, 'Notes/leap.md'), original)
  await writeFile(join(root, 'Notes/old.md'), original.replaceAll('2024-02-29', '2024-02-28'))
  await writeFile(join(root, 'Notes/invalid.md'), original.replaceAll('2024-02-29', '2024-02-30'))
  const module = join(root, '.rove/modules/calendar-companion'); await mkdir(module, { recursive: true })
  await writeFile(join(module, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'calendar-companion', version: '1.0.0', description: 'Calendar search through the original editor service', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(module, 'client.js'), client)
  let app: ElectronApplication | undefined, page!: Page, locale: 'en' | 'zh' = 'en', first = true
  const errors: string[] = []
  const t = (key: keyof typeof en) => locale === 'en' ? en[key] : zh[key]
  const shell = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const library = () => shell().getByRole('navigation', { name: t('Document library'), exact: true })
  const field = (key: keyof typeof en) => library().getByLabel(t(key), { exact: true })
  const rows = () => library().locator('button[data-document-drop-path]')
  const paths = async () => (await rows().evaluateAll(nodes => nodes.map(node => node.getAttribute('data-document-drop-path')))).sort()
  const filters = async () => {
    if (!await library().isVisible()) await shell().getByRole('button', { name: t('Toggle document library'), exact: true }).click()
    const toggle = library().getByRole('button', { name: t('Search filters'), exact: true })
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  }
  const launch = async () => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack ?? error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'calendar-companion')
    if (await page.getByRole('button', { name: 'Enable', exact: true }).isVisible()) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect.poll(() => page.evaluate(() => !!window.calendarSearchFixture)).toBe(true)
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isVisible() || !await open.isEnabled()) throw error } }
    await open.click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
  }
  try {
    await launch()
    await shell().getByLabel('Document actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const prefs = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await prefs.getByLabel('New property definition', { exact: true }).fill('recorded'); await prefs.getByRole('button', { name: 'Add definition', exact: true }).click()
    await prefs.getByLabel('Type for property recorded', { exact: true }).selectOption('date')
    await prefs.getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(prefs).toContainText('Editor preferences applied.')
    await prefs.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await filters(); await field('Property name').fill('recorded')
    await expect(field('Property filter')).toHaveValue('date')
    const diagnostic = await page.evaluate(async () => ({ all: await window.calendarSearchFixture!.search({}),
      date: await window.calendarSearchFixture!.search({ text: '', folder: '', property: 'recorded', propertyValue: undefined, propertyDate: { after: undefined, before: undefined }, offset: 0 }) }))
    await writeFile(join(evidence, 'service-search.json'), JSON.stringify(diagnostic, null, 2))
    expect(diagnostic.date.total).toBe(3)
    await expect.poll(paths).toEqual(['Notes/leap.md', 'Notes/native.rove.json', 'Notes/old.md'])
    await field('Property date from').fill('2024-02-29'); await field('Property date through').fill('2024-02-29')
    await expect.poll(paths).toEqual(['Notes/leap.md', 'Notes/native.rove.json'])
    await field('Tag').fill('journal'); await expect.poll(paths).toEqual(['Notes/leap.md', 'Notes/native.rove.json'])
    await field('Property date through').press('Escape')
    await expect(library().getByLabel('Active document filters', { exact: true })).toContainText('recorded: Calendar date ≥ 2024-02-29 ≤ 2024-02-29')
    await expect(library().getByRole('button', { name: 'Search filters', exact: true })).toBeFocused()
    await page.screenshot({ path: join(evidence, '01-mixed-calendar-results.png') })
    await filters(); await field('Property date from').fill('2024-03-01')
    await expect(library().getByRole('alert')).toContainText('The property date range starts after it ends.')
    await expect(rows()).toHaveCount(0)
    await field('Property date from').fill('2024-02-29'); await expect.poll(paths).toEqual(['Notes/leap.md', 'Notes/native.rove.json'])
    await field('Property name').fill('undeclared'); await expect(field('Property filter')).toHaveValue('text')
    await field('Property filter').selectOption('date'); await field('Property date from').fill('2024-02-29'); await field('Property date through').fill('2024-02-29')
    await expect.poll(paths).toEqual(['Notes/leap.md', 'Notes/native.rove.json'])
    await field('Property filter').selectOption('text'); await field('Property contains').fill('2024-02')
    await expect(rows()).toHaveCount(4); await expect(field('Property date from')).toHaveCount(0)
    expect(await readFile(join(root, 'Notes/leap.md'), 'utf8')).toBe(original)
    expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toBe(native)
    const changed = original.replaceAll('2024-02-29', '2024-03-01'); await writeFile(join(root, 'Notes/leap.md'), changed)
    await field('Property name').fill('recorded'); await field('Property date from').fill('2024-03-01')
    await expect.poll(paths).toEqual(['Notes/leap.md'])
    await app!.close(); app = undefined; await launch(); await filters(); await field('Property name').fill('recorded')
    await expect(field('Property filter')).toHaveValue('date'); await field('Property date from').fill('2024-03-01')
    await expect.poll(paths).toEqual(['Notes/leap.md'])
    const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }
    await writeFile(settings, JSON.stringify(config)); locale = 'zh'; await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(700, 820) }))
    await expect(library()).not.toBeVisible()
    await filters(); await expect(field('Property date from')).toHaveValue('2024-03-01')
    await expect(library()).toContainText(zh['Property dates include Markdown. Modified dates apply to structured documents.'])
    expect(await library().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-calendar-chinese-light.png') })
    await field('Property date through').fill('2024-02-29'); await expect(library().getByRole('alert')).toContainText(zh['The property date range starts after it ends.'])
    await field('Property date through').fill('2024-03-01'); await expect.poll(paths).toEqual(['Notes/leap.md'])
    await library().getByRole('button', { name: t('Clear filters'), exact: true }).click(); await expect(rows()).toHaveCount(4)
    expect(await readFile(join(root, 'Notes/leap.md'), 'utf8')).toBe(changed)
    expect(await readFile(join(root, 'Notes/native.rove.json'), 'utf8')).toBe(native)
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, nativeUnchanged: true, markdownExact: true, original, changed }, null, 2))
  } catch (error) {
    await page?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {})
    await writeFile(join(evidence, 'native-at-failure.json'), await readFile(join(root, 'Notes/native.rove.json')))
    await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {})
    throw error
  }
  finally { await app?.close().catch(() => {}); await rm(root, { recursive: true, force: true }) }
})
