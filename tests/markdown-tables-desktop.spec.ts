import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Markdown visual tables edit actual files, preserve raw source and own focus, clipboard and module lifetime', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-markdown-tables-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/markdown-tables-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'tables.md')
  const original = '\ufeff---\r\nkeep: "unchanged"\n---\r\n# Reading list\n\n| Name | Value |\r\n| :--- | ---: |\n| **Alpha** | 1 |\r\n| Beta | 2 |\n\nAfter the table.\r\n'
  const nested = '# Nested\n\n> | Name | Value |\n> | --- | --- |\n> | Quoted | 1 |\n\n- Context\n\n  | Name | Value |\n  | --- | --- |\n  | Listed | 2 |\n\nEnd.\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original); await writeFile(join(root, 'nested.md'), nested); await writeFile(join(root, 'blank.md'), '# New note\n\nEnd.\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = [], shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const table = () => shell().locator('[data-markdown-table]').first()
  const cell = (row: number, column: number) => table().locator(`[data-row="${row}"][data-column="${column}"]`)
  const focus = async (row: number, column: number) => { if (!(await table().isVisible())) await shell().getByRole('button', { name: 'Edit table visually', exact: true }).click(); const target = cell(row, column); if (!(await target.locator('textarea').isVisible())) await target.getByRole('button').click(); await expect(target.locator('textarea')).toBeFocused(); return target.locator('textarea') }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) }); page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await shell().isVisible())) { const note = page.getByRole('region', { name: 'Document editor', exact: true }); await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click() }
    await expect(shell()).toBeVisible(); first = false
  }
  const action = async (name: string) => { await table().locator('summary').click(); await table().getByRole('button', { name, exact: true }).click() }
  const undo = async (expected: string) => { await page.keyboard.press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(expected) }
  try {
    await launch(); await openSourceFile(page, 'tables.md')
    const modified = (await stat(path, { bigint: true })).mtimeNs
    await expect(table().locator('strong')).toHaveText('Alpha'); expect(await readFile(path, 'utf8')).toBe(original); expect((await stat(path, { bigint: true })).mtimeNs).toBe(modified)
    await page.screenshot({ path: join(artifacts, '01-table-dark.png') })
    const input = await focus(2, 0); await input.fill('**Revised**')
    const revised = original.replace('**Alpha**', '**Revised**')
    await expect.poll(() => readFile(path, 'utf8')).toBe(revised); await expect(input).toBeFocused()
    await undo(original); await expect(table()).toBeVisible(); await page.keyboard.press('Control+Shift+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(revised)
    await focus(2, 1); await page.keyboard.press('Control+a'); await page.keyboard.type('two words here', { delay: 30 })
    await expect(cell(2, 1).locator('textarea')).toHaveValue('two words here'); await expect.poll(() => readFile(path, 'utf8')).toBe(revised.replace('| 1 |', '| two words here |'))
    await undo(revised)
    await focus(2, 1); await page.keyboard.press('Control+a'); await page.keyboard.insertText('a|b')
    await expect.poll(() => readFile(path, 'utf8')).toBe(revised.replace('| 1 |', '| a\\|b |')); await expect(cell(2, 1).locator('textarea')).toHaveValue('a|b')
    await undo(revised)
    await focus(2, 0); await table().getByLabel('Column alignment', { exact: true }).selectOption('center')
    await expect.poll(() => readFile(path, 'utf8')).toBe(revised.replace(':---', ':---:')); await undo(revised)
    await focus(2, 0); await action('Insert column after'); await expect(table().locator('thead th')).toHaveCount(3); await expect(cell(2, 1).locator('textarea')).toBeFocused()
    await page.keyboard.insertText('Added'); await expect.poll(() => readFile(path, 'utf8')).toContain('| **Revised** | Added| 1 |')
    const withColumn = await readFile(path, 'utf8'); await action('Move column right'); await expect(cell(2, 2).locator('textarea')).toHaveValue('Added')
    await undo(withColumn); await focus(2, 1); await action('Delete column'); await expect.poll(() => readFile(path, 'utf8')).toBe(revised)
    await focus(3, 1); await page.keyboard.press('Tab'); await expect(table().locator('tbody tr')).toHaveCount(3); await expect(cell(4, 0).locator('textarea')).toBeFocused()
    await page.keyboard.insertText('Last');
    await expect.poll(() => readFile(path, 'utf8')).toContain('Last'); await action('Move row up'); await expect(cell(3, 0).locator('textarea')).toHaveValue('Last')
    await action('Delete row'); await expect.poll(() => readFile(path, 'utf8')).toBe(revised)

    await focus(2, 0)
    const clipboard = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await app!.evaluate(({ clipboard }) => clipboard.writeText('North\t10\tBlue\nSouth\t20\tGreen'))
      await page.keyboard.press('Control+v'); await expect(table().locator('thead th')).toHaveCount(3)
      await expect(cell(3, 2).getByRole('button')).toHaveText('Green'); await expect.poll(() => readFile(path, 'utf8')).toContain('South')
      await undo(revised)
      await focus(2, 0)
      await app!.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({ 'text/html': new Blob(['<table><tr><td>HTML</td><td>42</td></tr></table>'], { type: 'text/html' }), 'text/plain': new Blob(['HTML\t42'], { type: 'text/plain' }) })]))
      await page.keyboard.press('Control+v'); await expect.poll(() => readFile(path, 'utf8')).toContain('| HTML | 42 |'); await undo(revised)
    } finally { await app!.evaluate(({ clipboard }, saved) => saved.length ? clipboard.write(saved) : clipboard.clear(), clipboard); await clipboard.dispose() }

    await focus(2, 0); await table().getByRole('button', { name: 'Edit table source', exact: true }).click(); await expect(text()).toContainText('| **Revised** | 1 |')
    await shell().getByRole('button', { name: 'Edit table visually', exact: true }).click(); await expect(table().locator('strong')).toHaveText('Revised'); expect(await readFile(path, 'utf8')).toBe(revised)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await expect(shell().locator('[data-markdown-table]')).toHaveCount(0)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    if (!(await table().isVisible())) await shell().getByRole('button', { name: 'Edit table visually', exact: true }).click()
    const outside = revised.replace('After the table.', 'Changed outside.'); await writeFile(path, outside); await expect(text()).toContainText('Changed outside.')
    await expect(table().locator('strong')).toHaveText('Revised')
    const composed = await focus(3, 0), composingNode = await composed.elementHandle()
    await composed.evaluate(node => {
      const input = node as HTMLTextAreaElement
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      input.value = '中'; input.dispatchEvent(new InputEvent('input', { bubbles: true, data: '中', inputType: 'insertCompositionText', isComposing: true }))
      input.value = '中文'; input.dispatchEvent(new InputEvent('input', { bubbles: true, data: '文', inputType: 'insertCompositionText', isComposing: true }))
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '中文' }))
    })
    expect(await composingNode!.evaluate(node => node === document.activeElement && node.isConnected)).toBe(true); await composingNode!.dispose()
    await expect.poll(() => readFile(path, 'utf8')).toBe(outside.replace('Beta', '中文')); await undo(outside)
    const preference = async (enabled: boolean) => {
      await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
      const panel = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
      await panel.getByLabel('Automatically save workspace files', { exact: true }).setChecked(enabled)
      await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await expect(panel).toContainText('Editor preferences applied.')
      await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    }
    await preference(false); await (await focus(3, 0)).fill('Manual')
    await page.waitForTimeout(1200); expect(await readFile(path, 'utf8')).toBe(outside)
    await page.keyboard.press('Control+s'); await expect.poll(() => readFile(path, 'utf8')).toBe(outside.replace('Beta', 'Manual'))
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+s'); await expect.poll(() => readFile(path, 'utf8')).toBe(outside)
    await preference(true)
    await shell().getByRole('button', { name: 'Find and replace', exact: true }).click()
    await shell().locator('.cm-search input[name=search]').fill('Revised')
    await shell().getByRole('button', { name: 'Next match', exact: true }).click()
    await expect(shell().getByRole('button', { name: 'Edit table visually', exact: true })).toBeVisible()
    await shell().locator('.cm-search input[name=replace]').fill('Found')
    await shell().getByRole('button', { name: 'Replace all', exact: true }).click()
    await expect.poll(() => readFile(path, 'utf8')).toBe(outside.replace('Revised', 'Found'))
    await shell().locator('.cm-search button[name=close]').click()
    await text().press('Control+z'); await expect.poll(() => readFile(path, 'utf8')).toBe(outside)
    await openSourceFile(page, 'nested.md'); await expect(shell().locator('[data-markdown-table]')).toHaveCount(2)
    await focus(2, 0); await page.keyboard.press('Control+a'); await page.keyboard.insertText('Quoted edit'); await expect.poll(() => readFile(join(root, 'nested.md'), 'utf8')).toBe(nested.replace('Quoted', 'Quoted edit'))

    await openSourceFile(page, 'blank.md'); await text().press('Control+End'); await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Insert table', exact: true }).click()
    await expect(table().locator('thead th')).toHaveCount(2); await focus(0, 0); await page.keyboard.insertText('Created'); await expect.poll(() => readFile(join(root, 'blank.md'), 'utf8')).toContain('Created')
    await openSourceFile(page, 'tables.md'); await focus(2, 0)
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(720, 850) }))
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await localized.locator('[data-markdown-table]').first().getByText(zh['Table actions'], { exact: true }).click()
    await expect(localized.getByRole('button', { name: zh['Edit table source'], exact: true })).toBeVisible()
    await localized.locator('[data-markdown-table]').first().getByText(zh['Table actions'], { exact: true }).click()
    await expect.poll(() => localized.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-table-chinese-light.png') })
    await writeFile(settings, JSON.stringify(prefs)); await app!.browserWindow(page).then(window => window.evaluate(win => win.setSize(1440, 900))); await expect(shell()).toBeVisible()
    const detached = await (await focus(2, 0)).elementHandle()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(table().locator('strong')).toHaveText('Revised')
    await detached!.evaluate(node => { (node as HTMLTextAreaElement).value = 'Stale'; node.dispatchEvent(new InputEvent('input', { bubbles: true })) }); await detached!.dispose(); expect(await readFile(path, 'utf8')).toBe(outside)
    await app!.close(); app = undefined; await launch(); await expect(table().locator('strong')).toHaveText('Revised'); expect(await readFile(path, 'utf8')).toBe(outside)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([]); expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); if (page) await writeFile(join(artifacts, 'failure.txt'), await page.locator('body').innerText().catch(() => ''))
    await writeFile(join(artifacts, 'failure-source.md'), await readFile(path, 'utf8').catch(() => '')); await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ error: String(error), errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
