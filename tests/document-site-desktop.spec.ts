import { test, expect, _electron as electron, chromium, type ElectronApplication, type Browser, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { createContentReference } from '../packages/editor/src/shared/document-embed.js'
import { createColumns } from '../packages/editor/src/shared/document-columns.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { captureMarkdownPassage, writeMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('reading websites keep linked passages, visible-text search and media without Rove over file and prefixed HTTP URLs', async () => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-reading-site-')), root = join(temporary, 'source'), profile = join(temporary, 'profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(profile)
  const put = async (path: string, bytes: string | Buffer) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), bytes) }
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#52aa89"/></svg>')
  const imagePath = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/figure.svg', imageUrl = 'rove-asset:' + encodeURIComponent(imagePath) + '#image%2Fsvg%2Bxml'
  const wave = Buffer.alloc(44 + 16000); wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8); wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22); wave.writeUInt32LE(8000, 24); wave.writeUInt32LE(16000, 28); wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34); wave.write('data', 36); wave.writeUInt32LE(16000, 40)
  const audioPath = 'Notes/voice.wav', nativePath = 'Notes/root.rove.json', markdownPath = 'Notes/linked.md', thirdPath = 'Notes/third.md'
  const id = crypto.randomUUID(), thread = crypto.randomUUID(), comment = crypto.randomUUID(), user = crypto.randomUUID(), now = '2026-12-15T00:00:00Z'
  const text = (value: string) => [{ type: 'text', text: value, styles: {} }]
  const link = (label: string, href: string) => ({ type: 'link', href, content: text(label) })
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'A field guide', createdAt: now, updatedAt: now,
    tags: ['PRIVATE_TAG'], properties: { private: 'PRIVATE_PROPERTY', attachment: resourceUrl('Notes/private.txt') }, blocks: [
      { id: 'intro', type: 'paragraph', content: text('Public introduction.') },
      { id: 'links', type: 'paragraph', content: [link('Second repeated heading', documentLink({ documentId: libraryFileId(markdownPath), blockId: 'repeat-1' })), ...text(' · '), link('Stable paragraph', documentLink({ documentId: libraryFileId(markdownPath), blockId: '^stable' })), ...text(' · '), link('Embedded section', documentLink({ documentId: libraryFileId(markdownPath), blockId: '^embed' })), ...text(' · '), link('Remote block', documentLink({ documentId: libraryFileId(markdownPath), blockId: '^remote' }))] },
      { id: 'image', type: 'image', props: { url: imageUrl, alt: 'Local illustration', name: 'figure.svg', previewWidth: 160 } },
      { id: 'audio', type: 'audio', props: { url: resourceUrl(audioPath), name: 'Local audio', showPreview: true } },
      { id: 'literal', type: 'codeBlock', props: { language: 'text' }, content: text(imageUrl) },
      { id: 'math', type: 'math', props: { source: 'E=mc^2' } },
      { id: 'diagram', type: 'mermaid', props: { source: 'graph LR; Start-->Finish' } },
      { id: 'list', type: 'bulletListItem', content: text('First list item'), children: [{ id: 'nested', type: 'bulletListItem', content: text('Nested list item') }] },
      { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [text('Column A'), text('Column B')] }, { cells: [text('Value A'), text('Value B')] }] } },
      { id: 'custom', type: 'custom-insight', props: { private: 'PRIVATE_PROVIDER_STATE', url: 'provider:PRIVATE_PROVIDER_STATE' }, content: text('Portable custom block') },
      createColumns([{ id: 'left', type: 'paragraph', content: text('Left column') }, { id: 'right', type: 'paragraph', content: text('Right column') }]),
      { id: 'remote', type: 'image', props: { url: 'https://example.invalid/never-fetch.png', name: 'Remote photo', previewWidth: 120 } },
    ], comments: { [thread]: { id: thread, createdAt: now, quote: 'Public introduction.', anchors: [{ blockId: 'intro', from: 0, to: 20, text: 'Public introduction.' }], comments: { [comment]: { id: comment, userId: user, createdAt: now, updatedAt: now, body: [{ id: crypto.randomUUID(), type: 'paragraph', content: text('PRIVATE_NATIVE_DISCUSSION') }] } } } } }
  const reference = createContentReference({ path: nativePath, document: native, version: 'fixture' }, { documentId: id, blockId: 'intro' }, 'block')
  reference.children = [{ id: 'authored-child', type: 'paragraph', content: text('Child of embedded block') }]
  native.blocks.push({ id: 'child-link', type: 'paragraph', content: [link('Reference child', documentLink({ documentId: id, blockId: 'authored-child' }))] }, reference)
  let markdown = '\ufeff---\r\nprivate: PRIVATE_FRONTMATTER\r\n---\r\n# Linked\r\n\r\n[Home](' + documentLink({ documentId: id, blockId: 'intro' }) + ')\r\n\r\n## Repeat\r\nFirst repeated passage.\r\n\r\n## Repeat\r\nSecond repeated passage.\r\n\r\nExact prose. ^stable\r\n\r\n![[third#Embedded]]\r\n\r\n^embed\r\n\r\n![Remote preview](https://example.invalid/remote-markdown.png)\r\n\r\n^remote\r\n\r\n[[third|Read third note]]\r\n\r\n<script>globalThis.publishedAttack=true</script>\r\n'
  const mdThread = crypto.randomUUID(), mdComment = crypto.randomUUID(), at = markdown.replace(/\r\n/g, '\n').indexOf('Exact prose.')
  markdown = writeMarkdownComments(markdown, { [mdThread]: { id: mdThread, createdAt: now, quote: 'Exact prose.', passage: captureMarkdownPassage(markdown, at, at + 12), comments: { [mdComment]: { id: mdComment, userId: user, createdAt: now, updatedAt: now, body: [{ id: crypto.randomUUID(), type: 'paragraph', content: text('PRIVATE_MARKDOWN_DISCUSSION') }] } } } })
  const third = '# Third\n\n## Embedded\nQuasars appear in this shared passage.\n\n[[linked#Repeat|Back to linked]]\n'
  const originals = { [nativePath]: JSON.stringify(native), [markdownPath]: markdown, [thirdPath]: third }
  for (const [path, value] of Object.entries(originals)) await put(path, value)
  await put(imagePath, picture); await put(audioPath, wave); await put('Notes/private.txt', 'PRIVATE_ATTACHMENT_BYTES')
  let app: ElectronApplication | undefined, browser: Browser | undefined, page!: Page, readingPage: Page | undefined, server: Server | undefined, chinese = false, exporting = false
  const errors: string[] = [], requests: string[] = [], displayRequests: string[] = [], t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const shell = () => page.getByRole('region', { name: new RegExp('^(' + t('Document editor') + '|' + t('Text editor') + ')$') })
  const action = async (name: keyof typeof zh) => { await shell().getByLabel(new RegExp('^(' + t('Document actions') + '|' + t('Editor actions') + ')$')).click(); await shell().getByRole('button', { name: t(name), exact: true }).click() }
  const exportPreview = async () => {
    exporting = true; await action('Export document'); const dialog = page.getByRole('dialog', { name: t('Export document'), exact: true })
    await expect(dialog.getByLabel(t('Export format'), { exact: true })).toBeEnabled(); await dialog.getByLabel(t('Export format'), { exact: true }).selectOption('site')
    await expect(dialog.getByRole('button', { name: t('Download reading website'), exact: true })).toBeEnabled({ timeout: 20000 })
    await expect(dialog.getByLabel(t('Included documents'), { exact: true })).toContainText(chinese ? '3 篇文档' : '3 documents included')
    return dialog
  }
  const download = async (name: string) => {
    const dialog = await exportPreview(), path = join(temporary, name + '.zip')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)), path))
    await dialog.getByRole('button', { name: t('Download reading website'), exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText(t('The document package is ready. Your original document is unchanged.'))
    await page.screenshot({ path: join(evidence, name + '-review.png') })
    exporting = false; await dialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    await expect.poll(async () => { try { return Object.keys(readDocumentArchive(new Uint8Array(await readFile(path)))).length } catch { return 0 } }).toBeGreaterThan(5)
    const archive = await readFile(path); await writeFile(join(evidence, name + '.zip'), archive)
    const files = readDocumentArchive(new Uint8Array(archive)), destination = join(temporary, name)
    for (const [relative, bytes] of Object.entries(files)) { await mkdir(dirname(join(destination, relative)), { recursive: true }); await writeFile(join(destination, relative), bytes) }
    const all = Object.values(files).map(bytes => Buffer.from(bytes).toString()).join('\n')
    for (const secret of ['PRIVATE_TAG', 'PRIVATE_PROPERTY', 'PRIVATE_FRONTMATTER', 'PRIVATE_NATIVE_DISCUSSION', 'PRIVATE_MARKDOWN_DISCUSSION', 'PRIVATE_ATTACHMENT_BYTES', 'PRIVATE_PROVIDER_STATE']) expect(all).not.toContain(secret)
    expect(Object.keys(files).some(path => /\.(md|json)$/.test(path))).toBe(false)
    expect(Buffer.from(files['site-data.js']!).toString()).not.toContain('.edge-thickness-normal')
    expect(Object.values(files).some(bytes => Buffer.from(bytes).equals(picture))).toBe(true)
    expect(Object.values(files).some(bytes => Buffer.from(bytes).equals(wave))).toBe(true)
    return destination
  }
  try {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('request', request => { if (request.url().includes('example.invalid')) (exporting ? requests : displayRequests).push(request.url()) })
    await waitForNativeStartup(page); await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true }).click()
    let dialog = await exportPreview()
    exporting = false; await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await readFile(join(root, nativePath), 'utf8')).toBe(originals[nativePath])
    dialog = await exportPreview(); await put(thirdPath, third + '\nOutside writing\n')
    await dialog.getByRole('button', { name: 'Download reading website', exact: true }).click(); await expect(dialog.getByRole('alert')).toContainText('export sources changed')
    exporting = false; await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click(); await put(thirdPath, third)
    const nativeSite = await download('native-site')
    await action('Open source editor'); await openSourceFile(page, markdownPath)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('source'); await action('Editor settings')
    const preferences = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.getByLabel('Automatically save workspace files', { exact: true }).uncheck(); await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(preferences).toContainText('Editor preferences applied.'); await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await shell().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+End'); await page.keyboard.insertText('\nCurrent unsaved root writing.\n')
    const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config)); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const markdownSite = await download('markdown-site')
    for (const [path, original] of Object.entries(originals)) expect(await readFile(join(root, path), 'utf8')).toBe(original)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await app.close(); app = undefined; await rename(root, join(temporary, 'source-unavailable'))

    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: false, args: ['--disable-gpu'] })
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, colorScheme: 'dark' }), reader = readingPage = await context.newPage()
    reader.on('pageerror', error => errors.push(error.message)); reader.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:')) requests.push(request.url()) })
    await reader.goto(pathToFileURL(join(nativeSite, 'index.html')).href)
    expect(await reader.evaluate(() => 'rove' in window)).toBe(false)
    await expect(reader.getByRole('heading', { name: 'A field guide', exact: true })).toBeVisible()
    await expect(reader.locator('.site-article pre')).toHaveText(imageUrl)
    await expect.poll(() => reader.locator('.site-article img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(reader.getByRole('link', { name: 'Remote photo', exact: true })).toHaveAttribute('href', 'https://example.invalid/never-fetch.png')
    await expect.poll(() => reader.locator('audio').evaluate(node => (node as HTMLAudioElement).readyState)).toBeGreaterThanOrEqual(2)
    await expect(reader.locator('.site-article .katex')).toBeVisible()
    await expect(reader.locator('.site-article svg').filter({ hasText: 'Start' })).toBeVisible()
    await expect(reader.locator('.site-article ul ul li')).toHaveText('Nested list item')
    await expect(reader.getByRole('cell', { name: 'Value B', exact: true })).toBeVisible()
    await expect(reader.locator('[data-rove-columns]')).toContainText('Right column')
    await expect(reader.locator('.site-article')).toContainText('Portable custom block')
    await reader.screenshot({ path: join(evidence, 'independent-native-dark.png'), fullPage: true })
    await reader.getByRole('link', { name: 'Reference child', exact: true }).click(); await expect(reader.locator(':target')).toHaveText('Child of embedded block')
    expect(await reader.locator('.site-article [id]').evaluateAll(elements => new Set(elements.map(element => element.id)).size === elements.length)).toBe(true)
    await reader.getByRole('link', { name: 'Second repeated heading', exact: true }).click()
    await expect(reader.locator(':target')).toHaveText('Repeat'); await expect(reader.locator(':target + p')).toHaveText('Second repeated passage.')
    await expect(reader.locator('.site-article')).toContainText('Quasars appear in this shared passage.')
    expect(await reader.evaluate(() => Reflect.get(window, 'publishedAttack'))).toBeUndefined()
    await reader.getByRole('link', { name: 'Home', exact: true }).click(); await expect(reader.locator(':target')).toHaveText('Public introduction.')
    await reader.getByRole('link', { name: 'Stable paragraph', exact: true }).click(); await expect(reader.locator(':target')).toHaveText('Exact prose.')
    await reader.getByRole('link', { name: 'Home', exact: true }).click(); await reader.getByRole('link', { name: 'Embedded section', exact: true }).click(); await expect(reader.locator(':target')).toHaveText('Embedded')
    await reader.getByRole('link', { name: 'Home', exact: true }).click(); await reader.getByRole('link', { name: 'Remote block', exact: true }).click(); await expect(reader.locator(':target a')).toHaveAttribute('href', 'https://example.invalid/remote-markdown.png')
    await reader.keyboard.press('/'); const search = reader.getByRole('searchbox', { name: 'Search this collection', exact: true }); await expect(search).toBeFocused()
    await search.fill('quasars'); await expect(reader.getByRole('status')).toHaveText('2 matching documents')
    await search.press('ArrowDown'); await expect(reader.locator('#site-results a').first()).toBeFocused(); await reader.keyboard.press('ArrowDown'); await reader.keyboard.press('Enter')
    await expect(reader.getByRole('heading', { name: 'Third', exact: true })).toBeVisible()
    await reader.screenshot({ path: join(evidence, 'independent-dark.png') })
    await reader.goto(pathToFileURL(join(markdownSite, 'index.html')).href)
    await expect(reader.locator('.site-article')).toContainText('Current unsaved root writing.'); await expect(reader.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await reader.setViewportSize({ width: 390, height: 800 }); await reader.emulateMedia({ colorScheme: 'light' })
    await reader.getByRole('button', { name: zh['Documents'], exact: true }).click(); await reader.getByRole('searchbox', { name: zh['Search this collection'], exact: true }).fill('unsaved')
    await expect(reader.getByRole('status')).toHaveText(zh['{count} matching documents'].replace('{count}', '1'))
    await expect(reader.locator('#site-content')).toHaveAttribute('inert', '')
    await reader.locator('#site-results a').last().focus(); await reader.keyboard.press('Tab'); await expect(reader.locator('#site-close')).toBeFocused()
    await reader.keyboard.press('Shift+Tab'); await expect(reader.locator('#site-results a').last()).toBeFocused()
    await reader.getByRole('searchbox', { name: zh['Search this collection'], exact: true }).focus()
    await reader.screenshot({ path: join(evidence, 'independent-chinese-narrow.png') })
    await reader.keyboard.press('Escape'); await reader.keyboard.press('Escape'); await expect(reader.locator('#site-menu')).toBeFocused(); await expect(reader.locator('#site-content')).not.toHaveAttribute('inert', '')
    await expect.poll(() => reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await reader.screenshot({ path: join(evidence, 'independent-chinese-reading.png') })

    server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url!, 'http://localhost').pathname)
      if (!path.startsWith('/published/guide/') || path.includes('..')) { response.writeHead(404).end(); return }
      const file = join(nativeSite, path.slice('/published/guide/'.length) || 'index.html')
      void readFile(file).then(bytes => { response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wav': 'audio/wav' } as Record<string, string>)[extname(file)] ?? 'application/octet-stream'); response.end(bytes) }).catch(() => response.writeHead(404).end())
    })
    await new Promise<void>(resolveListen => server!.listen(0, '127.0.0.1', resolveListen)); const port = (server.address() as { port: number }).port
    await reader.setViewportSize({ width: 1100, height: 850 }); await reader.goto('http://127.0.0.1:' + port + '/published/guide/index.html')
    await reader.getByRole('link', { name: 'Second repeated heading', exact: true }).click(); expect(reader.url()).toContain('/published/guide/note-1.html#')
    await reader.getByRole('searchbox', { name: 'Search this collection', exact: true }).fill('no such result')
    await expect(reader.getByRole('status')).toHaveText('No matching documents')
    expect(errors).toEqual([]); expect(requests).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ errors, requests, originalNativeDisplayRequests: displayRequests, sourceUnchanged: true, sourceUnavailableWhileReading: true, independentChrome: true, fileAndPrefixedHttp: true, privateContentExcluded: true }, null, 2))
  } catch (error) { const failed = readingPage && !readingPage.isClosed() ? readingPage : page; if (failed && !failed.isClosed()) { await failed.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await failed.content()).catch(() => {}) } throw error }
  finally { await browser?.close(); await app?.close(); if (server) await new Promise<void>(resolveClose => server!.close(() => resolveClose())); await rm(temporary, { recursive: true, force: true }) }
})
