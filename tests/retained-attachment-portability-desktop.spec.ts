import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { decodeDocumentBundle } from '../packages/editor/src/shared/document-bundle.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import { startWebDav } from './webdav-server.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('old attachment references export as standalone files and synchronize to a second desktop after rename and outside restoration', async () => {
  test.setTimeout(300000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-retained-media-desktop-')), a = join(directory, 'a'), b = join(directory, 'b'), remote = join(directory, 'remote')
  const artifacts = await mkdtemp(resolve('.artifacts/retained-media-desktop-'))
  console.log('Retained media evidence: ' + artifacts)
  for (const root of [a, b]) {
    await mkdir(join(root, '.profile'), { recursive: true }); await mkdir(join(root, 'Notes'))
    await writeFile(join(root, '.profile/settings.json'), JSON.stringify({ locale: { preference: 'en' } }))
  }
  await mkdir(remote)
  const server = await startWebDav(remote, randomUUID()), runtime = await createDesktopRuntime({ rootDir: b, profile: null })
  const repository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, b, () => runtime.ctx.sandboxPolicy.resolve())
  const peer = repository.syncScope({ ...server.settings, enabled: false })
  let peerClosed = false
  const stopPeer = async () => { if (peerClosed) return; peerClosed = true; await peer.dispose(); await runtime.dispose() }
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="120"><rect width="260" height="120" fill="#315466"/><text x="18" y="68" fill="white">Portable original</text></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/original.svg', destination = asset.replace('original.svg', 'renamed.svg')
  const notePath = 'Notes/native.rove.json', sourcePath = 'Notes/reference.md', now = new Date().toISOString()
  const original = { format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Portable retained media', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'original.svg', previewWidth: 260 } },
    { id: 'body', type: 'paragraph', content: [{ type: 'text', text: 'Retained writing.', styles: {} }] },
    { id: 'link', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId(sourcePath) }), content: [{ type: 'text', text: 'Read the Markdown note', styles: {} }] }] },
  ] }
  const markdown = '\ufeff# Reference\r\n\n![Original](' + asset.slice('Notes/'.length) + ')\n\n`original.svg`\r\n'
  await mkdir(dirname(join(a, asset)), { recursive: true }); await writeFile(join(a, asset), bytes)
  await writeFile(join(a, notePath), JSON.stringify(original)); await writeFile(join(a, sourcePath), markdown)
  let app: ElectronApplication | undefined, page!: Page
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const action = async (name: string, markdown = false) => {
    const region = markdown ? source() : editor()
    await region.getByLabel(markdown ? 'Editor actions' : 'Document actions', { exact: true }).click()
    await region.locator('details[open]').getByRole('button', { name, exact: true }).click()
  }
  const launch = async (root: string, fresh: boolean) => {
    const profile = join(root, '.profile'), env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(profile, 'settings.json'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (fresh) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (fresh) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  const download = async (format: 'html' | 'markdown' | 'bundle', name: string, fromMarkdown = false) => {
    await action('Export document', fromMarkdown)
    const dialog = page.getByRole('dialog', { name: 'Export document', exact: true }), path = join(directory, name + '.zip')
    await dialog.getByLabel('Export format', { exact: true }).selectOption(format)
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => {
      win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path))
    }, path))
    await dialog.getByRole('button', { name: format === 'bundle' ? 'Download bundle' : 'Download package', exact: true }).click()
    await expect.poll(async () => (await readFile(path).catch(() => Buffer.alloc(0))).length).toBeGreaterThan(200)
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    return new Uint8Array(await readFile(path))
  }
  try {
    await launch(a, true)
    const body = editor().locator('[data-id="body"] .bn-inline-content').first()
    await body.click(); await page.keyboard.press('End')
    await writeFile(join(artifacts, 'initial-selection.json'), JSON.stringify(await page.evaluate(() => ({ active: document.activeElement?.outerHTML.slice(0, 500), ranges: getSelection()?.rangeCount, anchor: getSelection()?.anchorNode?.textContent, offset: getSelection()?.anchorOffset })), null, 2))
    await page.keyboard.type(' Before rename.')
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(a, notePath), 'utf8')).blocks)).toContain('Before rename.')
    await action('Document attachments')
    const attachments = page.getByRole('dialog', { name: 'Document attachments', exact: true })
    await expect(attachments.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await attachments.getByRole('button', { name: 'Rename attachment file', exact: true }).click()
    const rename = page.getByRole('dialog', { name: 'Rename attachment file', exact: true })
    await rename.getByLabel('File name', { exact: true }).fill('renamed.svg')
    await rename.getByRole('button', { name: 'Preview rename', exact: true }).click()
    await rename.getByRole('button', { name: 'Rename and update links', exact: true }).click()
    await expect(rename).toHaveCount(0)
    await attachments.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await editor().locator('.bn-editor').focus(); await page.keyboard.press('Control+z')
    await expect.poll(async () => JSON.parse(await readFile(join(a, notePath), 'utf8')).blocks[1].content[0].text).toBe('Retained writing.')
    expect(JSON.parse(await readFile(join(a, notePath), 'utf8')).blocks[0].props.url).toContain(encodeURIComponent(destination))
    // Ordinary writing undo keeps repaired links. An outside file restoration
    // can still bring back former URLs and must remain portable without edits.
    original.title = 'Restored retained media'
    await writeFile(join(a, notePath), JSON.stringify(original))
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue(original.title)
    await expect.poll(async () => JSON.parse(await readFile(join(a, notePath), 'utf8')).blocks[0].props.url).toBe(original.blocks[0]!.props!.url)
    await expect.poll(() => editor().locator('[data-id="image"] img').first().evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(260)
    // An outside restore of the exact Markdown version must use the same reader.
    await writeFile(join(a, sourcePath), markdown)
    await expect(stat(join(a, asset))).rejects.toMatchObject({ code: 'ENOENT' })
    const html = readDocumentArchive(await download('html', 'retained-native'))
    expect(Buffer.from(html['assets/' + asset.slice('Notes/assets/'.length)]!)).toEqual(bytes)
    expect(JSON.parse(new TextDecoder().decode(html['document.rove.json'])).blocks[0].props.url).toBe(original.blocks[0]!.props!.url)
    const bundle = await decodeDocumentBundle(readDocumentArchive(await download('bundle', 'retained-bundle')))
    if (!bundle) throw new Error('The exported file must be a linked document bundle.')
    expect(bundle.notes).toHaveLength(2); expect(Buffer.from(bundle.assets.get(asset)!)).toEqual(bytes)
    expect(bundle.notes.find(note => note.path === sourcePath)!.source).toBe(markdown)
    const library = await documentLibrary(page)
    await library.getByRole('button').filter({ has: page.getByText('Reference', { exact: true }) }).click()
    const markdownPackage = readDocumentArchive(await download('markdown', 'retained-markdown', true))
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(markdownPackage['files/' + sourcePath]!)).toBe(markdown)
    expect(Buffer.from(markdownPackage['files/' + asset]!)).toEqual(bytes)
    await page.screenshot({ path: join(artifacts, '01-retained-markdown.png') })

    const extracted = join(directory, 'standalone')
    for (const [path, bytes] of Object.entries(html)) { await mkdir(dirname(join(extracted, path)), { recursive: true }); await writeFile(join(extracted, path), bytes) }
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(extracted, 'document.html'))
    const consumer = await opened
    await expect.poll(() => consumer.locator('img').first().evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(260)
    expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
    await consumer.screenshot({ path: join(artifacts, '02-standalone-html.png') })
    await app!.browserWindow(consumer).then(window => window.evaluate(win => win.destroy()))
    await page.bringToFront()

    await source().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const preferences = page.getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.locator('summary').filter({ hasText: 'Sync across devices' }).click()
    const controls = page.getByRole('region', { name: 'Synchronization settings', exact: true })
    await controls.getByLabel('WebDAV folder URL', { exact: true }).fill(server.endpoint)
    await controls.getByLabel('WebDAV username', { exact: true }).fill(server.settings.username)
    await controls.getByLabel('WebDAV password', { exact: true }).fill(server.settings.password)
    await controls.getByLabel('Sync interval (seconds)', { exact: true }).fill('3600')
    await controls.getByLabel('Enable synchronization', { exact: true }).check()
    await controls.getByRole('button', { name: 'Apply sync settings', exact: true }).click()
    await expect(controls.getByRole('status')).toHaveText('Synced', { timeout: 20000 })
    await page.screenshot({ path: join(artifacts, '03-retained-synchronized.png') })
    await peer.configure({ ...server.settings, intervalSeconds: 3600 })
    const result = await peer.run(); expect(result.phase, JSON.stringify(result)).toBe('ready')
    expect(await readFile(join(b, asset))).toEqual(bytes)
    expect(await readFile(join(b, sourcePath), 'utf8')).toBe(markdown)
    expect(await readFile(join(b, notePath))).toEqual(await readFile(join(a, notePath)))
    await expect(stat(join(a, asset))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(a, destination))).toEqual(bytes)
    await app!.close(); app = undefined; await stopPeer()
    await launch(b, true)
    await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue(original.title)
    await expect.poll(() => editor().locator('[data-id="image"] img').first().evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(260)
    await page.screenshot({ path: join(artifacts, '04-second-device.png') })
    await app!.close(); app = undefined; await launch(a, false)
    const restoredLibrary = await documentLibrary(page)
    await restoredLibrary.getByRole('button').filter({ has: page.getByText(original.title, { exact: true }) }).click()
    await expect.poll(() => editor().locator('[data-id="image"] img').first().evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(260)
    await expect(stat(join(a, asset))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ asset, destination, bundleDocuments: bundle.notes.length, sourcePreserved: true, sourceFilenameAbsent: true, errors }, null, 2))
  } catch (error) { await page?.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); throw error }
  finally { await app?.close().catch(() => {}); await stopPeer(); await server.stop(); await rm(directory, { recursive: true, force: true }) }
})
