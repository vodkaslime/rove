import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { markdownGfmTree } from '../packages/editor/src/shared/markdown-links.js'
import { markdownTechnical } from '../packages/editor/src/shared/markdown-technical.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown block insertion keeps ordinary source, local saving, private suggestions and original link completion', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-block-insertion-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'docs'))
  const settings = join(profile, 'settings.json'), path = join(root, 'docs/writing.md')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Block menu\r\n\nOriginal paragraph.\r\n\n'
  await writeFile(path, original); await writeFile(join(root, 'docs/linked.md'), '# Linked destination\n\nLink body.\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false, succeeded = false
  const pids: number[] = [], errors: string[] = [], diagnostics: string[] = [], disk = () => readFile(path, 'utf8')
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const editor = () => page.getByRole('region', { name: t('Text editor'), exact: true })
  const content = () => editor().locator('.cm-content').first()
  const mode = () => editor().getByLabel(t('Markdown view'), { exact: true })
  const menu = () => page.getByRole('listbox', { name: t('Completions'), exact: true })
  const option = (key: keyof typeof en) => menu().getByRole('option').filter({ has: page.locator('.cm-completionLabel').filter({ hasText: new RegExp('^' + t(key) + '$') }) })
  const action = async (name: keyof typeof en) => { await editor().getByLabel(t('Editor actions'), { exact: true }).click(); await editor().getByRole('button', { name: t(name), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('console', message => { if (message.text().startsWith('block-input:')) diagnostics.push(message.text()) }); page.on('pageerror', error => errors.push(error.stack ?? error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    const enable = page.getByRole('button', { name: 'Enable', exact: true }), open = page.getByRole('button', { name: 'Open view', exact: true })
    if (await enable.isVisible()) { try { await enable.click({ timeout: 3000 }) } catch (error) { if (!await open.isEnabled()) throw error } }
    await open.click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (first) {
      const native = page.getByRole('region', { name: 'Document editor', exact: true })
      await native.getByLabel('Document actions', { exact: true }).click(); await native.getByRole('button', { name: 'Open source editor', exact: true }).click()
      await openSourceFile(page, 'docs/writing.md')
    }
    first = false; await expect(content()).toBeVisible()
  }
  const append = async (text: string) => { await content().press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await content().press('Home'); await content().press('Shift+End'); const continuation = await page.evaluate(() => window.getSelection()?.toString() ?? ''); if (continuation) { expect(continuation).toMatch(/^[-*+] \[ \] $/); await page.keyboard.press('Backspace') }; await content().pressSequentially(text) }
  const choose = async (query: string, key: keyof typeof en, pointer = false) => {
    await append('/' + query); await expect(option(key)).toBeVisible()
    if (pointer) await option(key).click(); else await content().press('Enter')
    await expect(menu()).toHaveCount(0)
  }
  try {
    await launch(); await content().press('Control+End'); await content().pressSequentially('/h2')
    await expect(option('Heading 2')).toBeVisible(); await content().press('Enter'); await page.keyboard.insertText('Inserted heading')
    const headed = original + '## Inserted heading'
    await expect.poll(disk).toBe(headed)
    await content().press('Control+z'); await expect.poll(disk).toBe(original + '## ')
    await content().press('Control+z'); await expect.poll(disk).toBe(original + '/h2')
    await content().press('Control+Shift+z'); await content().press('Control+Shift+z'); await expect.poll(disk).toBe(headed)
    await append('/heading'); await expect(option('Heading 1')).toBeVisible(); await content().press('ArrowDown'); await content().press('ArrowDown'); await expect(option('Heading 3')).toHaveAttribute('aria-selected', 'true'); await content().press('Enter'); await page.keyboard.insertText('Keyboard heading'); await expect.poll(disk).toContain('### Keyboard heading')
    await choose('table', 'Insert table', true); await content().press('Control+Home')
    await expect(editor().locator('[data-markdown-table]')).toHaveCount(1)
    await expect.poll(disk).toContain('| --- | --- |')
    await choose('code', 'Code block'); await page.keyboard.insertText('const value = 42')
    await expect.poll(disk).toContain('```\r\nconst value = 42\r\n```')
    // Literal typing in a code block must not become a slash request.
    await page.keyboard.press('Enter'); await content().pressSequentially('/table')
    await expect(menu()).toHaveCount(0); await expect.poll(disk).toContain('const value = 42\r\n/table')
    await choose('math', 'Math formula'); await content().pressSequentially('/table'); await expect(menu()).toHaveCount(0); await content().press('Home'); await content().press('Shift+End'); await page.keyboard.insertText('x^2');
    await choose('mermaid', 'Mermaid diagram'); await content().press('Control+Home')
    await expect(editor().locator('.rove-markdown-technical svg')).toBeVisible(); await expect(editor().locator('.rove-markdown-technical .katex')).toBeVisible()
    await append('/quote'); await expect(option('Block quote')).toBeVisible(); await content().press('Escape')
    await expect(menu()).toHaveCount(0); await expect.poll(disk).toMatch(/\/quote$/)
    await content().press('Home'); await content().press('Shift+End'); await page.keyboard.insertText('/home/user')
    await expect(menu()).toHaveCount(0)
    await mode().selectOption('source'); await choose('check', 'Checklist'); await page.keyboard.insertText('Source checklist')
    await expect.poll(disk).toContain('- [ ] Source checklist')
    await append('[['); await content().pressSequentially('Linked destination')
    await expect(menu().getByRole('option').filter({ hasText: 'Linked destination' })).toBeVisible()
    await content().press('Enter'); await expect.poll(disk).toContain('linked.md')
    const saved = await disk(); expect(saved.startsWith(original)).toBe(true)
    const normalized = saved.replaceAll('\r\n', '\n'), parsed = markdownGfmTree(normalized)
    expect(parsed.children?.filter(node => node.type === 'table').map(node => node.children?.length)).toEqual([2])
    expect(parsed.children?.filter(node => node.type === 'code').map(node => node.value)).toContain('const value = 42\n/table')
    expect(markdownTechnical(normalized).map(entry => ({ kind: entry.kind, source: entry.source }))).toEqual([{ kind: 'math', source: 'x^2' }, { kind: 'mermaid', source: 'flowchart LR\n  A --> B' }])
    await writeFile(join(evidence, 'saved-source.md'), saved)
    await mode().selectOption('live'); await content().press('Control+Home')
    await expect(editor().locator('.rove-markdown-technical .katex')).toBeVisible(); await expect(editor().locator('.rove-markdown-technical svg')).toBeVisible()
    await page.screenshot({ path: join(evidence, '01-live-blocks.png') })
    await app!.close(); app = undefined; await launch(); expect(await disk()).toBe(saved)
    await mode().selectOption('reading'); await content().press('Control+End')
    await page.keyboard.type('/table'); await expect(menu()).toHaveCount(0); expect(await disk()).toBe(saved)
    // A private suggestion uses its own draft and undo; the file stays saved.
    await mode().selectOption('source'); await content().press('Control+Home'); await content().press('Control+f')
    const find = editor().getByRole('textbox', { name: t('Find'), exact: true })
    await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
    await page.keyboard.press('Control+Alt+m')
    const comments = () => editor().getByRole('complementary', { name: t('Document comments'), exact: true })
    await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
    const replacement = () => comments().getByRole('textbox', { name: t('Markdown replacement'), exact: true })
    await page.evaluate(() => document.addEventListener('keydown', event => { if (event.ctrlKey && event.key.toLowerCase() === 'z') { const target = event.target as HTMLElement; queueMicrotask(() => console.log('block-input:' + JSON.stringify({ platform: navigator.platform, key: event.key, shift: event.shiftKey, prevented: event.defaultPrevented, private: !!target.closest('[data-markdown-suggestion-editor]'), text: target.textContent }))) } }));
    await replacement().fill(''); await replacement().pressSequentially('/table')
    await expect(option('Insert table')).toBeVisible(); await option('Insert table').click()
    await replacement().press('Control+Home'); await replacement().press('Control+z'); await expect(replacement()).toContainText('/table')
    await replacement().press('Control+Shift+z')
    await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
    await expect(replacement()).toContainText('| --- | --- |'); expect(await disk()).toBe(saved)
    await replacement().press('Control+z'); await expect(replacement()).toContainText('/table'); await replacement().press('Control+Shift+Z'); await expect(replacement()).toContainText('| --- | --- |')
    await page.screenshot({ path: join(evidence, '02-private-blocks.png') })
    await app!.close(); app = undefined; await launch(); if (!await comments().isVisible()) await action('Document comments')
    await expect(comments().locator('[data-markdown-table]')).toHaveCount(1); await comments().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source')
    await expect(replacement()).toContainText('| --- | --- |'); expect(await disk()).toBe(saved)
    await comments().getByRole('button', { name: t('Close document panel'), exact: true }).click()
    const configured = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...configured, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setContentSize(720, 850) }))
    await mode().selectOption('live'); await append('/表格'); await expect(option('Insert table')).toBeVisible()
    const bounds = await menu().boundingBox(); expect(bounds).toBeTruthy(); expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(720)
    await writeFile(join(evidence, 'menu-geometry.json'), JSON.stringify(await menu().evaluate(node => { const rect = node.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2; return { rect: rect.toJSON(), hit: document.elementFromPoint(x, y)?.outerHTML, ancestors: [...(function* () { for (let at: Element | null = node; at; at = at.parentElement) yield at })()].map(at => { const css = getComputedStyle(at); return { name: at.className, rect: at.getBoundingClientRect().toJSON(), position: css.position, overflow: css.overflow, transform: css.transform } }) } }), null, 2))
    await expect.poll(() => option('Insert table').evaluate(node => { const rect = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) })).toBe(true)
    await expect.poll(disk).toMatch(/\/表格$/); await expect(option('Insert table')).toBeVisible()
    await page.screenshot({ path: join(evidence, '03-chinese-menu.png'), caret: 'initial' }); await expect(option('Insert table')).toBeVisible()
    await content().press('Escape'); await content().press('Control+Home')
    await mode().selectOption('source'); await action('Editor settings')
    const preferences = editor().getByRole('complementary', { name: t('Editor settings'), exact: true })
    await preferences.getByLabel(t('Automatically save workspace files'), { exact: true }).uncheck(); await preferences.getByRole('button', { name: t('Apply editor preferences'), exact: true }).click()
    await expect(preferences).toContainText(t('Editor preferences applied.')); await preferences.getByRole('button', { name: t('Close editor panel'), exact: true }).click()
    const beforeManual = await disk(); await choose('quote', 'Block quote'); await page.keyboard.insertText('Retained local draft'); expect(await disk()).toBe(beforeManual)
    await app!.close(); app = undefined; chinese = false
    const beforeRestart = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...beforeRestart, locale: { preference: 'en' } }))
    await launch(); await expect(content()).toContainText('Retained local draft'); expect(await disk()).toBe(beforeManual)
    await content().press('Control+s'); await expect.poll(disk).toContain('> Retained local draft')
    await action('Open in other pane')
    const panes = page.locator('[data-source-pane]'); await expect(panes).toHaveCount(2)
    const right = panes.nth(1).locator('.cm-content'); await right.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await right.press('Home'); await right.press('Shift+End'); expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('> '); await page.keyboard.press('Backspace'); await right.pressSequentially('/h2'); await expect(option('Heading 2')).toBeVisible(); await right.press('Enter'); await page.keyboard.insertText('Shared insertion')
    await expect(panes.nth(0).locator('.cm-content')).toContainText('Shared insertion'); await right.press('Control+s'); await expect.poll(disk).toContain('## Shared insertion')
    await right.press('Control+z'); await expect(panes.nth(0).locator('.cm-content')).not.toContainText('Shared insertion')
    expect(errors).toEqual([]); succeeded = true
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.txt'), await page.locator('body').innerText().catch(() => '')) }
    await app?.close().catch(() => {}); await writeFile(join(evidence, 'processes.json'), JSON.stringify({ root, pids, errors, diagnostics, succeeded }, null, 2))
    if (succeeded) await rm(root, { recursive: true, force: true })
  }
})
