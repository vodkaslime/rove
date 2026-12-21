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
test('Markdown link authoring preserves styled source, note identities, local saving, panes and restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-link-edit-')), profile = join(root, 'profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff---\r\nname: untouched\r\n---\r\n\r\n# Link writing\r\n\r\nBefore **word** after.\r\n\r\n[Rich **label**](https://old.example "Keep title")\n\n[Reference][ref] and [Other][ref]\r\n\r\n[[Destination|wiki alias]]\n\n```ts\nconst literal = 1\n```\n\n[https://visible.example](second.md)\n\n中文链接测试\r\n\r\n[ref]: second.md "Reference title"\n'
  await writeFile(join(root, 'links.md'), original)
  const second = '# Destination\n\nIndependent prose.\n\n## Details\n\nLinked section.\n'
  await writeFile(join(root, 'second.md'), second)
  await mkdir(join(root, 'Notes'))
  const native = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native destination', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', blocks: [{ id: 'native-body', type: 'paragraph', content: [{ type: 'text', text: 'A native link destination.', styles: {} }] }], tags: [], properties: {} }
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const pids: number[] = [], errors: string[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => editor().locator('.cm-content').first()
  const toolbar = () => editor().getByRole('toolbar', { name: t('Text formatting'), exact: true })
  const mode = () => editor().getByLabel(t('Markdown view'), { exact: true }).first()
  const disk = (path = 'links.md') => readFile(join(root, path), 'utf8')
  const action = async (name: keyof typeof en) => {
    const menu = editor().locator('details').filter({ has: page.getByLabel(t('Editor actions'), { exact: true }) })
    await menu.getByLabel(t('Editor actions'), { exact: true }).click()
    await menu.getByRole('button', { name: t(name), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    await app.evaluate(({ shell }) => {
      const state = globalThis as typeof globalThis & { roveOpenedLinks?: string[] }
      state.roveOpenedLinks = []
      // Keep the original desktop window policy; intercept only the OS browser
      // launch boundary so acceptance never opens the user's daily browser.
      shell.openExternal = async href => { state.roveOpenedLinks!.push(href) }
    })
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'links.md')
    }
    first = false
  }
  const find = async (text: string, target = content()) => {
    await target.press('Control+Home'); await target.press('Control+f')
    const search = editor().getByRole('textbox', { name: t('Find'), exact: true })
    if (chinese) { await search.fill(''); await app!.evaluate(({ clipboard }, text) => clipboard.writeText(text), text); await search.press('Control+v') }
    else await search.fill(text)
    await search.press('Enter'); await expect(editor().locator('.cm-searchMatch-selected')).toHaveText(text)
    await expect(toolbar()).toHaveCount(0)
    await search.press('Escape'); await expect(target).toBeFocused()
  }
  const undo = async () => { await content().press('Control+z'); await expect.poll(() => disk()).toBe(original) }
  const preferences = async (enabled: boolean) => {
    await editor().getByRole('button', { name: t('Editor settings'), exact: true }).click()
    const panel = editor().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await panel.getByLabel(t('Automatically save workspace files'), { exact: true }).setChecked(enabled)
    await panel.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(panel).toContainText(t('Editor preferences applied.')); await panel.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
  }
  const dialog = () => page.getByRole('dialog', { name: new RegExp('^(' + t('Edit link') + '|' + t('Insert link') + ')$') })
  const begin = async (text: string, target = content()) => { await find(text, target); await target.press('Control+k'); await expect(dialog()).toBeVisible() }
  const apply = async (href: string) => {
    await dialog().getByLabel(t('Link destination'), { exact: true }).fill(href)
    await dialog().getByRole('button', { name: t('Apply link'), exact: true }).click(); await expect(dialog()).toHaveCount(0)
  }
  const choose = async (name: string) => {
    await dialog().getByRole('button', { name: t('Choose a document'), exact: true }).click()
    const input = dialog().getByRole('combobox', { name: t('Search documents'), exact: true })
    await input.fill(name); await expect(dialog().getByRole('listbox', { name: t('Documents'), exact: true }).getByRole('option')).toHaveCount(1); await input.press('ArrowDown'); await input.press('Enter')
    await expect(dialog().getByLabel(t('Link destination'), { exact: true })).toBeFocused()
    await dialog().getByRole('button', { name: t('Apply link'), exact: true }).click(); await expect(dialog()).toHaveCount(0)
  }
  try {
    await launch(); await mode().selectOption('source')
    await find('Before'); await content().press('ArrowLeft'); await content().press('Control+k')
    await expect(dialog().getByLabel(t('Link text'), { exact: true })).toHaveValue('')
    await apply('https://caret.example')
    await expect.poll(() => disk()).toBe(original.replace('Before', '[https\\:\\/\\/caret\\.example](<https://caret.example>)Before')); await undo()
    await begin('https://visible.example'); await dialog().getByRole('button', { name: t('Remove link'), exact: true }).click()
    await expect.poll(() => disk()).toBe(original.replace('[https://visible.example](second.md)', 'https\\://visible.example')); await undo()
    await find('word'); await content().press('Alt+F10'); await page.keyboard.press('End'); await page.keyboard.press('Enter')
    await expect(dialog()).toBeVisible(); await page.keyboard.press('Escape'); await expect(content()).toBeFocused()
    await find('word')
    await toolbar().getByRole('button', { name: t('Insert or edit link'), exact: true }).click()
    await expect(dialog().getByLabel(t('Link text'), { exact: true })).toHaveValue('word')
    await expect(dialog().getByLabel(t('Link destination'), { exact: true })).toBeFocused()
    await apply('https://example.com/docs'); await expect(content()).toBeFocused()
    await expect.poll(() => disk()).toBe(original.replace('word', '[word](<https://example.com/docs>)'))
    await find('word'); await content().press('Control+Enter')
    await expect.poll(() => app!.evaluate(() => (globalThis as typeof globalThis & { roveOpenedLinks: string[] }).roveOpenedLinks)).toEqual(['https://example.com/docs'])
    await mode().selectOption('live'); await content().press('Control+End')
    const web = editor().locator('[data-markdown-link]').filter({ hasText: 'word' })
    await web.hover(); const webPreview = editor().getByRole('region', { name: t('Web link'), exact: true })
    await expect(webPreview).toContainText('https://example.com/docs'); await webPreview.getByRole('button', { name: t('Open in browser'), exact: true }).click()
    await expect.poll(() => app!.evaluate(() => (globalThis as typeof globalThis & { roveOpenedLinks: string[] }).roveOpenedLinks)).toEqual(['https://example.com/docs', 'https://example.com/docs'])
    await content().focus(); await undo()
    await begin('label'); await expect(dialog().getByLabel(t('Link text'), { exact: true })).toHaveValue('Rich label')
    await expect(dialog().getByLabel(t('Link destination'), { exact: true })).toHaveValue('https://old.example')
    await page.screenshot({ path: join(evidence, '01-edit-link.png') })
    await apply('https://new.example/path'); await expect.poll(() => disk()).toBe(original.replace('https://old.example', '<https://new.example/path>')); await undo()
    await begin('label'); await dialog().getByRole('button', { name: t('Remove link'), exact: true }).click()
    await expect.poll(() => disk()).toBe(original.replace('[Rich **label**](https://old.example "Keep title")', 'Rich **label**')); await undo()
    await begin('Reference'); await apply('second.md#details')
    await expect.poll(() => disk()).toBe(original.replace('[Reference][ref]', '[Reference](<second.md#details> "Reference title")'))
    await find('Reference'); await content().press('Control+Enter'); await expect(content()).toContainText('Linked section.')
    await openSourceFile(page, 'links.md'); await undo()
    await mode().selectOption('live'); await begin('word'); await choose('second.md')
    await expect.poll(() => disk()).toBe(original.replace('word', '[word](<second.md>)'))
    await find('word'); await content().press('Control+Enter'); await expect(content()).toContainText('Independent prose.')
    await openSourceFile(page, 'links.md'); await undo()
    await begin('word'); await choose('Native destination')
    await expect.poll(() => disk()).toBe(original.replace('word', '[word](<rove-note:' + native.id + '>)'))
    await find('word'); await content().press('Control+Enter')
    const nativeRegion = page.getByRole('region', { name: 'Document editor', exact: true })
    await expect(nativeRegion.getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Native destination')
    await nativeRegion.getByLabel('Document actions', { exact: true }).click(); await nativeRegion.getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'links.md'); await undo()
    await mode().selectOption('source'); await begin('wiki alias'); await apply('Destination#Details')
    await expect.poll(() => disk()).toBe(original.replace('[[Destination|wiki alias]]', '[[Destination#Details|wiki alias]]'))
    await find('wiki alias'); await content().press('Control+Enter'); await expect(content()).toContainText('Linked section.')
    await openSourceFile(page, 'links.md'); await undo()
    await begin('word'); await dialog().getByLabel(t('Link destination'), { exact: true }).fill('https://cancelled.example')
    await page.keyboard.press('Escape'); await expect(dialog()).toHaveCount(0); await expect(content()).toBeFocused(); expect(await disk()).toBe(original)
    await find('word'); await action('Insert or edit link'); await expect(dialog()).toBeVisible(); await page.keyboard.press('Escape')
    await find('literal'); await content().press('Control+k'); await expect(dialog()).toHaveCount(0)
    await expect(editor().getByRole('status').first()).toContainText(t('Select text within one passage, or place the cursor in a link.'))
    await mode().selectOption('reading'); await content().press('Control+k'); await expect(dialog()).toHaveCount(0); expect(await disk()).toBe(original)
    await mode().selectOption('source'); await begin('word')
    await writeFile(join(root, 'links.md'), original + '\nOutside update.\n')
    await dialog().getByLabel(t('Link destination'), { exact: true }).fill('https://stale.example')
    await dialog().getByRole('button', { name: t('Apply link'), exact: true }).click(); await expect(dialog().getByRole('alert')).toBeVisible()
    expect(await disk()).toBe(original + '\nOutside update.\n'); await page.keyboard.press('Escape')
    await expect(content()).toContainText('Outside update.'); await writeFile(join(root, 'links.md'), original)
    await expect(content()).not.toContainText('Outside update.')
    await find('word'); await action('Open in other pane')
    const panes = editor().locator('[data-source-pane]'); await expect(panes).toHaveCount(2)
    const other = panes.nth(1).locator('.cm-content')
    await begin('word', other); await apply('second.md'); await expect.poll(() => disk()).toBe(original.replace('word', '[word](<second.md>)'))
    await expect(other).toBeFocused(); await other.press('Control+z'); await expect.poll(() => disk()).toBe(original)
    await other.focus(); await openSourceFile(page, 'second.md'); await begin('Independent prose', other); await apply('links.md')
    await expect.poll(() => disk('second.md')).toBe(second.replace('Independent prose', '[Independent prose](<links.md>)'))
    expect(await disk()).toBe(original); await other.press('Control+z'); await expect.poll(() => disk('second.md')).toBe(second)
    await panes.nth(1).getByRole('button', { name: t('Close editor pane'), exact: true }).click(); await expect(panes).toHaveCount(1)
    await preferences(false); await begin('word'); await apply('second.md'); expect(await disk()).toBe(original)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await mode().selectOption('source'); await expect(content()).toContainText('[word](<second.md>)'); expect(await disk()).toBe(original)
    await app!.close(); app = undefined; await launch(); await expect(content()).toContainText('[word](<second.md>)'); expect(await disk()).toBe(original)
    await content().press('Control+s'); await expect.poll(() => disk()).toBe(original.replace('word', '[word](<second.md>)'))
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(520, 850) }))
    await begin('中文链接测试'); await dialog().getByLabel(t('Link destination'), { exact: true }).fill('second.md')
    await page.screenshot({ path: join(evidence, '02-chinese-link.png') })
    const bounds = await dialog().boundingBox(); expect(bounds).not.toBeNull(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(521)
    await dialog().getByRole('button', { name: t('Apply link'), exact: true }).click(); await expect(content()).toBeFocused(); await content().press('Control+s')
    await expect.poll(() => disk()).toBe(original.replace('word', '[word](<second.md>)').replace('中文链接测试', '[中文链接测试](<second.md>)'))
    expect(await disk('second.md')).toBe(second); expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')); await writeFile(join(evidence, 'final.html'), await page.content().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
