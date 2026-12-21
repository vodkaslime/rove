import { test, expect, _electron as electron, chromium, type ElectronApplication, type Browser, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { libraryFileId } from '../packages/editor/src/shared/markdown-library.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('desktop publishes reviewed native and Markdown reading copies, updates stable links, restarts and revokes all media without workspace access', async () => {
  test.setTimeout(360000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-reading-publication-')), root = join(temporary, 'source'), profile = join(temporary, 'profile'), settings = join(profile, 'settings.json')
  const evidence = test.info().outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(profile)
  const put = async (path: string, bytes: string | Buffer) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), bytes) }
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const image = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#52aa89"/></svg>')
  const wave = Buffer.alloc(44 + 16000); wave.write('RIFF'); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8); wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22); wave.writeUInt32LE(8000, 24); wave.writeUInt32LE(16000, 28); wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34); wave.write('data', 36); wave.writeUInt32LE(16000, 40)
  const nativePath = 'Notes/root.rove.json', markdownPath = 'Notes/linked.md', now = '2026-12-15T00:00:00Z', id = randomUUID(), thread = randomUUID(), comment = randomUUID(), user = randomUUID()
  const text = (value: string) => [{ type: 'text', text: value, styles: {} }]
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'A reading guide', createdAt: now, updatedAt: now, tags: ['PRIVATE_TAG'], properties: { secret: 'PRIVATE_PROPERTY' }, blocks: [
    { id: 'intro', type: 'paragraph', content: text('Public introduction.') },
    { id: 'link', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: libraryFileId(markdownPath), blockId: 'linked' }), content: text('Read linked note') }] },
    { id: 'image', type: 'image', props: { url: resourceUrl('Notes/image.svg'), alt: 'Local image', name: 'image.svg', previewWidth: 160 } },
    { id: 'audio', type: 'audio', props: { url: resourceUrl('Notes/voice.wav'), name: 'Local recording', showPreview: true } },
    { id: 'math', type: 'math', props: { source: 'E=mc^2' } },
    { id: 'diagram', type: 'mermaid', props: { source: 'graph LR; Start-->Finish' } },
  ], comments: { [thread]: { id: thread, createdAt: now, quote: 'Public introduction.', anchors: [{ blockId: 'intro', from: 0, to: 20, text: 'Public introduction.' }], comments: { [comment]: { id: comment, userId: user, createdAt: now, updatedAt: now, body: [{ id: randomUUID(), type: 'paragraph', content: text('PRIVATE_DISCUSSION') }] } } } } }
  const markdown = '---\nsecret: PRIVATE_FRONTMATTER\n---\n# Linked\n\nQuasars and useful notes.\n\n![Photo](image.svg)\n'
  await put(nativePath, JSON.stringify(native)); await put(markdownPath, markdown); await put('Notes/image.svg', image); await put('Notes/voice.wav', wave); await put('private.txt', 'WORKSPACE_SECRET')
  let app: ElectronApplication | undefined, browser: Browser | undefined, page!: Page, reader!: Page, chinese = false
  const errors: string[] = [], t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const shell = () => page.getByRole('region', { name: new RegExp('^(' + t('Document editor') + '|' + t('Text editor') + ')$') })
  const action = async (name: keyof typeof zh) => { await shell().getByLabel(new RegExp('^(' + t('Document actions') + '|' + t('Editor actions') + ')$')).click(); await shell().getByRole('button', { name: t(name), exact: true }).click() }
  const launch = async (first = false) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) {
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true }).click()
    }
    await expect(shell()).toBeVisible({ timeout: 20000 })
  }
  const preview = async () => {
    await action('Export document'); const dialog = page.getByRole('dialog', { name: t('Export document'), exact: true })
    await dialog.getByLabel(t('Export format'), { exact: true }).selectOption('site')
    await expect(dialog.getByRole('button', { name: t('Download reading website'), exact: true })).toBeEnabled({ timeout: 30000 })
    await dialog.locator('summary').filter({ hasText: t('Publish reading link') }).click()
    return dialog
  }
  const manager = async () => { await action('Reading links'); const dialog = page.getByRole('dialog', { name: t('Reading links'), exact: true }); await expect(dialog.getByRole('button', { name: t('Refresh reading links'), exact: true })).toBeEnabled(); return dialog }
  try {
    await launch(true)
    let dialog = await preview()
    await dialog.getByRole('button', { name: 'Start reading-link server', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Publish reading link', exact: true })).toBeEnabled({ timeout: 20000 })
    await dialog.getByLabel('Link expiry', { exact: true }).selectOption('1')
    await dialog.getByRole('button', { name: 'Publish reading link', exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText('Reading copy published', { timeout: 30000 })
    const link = await dialog.getByRole('status').getByRole('link').getAttribute('href'); expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/read\//)
    await dialog.getByRole('button', { name: 'Copy link', exact: true }).click(); await expect(dialog.getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
    await page.screenshot({ path: join(evidence, 'published-native.png') })
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    expect(await readFile(join(root, nativePath), 'utf8')).toBe(JSON.stringify(native)); expect(await readFile(join(root, markdownPath), 'utf8')).toBe(markdown)
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: false, args: ['--disable-gpu'] })
    reader = await browser.newPage({ viewport: { width: 1200, height: 900 } }); reader.on('pageerror', error => errors.push(error.message))
    await reader.goto(link!); const firstPage = reader.url(), origin = new URL(link!).origin
    await expect(reader.getByRole('heading', { name: 'A reading guide', exact: true })).toBeVisible()
    await expect.poll(() => reader.locator('.site-article img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await expect.poll(() => reader.locator('audio').evaluate(node => (node as HTMLAudioElement).readyState)).toBeGreaterThanOrEqual(2)
    await expect(reader.locator('.site-article .katex')).toBeVisible(); await expect(reader.locator('.site-article svg').filter({ hasText: 'Start' })).toBeVisible()
    const asset = new URL(await reader.locator('.site-article img').getAttribute('src') ?? '', firstPage).href
    expect(Buffer.from(await (await fetch(asset)).arrayBuffer())).toEqual(image)
    const range = await fetch(asset, { headers: { Range: 'bytes=0-9' } }); expect(range.status).toBe(206); expect(Buffer.from(await range.arrayBuffer())).toEqual(image.subarray(0, 10))
    const all = await Promise.all(['index.html', 'note-1.html', 'site-data.js'].map(path => fetch(new URL(path, firstPage)).then(response => response.text())))
    for (const secret of ['PRIVATE_TAG', 'PRIVATE_PROPERTY', 'PRIVATE_DISCUSSION', 'PRIVATE_FRONTMATTER', 'WORKSPACE_SECRET']) expect(all.join('\n')).not.toContain(secret)
    expect(await reader.evaluate(() => 'rove' in window)).toBe(false)
    for (const path of ['/api/rove/invoke', '/api', '/rpc', '/private.txt', '/files/private.txt', '/.rove/documents']) expect((await fetch(origin + path)).status).toBe(404)
    expect((await fetch(firstPage, { method: 'POST' })).status).toBe(405)
    await reader.getByRole('searchbox', { name: 'Search this collection', exact: true }).fill('Quasars'); await reader.locator('#site-results a').click(); await expect(reader.getByRole('heading', { name: 'Linked', exact: true })).toBeVisible()
    await reader.screenshot({ path: join(evidence, 'independent-linked-reading.png') })
    // Real editor typing autosaves independently. Published readers keep the reviewed version.
    const prose = shell().locator('.bn-block-content[data-content-type="paragraph"]').filter({ hasText: 'Public introduction.' }).first()
    await prose.click(); await page.keyboard.press('End'); await page.keyboard.insertText(' Updated through typing.')
    await expect.poll(async () => readFile(join(root, nativePath), 'utf8')).toContain('Updated through typing.')
    expect(await (await fetch(link!)).text()).not.toContain('Updated through typing.')
    dialog = await manager(); await dialog.getByRole('button', { name: 'Review and update', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Export document', exact: true }); await expect(dialog.getByRole('button', { name: 'Update reading link', exact: true })).toBeEnabled({ timeout: 30000 })
    await put(markdownPath, markdown + '\nOutside update\n'); await dialog.getByRole('button', { name: 'Update reading link', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('export sources changed'); expect(await (await fetch(link!)).text()).not.toContain('Updated through typing.')
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click(); await put(markdownPath, markdown)
    dialog = await manager(); await dialog.getByRole('button', { name: 'Review and update', exact: true }).click()
    dialog = page.getByRole('dialog', { name: 'Export document', exact: true }); await expect(dialog.getByRole('button', { name: 'Update reading link', exact: true })).toBeEnabled({ timeout: 30000 })
    await dialog.getByRole('button', { name: 'Update reading link', exact: true }).click(); await expect(dialog.getByRole('status')).toContainText('Reading copy published', { timeout: 30000 })
    expect(await dialog.getByRole('status').getByRole('link').getAttribute('href')).toBe(link)
    await reader.goto(link!); await expect(reader.locator('.site-article')).toContainText('Updated through typing.'); expect(reader.url()).not.toBe(firstPage); expect((await fetch(asset)).status).toBe(404)
    const updatedAsset = new URL(await reader.locator('.site-article img').getAttribute('src') ?? '', reader.url()).href
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    const persisted = JSON.parse(await readFile(settings, 'utf8')), publicationKey = Object.keys(persisted).find(key => key.endsWith('-publications'))!
    expect(persisted[publicationKey].port).toBe(Number(new URL(link!).port)); expect(persisted[publicationKey].host).toBe('127.0.0.1')
    await app!.close(); app = undefined; await expect(fetch(link!)).rejects.toThrow()
    await launch(); await expect.poll(async () => { try { return (await fetch(link!)).status } catch { return 0 } }).toBe(200)
    await selectModule(page, 'Text editor')
    await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect(fetch(link!)).rejects.toThrow()
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect.poll(async () => { try { return (await fetch(link!)).status } catch { return 0 } }).toBe(200)
    dialog = await manager(); await expect(dialog.getByRole('link')).toHaveAttribute('href', link!)
    await dialog.getByRole('button', { name: 'Revoke reading link', exact: true }).click(); await expect(dialog).toContainText('Reading link revoked')
    for (const url of [link!, reader.url(), updatedAsset]) for (const method of ['GET', 'HEAD']) expect((await fetch(url, { method, headers: { Range: 'bytes=0-9' } })).status).toBe(404)
    await dialog.getByRole('button', { name: 'Remove revoked copy', exact: true }).click(); await expect(dialog).toContainText('No reading links yet')
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    // The source editor can publish a captured unsaved root; local originals stay exact.
    await action('Open source editor'); await openSourceFile(page, markdownPath); await shell().getByLabel('Markdown view', { exact: true }).selectOption('source')
    await action('Editor settings'); const preferences = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.getByLabel('Automatically save workspace files', { exact: true }).uncheck(); await preferences.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(preferences).toContainText('Editor preferences applied.'); await preferences.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await shell().getByRole('textbox', { name: 'Editor text', exact: true }).press('Control+End'); await page.keyboard.insertText('\nUnsaved source capture.\n')
    const localized = JSON.parse(await readFile(settings, 'utf8')); localized.locale = { preference: 'zh' }; localized['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(localized)); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(620, 800) }))
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(620)
    dialog = await preview(); await dialog.getByRole('button', { name: t('Publish reading link'), exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText(t('Reading copy published. Your original document is unchanged.'), { timeout: 30000 })
    const sourceLink = await dialog.getByRole('status').getByRole('link').getAttribute('href')
    await reader.goto(sourceLink!); await expect(reader.locator('.site-article')).toContainText('Unsaved source capture.'); expect(await readFile(join(root, markdownPath), 'utf8')).toBe(markdown)
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await dialog.getByRole('status').getByRole('link').scrollIntoViewIfNeeded()
    await dialog.getByRole('status').getByRole('link').focus(); await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: t('Copy link'), exact: true })).toBeFocused()
    await expect.poll(() => dialog.evaluate(node => {
      const focused = document.activeElement?.getBoundingClientRect(), footer = node.querySelector('footer')?.getBoundingClientRect()
      return !!focused && !!footer && focused.bottom <= footer.top
    })).toBe(true)
    await page.screenshot({ path: join(evidence, 'chinese-narrow-publication.png') })
    await dialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
    dialog = await manager(); await dialog.locator('summary').filter({ hasText: t('Reading-link server is running') }).click()
    await dialog.getByRole('button', { name: t('Stop reading-link server'), exact: true }).click(); await expect(dialog).toContainText(t('Reading-link server is stopped')); await expect(fetch(sourceLink!)).rejects.toThrow()
    await dialog.getByRole('button', { name: t('Start reading-link server'), exact: true }).click(); await expect.poll(async () => { try { return (await fetch(sourceLink!)).status } catch { return 0 } }).toBe(200)
    await dialog.getByRole('button', { name: t('Revoke reading link'), exact: true }).click(); expect((await fetch(sourceLink!)).status).toBe(404)
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ restartPort: new URL(link!).port, mediaSha256: createHash('sha256').update(image).digest('hex'), nativeAndMarkdown: true, workspaceDenied: true, staleExportRefused: true, revokedResources: true, sourceUnchanged: true, errors }, null, 2))
  } catch (error) { if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) } throw error }
  finally { await browser?.close(); await app?.close(); await rm(temporary, { recursive: true, force: true }) }
})
