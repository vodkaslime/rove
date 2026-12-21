import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const scope of ['primary', 'private'] as const) test(`${scope} Markdown block menu uses available writing space and keeps choices reachable`, async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-completion-layout-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md'), original = '# Block choices\n\nOriginal paragraph.\n\n'
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, chinese = false
  const errors: string[] = [], stages: unknown[] = []
  const t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.stack ?? error.message))
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1440, 960)); await waitForNativeStartup(page)
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    const shell = page.getByRole('region', { name: 'Text editor', exact: true })
    if (!await shell.isVisible()) {
      const rich = page.getByRole('region', { name: 'Document editor', exact: true })
      await rich.getByLabel('Document actions', { exact: true }).click(); await rich.getByRole('button', { name: 'Open source editor', exact: true }).click()
    }
    await openSourceFile(page, 'writing.md')
    const primary = page.locator('[data-source-pane]').first().locator('.cm-content').first()
    const comments = shell.getByRole('complementary', { name: 'Document comments', exact: true })
    if (scope === 'private') {
      await primary.press('Control+Home'); await primary.press('Control+f')
      const find = shell.getByRole('textbox', { name: 'Find', exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments.getByRole('button', { name: 'Suggest changes to this passage', exact: true }).click()
      await page.locator('[data-markdown-suggestion-editor] .cm-content').fill('')
    }
    const owner = scope === 'primary' ? page.locator('[data-source-pane]').first() : page.locator('[data-markdown-suggestion-editor]')
    const text = owner.locator('.cm-content').first(), menu = page.locator('.cm-tooltip-autocomplete [role=listbox]')
    await text.press('Control+End'); await text.pressSequentially('/'); await expect(menu).toBeVisible()
    const measure = () => menu.evaluate(node => {
      const list = node.getBoundingClientRect(), tooltip = node.parentElement!, style = getComputedStyle(node)
      const editor = node.closest('.cm-editor')!, panel = editor.closest('[data-markdown-suggestion-editor]')?.closest('aside')
      const area = (panel ?? editor.querySelector('.cm-scroller')!).getBoundingClientRect(), header = panel?.querySelector(':scope > header')?.getBoundingClientRect()
      const options = [...node.querySelectorAll('[role=option]')].map(option => {
        const box = option.getBoundingClientRect(), hit = document.elementFromPoint(box.left + Math.min(20, box.width / 2), box.top + box.height / 2)
        return { label: option.textContent, height: box.height, visible: box.top >= list.top && box.bottom <= list.bottom && !!hit && option.contains(hit) }
      })
      const ancestors = []; for (let parent: HTMLElement | null = tooltip; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent), box = parent.getBoundingClientRect()
        ancestors.push({ className: parent.className, box: box.toJSON(), height: css.height, maxHeight: css.maxHeight, fontSize: css.fontSize, fontFamily: css.fontFamily, position: css.position, overflow: css.overflow, contain: css.contain })
      }
      const selection = window.getSelection(), caret = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect().toJSON() : undefined
      // Passive diagnostics of the original owners; these fields never drive
      // the test's behavior or become part of application behavior.
      const view = Reflect.get(editor.querySelector('.cm-content') ?? {}, 'cmTile')?.view
      const tooltipOwner = view?.plugins?.map((plugin: { value: unknown }) => plugin.value).find((value: object) => value && 'measureSoon' in value && 'manager' in value)
      const ownership = { editorInView: view?.inView, tooltipInView: tooltipOwner?.inView, pendingMeasure: tooltipOwner?.measureTimeout, position: tooltipOwner?.position }
      return { viewport: { width: innerWidth, height: innerHeight }, list: list.toJSON(), caret, ownership, boundary: { top: Math.max(area.top, header?.bottom ?? 0), bottom: area.bottom, left: area.left, right: area.right }, maxHeight: style.maxHeight, fontFamily: style.fontFamily, scroll: node.scrollTop, options, ancestors }
    })
    const checkBounds = async () => {
      try {
        await expect.poll(async () => {
          const { list, boundary } = await measure()
          return list.top >= boundary.top - 1 && list.bottom <= boundary.bottom + 1 && list.left >= boundary.left - 1 && list.right <= boundary.right + 1
        }).toBe(true)
      } finally { await writeFile(join(evidence, `bounds-${stages.length}.json`), JSON.stringify(await measure(), null, 2)) }
    }
    const metrics = await measure(); stages.push(metrics)
    await writeFile(join(evidence, 'geometry.json'), JSON.stringify(metrics, null, 2)); await page.screenshot({ path: join(evidence, `${scope}-initial-choices.png`) })
    expect(metrics.options.filter(option => option.visible).length).toBeGreaterThanOrEqual(6)
    expect(metrics.fontFamily).toBe('system-ui'); await checkBounds()
    const held = await menu.elementHandle(), selected = menu.locator('[aria-selected=true]')
    // Navigate beyond the initially visible choices, then resize the actual app.
    await text.press('ArrowUp'); await expect(selected).toContainText(t('Insert fragment'))
    for (const [width, height] of [[520, 850], [380, 700], [1440, 960], [520, 850], [380, 700]]) {
      await (await app.browserWindow(page)).evaluate((win, size) => { win.setMinimumSize(360, 480); win.setContentSize(size[0]!, size[1]!) }, [width!, height!])
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
      await text.scrollIntoViewIfNeeded(); await expect(menu).toBeVisible(); await checkBounds()
      expect(await held!.evaluate(node => node.isConnected)).toBe(true)
      await expect(selected).toContainText(t('Insert fragment'))
      await expect.poll(async () => (await measure()).options.find(option => option.label === t('Insert fragment'))?.visible).toBe(true)
      const stage = await measure(); stages.push(stage)
      await page.screenshot({ path: join(evidence, `${scope}-${stages.length}-${width}-choices.png`) })
    }
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await expect(menu).toHaveAttribute('aria-label', t('Completions')); await expect(selected).toContainText(t('Insert fragment'))
    await checkBounds(); expect(await held!.evaluate(node => node.isConnected)).toBe(true)
    for (let index = 0; index < 6; index++) await text.press('ArrowUp')
    await expect(selected).toContainText(t('Insert table')); await selected.click(); await expect(menu).toHaveCount(0)
    await text.press('Control+End'); await expect(owner.locator('[data-markdown-table]')).toHaveCount(1)
    if (scope === 'primary') await expect.poll(() => readFile(path, 'utf8')).toContain('| --- | --- |')
    else expect(await readFile(path, 'utf8')).toBe(original)
    const inserted = await readFile(path, 'utf8')
    await text.press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(scope === 'primary' ? original + '/' : original)
    await text.press('Control+Shift+z'); await text.press('Control+End'); await expect(owner.locator('[data-markdown-table]')).toHaveCount(1)
    await expect.poll(() => readFile(path, 'utf8')).toBe(inserted)
    await page.screenshot({ path: join(evidence, `${scope}-chinese-insertion.png`) }); await held!.dispose()
    if (scope === 'primary') {
      await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1440, 960))
      const translated = page.getByRole('region', { name: t('Text editor'), exact: true })
      await translated.getByLabel(t('Editor actions'), { exact: true }).click(); await translated.getByRole('button', { name: t('Open in other pane'), exact: true }).click()
      await expect(page.locator('[data-source-pane]')).toHaveCount(2)
      const peer = page.locator('[data-source-pane]').last().locator('.cm-content').first()
      await peer.press('Control+End'); await peer.pressSequentially('/'); await expect(menu).toBeVisible(); await checkBounds()
      const split = await measure(); stages.push(split)
      expect(split.options.filter(option => option.visible).length).toBeGreaterThanOrEqual(6)
      await page.screenshot({ path: join(evidence, 'split-choices.png') })
      await peer.press('Escape'); await peer.press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(inserted)
    } else {
      await text.fill('Formatted words'); await text.press('Control+a'); await text.press('Alt+F10')
      const toolbar = owner.getByRole('toolbar', { name: t('Text formatting'), exact: true })
      const bold = toolbar.getByRole('button', { name: t('Bold selection'), exact: true })
      await expect(bold).toBeFocused(); await bold.press('Enter'); await expect(text).toBeFocused()
      await owner.getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
      await expect(text).toHaveText('**Formatted words**'); await text.press('Control+z'); await expect(text).toHaveText('Formatted words')
      expect(await readFile(path, 'utf8')).toBe(original)
    }
    expect(errors).toEqual([])
  } finally {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
      await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {})
    }
    await app?.close(); await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, scope, errors, stages }, null, 2))
  }
})
