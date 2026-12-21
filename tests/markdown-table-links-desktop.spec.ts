import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} visual table links open through original navigation and retain source, media and drafts`, async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-table-links-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, evidence, join(root, 'media')]) await mkdir(path, { recursive: true })
  const body = '| Links | Media |\n| --- | --- |\n| [**Web** guide](https://example.org/guide)<br>[Read file](notes.txt)<br>[Shared definition][ref]<br>[[target\\|Note alias]]<br>[PDF file](media/pages.pdf)<br>[Unsafe](javascript:alert%281%29)<br><a href="https://example.org/injected">Raw HTML</a> | [![Diagram](media/image.png)](target.md) ![Pages](media/pages.pdf) |\n\n[ref]: target.md#destination\n\nTail.\n'
  const original = '\ufeff# Table navigation\r\n\nOriginal paragraph.\r\n\n' + (scope === 'primary' ? body.replaceAll('\n', '\r\n') : 'Tail.\n')
  const path = join(root, 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(path, original); await writeFile(join(root, 'notes.txt'), 'A real local linked file.\n')
  await writeFile(join(root, 'target.md'), '# Linked note\n\n## Destination\n\nDestination words.\n')
  await writeFile(join(root, 'media/image.png'), clipboardPng()); await writeFile(join(root, 'media/pages.pdf'), pdfFixture())
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], stages: unknown[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'primary' ? page.locator('[data-source-pane]').first() : comments().locator('[data-markdown-suggestion-editor]')
  const text = () => owner().locator('.cm-content').first()
  const table = () => owner().locator('[data-markdown-table]')
  const link = (name: string) => table().getByRole('link', { name, exact: true })
  const mode = (value: string) => owner().getByLabel(t(scope === 'primary' ? 'Markdown view' : 'Suggested Markdown view'), { exact: true }).selectOption(value)
  const disk = () => readFile(path, 'utf8')
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    await app.evaluate(({ shell }) => {
      Reflect.set(globalThis, 'tableOpenedLinks', [])
      shell.openExternal = async href => { (Reflect.get(globalThis, 'tableOpenedLinks') as string[]).push(href) }
    })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await page.evaluate(() => {
      const events: unknown[] = []; Reflect.set(window, 'tableLinkEvents', events)
      const open = window.open; window.open = function (...args) { events.push({ open: args[0] }); return open.apply(this, args) }
      document.addEventListener('click', event => {
        const target = (event.target as Element)?.closest('[role=link]')
        if (target) events.push({ click: target.textContent, private: !!target.closest('[data-markdown-suggestion-editor]'), callback: typeof (target as HTMLElement).onclick })
      }, true)
      for (const type of ['pointerdown', 'pointerup', 'focusin']) document.addEventListener(type, event => {
        const target = event.target as Element
        if (target.closest('[data-markdown-suggestion-editor]')) events.push({ type, target: target.tagName, text: target.textContent?.slice(0, 100), link: target.closest('[role=link]')?.textContent, y: target.getBoundingClientRect().top })
      }, true)
    })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    const open = page.getByRole('button', { name: t('Open view'), exact: true }); await expect(open).toBeEnabled(); await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1450, 1050))
    if (first) {
      if (!await shell().isVisible()) { const native = page.getByRole('region', { name: t('Document editor'), exact: true }); await native.getByLabel(t('Document actions'), { exact: true }).click(); await native.getByRole('button', { name: t('Open source editor'), exact: true }).click() }
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  const reopen = async () => {
    await shell().getByRole('tab', { name: 'writing.md', exact: true }).click()
    if (scope === 'private' && !await comments().isVisible()) { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
    await expect(link('Web guide')).toBeVisible()
  }
  const check = async () => {
    await expect(link('Web guide')).toBeVisible(); await expect(link('Web guide').locator('strong')).toHaveText('Web')
    for (const name of ['Read file', 'Shared definition', 'Note alias', 'PDF file']) await expect(link(name)).toBeVisible()
    await expect(link('Unsafe')).toHaveCount(0); await expect(table().locator('[href], [onclick]')).toHaveCount(0)
    await expect.poll(() => table().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    const geometry = await table().locator('.rove-markdown-media').evaluateAll(nodes => {
      const boxes = nodes.map(node => node.getBoundingClientRect())
      return { gap: boxes[1]!.top - boxes[0]!.bottom, height: boxes.at(-1)!.bottom - boxes[0]!.top }
    })
    expect(geometry.gap).toBeLessThanOrEqual(8); stages.push({ scope, geometry })
    expect(await disk()).toBe(original)
  }
  try {
    await launch()
    if (scope === 'private') {
      const primary = shell().locator('.cm-content').first(); await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      await mode('source'); await text().fill(body); await text().press('Control+End'); await mode('live')
    } else await text().press('Control+End')
    await check(); await page.screenshot({ path: join(evidence, '01-linked-table.png') })
    await link('Web guide').click()
    await expect.poll(() => app!.evaluate(() => Reflect.get(globalThis, 'tableOpenedLinks'))).toEqual(['https://example.org/guide'])
    await link('Web guide').focus(); await link('Web guide').press('Enter')
    await expect.poll(() => app!.evaluate(() => Reflect.get(globalThis, 'tableOpenedLinks'))).toEqual(['https://example.org/guide', 'https://example.org/guide'])
    const header = table().locator('[data-row="0"][data-column="0"]')
    await header.locator('.rove-markdown-cell-preview').focus(); await expect(header.locator('textarea')).toBeFocused()
    await link('Web guide').click()
    await expect.poll(() => app!.evaluate(() => Reflect.get(globalThis, 'tableOpenedLinks'))).toEqual(Array(3).fill('https://example.org/guide'))
    await link('PDF file').click()
    const attachments = page.getByRole('dialog', { name: t('Document attachments'), exact: true })
    await expect(attachments).toBeVisible(); await expect(attachments).toContainText('pages.pdf')
    await attachments.getByRole('button', { name: t('Preview attachment'), exact: true }).click()
    await expect(page.locator('[data-pdf-preview] canvas')).toHaveCount(2)
    await expect(page.locator('[data-pdf-preview] canvas').first()).toBeVisible()
    const hideSidebar = page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }); if (await hideSidebar.isVisible()) await hideSidebar.click()
    await table().locator('img').click(); await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true'); await reopen()
    await link('Read file').click(); await expect(shell().getByRole('tab', { name: 'notes.txt', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(shell().locator('.cm-content').first()).toContainText('A real local linked file.'); await reopen()
    for (const name of ['Shared definition', 'Note alias']) {
      await link(name).focus(); await link(name).press('Enter')
      await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true')
      await expect(shell().locator('.cm-content').first()).toContainText('Destination words.'); await reopen()
    }
    const before = scope === 'primary' ? original : body
    await mode('source'); await app!.evaluate(({ clipboard }, value) => clipboard.writeText(value), before.replace('[ref]: target.md#destination', '[ref]: notes.txt'))
    await text().press('Control+a'); await text().press('Control+v'); await text().press('Control+End'); await mode('live')
    await link('Shared definition').click(); await expect(shell().getByRole('tab', { name: 'notes.txt', exact: true })).toHaveAttribute('aria-selected', 'true'); await reopen()
    await mode('source'); await text().press('Control+z'); await text().press('Control+End'); await mode('live'); await expect.poll(disk).toBe(original)
    if (scope === 'primary') {
      await mode('reading'); await link('Shared definition').focus(); await link('Shared definition').press('Enter')
      await expect(shell().getByRole('tab', { name: 'target.md', exact: true })).toHaveAttribute('aria-selected', 'true'); await reopen(); await mode('live')
    }
    // Source access and ordinary undo still belong to the original editor.
    await mode('source'); await text().press('Control+End'); await page.keyboard.insertText('Extra words.'); await text().press('Control+z')
    await text().press('Control+a'); await text().press('Control+c')
    expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe(scope === 'primary' ? original : body)
    await text().press('Control+End'); await mode('live'); await check()
    await app!.close(); app = undefined; await launch(); await reopen(); await check()
    const held = await table().evaluateHandle(node => ({ link: node.querySelector('[role=link]')!, image: node.querySelector('img')! }))
    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); expect(await held.evaluate(value => value.link.isConnected && value.image.isConnected)).toBe(true); await held.dispose()
    await (await app!.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(620, 900) })
    await table().scrollIntoViewIfNeeded(); await expect(link('Web guide')).toBeVisible()
    await page.screenshot({ path: join(evidence, '02-linked-table-chinese.png') }); expect(await disk()).toBe(original); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ scope, root, original, body, stages, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
      await page.evaluate(() => ({ events: Reflect.get(window, 'tableLinkEvents'), drafts: Object.fromEntries(Object.keys(localStorage).filter(key => key.startsWith('rove.editor.draft.v1.')).map(key => [key, JSON.parse(localStorage.getItem(key)!)])) }))
        .then(value => writeFile(join(evidence, 'navigation.json'), JSON.stringify(value, null, 2))).catch(() => {})
    }
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, stages }, null, 2))
  }
})
