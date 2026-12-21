import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('visual Markdown cells format, link and break lines through original local files, selection and undo', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-table-writing-')), profile = join(root, '.profile'), evidence = resolve('.artifacts/table-writing-desktop')
  await mkdir(profile); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'writing.md')
  const original = '\ufeff# Writing\r\n\n| Name | Value |\r\n| --- | --- |\n| first\\|part<BR />second word | untouched |\r\n| empty | |\n\nAfter.\r\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, original)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: 'Text editor', exact: true }), table = () => shell().locator('[data-markdown-table]').first()
  const cell = (row = 2, column = 0) => table().locator(`[data-row="${row}"][data-column="${column}"]`)
  const disk = () => readFile(path, 'utf8')
  const focus = async (row = 2, column = 0) => {
    const target = cell(row, column)
    if (!(await target.locator('textarea').isVisible())) {
      const preview = target.locator('.rove-markdown-cell-preview')
      // Linked cells expose a group so links remain independently navigable.
      // Enter edits that group; plain cells enter editing when clicked.
      if (await preview.getAttribute('role') === 'group') await preview.press('Enter')
      else await preview.click()
    }
    const input = target.locator('textarea'); await expect(input).toBeFocused(); return input
  }
  const select = async (input: Locator, text: string) => {
    await input.press('Home'); await input.evaluate((node, text) => { const input = node as HTMLTextAreaElement, from = input.value.indexOf(text); if (from < 0) throw new Error('Selection absent'); input.setSelectionRange(from, from + text.length); input.dispatchEvent(new Event('select')) }, text)
  }
  const undo = async (expected: string) => { await page.keyboard.press('Control+z'); await expect.poll(disk).toBe(expected); await expect(cell().locator('textarea')).toBeFocused() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (!(await shell().isVisible())) { const note = page.getByRole('region', { name: 'Document editor', exact: true }); await note.getByLabel('Document actions', { exact: true }).click(); await note.getByRole('button', { name: 'Open source editor', exact: true }).click() }
    await expect(shell()).toBeVisible(); first = false
  }
  try {
    await launch(); await openSourceFile(page, 'writing.md')
    let input = await focus(); await expect(input).toHaveValue('first|part\nsecond word'); expect(await disk()).toBe(original)
    await input.press('Control+End'); await page.keyboard.type(' more'); await expect.poll(disk).toBe(original.replace('second word', 'second word more')); await undo(original)
    await select(input, 'second'); await page.keyboard.press('Control+b')
    const bold = original.replace('second', '**second**')
    await expect.poll(disk).toBe(bold); await expect(input).toBeFocused(); await expect(shell().locator('.cm-tooltip.rove-markdown-format')).toHaveCount(0)
    await table().getByRole('button', { name: 'Italic selection', exact: true }).click()
    const rich = original.replace('second', '***second***')
    await expect.poll(disk).toBe(rich); await expect(input).toBeFocused()
    await undo(bold); await undo(original)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(disk).toBe(bold); await undo(original)

    await select(input, 'word'); await page.keyboard.press('Alt+F10'); await expect(table().getByRole('button', { name: 'Bold selection', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await expect.poll(disk).toBe(original.replace('word', '*word*')); await undo(original)
    await select(input, 'word'); await page.keyboard.press('Control+Shift+x'); await expect.poll(disk).toBe(original.replace('word', '~~word~~')); await undo(original)
    await select(input, 'word'); await page.keyboard.press('Control+e'); await expect.poll(disk).toBe(original.replace('word', '`word`')); await undo(original)

    await select(input, 'second'); await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog', { name: 'Insert link', exact: true })
    await expect(dialog.getByLabel('Link text', { exact: true })).toHaveValue('second')
    await dialog.getByLabel('Link destination', { exact: true }).fill('https://example.org/a|b'); await dialog.getByRole('button', { name: 'Apply link', exact: true }).click()
    const linked = original.replace('second', '[second](<https://example.org/a%7Cb>)')
    await expect.poll(disk).toBe(linked); await expect(input).toBeFocused(); await expect(table().locator('thead th')).toHaveCount(2)
    await page.keyboard.press('Control+k'); const edit = page.getByRole('dialog', { name: 'Edit link', exact: true })
    await edit.getByRole('button', { name: 'Remove link', exact: true }).click(); await expect.poll(disk).toBe(original); await undo(linked); await undo(original)
    await select(input, 'word'); await table().getByRole('button', { name: 'Insert or edit link', exact: true }).click(); await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); await expect(input).toBeFocused(); expect(await disk()).toBe(original)

    await select(input, 'second'); await page.keyboard.press('Control+b'); await table().getByRole('button', { name: 'Italic selection', exact: true }).click()
    await expect.poll(disk).toBe(rich)
    await select(input, '***second***'); await page.keyboard.press('Control+k')
    await expect(dialog.getByLabel('Link text', { exact: true })).toHaveValue('second')
    await dialog.getByLabel('Link destination', { exact: true }).fill('./Target.md#Details')
    await dialog.getByLabel('Link format', { exact: true }).selectOption('wiki')
    await dialog.getByRole('button', { name: 'Apply link', exact: true }).click()
    const wiki = original.replace('second', '[[./Target.md#Details\\|***second***]]')
    const standard = original.replace('second', '[***second***](<./Target.md#Details>)')
    await expect.poll(disk).toBe(wiki); await expect(input).toBeFocused(); await expect(table().locator('thead th')).toHaveCount(2)
    await page.keyboard.press('Control+k'); await expect(edit.getByLabel('Link text', { exact: true })).toHaveValue('second')
    await expect(edit.getByLabel('Link format', { exact: true })).toHaveValue('wiki')
    await page.screenshot({ path: join(evidence, '03-table-wiki-edit.png') })
    await edit.getByLabel('Link format', { exact: true }).selectOption('markdown'); await edit.getByRole('button', { name: 'Apply link', exact: true }).click()
    await expect.poll(disk).toBe(standard); await expect(input).toBeFocused()
    await page.keyboard.press('Control+k'); await edit.getByLabel('Link format', { exact: true }).selectOption('wiki'); await edit.getByRole('button', { name: 'Apply link', exact: true }).click()
    await expect.poll(disk).toBe(wiki)
    await page.keyboard.press('Control+k'); await edit.getByLabel('Link destination', { exact: true }).fill('../Renamed.md')
    await edit.getByRole('button', { name: 'Apply link', exact: true }).click(); await expect.poll(disk).toBe(wiki.replace('./Target.md#Details', '../Renamed.md'))
    await page.keyboard.press('Control+k'); await edit.getByRole('button', { name: 'Remove link', exact: true }).click(); await expect.poll(disk).toBe(rich)
    await undo(wiki.replace('./Target.md#Details', '../Renamed.md')); await undo(wiki); await undo(standard); await undo(wiki); await undo(rich); await undo(bold); await undo(original)

    await input.press('Control+End'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('third line')
    const multiline = original.replace('second word', 'second word<br>third line')
    await expect.poll(disk).toBe(multiline); await expect(input).toHaveValue('first|part\nsecond word\nthird line')
    await undo(original.replace('second word', 'second word<br>')); await undo(original)
    await select(input, 'word'); await table().getByRole('button', { name: 'Insert cell line break', exact: true }).click(); await expect.poll(disk).toBe(original.replace('word', '<br>')); await undo(original)

    const empty = await focus(3, 1); await page.keyboard.press('Control+b'); await page.keyboard.type('new')
    await expect.poll(disk).toBe(original.replace('| empty | |', '| empty | **new**|'))
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await expect.poll(disk).toBe(original)
    input = await focus(); await select(input, 'second'); await page.keyboard.press('Control+b'); await expect.poll(disk).toBe(bold)
    await page.screenshot({ path: join(evidence, '01-inline-table-dark.png') })
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await expect(shell().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('| first\\|part<BR />**second** word | untouched |')
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    if (!(await table().isVisible())) await shell().getByRole('button', { name: 'Edit table visually', exact: true }).click()
    await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Reading mode', exact: true }).click()
    await expect(table().locator('.rove-markdown-table-tools')).toBeHidden(); expect(await disk()).toBe(bold)
    await shell().getByLabel('Editor actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Edit document', exact: true }).click()
    await app!.close(); app = undefined; await launch(); expect(await disk()).toBe(bold)
    if (!(await table().isVisible())) await shell().getByRole('button', { name: 'Edit table visually', exact: true }).click()
    input = await focus(); await expect(input).toHaveValue('first|part\n**second** word')
    const retainedInput = await input.elementHandle()
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(620, 850) }))
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true }), localizedTable = localized.locator('[data-markdown-table]').first()
    const localizedCell = localizedTable.locator('[data-row="2"][data-column="0"]')
    await expect(localizedCell.locator('textarea')).toBeFocused()
    expect(await retainedInput!.evaluate(node => node.isConnected)).toBe(true); await retainedInput!.dispose()
    await expect(localizedTable.getByRole('button', { name: zh['Insert cell line break'], exact: true })).toBeVisible()
    await expect.poll(() => localized.locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-inline-table-chinese-light.png') })
    await select(localizedCell.locator('textarea'), '**second**'); await page.keyboard.press('Control+k')
    const localDialog = page.getByRole('dialog', { name: zh['Insert link'], exact: true })
    await localDialog.getByLabel(zh['Link destination'], { exact: true }).fill('./Target.md')
    await localDialog.getByLabel(zh['Link format'], { exact: true }).selectOption('wiki')
    await page.screenshot({ path: join(evidence, '04-table-wiki-chinese-light.png') })
    expect(await localDialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await localDialog.getByRole('button', { name: zh['Apply link'], exact: true }).click()
    const persistedWiki = original.replace('second', '[[./Target.md\\|**second**]]')
    await expect.poll(disk).toBe(persistedWiki); await expect(localizedCell.locator('textarea')).toBeFocused()
    const currentPrefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...currentPrefs, locale: { preference: 'en' } }))
    await expect(shell()).toBeVisible(); await app!.close(); app = undefined; await launch()
    expect(await disk()).toBe(persistedWiki)
    if (!(await table().isVisible())) await shell().getByRole('button', { name: 'Edit table visually', exact: true }).click()
    input = await focus(); await expect(input).toHaveValue('first|part\n[[./Target.md|**second**]] word')
    await select(input, 'second'); await page.keyboard.press('Control+k')
    const reopenedEdit = page.getByRole('dialog', { name: 'Edit link', exact: true })
    await expect(reopenedEdit.getByLabel('Link format', { exact: true })).toHaveValue('wiki'); await expect(reopenedEdit.getByLabel('Link text', { exact: true })).toHaveValue('second')
    await reopenedEdit.getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await disk()).toBe(persistedWiki)
    await writeFile(join(evidence, 'table-link-result.json'), JSON.stringify({ original, wiki, standard, persistedWiki, errors, consoleErrors }, null, 2))
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    await page?.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); if (page) await writeFile(join(evidence, 'failure.txt'), await page.locator('body').innerText().catch(() => ''))
    await writeFile(join(evidence, 'failure-source.md'), await disk().catch(() => '')); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ error: String(error), errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
