import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { documentText } from '../packages/editor/src/shared/document.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const locales = createRequire(resolve('packages/editor/package.json'))('@blocknote/core/locales')
test('native table merge, split and alignment use original saving, undo, restart and portable reading copies', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-tables-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/table.rove.json'), at = '2026-12-15T00:00:00Z'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const text = (value: string) => [{ type: 'text', text: value, styles: {} }]
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Table composition', createdAt: at, updatedAt: at, tags: [], properties: {}, blocks: [
    { id: 'before', type: 'paragraph', content: text('Before the table.') },
    { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [240, 200, 200], rows: [['Name', 'Details', 'Value'], ['Alpha', 'Bravo', 'Charlie'], ['Delta', 'Echo', 'Foxtrot']].map(row => ({ cells: row.map((value, column) => ({ type: 'tableCell', props: { textAlignment: column === 2 ? 'right' : 'left' }, content: text(value) })) })) } },
    { id: 'after', type: 'paragraph', content: text('After the table.') },
  ] }
  await writeFile(path, JSON.stringify(original))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], pids: number[] = [], t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const dictionary = () => chinese ? locales.zh : locales.en
  const editor = () => page.getByRole('region', { name: t('Document editor'), exact: true }), table = () => editor().locator('.bn-editor table')
  const cell = (row: number, column: number) => table().locator('tr').nth(row).locator('td,th').nth(column)
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const action = async (name: keyof typeof en) => { await editor().getByLabel(t('Document actions'), { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name: t(name), exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env }); pids.push(app.process().pid!)
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor'])
    if (first) await page.getByRole('button', { name: en['Enable'], exact: true }).click()
    const open = page.getByRole('button', { name: en['Open view'], exact: true })
    await expect(open).toBeEnabled(); await open.click()
    await page.getByRole('button', { name: en['Maximize pane'], exact: true }).last().click(); first = false
    await expect(table()).toBeVisible()
  }
  const merge = async (from: Locator, to: Locator, count = 2) => {
    await from.scrollIntoViewIfNeeded(); const a = (await from.boundingBox())!, b = (await to.boundingBox())!
    await page.mouse.move(a.x + 14, a.y + a.height / 2); await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 }); await page.mouse.up()
    await expect(table().locator('.selectedCell')).toHaveCount(count)
    await page.getByRole('button', { name: dictionary().formatting_toolbar.table_cell_merge.tooltip, exact: true }).click()
  }
  const history = async (keys: string, expected: NoteDocument['blocks']) => {
    await editor().locator('.bn-editor').focus(); await page.keyboard.press(keys); await expect.poll(async () => (await read()).blocks).toEqual(expected)
  }
  try {
    await launch()
    await cell(0, 0).hover(); await page.getByRole('button', { name: t('Row actions'), exact: true }).click()
    await page.getByRole('menuitem', { name: dictionary().drag_handle.header_row_menuitem, exact: true }).click()
    await expect(table().locator('tr').first().locator('th')).toHaveCount(3)
    await expect.poll(async () => (await read()).blocks[1]!.content).toHaveProperty('headerRows', 1)
    await history('Control+z', original.blocks)
    await cell(0, 0).hover(); await page.getByRole('button', { name: t('Column actions'), exact: true }).click()
    await page.getByRole('menuitem', { name: dictionary().drag_handle.header_column_menuitem, exact: true }).click()
    await expect(table().locator('th')).toHaveCount(3)
    await expect.poll(async () => (await read()).blocks[1]!.content).toHaveProperty('headerCols', 1)
    await history('Control+z', original.blocks)
    await merge(cell(0, 0), cell(2, 2), 9)
    await expect(table().locator('td,th')).toHaveCount(1)
    await expect(table().locator('[rowspan="3"][colspan="3"]')).toHaveCount(1)
    await expect.poll(async () => (await read()).blocks[1]!.content).toMatchObject({ columnWidths: [240, 200, 200], rows: [{ cells: [{}] }, { cells: [] }, { cells: [] }] })
    expect(documentText([(await read()).blocks[1]!])).toBe(documentText([original.blocks[1]!]).replaceAll('\t', '\n') + '\n\n')
    await page.screenshot({ path: join(evidence, '00-whole-table-merged.png') })
    await history('Control+z', original.blocks)
    await merge(cell(1, 0), cell(1, 1)); await expect(table().locator('[colspan="2"]')).toHaveCount(1)
    await expect.poll(async () => JSON.stringify((await read()).blocks)).toContain('"colspan":2')
    const horizontal = (await read()).blocks
    await history('Control+z', original.blocks); await history('Control+Shift+z', horizontal)
    await merge(cell(1, 1), cell(2, 2)); await expect(table().locator('[rowspan="2"]')).toHaveCount(1)
    await expect.poll(async () => JSON.stringify((await read()).blocks)).toContain('"rowspan":2')
    const merged = (await read()).blocks
    expect(merged[0]).toEqual(original.blocks[0]); expect(merged[2]).toEqual(original.blocks[2])
    await table().locator('[colspan="2"]').hover(); await page.getByRole('button', { name: t('Cell actions'), exact: true }).click()
    await page.getByRole('menuitem', { name: dictionary().table_handle.split_cell_menuitem, exact: true }).click()
    await expect(table().locator('[colspan="2"]')).toHaveCount(0); await history('Control+z', merged)
    await page.screenshot({ path: join(evidence, '01-merged-table-dark.png') })
    await app!.close(); app = undefined; await launch()
    await expect(table().locator('[colspan="2"]')).toHaveCount(1); await expect(table().locator('[rowspan="2"]')).toHaveCount(1)
    expect((await read()).blocks).toEqual(merged)
    await action('Reading mode'); await expect(editor().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await table().locator('[colspan="2"]').hover(); await expect(page.getByRole('button', { name: t('Cell actions'), exact: true })).toBeHidden()
    await action('Edit document')
    for (const format of ['html', 'markdown']) {
      await action('Export document'); const dialog = page.getByRole('dialog', { name: t('Export document'), exact: true })
      await dialog.getByLabel(t('Export format'), { exact: true }).selectOption(format)
      if (format === 'markdown') await expect(dialog).toContainText(t('Markdown simplifies merged cells and per-cell alignment. The original document retains them.'))
      const destination = join(root, format + '.zip')
      await (await app!.browserWindow(page)).evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, destination)
      await dialog.getByRole('button', { name: t('Download package'), exact: true }).click()
      await expect.poll(() => readFile(destination).then(bytes => bytes.length).catch(() => 0)).toBeGreaterThan(100)
      const files = readDocumentArchive(new Uint8Array(await readFile(destination)))
      expect(JSON.parse(Buffer.from(files['document.rove.json']!).toString()).blocks).toEqual(merged)
      const converted = Buffer.from(files[format === 'html' ? 'document.html' : 'document.md']!).toString()
      for (const value of ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot']) expect(converted).toContain(value)
      await writeFile(join(evidence, 'converted.' + (format === 'html' ? 'html' : 'md')), converted)
      if (format === 'html') {
        const html = join(root, 'reading.html'); await writeFile(html, converted)
        const opened = app!.waitForEvent('window'); await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, html)
        const consumer = await opened; expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
        await expect(consumer.locator('table [colspan="2"]')).toHaveCount(1); await expect(consumer.locator('table [rowspan="2"]')).toHaveCount(1)
        expect(await consumer.locator('table [rowspan="2"]').evaluate(node => getComputedStyle(node).textAlign)).toBe('right')
        await consumer.screenshot({ path: join(evidence, '02-independent-html.png') }); await consumer.close()
      }
      await dialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    }
    const beforeImport = await readFile(path, 'utf8')
    await action('Import document'); const importing = page.getByRole('dialog', { name: t('Import document'), exact: true })
    await importing.getByLabel(t('Document and attachments'), { exact: true }).setInputFiles(join(root, 'reading.html'))
    await importing.getByRole('button', { name: t('Import as new document'), exact: true }).click()
    await expect(importing).toHaveCount(0); await expect(table().locator('[colspan="2"]')).toHaveCount(1); await expect(table().locator('[rowspan="2"]')).toHaveCount(1)
    const imported = (await Promise.all((await readdir(join(root, 'Notes'))).filter(name => name.endsWith('.rove.json')).map(async name => JSON.parse(await readFile(join(root, 'Notes', name), 'utf8')) as NoteDocument))).find(note => note.id !== original.id)!
    const importedTable = imported.blocks.find(block => block.type === 'table')!.content as { columnWidths: number[]; rows: { cells: { props: { rowspan: number; colspan: number; textAlignment: string } }[] }[] }
    expect(importedTable.columnWidths).toEqual([240, 200, 200])
    expect(importedTable.rows[1]!.cells[0]!.props.colspan).toBe(2); expect(importedTable.rows[1]!.cells[1]!.props.rowspan).toBe(2)
    expect(importedTable.rows[1]!.cells[1]!.props.textAlignment).toBe('right')
    expect(documentText(imported.blocks)).toBe(documentText(merged))
    expect(await readFile(path, 'utf8')).toBe(beforeImport)
    const stored = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...stored, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await (await app!.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(720, 850) })
    await expect(page.getByRole('button', { name: zh['Modules'], exact: true })).toBeVisible()
    await table().locator('[colspan="2"]').hover(); await page.getByRole('button', { name: t('Cell actions'), exact: true }).click()
    const split = page.getByRole('menuitem', { name: dictionary().table_handle.split_cell_menuitem, exact: true })
    await expect(split).toBeEnabled(); await split.focus(); await expect(split).toBeFocused()
    await expect(page.getByRole('menu')).toHaveCSS('opacity', '1')
    await page.screenshot({ path: join(evidence, '03-chinese-light-cell-menu.png') })
    await split.press('Enter'); await expect(table().locator('[colspan="2"]')).toHaveCount(0)
    expect((await read()).blocks).toEqual(merged); expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ root, errors, pids, merged }, null, 2))
  } finally {
    if (app) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close(); await writeFile(join(evidence, 'cleanup.json'), JSON.stringify({ errors, processes: pids.map(pid => { try { process.kill(pid, 0); return { pid, running: true } } catch { return { pid, running: false } } }) }, null, 2))
  }
})
