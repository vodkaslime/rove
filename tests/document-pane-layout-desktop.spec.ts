import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('writing panes share their editable heading with controls while preserving drafts, focus and history', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(resolve('.artifacts/writing-surface-workspace-'))
  const profile = join(root, 'profile'), settings = join(profile, 'settings.json'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, join(root, 'Notes'), evidence]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const titles = ['A quiet place to write', 'A longer heading that stays readable when writing beside a terminal']
  for (const [index, title] of titles.entries()) {
    const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title,
      createdAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z', tags: [], properties: {},
      blocks: Array.from({ length: 48 }, (_, block) => ({ id: `note-${index}-${block}`, type: 'paragraph', content: [{ type: 'text', text: `Passage ${block}: keep the writing and its history.`, styles: {} }] })) }
    await writeFile(join(root, 'Notes', index + '.rove.json'), JSON.stringify(note))
  }
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, succeeded = false, chinese = false
  const errors: string[] = [], pids: number[] = [], geometry: unknown[] = []
  const text = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: text('Document editor'), exact: true })
  const pane = (index: number) => editor().getByRole('group', { name: text(index === 0 ? 'First editor pane' : 'Second editor pane'), exact: true })
  const title = (index: number) => pane(index).getByRole('textbox', { name: text('Document title'), exact: true })
  const block = (paneIndex: number, document: number, index = 0) => pane(paneIndex).locator(`[data-id="note-${document}-${index}"] .bn-inline-content`).first()
  const disk = async (index: number) => JSON.parse(await readFile(join(root, 'Notes', index + '.rove.json'), 'utf8')) as NoteDocument
  const resize = (width: number) => app!.browserWindow(page).then(window => window.evaluate((win, width) => { win.setMinimumSize(360, 480); win.setContentSize(width, 900) }, width))
  const action = async (name: keyof typeof en) => {
    const menu = editor().getByLabel(text('Document actions'), { exact: true })
    await menu.click(); await menu.locator('..').getByRole('button', { name: text(name), exact: true }).click()
  }
  const open = async (name: string) => {
    const switcher = editor().getByRole('button', { name: text('Switch document'), exact: true }).first()
    if (await switcher.isVisible()) await switcher.click()
    else await action('Switch document')
    const dialog = page.getByRole('dialog', { name: text('Switch document'), exact: true })
    await dialog.getByRole('combobox').fill(name); await page.keyboard.press('Enter')
  }
  const capture = (name: string) => page.screenshot({ path: join(evidence, name + '.png') })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message))
    await waitForNativeStartup(page); await resize(1440)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor()).toBeVisible()
  }
  const headingFits = async (index: number) => {
    const heading = title(index), close = pane(index).getByRole('button', { name: text('Close editor pane'), exact: true })
    await expect(heading).toBeInViewport(); await expect(close).toBeInViewport()
    const h = (await heading.boundingBox())!, c = (await close.boundingBox())!, p = (await pane(index).boundingBox())!
    expect(Math.abs(h.y - c.y)).toBeLessThan(6)
    expect(h.x + h.width).toBeLessThanOrEqual(c.x)
    expect(c.x + c.width).toBeLessThanOrEqual(p.x + p.width)
    expect(h.y - p.y).toBeLessThanOrEqual(33)
    expect(await heading.evaluate(node => node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    geometry.push({ chinese, pane: p, heading: h, close: c })
  }
  const scroll = (target: Locator) => target.getByRole('tabpanel').evaluate(node => node.scrollTop)
  try {
    await launch(); await open(titles[0]!)
    const library = editor().getByRole('navigation', { name: 'Document library', exact: true })
    if (await library.isVisible()) await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    await action('Split editor')
    // An empty pane retains a keyboard-operable close control without a title bar.
    const emptyClose = pane(1).getByRole('button', { name: 'Close editor pane', exact: true })
    await emptyClose.focus(); await emptyClose.press('Enter')
    await expect(pane(1)).toHaveCount(0); await expect(pane(0).locator('.bn-editor')).toBeFocused()
    await action('Split editor'); await open(titles[1]!)
    await headingFits(0); await headingFits(1)
    const firstBox = (await pane(0).boundingBox())!, secondBox = (await pane(1).boundingBox())!
    expect(secondBox.x).toBeGreaterThan(firstBox.x + 200)
    // Title focus itself activates a pane, including keyboard navigation.
    await title(0).focus(); await expect(pane(0)).toHaveAttribute('data-active', 'true')
    await title(0).press('Enter'); await expect(pane(0).locator('.bn-editor')).toBeFocused()
    await block(0, 0).click(); await page.keyboard.press('End'); await page.keyboard.insertText(' First edit.')
    await block(1, 1).click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Second edit.')
    await expect.poll(async () => JSON.stringify(await disk(0))).toContain('First edit.')
    await expect.poll(async () => JSON.stringify(await disk(1))).toContain('Second edit.')
    await capture('01-two-writing-panes')
    // A retained source draft stays discoverable even when its pane is inactive.
    await title(0).focus(); await action('Edit document source')
    const source = page.getByRole('dialog', { name: 'Document source', exact: true })
    await source.getByRole('textbox', { name: 'Document source text', exact: true }).fill('{ "unfinished":')
    await source.getByRole('button', { name: 'Close document source', exact: true }).click()
    await title(1).focus()
    await expect(pane(0).getByRole('status', { name: titles[0], exact: true })).toHaveText('·Source draft pending')
    await expect(editor().getByRole('tab', { name: new RegExp(titles[0]!) })).toHaveAttribute('title', /Source draft pending/)
    await resize(980); await headingFits(0); await headingFits(1)
    expect((await pane(1).boundingBox())!.y).toBeGreaterThan((await pane(0).boundingBox())!.y + 100)
    const savedSettings = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...savedSettings, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(editor()).toBeVisible(); await headingFits(0); await headingFits(1)
    await expect(pane(0).getByRole('status', { name: titles[0], exact: true })).toContainText(zh['Source draft pending'])
    await capture('02-stacked-chinese-writing')
    // Closing the inactive draft must retain it and keep the other editor's undo.
    await pane(0).getByRole('button', { name: text('Close editor pane'), exact: true }).click()
    await expect(pane(1)).toHaveCount(0); await expect(title(0)).toHaveValue(titles[1]!)
    await expect(pane(0).locator('.bn-editor')).toBeFocused()
    await page.keyboard.press('Control+z'); await expect(block(0, 1)).not.toContainText('Second edit.')
    await page.keyboard.press('Control+Shift+z'); await expect(block(0, 1)).toContainText('Second edit.')
    // The existing action menu remains reachable after the title scrolls away.
    await action('Open in other pane'); await block(1, 1, 35).click()
    const retained = await scroll(pane(0))
    expect(await scroll(pane(1))).toBeGreaterThan(500)
    await action('Close editor pane')
    await expect(pane(1)).toHaveCount(0); await expect.poll(() => scroll(pane(0))).toBe(retained)
    await expect(pane(0).locator('.bn-editor')).toBeFocused()
    await open(titles[0]!); await expect(editor()).toContainText(zh['This document has a retained source draft.'])
    // Module lifetime and application restart retain the source draft and actual files.
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'en' } })); chinese = false
    await expect(editor()).toBeVisible(); await selectModule(page, 'Text editor')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor()).toContainText('This document has a retained source draft.')
    await app!.close(); app = undefined; await launch()
    await expect(editor()).toContainText('This document has a retained source draft.')
    await editor().getByRole('button', { name: 'Resume source editing', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Document source text', exact: true })).toHaveText('{ "unfinished":')
    await page.getByRole('button', { name: 'Close document source', exact: true }).click()
    await capture('03-recovered-writing')
    expect(JSON.stringify(await disk(0))).toContain('First edit.'); expect(JSON.stringify(await disk(1))).toContain('Second edit.')
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    succeeded = true
  } finally {
    if (page && !page.isClosed() && !succeeded) { await capture('failure').catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    await app?.close()
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, succeeded, errors, pids, geometry }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
