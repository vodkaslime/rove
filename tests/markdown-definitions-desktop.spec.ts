import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown definitions remain editable source while clean reading retains actual media, saves, peers and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-definitions-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff---\r\ntitle: Definitions fixture\r\n---\r\n# Reference presentation\r\n\r\nBody with a [guide][guide].\r\n\r\n![Photo][media]\r\n\r\n[media]:\r\n  original.svg\r\n  "Photo title"\r\n[guide]: other.md\r\n[media]: duplicate.svg\r\n\r\n# After definitions\r\n\r\nKept paragraph. ^kept\r\n\r\n> [quoted]: original.svg\r\n>   "Quoted title"\r\n>\r\n> Quoted body.\r\n\r\n- Parent\r\n\r\n  [nested]: original.svg\r\n\r\n  Nested body.\r\n\r\n```md\r\n[literal]: literal-only.svg\r\n```\n'
  const updated = original.replace('original.svg', 'updated.svg')
  await writeFile(join(root, 'definitions.md'), original); await writeFile(join(root, 'other.md'), '# Other note\n')
  for (const [name, width, color] of [['original.svg', 120, '#5987b9'], ['updated.svg', 160, '#8aa63b']] as const)
    await writeFile(join(root, name), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="64"><rect width="${width}" height="64" fill="${color}"/></svg>`)
  const large = '# Far references\n\n![Distant][far]\n\n' + 'A retained writing passage.\n\n'.repeat(700) + '[far]: original.svg\n'
  await writeFile(join(root, 'large.md'), large)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const pids: number[] = [], errors: string[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = (area = editor()) => area.locator('.cm-content')
  const mode = (area = editor()) => area.getByLabel(t('Markdown view'), { exact: true })
  const definitions = (area = editor()) => area.getByRole('button', { name: t('Edit link definitions'), exact: true })
  const disk = () => readFile(join(root, 'definitions.md'), 'utf8')
  const imageWidth = (area = editor()) => area.getByRole('img', { name: 'Photo', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)
  const action = async (name: keyof typeof en) => {
    const direct = editor().getByRole('button', { name: t(name), exact: true })
    if (await direct.isVisible()) { await direct.click(); return }
    await editor().getByLabel(t('Editor actions'), { exact: true }).click(); await editor().getByRole('button', { name: t(name), exact: true }).click()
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
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'definitions.md')
    }
    first = false
  }
  const savePreference = async (enabled: boolean) => {
    await action('Editor settings')
    const panel = editor().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await panel.getByLabel(t('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(panel).toContainText(t('Editor preferences applied.'))
    await panel.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
  }
  const editMedia = async (area = editor(), keyboard = false) => {
    await content(area).press('Control+Home'); await expect(definitions(area)).toHaveCount(3)
    if (keyboard) { await definitions(area).first().focus(); await page.keyboard.press('Enter') }
    else await definitions(area).first().click()
    await expect(content(area)).toBeFocused(); await expect(content(area)).toContainText('[media]:')
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Home'); await page.keyboard.press('Shift+End')
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('original.svg')
    await page.keyboard.insertText('updated.svg')
    await page.screenshot({ path: join(evidence, '02-source-edit.png') })
    await content(area).press('Control+Home')
    await expect.poll(() => imageWidth(area)).toBe(160)
  }
  try {
    await launch(); await expect(mode()).toHaveValue('live'); await content().press('Control+Home')
    await expect(definitions()).toHaveCount(3); await expect(definitions().first()).toHaveText(t('Link definitions') + ' · 3')
    await expect(content()).not.toContainText('original.svg'); await expect(content()).toContainText('[literal]: literal-only.svg')
    await expect.poll(() => imageWidth()).toBe(120); expect(await disk()).toBe(original)
    await page.screenshot({ path: join(evidence, '01-live-definitions.png') })
    await editMedia(editor(), true); await expect.poll(disk).toBe(updated)
    await content().press('Control+z'); await expect.poll(disk).toBe(original); await expect.poll(() => imageWidth()).toBe(120)
    await content().press('Control+Shift+z'); await expect.poll(disk).toBe(updated)
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    await content().press('Control+Home'); await content().press('Control+f')
    const search = editor().getByRole('textbox', { name: 'Find', exact: true })
    await search.pressSequentially('original.svg'); await search.press('Enter')
    await expect(editor().locator('.cm-searchMatch-selected')).toContainText('original.svg')
    await search.press('Escape')
    await expect(content()).toContainText('original.svg'); await content().press('Control+Home')
    await expect(content()).not.toContainText('original.svg'); expect(await disk()).toBe(original)
    await mode().selectOption('reading'); await expect(definitions()).toHaveCount(0)
    await expect(content()).not.toContainText('original.svg'); await expect(content()).toContainText('After definitions')
    await expect.poll(() => imageWidth()).toBe(120)
    await expect(editor().locator('.rove-md-heading-1').filter({ hasText: 'After definitions' })).toHaveCount(1)
    await page.screenshot({ path: join(evidence, '03-reading-definitions.png') })
    await mode().selectOption('source'); await expect(content()).toContainText('[media]:'); await expect(content()).toContainText('original.svg')
    expect(await disk()).toBe(original); await mode().selectOption('live'); await content().press('Control+Home')
    await openSourceFile(page, 'large.md'); await content().press('Control+Home')
    await expect.poll(() => editor().getByRole('img', { name: 'Distant', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    expect(await readFile(join(root, 'large.md'), 'utf8')).toBe(large)
    await openSourceFile(page, 'definitions.md'); await savePreference(false); await editMedia()
    expect(await disk()).toBe(original)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await maximize()
    await expect.poll(() => imageWidth()).toBe(160); expect(await disk()).toBe(original)
    await app!.close(); app = undefined; await launch()
    await expect.poll(() => imageWidth()).toBe(160); expect(await disk()).toBe(original)
    await content().press('Control+s'); await expect.poll(disk).toBe(updated); await savePreference(true)
    await writeFile(join(root, 'definitions.md'), original)
    await expect.poll(() => imageWidth()).toBe(120); await content().press('Control+Home')
    await action('Open in other pane')
    const pane = (slot: number) => editor().getByRole('group', { name: t(slot === 0 ? 'First editor pane' : 'Second editor pane'), exact: true })
    await expect(content(pane(1))).toContainText('Reference presentation')
    await mode(pane(1)).selectOption('reading'); await editMedia(pane(0))
    await expect.poll(disk).toBe(updated); await expect.poll(() => imageWidth(pane(1))).toBe(160)
    await expect(definitions(pane(1))).toHaveCount(0)
    await content(pane(0)).press('Control+z'); await expect.poll(disk).toBe(original); await expect.poll(() => imageWidth(pane(1))).toBe(120)
    await content(pane(0)).press('Control+Home'); await page.screenshot({ path: join(evidence, '04-independent-panes.png') })
    await pane(1).getByRole('button', { name: t('Close editor pane'), exact: true }).click()
    await expect(content()).toHaveCount(1); await expect(mode()).toHaveValue('live')
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await content().press('Control+Home'); await expect(definitions()).toHaveCount(3)
    await definitions().first().scrollIntoViewIfNeeded(); await page.screenshot({ path: join(evidence, '05-chinese-light.png') })
    await editMedia(editor(), true); await expect.poll(disk).toBe(updated)
    await content().press('Control+z'); await expect.poll(disk).toBe(original)
    expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')); await writeFile(join(evidence, 'final.html'), await page.content().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
