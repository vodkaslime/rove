import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import type { DocumentBlock, NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const run = promisify(execFile)
const words = (text: string) => [{ type: 'text', text, styles: {} }]
const paragraph = (id: string, text: string): DocumentBlock => ({ id, type: 'paragraph', content: words(text) })
test('document columns compose real text, images and tables with resizing, undo, portable export and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-columns-')), profile = join(root, '.profile'), artifacts = test.info().outputPath('evidence')
  for (const path of [profile, artifacts, join(root, 'Notes')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/columns.rove.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="#38a58b"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(svg).digest('hex') + '/illustration.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), svg)
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'A composed document', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [
    paragraph('intro', 'Text, pictures and data belong together.'),
    { id: 'layout', type: 'roveColumns', props: { gap: 24 }, children: [
      { id: 'left', type: 'roveColumn', props: { width: 1 }, children: [paragraph('left-text', 'Left column.'),
        { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', alt: 'Local illustration', name: 'illustration.svg', previewWidth: 240, showPreview: true } }] },
      { id: 'right', type: 'roveColumn', props: { width: 1 }, children: [paragraph('right-text', 'Right column.'),
        { id: 'table', type: 'table', content: { type: 'tableContent', columnWidths: [110, 110], rows: [{ cells: [words('Language'), words('Runtime')] }, { cells: [words('TypeScript'), words('Node')] }] } }] },
    ] }, paragraph('outside', 'Outside the layout.'), paragraph('wrap', 'Arrange this paragraph.'), paragraph('slash', ''),
  ] }
  await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const group = () => editor().locator('[data-rove-columns][data-id=layout]')
  const column = (id: string) => editor().locator('[data-rove-column][data-id="' + id + '"]')
  const content = (id: string) => editor().locator('[data-id="' + id + '"] .bn-inline-content').first()
  const read = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const layout = async () => (await read()).blocks.find(block => block.id === 'layout')
  const weights = async () => (await layout())?.children?.map(column => column.props?.width)
  const undo = async () => { await editor().locator('.bn-editor').first().focus(); await page.keyboard.press('Control+z') }
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const groupAction = async (name: string) => { await group().getByLabel('Column layout', { exact: true }).click(); await group().getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(note.title)
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.count()) await maximize.click()
    if (await editor().getByRole('button', { name: 'Toggle document library', exact: true }).getAttribute('aria-expanded') === 'true') await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    first = false
  }
  try {
    await launch()
    await test.step('real mixed-content geometry and ordinary local edits', async () => {
      await expect(group()).toBeVisible(); await expect(column('left')).toBeVisible(); await expect(column('right')).toBeVisible()
      await writeFile(join(artifacts, 'geometry.json'), JSON.stringify(await group().evaluate(element => [...element.querySelectorAll('div')].slice(0, 22).map(node => ({ class: node.className, display: getComputedStyle(node).display, direction: getComputedStyle(node).flexDirection, width: node.getBoundingClientRect().width }))), null, 2))
      const left = (await column('left').boundingBox())!, right = (await column('right').boundingBox())!
      expect(right.x).toBeGreaterThan(left.x + left.width); expect(Math.abs(right.y - left.y)).toBeLessThan(2)
      await expect.poll(() => editor().getByRole('img', { name: 'Local illustration' }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(240)
      await expect(column('right').locator('table')).toContainText('TypeScript')
      for (const id of ['left-text', 'right-text']) {
        await content(id).click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Edited.')
        await expect.poll(async () => JSON.stringify((await layout())?.children)).toContain((id === 'left-text' ? 'Left' : 'Right') + ' column. Edited.')
        await undo(); await expect(content(id)).toHaveText((id === 'left-text' ? 'Left' : 'Right') + ' column.')
      }
    })
    await test.step('pointer and keyboard widths have actual file persistence and undo', async () => {
      const handle = column('left').getByRole('separator', { name: 'Resize columns', exact: true })
      await handle.focus(); await page.keyboard.press('Home'); await expect.poll(weights).toEqual([.3, 1.7])
      const picture = (await column('left').getByRole('img', { name: 'Local illustration' }).boundingBox())!, narrow = (await column('left').boundingBox())!
      expect(picture.x + picture.width).toBeLessThanOrEqual(narrow.x + narrow.width + 1)
      await handle.focus(); await page.keyboard.press('End'); await expect.poll(weights).toEqual([1.7, .30000000000000004])
      expect(await group().evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await undo(); await expect.poll(weights).toEqual([.3, 1.7]); await undo(); await expect.poll(weights).toEqual([1, 1])
      await handle.focus(); await page.keyboard.press('ArrowRight'); await expect.poll(weights).toEqual([1.1, .8999999999999999])
      await undo(); await expect.poll(weights).toEqual([1, 1])
      const box = (await handle.boundingBox())!, before = (await column('left').boundingBox())!.width
      await page.mouse.move(box.x + box.width / 2, box.y + 35); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 65, box.y + 35, { steps: 12 }); await page.mouse.up()
      await expect.poll(async () => Number((await weights())?.[0])).toBeGreaterThan(1.1)
      expect((await column('left').boundingBox())!.width).toBeGreaterThan(before + 50)
      await undo(); await expect.poll(weights).toEqual([1, 1])
      await handle.focus(); await page.keyboard.press('ArrowLeft'); await groupAction('Equal column widths'); await expect.poll(weights).toEqual([1, 1])
      await undo(); await expect.poll(async () => Number((await weights())?.[0])).toBeCloseTo(.9)
      await groupAction('Equal column widths'); await expect.poll(weights).toEqual([1, 1])
    })
    await test.step('column actions refresh neighbors, preserve content and undo as one operation', async () => {
      await column('left').getByLabel('Column actions', { exact: true }).click(); await column('left').getByRole('button', { name: 'Move column right', exact: true }).click()
      await expect.poll(async () => (await layout())?.children?.map(column => column.id)).toEqual(['right', 'left'])
      await expect(column('right').getByRole('separator')).toHaveCount(1); await expect(column('left').getByRole('separator')).toHaveCount(0)
      await undo(); await expect.poll(async () => (await layout())?.children?.map(column => column.id)).toEqual(['left', 'right'])
      await groupAction('Add column'); await expect.poll(async () => (await layout())?.children?.length).toBe(3)
      await page.keyboard.insertText('A new column is ready to write.')
      await expect.poll(async () => JSON.stringify((await layout())?.children?.[2]?.children)).toContain('A new column is ready to write.')
      await undo(); await expect.poll(async () => JSON.stringify((await layout())?.children?.[2]?.children)).not.toContain('A new column is ready to write.')
      await groupAction('Add column'); await expect.poll(async () => (await layout())?.children?.length).toBe(4)
      await group().getByLabel('Column layout', { exact: true }).click(); await expect(group().getByRole('button', { name: 'Add column', exact: true })).toBeDisabled()
      await page.keyboard.press('Escape'); await expect(group().locator('details[open]')).toHaveCount(0)
      await expect(group().getByLabel('Column layout', { exact: true })).toBeFocused()
      await undo(); await expect.poll(async () => (await layout())?.children?.length).toBe(3)
      await undo(); await expect.poll(async () => (await layout())?.children?.length).toBe(2)
      const before = (await read()).blocks
      await groupAction('Stack columns'); await expect(group()).toHaveCount(0)
      await expect.poll(async () => (await read()).blocks.map(block => block.id)).toEqual(['intro', 'left-text', 'picture', 'right-text', 'table', 'outside', 'wrap', 'slash'])
      await undo(); await expect.poll(async () => (await read()).blocks).toEqual(before)
    })
    await test.step('selection wrapping and slash insertion use the same editable layout', async () => {
      await content('wrap').hover(); await page.getByRole('button', { name: 'Open block menu', exact: true }).click(); await page.getByRole('menuitem', { name: 'Arrange in columns', exact: true }).click()
      await expect.poll(async () => (await read()).blocks.filter(block => block.type === 'roveColumns').length).toBe(2)
      await expect(content('wrap')).toHaveText('Arrange this paragraph.'); await undo()
      await expect.poll(async () => (await read()).blocks.find(block => block.id === 'wrap')?.type).toBe('paragraph')
      await content('slash').click(); await page.keyboard.type('/Three columns'); await expect(page.locator('.bn-suggestion-menu')).toBeVisible(); await page.keyboard.press('Enter')
      await expect.poll(async () => (await read()).blocks.find(block => block.type === 'roveColumns' && block.id !== 'layout')?.children?.length).toBe(3)
      await undo(); await expect.poll(async () => (await read()).blocks.filter(block => block.type === 'roveColumns').length).toBe(1)
    })
    await test.step('original block dragging moves content between columns and the page', async () => {
      const drag = async (from: string, to: string) => {
        await content(from).hover()
        const handle = (await page.getByRole('button', { name: 'Open block menu', exact: true }).boundingBox())!, target = (await editor().locator('[data-id="' + to + '"] .bn-block-content').first().boundingBox())!
        await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down()
        await page.mouse.move(handle.x + handle.width / 2 + 12, handle.y + handle.height / 2 - 12, { steps: 5 })
        await page.mouse.move(target.x + target.width / 2, target.y + 1, { steps: 12 }); await page.mouse.move(target.x + target.width / 2 + 1, target.y + 1)
        await expect(page.locator('.prosemirror-dropcursor-block-horizontal')).toBeVisible(); await page.mouse.up()
      }
      const before = (await read()).blocks
      await drag('left-text', 'right-text')
      await expect.poll(async () => (await layout())?.children?.find(column => column.id === 'right')?.children?.map(block => block.id)).toEqual(['left-text', 'right-text', 'table'])
      await undo(); await expect.poll(async () => (await read()).blocks).toEqual(before)
      await drag('left-text', 'outside')
      await expect.poll(async () => (await read()).blocks.map(block => block.id)).toContain('left-text')
      await undo(); await expect.poll(async () => (await read()).blocks).toEqual(before)
      await drag('outside', 'left-text')
      await expect.poll(async () => (await layout())?.children?.find(column => column.id === 'left')?.children?.map(block => block.id)).toEqual(['outside', 'left-text', 'picture'])
      await undo(); await expect.poll(async () => (await read()).blocks).toEqual(before)
    })
    await test.step('source layout changes and undo synchronize retained document panes', async () => {
      const before = await read()
      await action('Open in other pane'); await action('Edit document source')
      const dialog = page.getByRole('dialog', { name: 'Document source', exact: true }), changed = structuredClone(before)
      changed.blocks.find(block => block.id === 'layout')!.props!.gap = 36
      await dialog.getByRole('textbox', { name: 'Document source text', exact: true }).fill(JSON.stringify(changed, null, 2))
      await dialog.getByRole('button', { name: 'Apply source', exact: true }).click()
      await expect.poll(async () => (await layout())?.props?.gap).toBe(36)
      for (const pane of await editor().getByRole('group', { name: /^(First|Second) editor pane$/ }).all()) {
        await expect(pane.locator('[data-rove-columns]')).toHaveCSS('--rove-column-gap', '36px')
        await expect(pane.locator('[data-id=left-text] .bn-inline-content').first()).toHaveText('Left column.')
      }
      await editor().getByRole('button', { name: 'Undo source changes', exact: true }).click()
      await expect.poll(async () => (await read()).blocks).toEqual(before.blocks)
      await editor().getByRole('group', { name: 'Second editor pane', exact: true }).getByRole('button', { name: 'Close editor pane', exact: true }).click()
    })
    await test.step('read mode and exports preserve layout, image bytes and original blocks', async () => {
      await action('Reading mode'); await expect(editor().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
      await expect(group().getByLabel('Column layout', { exact: true })).toHaveCount(0); await expect(group().getByRole('separator')).toHaveCount(0)
      await action('Edit document'); await expect(editor().locator('.bn-editor')).toHaveAttribute('contenteditable', 'true')
      await group().getByLabel('Column layout', { exact: true }).click(); await content('intro').click(); await expect(group().locator('details[open]')).toHaveCount(0)
      await action('Version history')
      const history = page.getByRole('dialog', { name: 'Version history', exact: true })
      await history.getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').first().click()
      await expect(history.locator('[data-version=after] [data-rove-columns]')).toHaveCount(1)
      await expect(history.getByLabel('Column layout', { exact: true })).toHaveCount(0); await expect(history.getByRole('separator')).toHaveCount(0)
      await expect(history.locator('[data-version=after] .bn-editor')).toHaveAttribute('contenteditable', 'false')
      await history.getByRole('button', { name: 'Close document panel', exact: true }).click()
      const original = await read()
      for (const format of ['html', 'markdown']) {
        await action('Export document'); const dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
        await dialog.getByLabel('Export format', { exact: true }).selectOption(format)
        if (format === 'markdown') await expect(dialog).toContainText('Markdown stacks columns in reading order.')
        const zip = join(root, format + '.zip')
        await app!.browserWindow(page).then(window => window.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, zip))
        await dialog.getByRole('button', { name: 'Download package', exact: true }).click(); await expect(dialog.getByRole('status')).toContainText('package is ready')
        await expect.poll(async () => { try { return (await readFile(zip)).length } catch { return 0 } }).toBeGreaterThan(200)
        const files = readDocumentArchive(new Uint8Array(await readFile(zip))), converted = new TextDecoder().decode(files['document.' + (format === 'html' ? 'html' : 'md')])
        expect(JSON.parse(new TextDecoder().decode(files['document.rove.json']))).toEqual(original)
        expect(new TextDecoder().decode(files['assets/' + asset.slice('Notes/assets/'.length)])).toBe(svg)
        expect(converted.indexOf('Left column.')).toBeLessThan(converted.indexOf('Right column.')); expect(converted).toContain('TypeScript')
        await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
        if (format === 'html') {
          const destination = join(root, 'exported')
          for (const [name, bytes] of Object.entries(files)) { await mkdir(dirname(join(destination, name)), { recursive: true }); await writeFile(join(destination, name), bytes) }
          const opening = app!.waitForEvent('window')
          await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 1100, height: 800, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(destination, 'document.html'))
          const consumer = await opening
          await expect(consumer.locator('[data-rove-column]')).toHaveCount(2)
          const columns = await consumer.locator('[data-rove-column]').all(), first = (await columns[0]!.boundingBox())!, second = (await columns[1]!.boundingBox())!
          expect(second.x).toBeGreaterThan(first.x + first.width); expect(Math.abs(second.y - first.y)).toBeLessThan(2)
          await expect.poll(() => consumer.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(240)
          await consumer.screenshot({ path: join(artifacts, '02-independent-html.png') }); expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
          await consumer.close()
        } else expect(converted).not.toContain('roveColumn')
      }
      expect(await read()).toEqual(original)
      await action('Export document')
      const pdfDialog = page.getByRole('dialog', { name: 'Export document', exact: true }), pdf = join(artifacts, 'columns.pdf')
      await pdfDialog.getByLabel('Export format', { exact: true }).selectOption('pdf')
      await app!.browserWindow(page).then(window => window.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, pdf))
      await pdfDialog.getByRole('button', { name: 'Export PDF', exact: true }).click(); await expect(pdfDialog.getByRole('status')).toContainText('PDF is ready')
      await expect.poll(async () => { try { return (await readFile(pdf)).subarray(0, 5).toString() } catch { return '' } }).toBe('%PDF-')
      const bbox = (await run('pdftotext', ['-bbox', pdf, '-'])).stdout
      await writeFile(join(artifacts, 'columns-pdf-bounds.html'), bbox)
      const left = bbox.match(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>Left<\/word>/)!, right = bbox.match(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>Right<\/word>/)!
      expect(left).not.toBeNull(); expect(right).not.toBeNull(); expect(Number(right[1])).toBeGreaterThan(Number(left[1]) + 100); expect(Math.abs(Number(left[2]) - Number(right[2]))).toBeLessThan(2)
      await run('pdftoppm', ['-scale-to', '1000', '-singlefile', '-png', pdf, join(artifacts, '04-columns-pdf')])
      await pdfDialog.getByRole('button', { name: 'Close document panel', exact: true }).click(); expect(await read()).toEqual(original)
    })
    await test.step('standalone HTML imports its columns and assets without the canonical package', async () => {
      await action('Import document'); const dialog = page.getByRole('dialog', { name: 'Import document', exact: true })
      await dialog.getByLabel('Document and attachments', { exact: true }).setInputFiles([join(root, 'exported/document.html'), join(root, 'exported/assets', asset.slice('Notes/assets/'.length))])
      await expect(dialog.getByRole('button', { name: 'Import as new document', exact: true })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Import as new document', exact: true }).click(); await expect(dialog).toHaveCount(0)
      await expect(editor().locator('[data-rove-columns]')).toHaveCount(1); await expect(editor().locator('[data-rove-column]')).toHaveCount(2)
      await expect(editor().locator('[data-rove-column]').first()).toContainText('Left column.')
      await expect(editor().locator('[data-rove-column]').nth(1)).toContainText('Right column.')
      await expect.poll(() => editor().locator('[data-rove-column] img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(240)
      await editor().locator('[role=tab][title$="Notes/columns.rove.json"]').click()
      await expect(group()).toBeVisible()
    })
    await page.screenshot({ path: join(artifacts, '01-columns-dark.png') })
    await test.step('module and app restart, Chinese light and actual narrow-window stacking', async () => {
      const before = await read()
      await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await page.getByRole('button', { name: 'Enable', exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(group()).toBeVisible()
      await app!.close(); app = undefined; await launch(); await expect(group()).toBeVisible(); expect(await read()).toEqual(before)
      const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config))
      await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
      await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
      const translated = page.getByRole('region', { name: zh['Document editor'], exact: true })
      const columns = translated.locator('[data-rove-column]'), left = (await columns.nth(0).boundingBox())!, right = (await columns.nth(1).boundingBox())!
      expect(right.y).toBeGreaterThanOrEqual(left.y + left.height); expect(Math.abs(right.x - left.x)).toBeLessThan(2)
      await expect(translated.getByRole('separator', { name: zh['Resize columns'], exact: true })).toBeHidden()
      expect(await translated.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await translated.getByLabel(zh['Column layout'], { exact: true }).click(); await expect(translated.getByRole('button', { name: zh['Add column'], exact: true })).toBeInViewport()
      await translated.getByLabel(zh['Column layout'], { exact: true }).click()
      await page.screenshot({ path: join(artifacts, '03-columns-chinese-narrow.png') }); expect(await read()).toEqual(before)
    })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'failure-document.json'), await readFile(path)); await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
