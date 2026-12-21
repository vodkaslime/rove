import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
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
const provider = `return { inject: ['web', 'fs', 'workspace', 'timer'], apply(ctx) {
  const events = []; let tail = Promise.resolve();
  const log = event => { events.push(event); return tail = tail.then(async () => ctx.fs.writeText(await ctx.fs.resolve(ctx.workspace.rootDir + '/web-events.json'), JSON.stringify(events))); };
  ctx.web.registerFetchProvider({ id: 'document-web-fixture', available: () => true, async fetch(request, signal) {
    await log({ kind: 'start', url: request.url });
    const abort = () => { void log({ kind: 'abort', url: request.url }); };
    signal.addEventListener('abort', abort, { once: true });
    try {
      if (request.url.includes('slow')) await new Promise(resolve => ctx.setTimeout(resolve, 2500));
      return { url: request.url, statusCode: request.url.includes('fail') ? 503 : 200, truncated: false,
        body: { kind: 'html', content: '<title>Saved &amp; useful</title><meta name="description" content="A page about fast local tools."><meta property="og:site_name" content="Example docs">' } };
    } finally { signal.removeEventListener('abort', abort); await log({ kind: 'finish', url: request.url }); }
  } });
} }`
const paragraph = (id: string, text = ''): DocumentBlock => ({ id, type: 'paragraph', content: text ? [{ type: 'text', text, styles: {} }] : [] })
const card = (id: string, href: string, display = 'bookmark'): DocumentBlock => ({ id, type: 'webLink', props: { href, title: id, description: '', siteName: '', display } })

