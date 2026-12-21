import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('library controls retain mixed writing, visible filters and keyboard navigation across compact panes and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-library-layout-')), profile = join(root, '.profile')
  const artifacts = await mkdtemp(resolve('.artifacts/library-layout-desktop-')), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(join(root, 'Notes/Reference'), { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const title = 'A useful guide to writing with local documents', now = new Date().toISOString()
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
    createdAt: now, updatedAt: now, tags: ['reference'], properties: {}, blocks: [{ id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Retain this native paragraph.', styles: {} }] }] }
  const nativePath = 'Notes/Reference/guide.rove.json', markdownPath = 'Notes/quick.md', markdown = '# Quick note\n\nFind the mixed-library-token here.\n'
  await writeFile(join(root, nativePath), JSON.stringify(note)); await writeFile(join(root, markdownPath), markdown)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = [], pids: number[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = () => shell().getByRole('navigation', { name: 'Document library', exact: true })
  const search = () => library().getByRole('searchbox', { name: 'Find a document', exact: true })
  const toggle = () => shell().getByRole('button', { name: 'Toggle document library', exact: true })
  const filter = () => library().getByRole('button', { name: 'Search filters', exact: true })
  const menu = () => library().getByLabel('Document library actions', { exact: true })
  const row = (path: string) => library().getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
  const source = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const resize = async (width: number) => { await app!.browserWindow(page).then(window => window.evaluate((win, width) => { win.setMinimumSize(320, 360); win.setContentSize(width, 900) }, width)) }
  const maximize = async (value: boolean) => {
    const button = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await button.getAttribute('aria-pressed') !== String(value)) await button.click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await resize(1440)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await maximize(true)
  }
  try {
    await launch(); await maximize(false)
    // The ordinary half-width module keeps its writing surface available.
    await expect(library()).not.toBeVisible()
    const writingWidth = () => shell().locator('[data-document-pane]').first().evaluate(node => node.getBoundingClientRect().width)
    expect(await writingWidth()).toBeGreaterThan(640)
    const closedWidth = await writingWidth()
    await toggle().click(); await expect(search()).toBeFocused()
    expect(Math.abs(await writingWidth() - closedWidth)).toBeLessThan(2)
    await row(nativePath).click(); await expect(library()).not.toBeVisible()
    await expect(shell().locator('.bn-editor')).toBeFocused()
    await page.screenshot({ path: join(artifacts, '00-writing-beside-terminal.png') })
    await toggle().click(); await shell().getByRole('button', { name: 'New document', exact: true }).click()
    await expect(library()).not.toBeVisible(); await expect(shell().locator('.bn-editor')).toBeFocused()
    await page.keyboard.insertText('A new note is ready to write.')
    const created = (await readdir(join(root, 'Notes'))).filter(name => name.startsWith('Untitled-') && name.endsWith('.rove.json'))
    expect(created).toHaveLength(1)
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, 'Notes', created[0]!), 'utf8')).blocks)).toContain('A new note is ready to write.')
    await shell().getByRole('button', { name: 'Close document Untitled', exact: true }).click()
    await expect(shell().getByRole('tab', { name: 'Untitled', exact: true })).toHaveCount(0)
    await toggle().click(); await row(nativePath).click()
    await maximize(true); await expect(library()).toBeVisible(); await expect(row(nativePath)).toBeVisible()
    await expect(row(nativePath).locator('strong')).toHaveAttribute('title', title)
    expect(await row(nativePath).locator('strong').evaluate(node => node.getBoundingClientRect().height <= Number.parseFloat(getComputedStyle(node).lineHeight) * 2 + 1)).toBe(true)
    await expect(library().getByLabel('Folder', { exact: true })).not.toBeVisible()
    await expect(library().getByRole('button', { name: 'Select documents', exact: true })).toHaveCount(0)
    const group = library().getByLabel('Show documents', { exact: true })
    await group.selectOption('recent')
    expect(await group.evaluate(node => {
      const select = node as HTMLSelectElement, style = getComputedStyle(select), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!
      ctx.font = style.font
      return ctx.measureText(select.selectedOptions[0]!.text).width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 24 <= select.clientWidth
    })).toBe(true)
    await group.selectOption('all')
    await menu().focus(); await menu().press('ArrowDown')
    await expect(library().getByRole('button', { name: 'New document folder', exact: true })).toBeFocused()
    await page.keyboard.press('Escape'); await expect(menu()).toBeFocused()
    await menu().click(); await library().getByRole('button', { name: 'Select documents', exact: true }).click()
    await library().getByRole('checkbox', { name: 'Select ' + nativePath, exact: true }).check()
    await expect(library().getByRole('status')).toHaveText('1 documents selected')
    await library().getByRole('button', { name: 'Done selecting', exact: true }).click()
    await menu().click(); await search().focus(); await expect(menu().locator('..')).toHaveJSProperty('open', false)

    await filter().click(); await library().getByLabel('Folder', { exact: true }).selectOption('Notes/Reference')
    await library().getByLabel('Tag', { exact: true }).fill('reference')
    await expect(library().getByRole('status')).toHaveText('1 matching documents')
    await library().getByLabel('Tag', { exact: true }).press('Escape'); await expect(filter()).toBeFocused()
    await expect(filter()).toHaveAttribute('aria-expanded', 'false')
    await expect(library().getByLabel('Active document filters', { exact: true })).toContainText('Notes/Reference · #reference')
    await expect(row(markdownPath)).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '01-library-filtered-dark.png') })
    await library().getByRole('button', { name: 'Clear filters', exact: true }).click(); await expect(row(markdownPath)).toBeVisible()
    await search().fill('mixed-library-token'); await expect(library().getByRole('status')).toHaveText('1 matching documents')
    await expect(row(markdownPath)).toContainText('mixed-library-token'); await row(markdownPath).click()
    await source().press('Control+End'); await page.keyboard.insertText('Continue writing locally.\n')
    await expect.poll(() => readFile(join(root, markdownPath), 'utf8')).toBe(markdown + 'Continue writing locally.\n')
    await source().press('Control+z'); await expect.poll(() => readFile(join(root, markdownPath), 'utf8')).toBe(markdown)
    await source().press('Control+Shift+z')

    await search().focus(); await resize(600); await expect(library()).not.toBeVisible(); await expect(toggle()).toBeFocused()
    expect(await source().evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThan(400)
    await toggle().click(); await expect(search()).toBeFocused(); await expect(search()).toHaveValue('mixed-library-token')
    await search().fill(''); await expect(row(nativePath)).toBeVisible()
    await library().getByRole('button', { name: 'Close document library', exact: true }).click()
    await expect(toggle()).toBeFocused(); await expect(library()).not.toBeVisible()
    await toggle().click(); await search().press('Escape'); await expect(toggle()).toBeFocused()
    await toggle().click(); await shell().getByRole('button', { name: 'Dismiss document library', exact: true }).click({ position: { x: 400, y: 100 } })
    await expect(toggle()).toBeFocused(); await expect(library()).not.toBeVisible()
    await toggle().click(); await row(nativePath).click()
    await expect(library()).not.toBeVisible(); await expect(shell().locator('.bn-editor')).toBeFocused()
    await shell().locator('[data-id=body] .bn-inline-content').fill('Retain this native paragraph. Continued after navigation.')
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, nativePath), 'utf8')).blocks)).toContain('Continued after navigation.')
    await page.screenshot({ path: join(artifacts, '02-narrow-writing-dark.png') })
    const tabs = shell().getByRole('tablist', { name: 'Open documents', exact: true })
    const nativeTab = tabs.getByRole('tab', { name: title, exact: true }), markdownTab = tabs.getByRole('tab', { name: 'quick.md', exact: true })
    await nativeTab.focus(); await nativeTab.press('ArrowRight'); await expect(source()).toBeVisible(); await expect(markdownTab).toBeFocused()
    await markdownTab.press('ArrowLeft'); await expect(shell().locator('.bn-editor')).toBeVisible(); await expect(nativeTab).toBeFocused()
    await resize(1440); await expect(library()).toBeVisible(); await expect(group).toHaveValue('all')
    await toggle().click(); await resize(600); await resize(1440); await expect(library()).not.toBeVisible()
    await toggle().click(); await expect(row(nativePath)).toBeVisible()

    // The same width supports a docked library for one pane but an overlay for
    // two, keeping the original destination, source writer and editor histories.
    await resize(1120); await expect(library()).toBeVisible(); await row(markdownPath).click()
    const sourceMenu = shell().getByLabel('Editor actions', { exact: true })
    await sourceMenu.click(); await sourceMenu.locator('..').getByRole('button', { name: 'Split editor', exact: true }).click()
    const panes = shell().locator('[data-document-pane]')
    await expect(panes).toHaveCount(2); await expect(library()).not.toBeVisible()
    expect(await panes.nth(0).evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThan(500)
    await toggle().click(); await row(nativePath).click()
    await expect(panes.nth(1).locator('.bn-editor')).toBeFocused()
    await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Second pane input.')
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, nativePath), 'utf8')).blocks)).toContain('Second pane input.')
    await page.keyboard.press('Control+z')
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, nativePath), 'utf8')).blocks)).not.toContain('Second pane input.')
    expect(await readFile(join(root, markdownPath), 'utf8')).toBe(markdown + 'Continue writing locally.\n')
    await page.screenshot({ path: join(artifacts, '04-mixed-writing-space.png') })
    await toggle().click(); await row(markdownPath).click()
    await expect(panes.nth(1).locator('.cm-content')).toBeFocused()
    await page.keyboard.press('Control+End'); await page.keyboard.insertText('Peer writing.\n')
    await expect.poll(() => readFile(join(root, markdownPath), 'utf8')).toBe(markdown + 'Continue writing locally.\nPeer writing.\n')
    await expect(panes.nth(0).locator('.cm-content')).toContainText('Peer writing.')
    await page.keyboard.press('Control+z'); await expect.poll(() => readFile(join(root, markdownPath), 'utf8')).toBe(markdown + 'Continue writing locally.\n')
    await resize(1440); await expect(library()).toBeVisible(); await toggle().click()
    await resize(1120); await toggle().click(); await expect(search()).toBeFocused()
    await resize(1440); await expect(library()).not.toBeVisible(); await expect(toggle()).toBeFocused()
    await panes.nth(1).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    await expect(panes).toHaveCount(1); await toggle().click(); await row(nativePath).click()

    await selectModule(page, 'Text editor')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(shell().locator('[data-id=body] .bn-inline-content')).toContainText('Continued after navigation.')
    await app!.close(); app = undefined; await launch()
    await expect(shell().locator('[data-id=body] .bn-inline-content')).toContainText('Continued after navigation.')
    expect(await readFile(join(root, markdownPath), 'utf8')).toBe(markdown + 'Continue writing locally.\n')
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await resize(600)
    const localized = page.getByRole('region', { name: zh['Document editor'], exact: true })
    const localToggle = localized.getByRole('button', { name: zh['Toggle document library'], exact: true })
    await localToggle.click()
    const localLibrary = localized.getByRole('navigation', { name: zh['Document library'], exact: true })
    await expect(localLibrary.getByRole('searchbox', { name: zh['Find a document'], exact: true })).toBeFocused()
    expect(await localLibrary.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await localLibrary.getByRole('button', { name: zh['Search filters'], exact: true }).click()
    await localLibrary.getByLabel(zh['Tag'], { exact: true }).fill('reference')
    await expect(localLibrary.getByRole('status')).toHaveText(zh['{count} matching documents'].replace('{count}', '1'))
    await page.screenshot({ path: join(artifacts, '03-library-chinese-light.png') })
    await localLibrary.getByLabel(zh['Tag'], { exact: true }).press('Escape')
    await expect(localLibrary.getByRole('button', { name: zh['Search filters'], exact: true })).toBeFocused()
    await page.keyboard.press('Escape'); await expect(localToggle).toBeFocused()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ pids, errors, consoleErrors, native: JSON.parse(await readFile(join(root, nativePath), 'utf8')), markdown: await readFile(join(root, markdownPath), 'utf8') }, null, 2))
    console.log('Library layout evidence: ' + artifacts)
  } catch (error) {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {})
      await writeFile(join(artifacts, 'focus.json'), JSON.stringify(await page.evaluate(() => ({ active: document.activeElement?.outerHTML, selection: window.getSelection()?.anchorNode?.parentElement?.outerHTML })), null, 2)).catch(() => {})
    }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ pids, errors, consoleErrors }, null, 2)); console.log('Library layout evidence: ' + artifacts); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
