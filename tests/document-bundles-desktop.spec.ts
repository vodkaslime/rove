import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { moduleAction } from './workbench-actions.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { decodeDocumentBundle } from '../packages/editor/src/shared/document-bundle.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { existsSync, readdirSync } from 'node:fs'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('linked bundles migrate cyclic native/Markdown notes and attachments into another workspace with working navigation', async () => {
  test.setTimeout(300000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-linked-bundles-')), artifacts = await mkdtemp(resolve('.artifacts/linked-bundles-desktop-'))
  let root = join(temporary, 'source'), profile = join(root, '.profile'), settings = join(profile, 'settings.json'), fresh = true
  const put = async (path: string, value: string | Buffer) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), value) }
  const prepare = async () => { await mkdir(profile, { recursive: true }); await mkdir(join(root, 'Notes')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })) }
  await prepare()
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70"><rect width="120" height="70" fill="#54a5b8"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/picture.svg', id = crypto.randomUUID(), now = new Date().toISOString()
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Portable collection', createdAt: now, updatedAt: now, tags: ['sample'], properties: { Language: 'English' }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'A connected collection. ', styles: { bold: true } }, { type: 'link', href: documentLink({ documentId: libraryFileId('Notes/linked.md'), blockId: 'linked' }), content: [{ type: 'text', text: 'Read linked note', styles: {} }] }] },
    { id: 'picture', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'picture.svg', alt: 'Local diagram', previewWidth: 120 } },
  ] }
  const markdown = '\ufeff---\r\ntags: [portable] # preserve this comment\r\n---\r\n# Linked\r\n\r\n[Back to collection](' + documentLink({ documentId: id, blockId: 'intro' }) + ')\r\n\r\n[[Third|Next note]]\r\n\r\n![Local diagram](assets/' + asset.split('/').at(-2) + '/picture.svg)\r\n'
  const third = '# Third\n\n[[Linked]]\n\n[Remote](https://example.invalid/remote.md)\n'
  await put('Notes/root.rove.json', JSON.stringify(native)); await put('Notes/linked.md', markdown); await put('Notes/third.md', third); await put(asset, bytes)
  let app: ElectronApplication | undefined, page!: Page, stderr = ''
  const errors: string[] = [], remoteRequests: string[] = [], pids: number[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true }), source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const action = async (name: string, markdown = false) => { const region = markdown ? source() : editor(); await region.getByLabel(markdown ? 'Editor actions' : 'Document actions', { exact: true }).click(); await region.getByRole('button', { name, exact: true }).click() }
  const launch = async () => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-16000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('request', request => { if (request.url().includes('example.invalid')) remoteRequests.push(request.url()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (fresh) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); fresh = false
    await expect(page.getByRole('button', { name: 'Switch document', exact: true })).toBeVisible()
  }
  const exportPreview = async (markdown = false) => {
    await action('Export document', markdown)
    let dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
    await expect(dialog.getByLabel('Export format', { exact: true })).toBeEnabled()
    await dialog.getByLabel('Export format', { exact: true }).selectOption('bundle')
    await expect(dialog.getByLabel('Included documents', { exact: true })).toContainText('3 documents included')
    await expect(dialog.getByRole('button', { name: 'Download bundle', exact: true })).toBeEnabled()
    return dialog
  }
  const download = async (file: string, markdown = false) => {
    const dialog = await exportPreview(markdown), win = await app!.browserWindow(page)
    await win.evaluate((window, file) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(file)) }, file)
    await dialog.getByRole('button', { name: 'Download bundle', exact: true }).click(); await expect(dialog.getByRole('status')).toContainText('package is ready')
    await expect.poll(async () => { try { return (await readFile(file)).length } catch { return 0 } }).toBeGreaterThan(500)
    await page.screenshot({ path: join(artifacts, markdown ? '02-markdown-bundle.png' : '01-native-bundle.png') })
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    return (await decodeDocumentBundle(readDocumentArchive(new Uint8Array(await readFile(file)))))!
  }
  const importedFolders = async () => (await readdir(join(root, 'Notes'))).filter(name => name.startsWith('Imported-')).sort()
  const importPackage = async (file: string, markdown = false) => {
    await action('Import document', markdown)
    const dialog = page.getByRole('dialog', { name: 'Import document', exact: true })
    await dialog.getByLabel('Document and attachments', { exact: true }).setInputFiles(file)
    await expect(dialog.getByLabel('Included documents', { exact: true })).toContainText('3 documents included')
    await dialog.getByRole('button', { name: 'Import linked documents', exact: true }).click(); await expect(dialog).toHaveCount(0)
  }
  try {
    await launch(); await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
    let dialog = await exportPreview()
    await put('Notes/third.md', third + '\nChanged after preview.\n')
    await dialog.getByRole('button', { name: 'Download bundle', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('changed')
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click(); await put('Notes/third.md', third)
    dialog = await exportPreview(); await put(asset, Buffer.alloc(bytes.length, 65))
    await dialog.getByRole('button', { name: 'Download bundle', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('attachment has changed')
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click(); await put(asset, bytes)
    const nativeZip = join(temporary, 'native-bundle.zip'), mdZip = join(temporary, 'markdown-bundle.zip')
    const nativePackage = await download(nativeZip)
    expect(nativePackage.notes.length).toBe(3); expect(nativePackage.assets.size).toBe(1); expect(nativePackage.notes.find(note => note.kind === 'markdown' && note.path.endsWith('linked.md'))!.source).toBe(markdown)
    await editor().locator('[data-id="intro"] a').click(); await expect(source()).toBeVisible()
    const mdPackage = await download(mdZip, true); expect(mdPackage.root).toBe('Notes/linked.md')
    expect(await readFile(join(root, 'Notes/root.rove.json'), 'utf8')).toBe(JSON.stringify(native)); expect(await readFile(join(root, 'Notes/linked.md'), 'utf8')).toBe(markdown); expect(await readFile(join(root, asset))).toEqual(bytes)
    await app!.close(); app = undefined
    root = join(temporary, 'destination'); profile = join(root, '.profile'); settings = join(profile, 'settings.json'); fresh = true; await prepare(); await launch()
    await importPackage(nativeZip)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
    const folder = (await importedFolders())[0]!, importedPath = 'Notes/' + folder + '/Notes/root.rove.json', imported = JSON.parse(await readFile(join(root, importedPath), 'utf8')) as NoteDocument
    expect(imported.id).not.toBe(id); expect(imported.tags).toEqual(native.tags); expect(imported.properties).toEqual(native.properties)
    expect(await readFile(join(root, 'Notes', folder, asset))).toEqual(bytes)
    await expect.poll(() => editor().locator('.bn-editor img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await editor().locator('[data-id="intro"] a').click(); await expect(source()).toBeVisible()
    const linkedText = await readFile(join(root, 'Notes', folder, 'Notes/linked.md'), 'utf8')
    expect(linkedText).toBe(markdown.replace('rove-note:' + id, 'rove-note:' + imported.id).replace('[[Third|', '[[./third.md|'))
    await expect.poll(() => source().getByRole('img', { name: 'Local diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await source().locator('[data-markdown-wiki]').click({ modifiers: ['Control'] }); await expect(source().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('# Third')
    await source().locator('[data-markdown-wiki]').click({ modifiers: ['Control'] }); await expect(source().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('# Linked')
    await source().locator('[data-markdown-link]').filter({ hasText: 'Back to collection' }).click({ modifiers: ['Control'] })
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
    await page.screenshot({ path: join(artifacts, '03-imported-collection.png') })
    await importPackage(mdZip)
    await expect(source()).toBeVisible(); await expect(source().getByRole('textbox', { name: 'Editor text', exact: true })).toContainText('# Linked')
    expect((await importedFolders()).length).toBe(2)
    expect(await readFile(join(root, importedPath), 'utf8')).toBe(JSON.stringify(imported, null, 2) + '\n')
    await app!.close(); app = undefined
    // Leave an actual durable partial import through the original Host owner,
    // then exercise its recovery entry in a newly started desktop application.
    const runtime = await createDesktopRuntime({ rootDir: root, profile: null, dataHome: join(temporary, 'recovery-host') }), beforeRecovery = new Set(await importedFolders())
    try {
      const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve())
      const upload = await runtime.ctx.attachments.saveFile({ data: await readFile(nativeZip), name: 'collection.zip' })
      const partial = await repo.importBundle(upload, 'Notes', () => {
        if (readdirSync(join(root, 'Notes')).some(folder => !beforeRecovery.has(folder) && folder.startsWith('Imported-') && existsSync(join(root, 'Notes', folder, asset)))) throw new Error('Interrupted bundle fixture')
      })
      expect(partial.complete).toBe(false)
    } finally { await runtime.dispose() }
    await launch()
    await expect(source()).toBeVisible(); await expect.poll(() => source().getByRole('img', { name: 'Local diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await action('Import document', true)
    const recovery = page.getByRole('dialog', { name: 'Import document', exact: true })
    await expect(recovery.getByLabel('Interrupted bundle imports', { exact: true })).toBeVisible()
    await recovery.getByRole('button', { name: 'Resume import', exact: true }).click(); await expect(recovery).toHaveCount(0)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(native.title)
    await expect.poll(() => editor().getByRole('img', { name: 'Local diagram', exact: true }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await editor().locator('[data-id="intro"] a').click(); await expect(source()).toBeVisible()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(source()).toBeVisible()
    dialog = await exportPreview(true)
    const preferences = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const win = await app!.browserWindow(page); await win.evaluate(window => { window.setMinimumSize(520, 640); window.setSize(520, 820) })
    const localized = page.getByRole('dialog', { name: zh['Export document'], exact: true })
    await expect(localized.getByRole('button', { name: zh['Download bundle'], exact: true })).toBeVisible()
    await expect.poll(() => localized.evaluate(node => { const rect = node.getBoundingClientRect(); return node.scrollWidth <= node.clientWidth + 1 && rect.left >= 0 && rect.right <= innerWidth })).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-bundle-chinese-light-narrow.png') })
    await localized.getByRole('button', { name: zh['Close document panel'], exact: true }).click()
    expect(errors).toEqual([]); expect(remoteRequests).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ pids, importedPath, imported, linkedText, folders: await importedFolders(), errors, remoteRequests, viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight })) }, null, 2))
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ root, pids, errors, remoteRequests, stderr }, null, 2)); throw error
  } finally { await app?.close(); await rm(temporary, { recursive: true, force: true }) }
})