test('web cards preserve local content, use original provider lifecycle and load supported players only on demand', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-web-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/document-web-desktop')
  for (const path of [profile, artifacts, join(root, 'Notes'), join(root, '.rove/modules/web-fixture')]) await mkdir(path, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/web.rove.json'), patch = join(profile, 'web.patch.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(patch, JSON.stringify([{ id: 'web', config: { fetchProvider: 'document-web-fixture' } }]))
  await writeFile(join(root, '.rove/modules/web-fixture/module.json'), JSON.stringify({ schemaVersion: 2, name: 'web-fixture', version: '1.0.0', description: 'Deterministic web provider through original Cordis', entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
  await writeFile(join(root, '.rove/modules/web-fixture/index.js'), provider)
  await writeFile(join(root, '.rove/modules/web-fixture/client.js'), 'return { apply() {} }')
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Web in a local document', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [
    paragraph('intro', 'Links stay useful offline.'), card('bookmark', 'https://example.test/article'), card('youtube', 'https://youtu.be/dQw4w9WgXcQ', 'embed'),
    card('vimeo', 'https://vimeo.com/12345', 'embed'), card('failure', 'https://example.test/fail'), card('slow', 'https://example.test/slow'), paragraph('paste'), paragraph('embed-paste'), paragraph('keep'), paragraph('slash'),
  ] }
  await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  Object.assign(env, { ROVE_CONFIG_PATCH: patch })
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = '', youtubeRequests = 0, vimeoRequests = 0
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const block = (id: string) => editor().locator('[data-id="' + id + '"] [data-web-link]').first()
  const content = (id: string) => editor().locator('[data-id="' + id + '"] .bn-inline-content').first()
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const saved = async (id: string) => (await disk()).blocks.find(block => block.id === id)
  const events = async (): Promise<Array<{ kind: string; url: string }>> => { try { return JSON.parse(await readFile(join(root, 'web-events.json'), 'utf8')) } catch { return [] } }
  const action = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  const undo = async () => { await editor().locator('.bn-editor').first().focus(); await page.keyboard.press('Control+z') }
  const enable = async (name: string) => { await selectModule(page, name); const button = page.getByRole('button', { name: 'Enable', exact: true }); if (await button.count()) await button.click() }
  const open = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click(); await expect(editor()).toBeVisible() }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    await app.context().route(/https:\/\/(www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/, async route => {
      const youtube = route.request().url().includes('youtube-nocookie'), failure = youtube && ++youtubeRequests === 1, silent = new URL(route.request().url()).pathname.endsWith('/98765')
      if (!youtube) vimeoRequests++
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><style>body{background:#182e32;color:#fff;font:18px system-ui;padding:20px}</style><p>Cross-origin player fixture</p><script>let ticks = 0; addEventListener("message", event => { let data; try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data } catch { return } if (!' + JSON.stringify(silent) + ' && (data.event === "listening" || data.method === "ping") && ++ticks >= 3) parent.postMessage(' + JSON.stringify(failure ? { event: 'onError' } : youtube ? { event: 'onReady' } : { event: 'ready' }) + ', "*"); });</script>' })
    })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await enable('web-fixture'); await enable('Text editor') }
    await open()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.count()) await maximize.click()
    if (await editor().getByRole('button', { name: 'Toggle document library', exact: true }).getAttribute('aria-expanded') === 'true') await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
    first = false
  }
  try {
    await launch()
    await test.step('opening saved cards causes no web requests; metadata refresh saves actual bytes and has ordinary undo', async () => {
      await expect(block('bookmark')).toBeVisible(); expect(await events()).toEqual([]); expect(youtubeRequests + vimeoRequests).toBe(0)
      await block('bookmark').getByRole('button', { name: 'Refresh page details', exact: true }).click()
      await expect(block('bookmark').getByRole('link', { name: 'Saved & useful', exact: true })).toBeVisible()
      await expect.poll(async () => (await saved('bookmark'))?.props?.title).toBe('Saved & useful')
      expect((await saved('bookmark'))?.props?.href).toBe('https://example.test/article')
      await undo(); await expect.poll(async () => (await saved('bookmark'))?.props?.title).toBe('bookmark')
      await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => (await saved('bookmark'))?.props?.title).toBe('Saved & useful')
    })
    await test.step('failed metadata retains the source link and manual entry remains usable', async () => {
      await block('failure').getByRole('button', { name: 'Edit link card', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Link card', exact: true })
      await dialog.getByRole('button', { name: 'Fetch page details', exact: true }).click()
      await expect(dialog.getByRole('alert')).toContainText('You can enter them yourself')
      await dialog.getByLabel('Link title', { exact: true }).fill('Offline details')
      await dialog.getByLabel('Link description', { exact: true }).fill('My own description, kept locally.')
      await dialog.getByRole('button', { name: 'Apply link card', exact: true }).click()
      await expect.poll(async () => (await saved('failure'))?.props?.title).toBe('Offline details')
    })
    await test.step('native clipboard offers bookmark and supported media conversion without replacing ordinary paste', async () => {
      const prior = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
      try {
        for (const [id, href, label] of [['paste', 'https://example.test/slow-pasted', 'Create bookmark'], ['embed-paste', 'https://vimeo.com/98765', 'Embed media']]) {
          await app!.evaluate(({ clipboard, ClipboardItem }, value) => clipboard.write([new ClipboardItem({ 'text/plain': new Blob([value], { type: 'text/plain' }) })]), href!)
          await content(id!).click(); await page.keyboard.press('Control+v')
          const choice = editor().getByRole('group', { name: 'Pasted web link', exact: true })
          await expect(choice).toBeInViewport({ ratio: 1 })
          const choiceBox = (await choice.boundingBox())!, anchor = (await content(id!).boundingBox())!
          expect(Math.min(Math.abs(choiceBox.y - anchor.y - anchor.height), Math.abs(anchor.y - choiceBox.y - choiceBox.height))).toBeLessThan(25)
          await choice.getByRole('button', { name: label, exact: true }).click()
          await expect.poll(async () => (await saved(id!))?.type).toBe('webLink')
          await expect(block(id!)).toBeVisible()
        }
        await app!.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({ 'text/plain': new Blob(['https://example.test/ordinary'], { type: 'text/plain' }) })]))
        await content('keep').click(); await page.keyboard.press('Control+v')
        await expect(editor().getByRole('group', { name: 'Pasted web link', exact: true })).toBeInViewport()
        await page.keyboard.press('Tab'); await expect(editor().getByRole('button', { name: 'Keep as link', exact: true })).toBeFocused()
        await page.keyboard.press('Escape'); await expect(editor().getByRole('group', { name: 'Pasted web link', exact: true })).toHaveCount(0)
        await expect(editor().locator('.bn-editor').first()).toBeFocused()
        await expect.poll(async () => (await saved('keep'))?.type).toBe('paragraph')
        await expect.poll(async () => JSON.stringify((await saved('keep'))?.content)).toContain('https://example.test/ordinary')
      } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), prior); await prior.dispose() }
      expect(youtubeRequests + vimeoRequests).toBe(0)
      await expect.poll(async () => (await saved('paste'))?.props?.title).toBe('Saved & useful')
      await content('slash').click(); await page.keyboard.type('/Web bookmark')
      await page.getByRole('option', { name: /^Web bookmark/ }).click()
      await block('slash').getByRole('button', { name: 'Add web link', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Link card', exact: true })
      await dialog.getByLabel('Web address', { exact: true }).fill('https://example.test/slash')
      await dialog.getByLabel('Link title', { exact: true }).fill('A quick bookmark')
      await dialog.getByRole('button', { name: 'Apply link card', exact: true }).click()
      await expect.poll(async () => (await saved('slash'))?.props?.title).toBe('A quick bookmark')
    })
    await test.step('late metadata cannot overwrite an edited card; closing a fetch cancels original requests', async () => {
      await block('slow').getByRole('button', { name: 'Refresh page details', exact: true }).click()
      await expect.poll(async () => (await events()).filter(event => event.kind === 'start' && event.url.endsWith('/slow')).length).toBe(1)
      await block('slow').getByRole('button', { name: 'Edit link card', exact: true }).click()
      let dialog = page.getByRole('dialog', { name: 'Link card', exact: true })
      await dialog.getByLabel('Link title', { exact: true }).fill('Newer user content')
      await dialog.getByRole('button', { name: 'Apply link card', exact: true }).click()
      await expect(block('slow').getByRole('alert')).toContainText('saved link is unchanged')
      await expect.poll(async () => (await saved('slow'))?.props?.title).toBe('Newer user content')
      await block('slow').getByRole('button', { name: 'Edit link card', exact: true }).click(); dialog = page.getByRole('dialog', { name: 'Link card', exact: true })
      await dialog.getByRole('button', { name: 'Fetch page details', exact: true }).click()
      await expect.poll(async () => (await events()).filter(event => event.kind === 'start' && event.url.endsWith('/slow')).length).toBe(2)
      await dialog.getByRole('button', { name: 'Close link card', exact: true }).click()
      await expect.poll(async () => (await events()).some(event => event.kind === 'abort' && event.url.includes('/slow'))).toBe(true)
    })
    await test.step('supported cross-origin player handshake, failure, retry, read mode and unloading', async () => {
      await block('youtube').getByRole('button', { name: 'Load embedded content', exact: true }).click()
      await block('youtube').locator('iframe').evaluate((element) => {
        const source = (element as HTMLIFrameElement).contentWindow!
        window.dispatchEvent(new MessageEvent('message', { source, origin: 'https://wrong.test', data: { event: 'onReady' } }))
        window.dispatchEvent(new MessageEvent('message', { source: window, origin: 'https://www.youtube-nocookie.com', data: { event: 'onReady' } }))
      })
      await expect(block('youtube').getByRole('status')).toContainText('Loading embedded content')
      await expect(block('youtube').getByRole('alert')).toContainText('could not be loaded')
      await block('youtube').getByRole('button', { name: 'Retry embedded content', exact: true }).click()
      await expect(block('youtube').locator('iframe')).toHaveCount(1); await expect(block('youtube').getByRole('status')).toHaveCount(0)
      expect(youtubeRequests).toBe(2)
      await page.screenshot({ path: join(artifacts, '01-web-cards-dark.png') })
      await action('Reading mode'); await expect(block('youtube').getByRole('button', { name: 'Edit link card', exact: true })).toHaveCount(0)
      await block('youtube').getByRole('button', { name: 'Load embedded content', exact: true }).click()
      await expect(block('youtube').locator('iframe')).toHaveCount(1); await expect(block('youtube').getByRole('status')).toHaveCount(0)
      await block('youtube').getByRole('button', { name: 'Unload embedded content', exact: true }).click(); await expect(block('youtube').locator('iframe')).toHaveCount(0)
      await block('vimeo').getByRole('button', { name: 'Load embedded content', exact: true }).click()
      await expect(block('vimeo').locator('iframe')).toHaveCount(1); await expect(block('vimeo').getByRole('status')).toHaveCount(0)
      await action('Edit document')
      await selectModule(page, 'web-fixture'); await expect(page.locator('iframe')).toHaveCount(0)
      await open()
      await expect(block('vimeo').getByRole('button', { name: 'Load embedded content', exact: true })).toBeVisible()
      await block('embed-paste').getByRole('button', { name: 'Load embedded content', exact: true }).click()
      await expect(block('embed-paste').getByRole('alert')).toContainText('could not be loaded', { timeout: 20000 })
      await expect(block('embed-paste').locator('iframe')).toHaveCount(0)
      await block('embed-paste').getByRole('button', { name: 'Unload embedded content', exact: true }).click()
    })
    await test.step('saved descriptions participate in search; source edits and history use the same blocks', async () => {
      await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
      const library = editor().getByRole('navigation', { name: 'Document library', exact: true })
      await library.getByRole('searchbox', { name: 'Find a document', exact: true }).fill('fast local tools')
      await expect(library.getByRole('button').filter({ has: page.getByText(note.title, { exact: true }) })).toHaveCount(1)
      await editor().getByRole('button', { name: 'Toggle document library', exact: true }).click()
      const before = await disk(); await action('Edit document source')
      const source = page.getByRole('dialog', { name: 'Document source', exact: true }), changed = structuredClone(before)
      changed.blocks.find(block => block.id === 'bookmark')!.props!.title = 'Source-controlled bookmark'
      await source.getByRole('textbox', { name: 'Document source text', exact: true }).fill(JSON.stringify(changed, null, 2))
      await source.getByRole('button', { name: 'Apply source', exact: true }).click()
      await expect(block('bookmark')).toContainText('Source-controlled bookmark')
      await expect.poll(async () => (await saved('bookmark'))?.props?.title).toBe('Source-controlled bookmark')
      await editor().getByRole('button', { name: 'Undo source changes', exact: true }).click()
      await expect.poll(async () => (await disk()).blocks).toEqual(before.blocks)
      await action('Version history')
      const history = page.getByRole('dialog', { name: 'Version history', exact: true }), requests = youtubeRequests + vimeoRequests
      await history.getByRole('navigation', { name: 'Saved versions', exact: true }).getByRole('button').first().click()
      await expect(history.locator('[data-web-link]').first()).toBeVisible()
      await expect(history.locator('iframe')).toHaveCount(0)
      await expect(history.getByRole('button', { name: 'Load embedded content', exact: true })).toHaveCount(0)
      await expect(history.getByRole('button', { name: 'Edit link card', exact: true })).toHaveCount(0)
      expect(youtubeRequests + vimeoRequests).toBe(requests)
      await history.getByRole('button', { name: 'Close document panel', exact: true }).click()
    })
    await test.step('static export includes saved metadata and original blocks without loading a player', async () => {
      const original = await disk(), requests = youtubeRequests + vimeoRequests
      for (const format of ['html', 'markdown']) {
        await action('Export document'); const dialog = page.getByRole('dialog', { name: 'Export document', exact: true })
        await dialog.getByLabel('Export format', { exact: true }).selectOption(format)
        await expect(dialog).toContainText('Embedded players are not included')
        const zip = join(root, 'web-' + format + '.zip')
        await app!.browserWindow(page).then(window => window.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, zip))
        await dialog.getByRole('button', { name: 'Download package', exact: true }).click(); await expect(dialog.getByRole('status')).toContainText('package is ready')
        await expect.poll(async () => { try { return (await readFile(zip)).length } catch { return 0 } }).toBeGreaterThan(100)
        const files = readDocumentArchive(new Uint8Array(await readFile(zip))), converted = new TextDecoder().decode(files['document.' + (format === 'html' ? 'html' : 'md')])
        await writeFile(join(artifacts, 'web-' + format + '.zip'), await readFile(zip))
        expect(JSON.parse(new TextDecoder().decode(files['document.rove.json']))).toEqual(original)
        expect(converted).toContain(format === 'html' ? 'Saved &amp; useful' : 'Saved & useful')
        expect(converted).toContain('https://example.test/article'); expect(converted).not.toContain('<iframe')
        if (format === 'html') await writeFile(join(artifacts, 'web.html'), converted)
        await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
      }
      expect(youtubeRequests + vimeoRequests).toBe(requests); expect(await disk()).toEqual(original)
      await action('Export document'); const dialog = page.getByRole('dialog', { name: 'Export document', exact: true }), pdf = join(root, 'web.pdf')
      await dialog.getByLabel('Export format', { exact: true }).selectOption('pdf')
      await expect(dialog).toContainText('Embedded players are not included')
      await app!.browserWindow(page).then(window => window.evaluate((win, path) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path)) }, pdf))
      await dialog.getByRole('button', { name: 'Export PDF', exact: true }).click(); await expect(dialog.getByRole('status')).toContainText('PDF is ready')
      await expect.poll(async () => { try { return (await readFile(pdf)).subarray(0, 5).toString() } catch { return '' } }).toBe('%PDF-')
      const text = (await run('pdftotext', [pdf, '-'])).stdout
      expect(text).toContain('Saved & useful'); expect(text).toContain('My own description, kept locally.')
      await writeFile(join(artifacts, 'web.pdf'), await readFile(pdf)); await writeFile(join(artifacts, 'web-pdf-text.txt'), text)
      await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
      expect(youtubeRequests + vimeoRequests).toBe(requests); expect(await disk()).toEqual(original)
    })
    await test.step('independent HTML retains readable links and imports back into editable cards', async () => {
      const opening = app!.waitForEvent('window')
      await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 1100, height: 800, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(artifacts, 'web.html'))
      const consumer = await opening
      await expect(consumer.locator('figure[data-rove-web]').first()).toContainText('Saved & useful')
      await expect(consumer.locator('iframe')).toHaveCount(0); expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
      await consumer.screenshot({ path: join(artifacts, '03-independent-web-html.png') }); await consumer.close()
      await action('Import document'); const dialog = page.getByRole('dialog', { name: 'Import document', exact: true })
      await dialog.getByLabel('Document and attachments', { exact: true }).setInputFiles(join(artifacts, 'web.html'))
      await expect(dialog.getByRole('button', { name: 'Import as new document', exact: true })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Import as new document', exact: true }).click(); await expect(dialog).toHaveCount(0)
      await expect(editor().locator('[data-web-link]')).toHaveCount(8)
      await expect(editor().locator('[data-web-link]').first()).toContainText('Saved & useful')
      await expect(editor().locator('iframe')).toHaveCount(0)
      await editor().locator('[role=tab][title$="Notes/web.rove.json"]').click(); await expect(block('bookmark')).toBeVisible()
    })
    await test.step('editor stop cancels requests and restart preserves offline cards', async () => {
      const started = (await events()).filter(event => event.kind === 'start').length
      await block('slow').getByRole('button', { name: 'Refresh page details', exact: true }).click()
      await expect.poll(async () => (await events()).filter(event => event.kind === 'start').length).toBeGreaterThan(started)
      const aborted = (await events()).filter(event => event.kind === 'abort').length
      await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
      await expect.poll(async () => (await events()).filter(event => event.kind === 'abort').length).toBeGreaterThan(aborted)
      await enable('Text editor'); await open(); await expect(block('slow')).toContainText('Newer user content')
      await app!.close(); app = undefined; await launch()
      await expect(block('bookmark')).toContainText('Saved & useful'); await expect(block('failure')).toContainText('My own description, kept locally.')
      expect(await editor().locator('iframe').count()).toBe(0)
    })
    await test.step('actual narrow Chinese and light presentation remains usable', async () => {
      await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
      const config = JSON.parse(await readFile(settings, 'utf8')); config.locale = { preference: 'zh' }; config['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(config))
      await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
      await expect(page.getByRole('region', { name: zh['Document editor'], exact: true })).toBeVisible()
      const region = page.getByRole('region', { name: zh['Document editor'], exact: true })
      await expect(region.locator('[data-id=bookmark] [data-web-link]').first()).toContainText('Saved & useful')
      await page.screenshot({ path: join(artifacts, '02-web-cards-chinese-narrow.png') })
      expect(await region.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await region.locator('[data-id=bookmark] [data-web-link]').first().getByRole('button', { name: zh['Edit link card'], exact: true }).click()
      const dialog = page.getByRole('dialog', { name: zh['Link card'], exact: true })
      await expect(dialog.getByRole('button', { name: zh['Close link card'], exact: true })).toBeInViewport({ ratio: 1 })
      await expect(dialog.getByRole('button', { name: zh['Apply link card'], exact: true })).toBeInViewport({ ratio: 1 })
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await page.screenshot({ path: join(artifacts, '04-web-dialog-chinese-narrow.png') })
      await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0)
    })
    expect(errors).toEqual([])
  } catch (error) {
    await writeFile(join(artifacts, 'failure-document.json'), await readFile(path))
    await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {})
    throw error
  } finally {
    await page?.screenshot({ path: join(artifacts, 'last-window.png') }).catch(() => {})
    await writeFile(join(artifacts, 'stderr.log'), stderr); await writeFile(join(artifacts, 'page-errors.json'), JSON.stringify(errors))
    await writeFile(join(artifacts, 'events.json'), JSON.stringify(await events(), null, 2))
    try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
  }
})
