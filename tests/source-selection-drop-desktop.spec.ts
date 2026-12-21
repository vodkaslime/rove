import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('real same-file selection drops retain inline placement, one writer, ordinary undo, manual drafts and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-selection-drop-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'shared.md')
  const original = '\ufeff# Shared note\r\n\r\nAlpha bravo charlie.\r\n\r\nDestination tail.\n\n![Local image](picture.svg)\r\n'
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="64"><rect width="120" height="64" fill="#6e9375"/></svg>'
  await writeFile(path, original); await writeFile(join(root, 'picture.svg'), image)
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const errors: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const workspace = () => page.locator('[data-editor-toolbar]').locator('..')
  const pane = (slot: number) => workspace().locator(`[data-source-pane][data-document-pane="${slot}"]`)
  const content = (slot: number) => pane(slot).locator('.cm-content')
  const disk = () => readFile(path, 'utf8')
  const drafts = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => JSON.parse(localStorage.getItem(key)!))[0])
  const action = async (name: keyof typeof en) => {
    const direct = workspace().getByRole('button', { name: t(name), exact: true }).first()
    if (await direct.isVisible()) { await direct.click(); return }
    const menu = workspace().getByLabel(t('Editor actions'), { exact: true })
    await menu.click(); await menu.locator('..').getByRole('button', { name: t(name), exact: true }).click()
  }
  const maximize = async () => {
    const button = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize(); first = false
  }
  const view = (slot: number, value: string) => pane(slot).getByLabel(t('Markdown view'), { exact: true }).selectOption(value)
  const boxAt = async (slot: number, line: string, offset: number, length = 0) => pane(slot).locator('.cm-line').filter({ hasText: line }).first().evaluate((node, { offset, length }) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), nodes: Text[] = []
    for (let next = walker.nextNode(); next; next = walker.nextNode()) nodes.push(next as Text)
    const find = (at: number) => { for (const node of nodes) { if (at <= node.length) return { node, at }; at -= node.length }; throw new Error('Missing text position') }
    const from = find(offset), to = find(offset + length), range = document.createRange()
    range.setStart(from.node, from.at); range.setEnd(to.node, to.at)
    const box = range.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }
  }, { offset, length })
  const start = async (slot = 0) => {
    const box = await boxAt(slot, 'Alpha bravo charlie.', 6, 5)
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 + 12, { steps: 5 })
  }
  const over = async (slot: number, line = 'Destination tail.', offset = 11, copy = false) => {
    const box = await boxAt(slot, line, offset)
    if (copy) await page.keyboard.down('Control')
    await page.mouse.move(box.x, box.y + box.height / 2, { steps: 15 }); await page.mouse.move(box.x + .2, box.y + box.height / 2)
  }
  const finish = async (copy = false) => {
    const marker = page.getByRole('status').filter({ hasText: t(copy ? 'Copy selection here' : 'Move selection here') })
    await expect(marker).toBeVisible()
    const box = (await marker.boundingBox())!; expect(box.width).toBe(2); expect(box.height).toBeGreaterThan(10)
    await page.mouse.up(); if (copy) await page.keyboard.up('Control')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(workspace().getByRole('region', { name: t('Block drop'), exact: true })).toHaveCount(0)
  }
  const manual = async () => {
    await content(0).focus(); await action('Editor settings')
    const preferences = workspace().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).uncheck()
    await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText(t('Editor preferences applied.'))
    await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
  }
  try {
    await launch()
    await workspace().getByRole('button', { name: t('Switch document'), exact: true }).first().click()
    const picker = page.getByRole('dialog', { name: t('Switch document'), exact: true })
    await picker.getByRole('combobox').fill('Shared note'); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    await action('Open in other pane'); await expect(workspace().locator('[data-source-pane]')).toHaveCount(2)
    if (await workspace().getByRole('button', { name: t('Toggle document library'), exact: true }).getAttribute('aria-expanded') === 'true') await workspace().getByRole('button', { name: t('Toggle document library'), exact: true }).click()
    for (const slot of [0, 1]) await view(slot, 'source')
    for (const copy of [false, true]) {
      await start(); await over(1, 'Destination tail.', 11, copy); await finish(copy)
      const changed = (copy ? original : original.replace('bravo', '')).replace('Destination', 'Destinationbravo')
      await expect.poll(disk).toBe(changed); await expect(content(1)).toBeFocused()
      await page.screenshot({ path: join(evidence, copy ? '02-copy-selection.png' : '01-move-selection.png') })
      await content(1).press('ArrowRight'); await page.keyboard.insertText('temporary')
      await expect.poll(disk).toContain('temporary'); await content(1).press('Control+z'); await expect.poll(disk).toBe(changed)
      await action('Undo'); await expect.poll(disk).toBe(original)
      await action('Redo'); await expect.poll(disk).toBe(changed)
      await content(1).press('Control+z'); await expect.poll(disk).toBe(original)
    }
    const multiline = 'bravo charlie.\r\n\r\nDestination tail.\n\n'
    const firstWord = await boxAt(0, 'Alpha bravo charlie.', 6, 5)
    await page.mouse.click(firstWord.x + 2, firstWord.y + firstWord.height / 2); await page.keyboard.press('Home')
    for (let index = 0; index < 6; index++) await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Shift')
    for (let index = 0; index < multiline.replaceAll('\r\n', '\n').length; index++) await page.keyboard.press('ArrowRight')
    await page.keyboard.up('Shift')
    await page.mouse.move(firstWord.x + 2, firstWord.y + firstWord.height / 2); await page.mouse.down()
    await page.mouse.move(firstWord.x + 14, firstWord.y + firstWord.height / 2 + 12, { steps: 5 })
    await over(1, 'Alpha bravo charlie.', 0); await finish()
    const rearranged = original.replace(multiline, '').replace('Alpha ', multiline + 'Alpha ')
    await expect.poll(disk).toBe(rearranged)
    await content(1).press('Control+z'); await expect.poll(disk).toBe(original)
    await content(0).focus(); expect((await drafts()).text).toBe(original)
    await start(); await over(1, 'Alpha bravo charlie.', 8); await finish(); expect(await disk()).toBe(original)
    await start(); await over(1); await page.keyboard.press('Escape'); await page.mouse.up(); expect(await disk()).toBe(original)
    await view(1, 'reading'); await start(); await over(1)
    await expect(page.getByRole('status').filter({ hasText: t('Move selection here') })).toHaveCount(0)
    await page.mouse.up(); expect(await disk()).toBe(original)
    await view(1, 'live')
    await start(); await over(1); await finish()
    const moved = original.replace('bravo', '').replace('Destination', 'Destinationbravo')
    await expect.poll(disk).toBe(moved)
    await expect.poll(() => pane(1).getByRole('img', { name: 'Local image', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await content(1).press('Control+z'); await expect.poll(disk).toBe(original)
    await view(1, 'source'); await start(); await over(1)
    const outside = original.replace('Alpha', 'Outside Alpha')
    await writeFile(path, outside); await expect(content(0)).toContainText('Outside Alpha')
    await over(1); await expect(page.getByRole('status').filter({ hasText: t('Move selection here') })).toHaveCount(0)
    await page.mouse.up(); expect(await disk()).toBe(outside)
    await writeFile(path, original); await expect(content(0)).not.toContainText('Outside Alpha')
    await manual(); await content(0).press('Control+End'); await page.keyboard.insertText('Manual draft.')
    await start(); await over(1); await finish()
    expect(await disk()).toBe(original); expect((await drafts()).text).toBe(moved + 'Manual draft.')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    await expect(content(1)).toContainText('Destinationbravo'); expect(await disk()).toBe(original)
    await app!.close(); app = undefined; await launch()
    await expect(content(1)).toContainText('Manual draft.'); expect(await disk()).toBe(original)
    await content(1).press('Control+s'); await expect.poll(disk).toBe(moved + 'Manual draft.')
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    const window = await app!.browserWindow(page)
    await window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(620, 950) })
    // Restore through normal editing before exercising the same operation in a
    // narrow, translated workspace. Manual saving remains selected.
    await content(0).press('Control+a'); await page.keyboard.insertText(original.replaceAll('\r\n', '\n'))
    await start(); await over(1, 'Destination tail.', 11, true); await finish(true)
    await expect(content(1)).toContainText('Destinationbravo'); await content(1).press('Control+s')
    await page.screenshot({ path: join(evidence, '03-chinese-stacked-selection.png') })
    expect(await readFile(join(root, 'picture.svg'), 'utf8')).toBe(image)
    expect(errors).toEqual([]); succeeded = true
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await app?.close(); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, succeeded, errors }, null, 2))
  }
})
