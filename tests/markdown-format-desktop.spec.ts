import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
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
test('Markdown selection formatting preserves actual files, rich nesting, keyboard focus, panes and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-format-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff---\r\nname: untouched\r\n---\r\n\r\n# Formatting\r\n\r\nBefore **word** after.\r\n\r\n**alpha beta gamma**\r\n\r\nCode one ` two.\r\n\r\nFirst passage\n\n- Second passage\r\n- Third passage\n\n[Link label](https://example.com)\r\n\r\n```ts\r\nconst literal = 1\r\n```\r\n\r\n中文格式测试\n\n[Reference label][ref]\n\n[shortcut][]\n\n[ref]: ./second.md\n[shortcut]: ./second.md\n'
  await writeFile(join(root, 'format.md'), original)
  const second = '# Second file\n\nIndependent prose.\n'
  await writeFile(join(root, 'second.md'), second)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const pids: number[] = [], errors: string[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => editor().locator('.cm-content').first()
  const toolbar = () => editor().getByRole('toolbar', { name: t('Text formatting'), exact: true })
  const mode = () => editor().getByLabel(t('Markdown view'), { exact: true }).first()
  const disk = (path = 'format.md') => readFile(join(root, path), 'utf8')
  const action = async (name: keyof typeof en) => {
    await editor().getByLabel(t('Editor actions'), { exact: true }).click()
    await editor().getByRole('button', { name: t(name), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'format.md')
    }
    first = false
  }
  const openFind = async (target = content()) => {
    await target.press('Control+f')
    const search = page.getByRole('dialog', { name: t('Search Rove'), exact: true })
    await expect(search).toBeVisible()
    await search.getByRole('button', { name: t('Advanced find'), exact: true }).click()
  }
  const find = async (text: string, target = content()) => {
    await target.press('Control+Home'); await openFind(target)
    const search = editor().getByRole('textbox', { name: t('Find'), exact: true })
    if (chinese) { await search.fill(''); await app!.evaluate(({ clipboard }, text) => clipboard.writeText(text), text); await search.press('Control+v') }
    else await search.fill(text)
    await search.press('Enter'); await expect(editor().locator('.cm-searchMatch-selected')).toHaveText(text)
    await expect(toolbar()).toHaveCount(0)
    await search.press('Escape'); await expect(target).toBeFocused()
  }
  const undo = async () => { await content().press('Control+z'); await expect.poll(() => disk()).toBe(original) }
  const preferences = async (enabled: boolean) => {
    await action('Editor settings')
    const panel = editor().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await panel.getByLabel(t('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(panel).toContainText(t('Editor preferences applied.')); await panel.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
  }
  try {
    await launch(); await find('word')
    await expect(toolbar()).toBeVisible()
    await expect(toolbar().getByRole('button', { name: t('Bold selection'), exact: true })).toHaveAttribute('aria-pressed', 'true')
    await toolbar().getByRole('button', { name: t('Italic selection'), exact: true }).click()
    await expect(content()).toBeFocused(); await expect.poll(() => disk()).toBe(original.replace('**word**', '***word***'))
    await expect(toolbar().getByRole('button', { name: t('Italic selection'), exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: join(evidence, '01-selection-formatting.png') }); await undo()
    await content().press('Control+Home'); await openFind()
    await editor().getByRole('textbox', { name: t('Find'), exact: true }).fill('Before')
    await editor().getByRole('textbox', { name: t('Replace'), exact: true }).fill('Ahead')
    await editor().getByRole('button', { name: t('Replace all'), exact: true }).click()
    await expect.poll(() => disk()).toBe(original.replace('Before', 'Ahead'))
    await editor().getByRole('textbox', { name: t('Find'), exact: true }).press('Escape'); await undo()
    for (const [selected, before, after] of [['Reference label', '[Reference label][ref]', '[**Reference label**][ref]'], ['shortcut', '[shortcut][]', '[**shortcut**][shortcut]']]) {
      await find(selected!); await content().press('Control+b'); await expect.poll(() => disk()).toBe(original.replace(before!, after!))
      await find(selected!); await content().press('Control+Enter')
      await expect(content()).toContainText('Independent prose.')
      await openSourceFile(page, 'format.md')
      await undo()
    }
    await find('beta'); await content().press('Control+b')
    await expect.poll(() => disk()).toBe(original.replace('**alpha beta gamma**', '**alpha** beta **gamma**')); await undo()
    await find('one ` two'); await content().press('Control+e')
    await expect.poll(() => disk()).toBe(original.replace('one ` two', '``one ` two``')); await undo()
    await find('word'); await content().press('Alt+F10')
    await expect(toolbar().getByRole('button', { name: t('Bold selection'), exact: true })).toBeFocused()
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter')
    await expect.poll(() => disk()).toBe(original.replace('**word**', '~~**word**~~'))
    await content().press('Alt+F10'); await page.keyboard.press('Escape'); await expect(toolbar()).toHaveCount(0); await expect(content()).toBeFocused(); await undo()
    await mode().selectOption('source'); await find('First passage')
    await content().press('Home'); await page.keyboard.down('Shift')
    for (let index = 0; index < 'First passage\n\n- Second passage\n- Third passage'.length; index++) await page.keyboard.press('ArrowRight')
    await page.keyboard.up('Shift'); await content().press('Control+b')
    await expect.poll(() => disk()).toBe(original.replace('First passage', '**First passage**').replace('Second passage', '**Second passage**').replace('Third passage', '**Third passage**')); await undo()
    await find('First passage'); await toolbar().getByRole('button', { name: t('Toggle Markdown heading'), exact: true }).click()
    await expect.poll(() => disk()).toBe(original.replace('First passage', '# First passage')); await undo()
    await find('literal'); await expect(toolbar()).toHaveCount(0); await content().press('Control+b'); expect(await disk()).toBe(original)
    await expect(editor().getByRole('status').first()).toContainText(t('Select complete words or prose to apply this Markdown format.'))
    await mode().selectOption('reading'); await find('word'); await expect(toolbar()).toHaveCount(0)
    await content().press('Control+b'); expect(await disk()).toBe(original)
    await mode().selectOption('live'); await find('word'); await action('Open in other pane')
    const panes = editor().locator('[data-source-pane]'); await expect(panes).toHaveCount(2)
    const other = panes.nth(1).locator('.cm-content')
    await find('beta', other); await other.press('Control+b')
    await expect.poll(() => disk()).toBe(original.replace('**alpha beta gamma**', '**alpha** beta **gamma**'))
    await expect(panes.first().locator('.cm-content')).toContainText('beta'); await other.press('Control+z'); await expect.poll(() => disk()).toBe(original)
    await other.focus(); await openSourceFile(page, 'second.md'); await find('Independent prose', other); await other.press('Control+b')
    await expect.poll(() => disk('second.md')).toBe(second.replace('Independent prose', '**Independent prose**'))
    expect(await disk()).toBe(original); await other.press('Control+z'); await expect.poll(() => disk('second.md')).toBe(second)
    await panes.nth(1).getByRole('button', { name: t('Close editor pane'), exact: true }).click(); await expect(panes).toHaveCount(1)
    await preferences(false); await find('word'); await content().press('Control+i')
    expect(await disk()).toBe(original)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await mode().selectOption('source'); await expect(content()).toContainText('***word***')
    expect(await disk()).toBe(original)
    await app!.close(); app = undefined; await launch(); await expect(content()).toContainText('***word***'); expect(await disk()).toBe(original)
    await content().press('Control+s'); await expect.poll(() => disk()).toBe(original.replace('**word**', '***word***'))
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await find('中文格式测试'); await expect(toolbar()).toBeVisible(); await content().press('Alt+F10')
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await content().press('Control+s')
    await expect.poll(() => disk()).toBe(original.replace('**word**', '***word***').replace('中文格式测试', '*中文格式测试*'))
    const bounds = await toolbar().boundingBox(); expect(bounds).not.toBeNull(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(521)
    await page.screenshot({ path: join(evidence, '02-chinese-formatting.png') })
    expect(await disk('second.md')).toBe(second); expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')); await writeFile(join(evidence, 'final.html'), await page.content().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
