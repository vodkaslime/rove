import { en } from '../packages/runtime/src/i18n/en.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { encodeDocumentPackage, readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { markdownSourceTables } from '../packages/editor/src/shared/markdown-table-layout.js'
import { tableAlignment, tableColumnWeights } from '../packages/editor/src/shared/markdown-tables.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('documents export portable Markdown and HTML with original data and import assets into an independent workspace', async () => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-portability-')), artifacts = resolve('.artifacts/document-portability-desktop')
  await mkdir(artifacts, { recursive: true })
  let root = join(temporary, 'source'), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const prepare = async () => { await mkdir(profile, { recursive: true }); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })) }
  await prepare()
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#a0b850"/></svg>')
  const assetPath = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/diagram.svg'
  await mkdir(dirname(join(root, assetPath)), { recursive: true }); await writeFile(join(root, assetPath), picture)
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Portable field notes', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: ['research'], properties: { author: 'Rove user' }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Keep the important words.', styles: { bold: true } }] },
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(assetPath) + '#image%2Fsvg%2Bxml', name: 'diagram.svg', caption: 'A portable diagram', alt: 'Green rectangle', previewWidth: 160 } },
    { id: 'independent', type: 'custom-insight', props: { measurements: [3, 5, 8], unit: 'ms' }, content: [{ type: 'text', text: 'Custom measurements', styles: {} }] },
    { id: 'aside', type: 'callout', props: { tone: 'tip' }, content: [{ type: 'text', text: 'Remember this tip.', styles: {} }] },
    { id: 'sized-table', type: 'table', content: { type: 'tableContent', columnWidths: [504, 216], headerRows: 1, rows: [{ cells: [[{ type: 'text', text: 'Wide', styles: {} }], [{ type: 'text', text: 'Narrow', styles: {} }]] }, { cells: [[{ type: 'text', text: 'Left', styles: {} }], [{ type: 'text', text: 'Right', styles: {} }]] }] } },
  ] }
  original.blocks[0]!.content = [...original.blocks[0]!.content as [], { type: 'link', href: 'rove-note:' + original.id + '#intro', content: [{ type: 'text', text: 'Self reference', styles: {} }] }]
  const sized = original.blocks.at(-1)!.content as { rows: { cells: unknown[] }[] }
  for (const row of sized.rows) row.cells = row.cells.map((content, column) => ({ type: 'tableCell', props: { textAlignment: column ? 'right' : 'left' }, content }))
  const originalPath = join(root, 'Notes/portable.rove.json'); await writeFile(originalPath, JSON.stringify(original))
  let app: ElectronApplication | undefined, page: Page
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const launch = async (fresh: boolean) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (fresh) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(editor()).toBeVisible()
  }
  const exported: Record<string, Record<string, Uint8Array>> = {}, packages: Record<string, string> = {}
  const notesOnDisk = async () => Promise.all((await readdir(join(root, 'Notes'))).filter(file => file.endsWith('.rove.json')).map(async file => JSON.parse(await readFile(join(root, 'Notes', file), 'utf8')) as NoteDocument))
  const input = () => page.getByRole('dialog', { name: 'Import document', exact: true }).getByLabel('Document and attachments', { exact: true })
  try {
    await launch(true); await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(original.title)
    for (const format of ['markdown', 'html']) {
      await action('Export document'); const dialog = page!.getByRole('dialog', { name: 'Export document', exact: true })
      await dialog.getByLabel('Export format', { exact: true }).selectOption(format)
      await expect(dialog).toContainText('Custom blocks become readable text')
      const path = join(temporary, 'export-' + format + '.zip'); packages[format] = path
      const native = await app!.browserWindow(page!)
      await native.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, path)
      await dialog.getByRole('button', { name: 'Download package', exact: true }).click()
      await expect(dialog.getByRole('status')).toContainText('package is ready')
      await expect.poll(async () => { try { return (await readFile(path)).length } catch { return 0 } }).toBeGreaterThan(200)
      exported[format] = readDocumentArchive(new Uint8Array(await readFile(path)))
      expect(JSON.parse(new TextDecoder().decode(exported[format]!['document.rove.json']))).toEqual(original)
      expect(Buffer.from(exported[format]!['assets/' + assetPath.slice('Notes/assets/'.length)]!)).toEqual(picture)
      const converted = new TextDecoder().decode(exported[format]!['document.' + (format === 'html' ? 'html' : 'md')])
      await writeFile(join(artifacts, 'converted.' + (format === 'html' ? 'html' : 'md')), converted)
      if (format === 'markdown') {
        const tables = markdownSourceTables(converted)
        expect(tables).toHaveLength(1)
        expect(tableColumnWeights(tables[0]!)).toEqual([70, 30])
        expect([tableAlignment(tables[0]!, 0), tableAlignment(tables[0]!, 1)]).toEqual(['left', 'right'])
        expect(converted).toContain('Remember this tip.\n\n| Wide')
      }
      expect(converted).toContain('Keep the important words.'); expect(converted).toContain('Custom measurements'); expect(converted).toContain('assets/')
      expect(converted).not.toContain('rove-asset:'); expect(converted).not.toContain('blob:')
      expect(converted).toContain('rove-note:' + original.id + '#intro'); expect(converted).not.toContain('rove-link.invalid')
      if (format === 'html') await page!.screenshot({ path: join(artifacts, '01-export-dark.png') })
      await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    }
    expect(JSON.parse(await readFile(originalPath, 'utf8'))).toEqual(original)
    await writeFile(join(root, assetPath), Buffer.alloc(picture.length, 65))
    await action('Export document')
    const failedExport = page!.getByRole('dialog', { name: 'Export document', exact: true })
    await failedExport.getByRole('button', { name: 'Download package', exact: true }).click()
    await expect(failedExport.getByRole('alert')).toContainText('local attachment has changed')
    await failedExport.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await writeFile(join(root, assetPath), picture)
    // Open extracted HTML in a separate Chromium consumer with no Rove preload or services.
    const extracted = join(temporary, 'outside-rove')
    for (const [path, bytes] of Object.entries(exported.html!)) { await mkdir(dirname(join(extracted, path)), { recursive: true }); await writeFile(join(extracted, path), bytes) }
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(extracted, 'document.html'))
    const consumer = await opened
    await expect(consumer.getByRole('heading', { name: original.title, exact: true })).toBeVisible()
    await expect.poll(() => consumer.locator('img').first().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(consumer.locator('body')).toContainText('Remember this tip.')
    expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await consumer.screenshot({ path: join(artifacts, '02-independent-html.png') })
    await app!.close(); app = undefined

    root = join(temporary, 'destination'); profile = join(root, 'profile'); settings = join(profile, 'settings.json'); await prepare(); await launch(true)
    const manifest = JSON.parse(new TextDecoder().decode(exported.html!['manifest.json']))
    const corrupted = join(temporary, 'corrupted.zip'), corruptFiles = { ...exported.html! }
    corruptFiles[manifest.assets[0].path] = new Uint8Array(picture.length).fill(65)
    await writeFile(corrupted, encodeDocumentPackage(original, 'html', 'unused', manifest.assets, corruptFiles))
    await action('Import document'); await input().setInputFiles(corrupted)
    const importDialog = () => page!.getByRole('dialog', { name: 'Import document', exact: true })
    await expect(importDialog().getByRole('alert')).toContainText('does not match its original content')
    await expect(importDialog().getByRole('button', { name: 'Import as new document', exact: true })).toBeDisabled()
    expect((await notesOnDisk()).some(note => note.title === original.title)).toBe(false)
    const invalid = join(temporary, 'invalid.rove.json')
    await writeFile(invalid, JSON.stringify({ ...original, blocks: [{ id: 'invalid-table', type: 'table', content: { type: 'tableContent', rows: 'invalid' } }] }))
    await input().setInputFiles(invalid)
    await expect(importDialog().getByRole('alert')).toContainText('invalid block data')
    await expect(importDialog().getByRole('button', { name: 'Import as new document', exact: true })).toBeDisabled()
    await input().setInputFiles(packages.html!)
    await expect(importDialog().getByLabel('Import preview')).toContainText('Original block data will be preserved.')
    await expect(importDialog().getByLabel('Selected files', { exact: true })).toHaveText('export-html.zip')
    await page!.screenshot({ path: join(artifacts, '04-import-preview.png') })
    await importDialog().getByRole('button', { name: 'Import as new document', exact: true }).click()
    await expect(importDialog()).toHaveCount(0); await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(original.title)
    const imported = (await notesOnDisk()).find(note => note.title === original.title)!
    expect(imported.id).not.toBe(original.id); expect(imported.blocks.slice(1)).toEqual(original.blocks.slice(1)); expect(imported.tags).toEqual(original.tags); expect(imported.properties).toEqual(original.properties)
    expect(JSON.stringify(imported.blocks[0])).toContain('rove-note:' + imported.id)
    expect(await readFile(join(root, assetPath))).toEqual(picture)
    await expect.poll(() => editor().locator('[data-content-type=image] img').first().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)

    const markdown = join(temporary, 'Incoming.md'), localImage = join(temporary, 'diagram.svg')
    await writeFile(localImage, picture); await writeFile(markdown, '# Imported heading\n\nHello **portable** world.\n\n![Green](images/diagram.svg)\n\n| Name | Value |\n| :' + '-'.repeat(70) + ' | ' + '-'.repeat(30) + ': |\n| Test | 7 |\n')
    await action('Import document'); await input().setInputFiles(markdown)
    await importDialog().getByLabel(en['Import as'], { exact: true }).selectOption('document')
    await expect(importDialog().getByRole('alert')).toContainText('attachments are missing')
    await expect(importDialog().getByRole('button', { name: 'Import as new document', exact: true })).toBeDisabled()
    await input().setInputFiles([markdown, localImage])
    await importDialog().getByLabel(en['Import as'], { exact: true }).selectOption('document')
    await expect(importDialog().getByLabel('Import preview')).toContainText(en['1 attachment included'])
    await importDialog().getByRole('button', { name: 'Import as new document', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Incoming')
    await expect(editor().locator('.bn-editor strong')).toContainText('portable'); await expect(editor().locator('.bn-editor table')).toContainText('Test')
    const importedMarkdown = (await notesOnDisk()).find(note => note.title === 'Incoming')!
    expect((importedMarkdown.blocks.find(block => block.type === 'table')!.content as { columnWidths: number[] }).columnWidths).toEqual([504, 216])
    expect((importedMarkdown.blocks.find(block => block.type === 'table')!.content as { rows: { cells: { props: { textAlignment: string } }[] }[] }).rows.map(row => row.cells.map(cell => cell.props.textAlignment))).toEqual([['left', 'right'], ['left', 'right']])
    await expect.poll(() => editor().locator('.bn-editor img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)

    const html = join(temporary, 'Incoming.html')
    await writeFile(html, '<html><head><title>Imported HTML</title></head><body><h2>HTML heading</h2><p>Hello <strong>HTML</strong>.</p><img src="diagram.svg" onload="window.transferScript=1"><img src="data:image/svg+xml;base64,' + picture.toString('base64') + '"><script>window.transferScript=2</script><iframe src="https://example.invalid"></iframe></body></html>')
    await action('Import document'); await input().setInputFiles([html, localImage]); await expect(importDialog().getByLabel('Import preview')).toContainText('Imported HTML')
    await importDialog().getByRole('button', { name: 'Import as new document', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Imported HTML')
    await expect(editor().locator('.bn-editor strong')).toContainText('HTML'); expect(await page!.evaluate(() => 'transferScript' in window)).toBe(false)
    await expect(editor().locator('iframe, script')).toHaveCount(0)
    await app!.close(); app = undefined; await launch(false)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Imported HTML')
    await expect(editor().locator('.bn-editor img')).toHaveCount(2)
    await expect.poll(() => editor().locator('.bn-editor img').evaluateAll(images => images.map(image => (image as HTMLImageElement).naturalWidth))).toEqual([160, 160])
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(980, 760)))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true }); await chinese.getByLabel('文档操作', { exact: true }).click()
    await chinese.locator('details[open]').getByRole('button', { name: '导出文档', exact: true }).click()
    const chineseDialog = page!.getByRole('dialog', { name: '导出文档', exact: true }); await expect(chineseDialog).toBeVisible()
    await page!.screenshot({ path: join(artifacts, '03-export-chinese-light.png') }); await chineseDialog.getByRole('button', { name: '关闭文档面板', exact: true }).click()
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(temporary, { recursive: true, force: true }) }
})
