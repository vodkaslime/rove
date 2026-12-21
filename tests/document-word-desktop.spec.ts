import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentReferences } from '../packages/editor/src/shared/document-links.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { documentText, type DocumentBlock, type NoteDocument } from '../packages/editor/src/shared/document.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('Word imports rich editable content after review, keeps exact media and local links, and survives autosave and restart', async () => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-word-import-')), root = join(temporary, 'workspace'), profile = join(temporary, 'profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(profile); await mkdir(join(root, 'Notes'), { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const fixture = resolve('tests/fixtures/word-import/word-field-guide.docx'), original = await readFile(fixture), picture = await readFile('tests/fixtures/word-import/word-picture.png')
  const id = crypto.randomUUID(), now = new Date().toISOString()
  await writeFile(join(root, 'Notes/start.rove.json'), JSON.stringify({ format: 'rove-document', schemaVersion: 1, id, title: 'Starting note', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [{ id: 'start', type: 'paragraph', content: [{ type: 'text', text: 'Keep this original.', styles: {} }] }] }))
  let app: ElectronApplication | undefined, page!: Page, chinese = false
  const errors: string[] = [], requests: string[] = [], results: Record<string, unknown> = {}
  const t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const editor = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const action = async (key: keyof typeof zh) => { await editor().getByLabel(t('Document actions'), { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name: t(key), exact: true }).click() }
  const dialog = () => page.getByRole('dialog', { name: t('Import document'), exact: true })
  const select = async (path: string) => { await dialog().getByLabel(t('Document and attachments'), { exact: true }).setInputFiles(path); await expect(dialog().getByRole('button', { name: t('Import as new document'), exact: true })).toBeEnabled({ timeout: 30000 }) }
  const disk = async () => Object.fromEntries(await Promise.all((await readdir(join(root, 'Notes'), { recursive: true })).sort().map(async name => { try { return [name, (await readFile(join(root, 'Notes', name))).toString('base64')] } catch { return [name, '<directory>'] } })))
  const notes = async () => Promise.all((await readdir(join(root, 'Notes'))).filter(path => path.endsWith('.rove.json')).map(async path => ({ path, note: JSON.parse(await readFile(join(root, 'Notes', path), 'utf8')) as NoteDocument })))
  const launch = async (fresh: boolean) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('request', request => { if (/https?:/.test(request.url()) && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(request.url())) requests.push(request.url()) })
    await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    if (fresh) { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
    await expect(editor()).toBeVisible()
  }
  const flat = (blocks: DocumentBlock[]): DocumentBlock[] => blocks.flatMap(block => [block, ...flat(block.children ?? [])])
  try {
    await launch(true)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Starting note')
    const before = await disk()
    await page.evaluate(() => {
      const active = new Set<string>(), create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL)
      URL.createObjectURL = blob => { const url = create(blob); active.add(url); return url }
      URL.revokeObjectURL = url => { active.delete(url); revoke(url) }
      Reflect.set(window, 'importPreviewUrls', active)
    })
    const urls = () => page.evaluate(() => [...Reflect.get(window, 'importPreviewUrls')] as string[])
    await action('Import document'); await select(fixture)
    const preview = () => dialog().getByLabel(t('Import preview'), { exact: true })
    await expect(preview().getByRole('heading', { name: 'Word field guide', exact: true })).toBeVisible()
    await expect(preview().getByRole('cell', { name: 'Alpha', exact: true })).toBeAttached()
    await expect(preview().locator('strong').filter({ hasText: 'bold finding' })).toBeVisible()
    await expect(preview().locator('em').filter({ hasText: 'careful emphasis' })).toBeVisible()
    await expect.poll(() => preview().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(preview()).toContainText('A real Writer footnote with supporting details.')
    await expect(preview().locator('[contenteditable=true]')).toHaveCount(0)
    expect(await disk()).toEqual(before)
    await page.screenshot({ path: join(evidence, 'word-preview-dark.png') })
    const firstUrls = await urls(); expect(firstUrls.length).toBeGreaterThan(0)
    const replacement = join(temporary, 'replacement.md'); await writeFile(replacement, '# Replacement preview\n\nOnly this content.\n')
    await select(replacement); await expect(preview()).toContainText('Only this content.')
    await expect.poll(urls).toEqual([])
    const remote = join(temporary, 'remote.md'); await writeFile(remote, '# Remote preview\n\n![Remote image](https://example.invalid/never-fetch.png)\n')
    await select(remote); await expect(preview()).toContainText('Remote preview')
    await expect(preview().locator('img[src^="http"]')).toHaveCount(0)
    await preview().getByRole('heading', { name: 'Remote preview', exact: true }).click()
    expect(requests).toEqual([])
    await select(fixture); await expect.poll(() => preview().locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await dialog().getByRole('button', { name: t('Cancel'), exact: true }).click(); await expect.poll(urls).toEqual([])
    expect(await disk()).toEqual(before)
    // Cancellation during asynchronous file preparation never publishes late data.
    await action('Import document')
    await dialog().getByLabel(t('Document and attachments'), { exact: true }).setInputFiles(fixture)
    await dialog().getByRole('button', { name: t('Cancel'), exact: true }).click()
    await expect(dialog()).toHaveCount(0); expect(await disk()).toEqual(before)
    await action('Import document')
    const invalid = join(temporary, 'invalid.docx'); await writeFile(invalid, 'corrupt file')
    await dialog().getByLabel(t('Document and attachments'), { exact: true }).setInputFiles(invalid)
    await expect(dialog().getByRole('alert')).toContainText('unencrypted .docx copy')
    await select(fixture)
    const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config)); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(win => win.evaluate(win => { win.setMinimumSize(640, 600); win.setSize(700, 900) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(700)
    await expect(preview()).toContainText(t('Preview only. No document or attachments are saved until you import. Remote media is not loaded here.'))
    expect(await dialog().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, 'word-preview-chinese-light.png') })
    await dialog().getByRole('button', { name: t('Import as new document'), exact: true }).click()
    await expect(dialog()).toHaveCount(0)
    await expect(editor().getByRole('textbox', { name: t('Document title'), exact: true })).toHaveValue('word-field-guide')
    const imported = (await notes()).find(item => item.note.id !== id)!
    expect(imported).toBeTruthy(); expect(JSON.stringify(imported.note)).not.toContain('ROVEANCHOR')
    const blocks = flat(imported.note.blocks), image = blocks.find(block => block.type === 'image')!, asset = documentAsset(String(image.props?.url))!
    expect(await readFile(join(root, asset.path))).toEqual(picture)
    expect(blocks.some(block => block.type === 'table')).toBe(true)
    expect(blocks.some(block => block.type === 'bulletListItem' && block.children?.length)).toBe(true)
    const references = documentReferences(imported.note.blocks)
    expect(references.length).toBeGreaterThanOrEqual(5)
    for (const reference of references) { expect(reference.documentId).toBe(imported.note.id); expect(blocks.some(block => block.id === reference.blockId)).toBe(true) }
    expect(references.some(reference => reference.blockId === image.id)).toBe(true)
    expect(references.some(reference => reference.blockId === blocks.find(block => block.type === 'table')!.id)).toBe(true)
    expect(JSON.stringify(imported.note)).toContain('https://example.com/guide')
    results.imported = imported; results.references = references
    const heading = blocks.find(block => block.type === 'heading' && documentText([block]) === 'Word field guide')!
    await editor().getByRole('link', { name: 'Back to overview', exact: true }).click()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe(heading.id)
    const footnote = blocks.find(block => documentText([{ ...block, children: [] }]).includes('A real Writer footnote'))!
    await editor().getByRole('link', { name: '[1]', exact: true }).click()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('[data-id]')?.getAttribute('data-id'))).toBe(footnote.id)
    const last = editor().locator('[data-content-type=paragraph]').filter({ hasText: 'Final paragraph for autosave.' }).locator('[contenteditable], .bn-inline-content').first()
    await last.click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Saved automatically after Word import.')
    await expect.poll(async () => documentText(JSON.parse(await readFile(join(root, 'Notes', imported.path), 'utf8')).blocks)).toContain('Saved automatically after Word import.')
    await app!.close(); app = undefined; await launch(false)
    await expect(editor()).toContainText('Saved automatically after Word import.')
    await expect.poll(() => editor().locator('[data-content-type=image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await page.screenshot({ path: join(evidence, 'word-imported-restarted.png') })
    for (const format of ['html', 'markdown']) {
      await action('Export document'); const exportDialog = page.getByRole('dialog', { name: t('Export document'), exact: true }), path = join(evidence, 'word-' + format + '.zip')
      await exportDialog.getByLabel(t('Export format'), { exact: true }).selectOption(format)
      await app!.browserWindow(page).then(win => win.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), path))
      await exportDialog.getByRole('button', { name: t('Download package'), exact: true }).click()
      await expect(exportDialog.getByRole('status')).toContainText(t('The document package is ready. Your original document is unchanged.'))
      await expect.poll(async () => { try { return (await readFile(path)).length } catch { return 0 } }).toBeGreaterThan(100)
      const files = readDocumentArchive(await readFile(path))
      expect(Object.values(files).some(bytes => Buffer.from(bytes).equals(picture))).toBe(true)
      const content = Buffer.from(files[format === 'html' ? 'document.html' : 'document.md']!).toString()
      expect(content).toContain('A real Writer footnote'); expect(content).toContain('Saved automatically after Word import.')
      await exportDialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    }
    await action('Export document')
    await page.getByRole('dialog', { name: t('Export document'), exact: true }).getByLabel(t('Export format'), { exact: true }).selectOption('site')
    const siteDialog = page.getByRole('dialog', { name: t('Export document'), exact: true }), sitePath = join(evidence, 'word-site.zip')
    await app!.browserWindow(page).then(win => win.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), sitePath))
    await siteDialog.getByRole('button', { name: t('Download reading website'), exact: true }).click()
    await expect(siteDialog.getByRole('status')).toContainText(t('The document package is ready. Your original document is unchanged.'))
    await expect.poll(async () => { try { return (await readFile(sitePath)).length } catch { return 0 } }).toBeGreaterThan(100)
    const siteFiles = readDocumentArchive(await readFile(sitePath))
    expect(Object.values(siteFiles).some(bytes => Buffer.from(bytes).equals(picture))).toBe(true)
    expect(Object.values(siteFiles).map(bytes => Buffer.from(bytes).toString()).join('\n')).not.toContain('ROVEANCHOR')
    await siteDialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    const extracted = join(temporary, 'reading-site')
    for (const [path, bytes] of Object.entries(siteFiles)) { await mkdir(dirname(join(extracted, path)), { recursive: true }); await writeFile(join(extracted, path), bytes) }
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(extracted, 'index.html'))
    const reader = await opened; reader.on('pageerror', error => errors.push(error.message)); reader.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()) })
    await expect(reader.getByRole('heading', { name: 'Word field guide', exact: true })).toBeVisible()
    expect(await reader.evaluate(() => 'rove' in window)).toBe(false)
    await expect.poll(() => reader.locator('img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await reader.getByRole('link', { name: 'Back to overview', exact: true }).click()
    await expect(reader.locator(':target')).toHaveText('Word field guide')
    await reader.getByRole('link', { name: 'Picture bookmark', exact: true }).click()
    await expect(reader.locator('img:target')).toBeVisible()
    await reader.getByRole('link', { name: 'Table bookmark', exact: true }).click()
    await expect(reader.locator(':target')).toContainText('Alpha')
    await reader.getByRole('link', { name: '[1]', exact: true }).click()
    await expect(reader.locator(':target')).toContainText('A real Writer footnote')
    await reader.screenshot({ path: join(evidence, 'word-independent-site.png'), fullPage: true })
    expect(await readFile(fixture)).toEqual(original)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(requests).toEqual([]); expect(errors).toEqual([])
    results.originalUnchanged = true; results.externalRequests = requests; results.errors = errors
  } finally {
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ ...results, errors, requests }, null, 2))
    if (app) { await page!.screenshot({ path: join(evidence, 'last-screen.png') }).catch(() => {}); await app.close() }
    await rm(temporary, { recursive: true, force: true })
  }
})
