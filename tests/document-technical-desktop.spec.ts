import { en } from '../packages/runtime/src/i18n/en.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json')), run = promisify(execFile)
const formula = '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}'
const diagram = 'flowchart LR\n  Source[Local source] --> Editor[编辑器]\n  Editor --> Disk[Saved locally]'

test('technical writing renders, edits, undoes and restores formulas and diagrams with portable source and readable exports', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-technical-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json'), path = join(root, 'Notes/technical.rove.json')
  const artifacts = resolve('.artifacts/document-technical-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Technical notebook', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: ['math', 'diagram', 'inline', 'tail'].map(id => ({ id, type: 'paragraph', content: [] })) }
  await writeFile(path, JSON.stringify(original))
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = [], requests: string[] = [], startupMilliseconds: number[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const block = (id: string) => editor().locator('[data-id="' + id + '"]').first()
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const notes = async () => Promise.all((await readdir(join(root, 'Notes'))).filter(file => file.endsWith('.rove.json')).map(async file => JSON.parse(await readFile(join(root, 'Notes', file), 'utf8')) as NoteDocument))
  const action = async (label: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name: label, exact: true }).click() }
  const launch = async () => {
    const started = Date.now()
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-14000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('request', request => { if (request.url().includes('technical-fixture.invalid')) requests.push(request.url()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    startupMilliseconds.push(Date.now() - started)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor()).toBeVisible(); await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue(original.title)
  }
  const insert = async (id: string, name: string) => {
    await block(id).locator('.bn-inline-content').click(); await page.keyboard.type('/' + name)
    await expect(page.locator('.bn-suggestion-menu')).toBeVisible(); await page.keyboard.press('Enter')
  }
  const download = async (format: 'markdown' | 'html' | 'pdf') => {
    await action('Export document'); const dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
    await dialog.getByLabel('Export format', { exact: true }).selectOption(format)
    const path = join(artifacts, 'technical.' + (format === 'pdf' ? 'pdf' : format + '.zip'))
    await rm(path, { force: true })
    const win = await app!.browserWindow(page)
    await win.evaluate((window, path) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, path)
    await dialog.getByRole('button', { name: format === 'pdf' ? 'Export PDF' : 'Download package', exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText(format === 'pdf' ? 'PDF is ready' : 'package is ready', { timeout: 60000 })
    await expect.poll(async () => {
      try {
        const bytes = await readFile(path)
        if (format === 'pdf') return bytes.subarray(-128).toString().includes('%%EOF')
        return !!readDocumentArchive(new Uint8Array(bytes))['document.rove.json']
      } catch { return false }
    }).toBe(true)
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    return path
  }
  try {
    await launch()
    await insert('math', 'math formula')
    await block('math').getByLabel('Formula source', { exact: true }).fill(formula)
    await expect(block('math').locator('.katex-display')).toBeVisible()
    await block('math').getByRole('button', { name: 'Done', exact: true }).click()
    await insert('diagram', 'mermaid')
    await block('diagram').getByLabel('Diagram source', { exact: true }).fill(diagram)
    await expect(block('diagram').locator('[data-technical-preview] svg')).toBeVisible({ timeout: 15000 })
    await expect(block('diagram').locator('svg')).toContainText('编辑器')
    await block('diagram').getByRole('button', { name: 'Done', exact: true }).click()
    await insert('inline', 'inline formula')
    const inline = page.getByRole('dialog', { name: 'Inline formula', exact: true })
    await page.evaluate(() => window.getSelection()?.removeAllRanges())
    await inline.getByLabel('Formula source', { exact: true }).click()
    await expect(inline.getByLabel('Formula source', { exact: true })).toBeFocused()
    await page.keyboard.type('E=mc^2')
    await inline.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(block('inline').locator('[data-inline-formula] .katex')).toBeVisible()
    await expect.poll(async () => (await disk()).blocks.find(block => block.id === 'math')?.props?.source).toBe(formula)
    await expect.poll(async () => (await disk()).blocks.find(block => block.id === 'diagram')?.props?.source).toBe(diagram)
    await expect.poll(async () => JSON.stringify((await disk()).blocks.find(block => block.id === 'inline')?.content)).toContain('E=mc^2')
    await page.screenshot({ path: join(artifacts, '01-technical-dark.png') })

    await block('math').getByRole('button', { name: 'Edit formula', exact: true }).click()
    await block('math').getByLabel('Formula source', { exact: true }).fill('x^2 + y^2')
    await expect.poll(async () => (await disk()).blocks.find(block => block.id === 'math')?.props?.source).toBe('x^2 + y^2')
    await block('math').getByRole('button', { name: 'Done', exact: true }).click()
    await page.keyboard.press('Control+z')
    await expect.poll(async () => (await disk()).blocks.find(block => block.id === 'math')?.props?.source).toBe(formula)
    await expect(block('math').locator('.katex-display')).toBeVisible()

    await block('math').getByRole('button', { name: 'Edit formula', exact: true }).click()
    await block('math').getByLabel('Formula source', { exact: true }).fill('\\frac{incomplete')
    await expect(block('math').getByRole('alert')).toContainText('Your source is retained')
    await expect.poll(async () => (await disk()).blocks.find(block => block.id === 'math')?.props?.source).toBe('\\frac{incomplete')
    await block('math').getByRole('button', { name: 'Done', exact: true }).click()

    await block('diagram').getByRole('button', { name: 'Edit diagram', exact: true }).click()
    for (const [source, label] of [
      ['sequenceDiagram\n  Developer->>Editor: Retain source\n  Editor-->>Developer: Saved', 'Retain source'],
      ['classDiagram\n  class Notebook {\n    +String title\n    +save()\n  }', 'Notebook'],
      ['erDiagram\n  NOTE ||--o{ ASSET : contains', 'contains'],
    ]) {
      await block('diagram').getByLabel('Diagram source', { exact: true }).fill(source)
      await expect(block('diagram').locator('[data-technical-preview]')).toHaveAttribute('aria-busy', 'false')
      await expect(block('diagram').locator('svg')).toContainText(label)
    }
    await block('diagram').getByLabel('Diagram source', { exact: true }).fill('not a Mermaid diagram')
    await expect(block('diagram').getByRole('alert')).toContainText('Your source is retained')
    await expect.poll(async () => (await disk()).blocks.find(block => block.id === 'diagram')?.props?.source).toBe('not a Mermaid diagram')
    await block('diagram').getByLabel('Diagram source', { exact: true }).fill('flowchart LR\n A@{ img: "https://technical-fixture.invalid/image.svg" }')
    await expect(block('diagram').getByRole('alert')).toBeVisible()
    await block('diagram').getByRole('button', { name: 'Done', exact: true }).click()
    await app!.close(); app = undefined; await launch()
    await expect(block('math').getByRole('alert')).toContainText('Your source is retained')
    await block('math').getByRole('button', { name: 'Edit formula', exact: true }).click()
    await expect(block('math').getByLabel('Formula source', { exact: true })).toHaveValue('\\frac{incomplete')
    await block('math').getByLabel('Formula source', { exact: true }).fill(formula)
    await expect(block('math').locator('.katex-display')).toBeVisible()
    await block('math').getByRole('button', { name: 'Done', exact: true }).click()
    await expect(block('diagram').getByRole('alert')).toContainText('Your source is retained')
    await block('diagram').getByRole('button', { name: 'Edit diagram', exact: true }).click()
    await block('diagram').getByLabel('Diagram source', { exact: true }).fill(diagram)
    await expect(block('diagram').locator('svg')).toBeVisible()
    await block('diagram').getByRole('button', { name: 'Done', exact: true }).click()
    await action('Reading mode')
    await expect(editor().getByRole('button', { name: 'Edit diagram', exact: true })).toHaveCount(0)
    await expect(block('inline').getByRole('button', { name: 'Edit inline formula', exact: true })).toHaveCount(0)
    await expect(block('inline').locator('.katex')).toBeVisible()
    await action('Edit document')
    await action('Open in other pane')
    await expect(editor().locator('[data-technical-block=mermaid] svg')).toHaveCount(2)
    await expect.poll(() => editor().locator('[data-technical-block=mermaid] [id]').evaluateAll(nodes => new Set(nodes.map(node => node.id)).size === nodes.length)).toBe(true)
    await editor().getByRole('button', { name: 'Close editor pane', exact: true }).last().click()
    await block('diagram').locator('figure').hover()
    await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Duplicate block', exact: true }).click()
    await expect(editor().locator('[data-technical-block=mermaid] svg')).toHaveCount(2)
    await page.keyboard.press('Control+z')
    await expect(editor().locator('[data-technical-block=mermaid]')).toHaveCount(1)
    await expect.poll(async () => (await disk()).blocks.filter(block => block.type === 'mermaid').length).toBe(1)

    const before = (await disk()).blocks
    const exports: Record<string, string> = {}
    for (const format of ['markdown', 'html'] as const) {
      const archive = readDocumentArchive(new Uint8Array(await readFile(await download(format))))
      const text = new TextDecoder().decode(archive['document.' + (format === 'html' ? 'html' : 'md')])
      expect(text).not.toContain('\ufffc')
      exports[format] = join(root, 'Technical.' + (format === 'html' ? 'html' : 'md')); await writeFile(exports[format]!, text)
      expect(JSON.parse(new TextDecoder().decode(archive['document.rove.json'])).blocks).toEqual(before)
      if (format === 'markdown') { expect(text).toContain('$$\n' + formula + '\n$$'); expect(text).toContain('```mermaid\n' + diagram); expect(text).toContain('$E=mc^2$') }
      else { expect(text).toContain('data-rove-technical="mermaid"'); expect(text).toContain('<svg'); expect(text).toContain('data-rove-inline-math') }
    }
    const pdf = await download('pdf'), pdfText = (await run('pdftotext', ['-layout', pdf, '-'])).stdout
    expect(pdfText).toContain('Saved locally'); expect(pdfText).toContain('Technical notebook')
    await run('pdftoppm', ['-f', '1', '-singlefile', '-scale-to', '1200', '-png', pdf, join(artifacts, '02-technical-pdf')])
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const window = new BrowserWindow({ show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void window.loadFile(path) }, exports.html!)
    const consumer = await opened
    await expect(consumer.locator('figure[data-rove-technical=mermaid] svg')).toBeVisible()
    await expect(consumer.locator('.katex')).toHaveCount(2)
    expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await consumer.evaluate(() => document.fonts.ready)
    const fonts = await consumer.evaluate(() => [...document.fonts].map(font => ({ family: font.family, status: font.status })))
    await writeFile(join(artifacts, 'export-fonts.json'), JSON.stringify(fonts, null, 2))
    expect(fonts.some(font => font.family.replace(/['"]/g, '') === 'KaTeX_Main' && font.status === 'loaded')).toBe(true)
    await consumer.screenshot({ path: join(artifacts, '03-independent-html.png') })
    await consumer.close()

    for (const format of ['markdown', 'html'] as const) {
      const previous = new Set((await notes()).map(note => note.id))
      await action('Import document'); const dialog = page.getByRole('dialog', { name: 'Import document', exact: true })
      await dialog.getByLabel('Document and attachments', { exact: true }).setInputFiles(exports[format]!)
      if (format === 'markdown') await dialog.getByLabel(en['Import as'], { exact: true }).selectOption('document')
      await expect(dialog.getByLabel('Import preview')).toContainText('E=mc^2')
      await dialog.getByRole('button', { name: 'Import as new document', exact: true }).click()
      await expect(dialog).toHaveCount(0)
      await expect.poll(async () => (await notes()).filter(note => note.id !== original.id && note.blocks.some(block => block.type === 'mermaid')).length).toBe(format === 'markdown' ? 1 : 2)
      const imported = (await notes()).find(note => !previous.has(note.id))!
      expect(imported.blocks.find(block => block.type === 'math')?.props?.source).toBe(formula)
      expect(imported.blocks.find(block => block.type === 'mermaid')?.props?.source).toBe(diagram)
      expect(JSON.stringify(imported.blocks)).toContain('"type":"roveInlineMath"')
      await expect(editor().locator('[data-technical-block=mermaid] svg')).toBeVisible()
    }
    expect((await disk()).blocks).toEqual(before)
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.setMinimumSize(320, 360); window.setContentSize(980, 740) })
    const localized = page.getByRole('region', { name: '文档编辑器', exact: true })
    await expect(localized.getByRole('button', { name: '编辑图表', exact: true })).toBeVisible()
    await expect(localized.locator('[data-technical-preview=mermaid][aria-busy=false] svg')).toBeVisible()
    await page.screenshot({ path: join(artifacts, '04-technical-chinese-light.png') })
    await writeFile(join(artifacts, 'startup-timings.json'), JSON.stringify({ startupMilliseconds, note: 'Scoped fixture timings; not a general startup benchmark.' }, null, 2))
    expect(requests).toEqual([]); expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page! && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, requests, stderr }, null, 2))
    await writeFile(join(artifacts, 'failure-documents.json'), JSON.stringify(await notes(), null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
