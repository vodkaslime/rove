import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('inline PDF pages preserve native and Markdown content, undo, leases and module lifetime', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-inline-pdf-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/inline-pdf-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'docs')); await mkdir(join(root, 'media'))
  const pdf = Buffer.from(pdfFixture()), hash = createHash('sha256').update(pdf).digest('hex'), asset = `Notes/assets/${hash}/report.pdf`
  await mkdir(join(root, `Notes/assets/${hash}`), { recursive: true }); await writeFile(join(root, asset), pdf); await writeFile(join(root, 'media/report.pdf'), pdf)
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Inline PDF', createdAt: '2026-12-12T00:00:00.000Z', updatedAt: '2026-12-12T00:00:00.000Z', tags: [], properties: {}, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Read the attached report without leaving this document.', styles: {} }] },
    { id: 'report', type: 'file', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#application%2Fpdf', name: 'report.pdf', caption: 'A two-page local report.' } },
    ...Array.from({ length: 60 }, (_, i) => ({ id: 'tail-' + i, type: 'paragraph', content: [{ type: 'text', text: 'A later passage ' + i, styles: {} }] })),
  ] }
  const notePath = join(root, 'Notes/report.rove.json'); await writeFile(notePath, JSON.stringify(note))
  const markdown = '\ufeff# PDF reading\r\n\r\n![Inline](../media/report.pdf#page=2)\r\n\r\n![Reference][report]\r\n\r\n![[../media/report.pdf#page=2|320]]\r\n\r\n[report]: ../media/report.pdf#page=1\r\n'
  const markdownPath = join(root, 'docs/reading.md'); await writeFile(markdownPath, markdown)
  await writeFile(join(root, 'docs/missing.md'), '# Missing PDF\n\n![Missing](../media/missing.pdf)\n')
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const previews = () => shell().locator('[data-inline-pdf]')
  const readNote = async () => JSON.parse(await readFile(notePath, 'utf8')) as NoteDocument
  const mode = () => shell().getByLabel('Markdown view', { exact: true })
  const workers = () => page.evaluate(() => (window as unknown as { __rovePdfWorkers: number }).__rovePdfWorkers)
  const pixels = async (preview: Locator, channel: number) => {
    await preview.scrollIntoViewIfNeeded()
    const canvas = preview.locator('[data-ready=true] canvas'); await expect(canvas).toBeVisible()
    await expect.poll(() => canvas.evaluate((node, channel) => {
      const canvas = node as HTMLCanvasElement
      return canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[channel]!
    }, channel)).toBeGreaterThan(180)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(() => {
      const OriginalWorker = window.Worker, active = new Set<Worker>()
      window.Worker = class extends OriginalWorker {
        constructor(url: string | URL, options?: WorkerOptions) { super(url, options); if (options?.name === 'dsh-pdf') active.add(this) }
        terminate() { active.delete(this); super.terminate() }
      }
      Object.defineProperty(window, '__rovePdfWorkers', { get: () => active.size })
    })
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    first = false
  }
  try {
    await launch(); await pixels(previews().first(), 0); await expect.poll(workers).toBe(1)
    const original = await readFile(notePath, 'utf8')
    await previews().getByRole('button', { name: 'Next PDF page', exact: true }).click(); await pixels(previews(), 2)
    await previews().getByRole('spinbutton', { name: 'PDF page', exact: true }).fill('1')
    await previews().getByRole('spinbutton', { name: 'PDF page', exact: true }).press('Enter'); await pixels(previews(), 0)
    await previews().getByRole('spinbutton', { name: 'PDF page', exact: true }).fill('2')
    await previews().getByRole('spinbutton', { name: 'PDF page', exact: true }).press('Escape')
    await expect(previews().getByRole('spinbutton', { name: 'PDF page', exact: true })).toHaveValue('1'); await pixels(previews(), 0)
    expect(await readFile(notePath, 'utf8')).toBe(original)
    await page.screenshot({ path: join(artifacts, '01-native-dark.png') })
    await shell().locator('[data-id=tail-59] .bn-inline-content').first().scrollIntoViewIfNeeded()
    await expect(previews().locator('canvas')).toHaveCount(0); await expect.poll(workers).toBe(0); await pixels(previews(), 0)
    await shell().getByRole('button', { name: 'Attachment details', exact: true }).click()
    const details = page.getByRole('dialog', { name: 'Attachment details', exact: true })
    await details.getByRole('checkbox', { name: 'Show PDF preview', exact: true }).uncheck()
    await details.getByRole('button', { name: 'Apply attachment details', exact: true }).click()
    await expect(previews()).toHaveCount(0)
    await expect.poll(workers).toBe(0)
    await expect.poll(async () => (await readNote()).blocks.find(block => block.id === 'report')!.props?.showPreview).toBe(false)
    await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+z'); await pixels(previews(), 0)
    await shell().getByRole('button', { name: 'Preview attachment', exact: true }).click()
    await expect(page.locator('[data-pdf-preview] canvas')).toHaveCount(2)
    await page.getByRole('button', { name: 'Files', exact: true }).click()
    await shell().getByRole('button', { name: 'Attachment details', exact: true }).click()
    const green = Buffer.from(pdf.toString('latin1').replace('0.9 0.1 0.1 rg', '0.1 0.9 0.1 rg'), 'latin1')
    await details.locator('input[type=file]').setInputFiles({ name: 'replacement.pdf', mimeType: 'application/pdf', buffer: green })
    await expect(details.getByRole('textbox', { name: 'Display name', exact: true })).toHaveValue('replacement.pdf')
    await details.getByRole('button', { name: 'Apply attachment details', exact: true }).click(); await pixels(previews(), 1)
    await expect.poll(async () => (await readNote()).blocks.find(block => block.id === 'report')!.props?.name).toBe('replacement.pdf')
    await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+z'); await pixels(previews(), 0)
    await shell().locator('[data-id=tail-59] .bn-inline-content').first().scrollIntoViewIfNeeded()
    await expect(previews().locator('canvas')).toHaveCount(0)
    await rm(join(root, asset)); await previews().scrollIntoViewIfNeeded()
    await expect(previews()).toContainText('This PDF could not be loaded.')
    await expect(shell().getByText('This attachment could not be loaded or its format is not supported.', { exact: true })).toHaveCount(0)
    await writeFile(join(root, asset), pdf)
    await previews().getByRole('button', { name: 'Retry PDF preview', exact: true }).click(); await pixels(previews(), 0)
    await expect(shell().getByRole('link', { name: 'Save attachment copy', exact: true })).toBeVisible()
    await shell().getByLabel('Document actions', { exact: true }).click(); await shell().getByRole('button', { name: 'Open source editor', exact: true }).click()
    await openSourceFile(page, 'docs/reading.md'); await mode().selectOption('live'); await mode().focus()
    await expect(previews()).toHaveCount(3); await pixels(previews().nth(0), 2); await pixels(previews().nth(1), 0); await pixels(previews().nth(2), 2)
    await previews().nth(0).scrollIntoViewIfNeeded(); await previews().nth(0).getByRole('button', { name: 'Previous PDF page', exact: true }).click(); await pixels(previews().nth(0), 0)
    expect(await readFile(markdownPath, 'utf8')).toBe(markdown)
    await page.screenshot({ path: join(artifacts, '02-markdown-dark.png') })
    await mode().selectOption('source'); await expect(previews()).toHaveCount(0)
    await mode().selectOption('live'); await mode().focus(); await pixels(previews().first(), 2)
    await openSourceFile(page, 'docs/missing.md'); await mode().selectOption('live'); await mode().focus()
    await expect(previews()).toContainText('This PDF could not be loaded.')
    await writeFile(join(root, 'media/missing.pdf'), Buffer.from('invalid PDF bytes'))
    await previews().getByRole('button', { name: 'Retry PDF preview', exact: true }).click()
    await expect(previews()).toContainText('This PDF could not be loaded.')
    await writeFile(join(root, 'media/missing.pdf'), await readFile(resolve('tests/fixtures/inline-password.pdf')))
    await previews().getByRole('button', { name: 'Retry PDF preview', exact: true }).click()
    await expect(previews()).toContainText('This PDF requires a password.')
    await writeFile(join(root, 'media/missing.pdf'), pdf)
    await previews().getByRole('button', { name: 'Retry PDF preview', exact: true }).click(); await pixels(previews(), 0)
    await openSourceFile(page, 'docs/reading.md'); await mode().focus(); await pixels(previews().first(), 2)
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect(page.locator('[data-inline-pdf]')).toHaveCount(0)
    await expect.poll(workers).toBe(0)
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await mode().focus(); await pixels(previews().first(), 2)
    await app!.close(); app = undefined; await launch(); await mode().focus(); await pixels(previews().first(), 2)
    expect(await readFile(markdownPath, 'utf8')).toBe(markdown); expect(await readFile(join(root, asset))).toEqual(pdf)
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }))
    const translated = page.locator('[data-inline-pdf]').first(); await translated.scrollIntoViewIfNeeded()
    await expect(translated.getByRole('spinbutton', { name: 'PDF 页码', exact: true })).toHaveValue('2')
    await pixels(translated, 2)
    const rect = (await translated.boundingBox())!; expect(rect.x).toBeGreaterThanOrEqual(0); expect(rect.x + rect.width).toBeLessThanOrEqual(520)
    expect(await translated.locator(':scope > div').first().evaluate(node => node.getBoundingClientRect().height)).toBeLessThanOrEqual(36)
    await translated.getByRole('button', { name: 'PDF 上一页', exact: true }).click(); await pixels(translated, 0)
    await page.screenshot({ path: join(artifacts, '03-chinese-light-narrow.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ nativeReadingWithoutWrites: true, inlineReferenceWiki: true, exactMarkdown: true, replacementUndo: true, offscreenRelease: true, realWorkerTermination: true, missingCorruptPasswordRetry: true, moduleRestart: true, appRestart: true, narrowWidth: rect.width, errors, consoleErrors }, null, 2))
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
