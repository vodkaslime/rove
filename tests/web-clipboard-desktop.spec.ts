import { test, expect, _electron as electron, chromium, type ElectronApplication, type Page, type BrowserContext } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { webImageServer } from './fixtures/web-image-server.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { note, paragraph } from './native-document-fixture.js'
import { NativeDocumentCodec } from '../packages/editor/src/host/native-document.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import type { DocumentBlock } from '../packages/editor/src/shared/document.js'
import type { DocumentRecovery } from '../packages/editor/src/client/documents.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const format of ['native', 'markdown'] as const) for (const scope of ['primary', 'private'] as const)
test(`${format} ${scope} retains real browser image clipboard content locally with one undo and offline restart`, async () => {
  test.setTimeout(240000)
  const server = await webImageServer(), root = await mkdtemp(join(tmpdir(), 'rove-web-clipboard-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'Notes')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), file = join(root, format === 'native' ? 'Notes/writing.rove.json' : 'writing.md')
  const native = note([paragraph('target', 'Original paragraph.'), paragraph('tail', 'Retained tail.')])
  const original = format === 'native' ? JSON.stringify(native) : '# Clipboard\n\nOriginal paragraph.\n\nRetained tail.\n'
  await writeFile(file, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const embedded = clipboardPng([20, 180, 100]), remote = 'http://images.example/picture.png'
  const html = '<!doctype html><html><body><article id="source"><h2>Copied article</h2><p>Keep <strong>bold text</strong> and <a href="https://example.com/docs">the source link</a>.</p><p>Before picture <img alt="Web picture" width="160" height="80" src="' + remote + '"> after picture.</p><p><img alt="Embedded picture" width="160" height="80" src="data:image/png;base64,' + embedded.toString('base64') + '"></p><table><tr><th>Name</th><th>Picture</th></tr><tr><td><em>Retained cell</em></td><td>Cell before <img alt="Repeated web picture" width="160" height="80" src="' + remote + '"> cell after</td></tr></table><p>Copied end.</p></article></body></html>'
  const source = join(root, 'donor.html'); await writeFile(source, html)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '', HTTP_PROXY: server.proxy, HTTPS_PROXY: server.proxy, NO_PROXY: 'localhost,127.0.0.1', http_proxy: server.proxy, https_proxy: server.proxy, no_proxy: 'localhost,127.0.0.1', ALL_PROXY: '', all_proxy: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, browser: BrowserContext | undefined, page!: Page, donor!: Page, first = true, chinese = false
  const errors: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t(format === 'native' ? 'Document editor' : 'Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator(format === 'native' ? '[data-suggestion-editor]' : '[data-markdown-suggestion-editor]')
    : shell().locator(format === 'native' ? '[data-document-editor]' : '[data-source-pane]').first()
  const content = () => owner().locator(format === 'native' ? '.bn-editor' : '.cm-content').first()
  const showComments = async () => {
    if (await comments().isVisible()) return
    if (format === 'markdown') { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
    else await shell().getByRole('button', { name: t('Document comments'), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, t('Text editor')); if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
    await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) })
    if (first && format === 'markdown') {
      const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
      if (await rich.isVisible()) { await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click() }
      await openSourceFile(page, 'writing.md')
    }
    first = false
  }
  const snapshot = async (): Promise<DocumentBlock[] | string> => {
    if (scope === 'primary') { const value = await readFile(file, 'utf8'); return format === 'native' ? JSON.parse(value).blocks : value }
    return page.evaluate(({ format, id }) => {
      for (const key of Object.keys(localStorage)) {
        if (format === 'native' && key.startsWith('rove.documents.pending.v2.')) {
          const value = JSON.parse(localStorage.getItem(key)!) as DocumentRecovery
          const draft = Object.values(value.commentDrafts ?? {}).find(draft => draft.documentId === id && draft.slot === 0)
          if (draft?.blockSuggestion) return draft.blockSuggestion.blocks
        }
        if (format === 'markdown' && key.startsWith('rove.editor.draft.v1.')) {
          const value = JSON.parse(localStorage.getItem(key)!)
          for (const buffer of [value, ...value.others ?? []]) if (buffer.path === 'writing.md' && buffer.commentDrafts?.['0']) return String(buffer.commentDrafts['0'].replacement)
        }
      }
      return format === 'native' ? [] : ''
    }, { format, id: native.id })
  }
  const canonical = (value: DocumentBlock[] | string) => typeof value === 'string' ? value : new NativeDocumentCodec({ ...native, blocks: value }).node.toJSON()
  const images = (value: DocumentBlock[] | string) => {
    if (typeof value === 'string') return markdownResources('writing.md', value).filter(resource => resource.image).map(resource => resource.path ?? resource.href)
    const urls: string[] = []
    const visit = (row: unknown) => {
      if (Array.isArray(row)) row.forEach(visit)
      else if (row && typeof row === 'object') {
        const item = row as Record<string, unknown>
        if (['image', 'roveInlineImage'].includes(String(item.type))) urls.push(String((item.props as Record<string, unknown>)?.url ?? ''))
        else Object.values(item).forEach(visit)
      }
    }
    visit(value); return urls
  }
  const requests = () => server.requests.filter(request => request.headers['user-agent'] === 'rove-document-editor')
  const copy = async () => {
    await donor.bringToFront(); await donor.locator('h2').click()
    await donor.locator('#source').evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); const selection = window.getSelection()!; selection.removeAllRanges(); selection.addRange(range) })
    await donor.keyboard.press('Control+c')
    await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('Copied article')
    await page.bringToFront(); await content().press('Control+End')
    await page.keyboard.press('Control+v')
  }
  const pixels = async () => {
    const pictures = owner().locator(format === 'native' ? '.bn-editor [data-content-type="image"], .bn-editor [data-document-inline-image]' : '.rove-markdown-image')
    await expect(pictures).toHaveCount(3)
    for (const [index, color] of [[30, 90, 220], [20, 180, 100], [30, 90, 220]].entries()) {
      // Inline images mount their pixels only after entering the scroll viewport.
      const picture = pictures.nth(index); await picture.scrollIntoViewIfNeeded()
      const image = picture.locator('img'); await expect(image).toHaveJSProperty('naturalWidth', 160)
      await expect.poll(() => image.evaluate(node => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data] })).toEqual([...color, 255])
    }
  }
  try {
    await launch()
    if (scope === 'private') {
      if (format === 'native') {
        await shell().locator('[data-document-editor] [data-id="target"]').first().hover(); await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
        await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click()
      } else {
        const text = shell().locator('.cm-content').first(); await text.press('Control+Home'); await text.press('Control+f')
        const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
        await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
      }
    }
    const before = await snapshot(); expect(JSON.stringify(before)).toContain('Original paragraph.')
    browser = await chromium.launchPersistentContext(join(root, '.chrome'), { executablePath: '/usr/bin/google-chrome', headless: false,
      args: ['--disable-gpu', '--no-first-run', '--ozone-platform=x11', '--proxy-server=' + server.proxy], viewport: { width: 1000, height: 850 } })
    donor = browser.pages()[0]!; await donor.goto(pathToFileURL(source).href)
    for (const picture of await donor.locator('img').all()) await expect(picture).toHaveJSProperty('naturalWidth', 160)
    await donor.screenshot({ path: join(evidence, '01-real-browser-source.png') })
    server.available(false); const failedRequests = requests().length; await copy()
    if (format === 'native') {
      await expect.poll(async () => images(await snapshot()).filter(url => url === remote).length).toBe(2)
      await expect.poll(async () => images(await snapshot()).filter(url => url?.startsWith('rove-asset:')).length).toBe(1)
      expect(JSON.stringify(await snapshot())).toContain('Copied end.')
      await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))
    } else {
      await expect(shell().getByRole('alert')).toContainText(t('A pasted web image could not be downloaded. Check the connection or copy the content again.'))
      expect(await snapshot()).toBe(before)
    }
    expect(requests().length - failedRequests).toBe(1)
    if (format === 'markdown' && scope === 'private') {
      await donor.locator('img[src^="http"]').evaluateAll(images => { for (const image of images) image.setAttribute('src', 'http://images.example/slow') })
      const pending = requests().length
      server.available(true); await copy()
      await expect.poll(() => requests().slice(pending).some(request => request.url.endsWith('/slow'))).toBe(true)
      await expect(owner().getByRole('status')).toContainText(t('Preparing pasted content…'))
      await content().press('Control+End'); await page.keyboard.insertText('x')
      await expect.poll(snapshot).toBe(before + 'x')
      server.releaseSlow()
      await expect(shell().getByRole('alert')).toContainText(t('The document or insertion point changed. Paste again at the new position.'))
      expect(await snapshot()).toBe(before + 'x'); expect(await readFile(file, 'utf8')).toBe(original)
      await content().press('Control+z'); await expect.poll(snapshot).toBe(before)
      await donor.locator('img[src^="http"]').evaluateAll((images, href) => { for (const image of images) image.setAttribute('src', href) }, remote)
    }
    server.available(true); const start = requests().length; await copy()
    await expect.poll(async () => images(await snapshot()).filter(url => url?.startsWith(format === 'native' ? 'rove-asset:' : 'Notes/assets/')).length).toBe(3)
    const saved = await snapshot(); expect(requests().length - start).toBe(1)
    expect(JSON.stringify(saved)).toContain('Copied end.'); expect(JSON.stringify(saved)).toContain('Retained cell'); expect(JSON.stringify(saved)).toContain('https://example.com/docs')
    for (const url of images(saved)) {
      const path = format === 'native' ? documentAsset(url!)!.path : url!
      const bytes = await readFile(join(root, path)); expect(bytes.equals(server.bytes) || bytes.equals(embedded)).toBe(true)
    }
    if (scope === 'private') expect(await readFile(file, 'utf8')).toBe(original)
    await pixels(); await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))
    await content().press('Control+Shift+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(saved)); await pixels()
    if (format === 'native') {
      const downloaded = requests().length
      await content().press('Control+Home'); await content().press('Control+Shift+End'); await content().press('Control+c')
      await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('Copied end.')
      // The donor already contains the same plain text. Wait for this copy's
      // actual completion before racing the asynchronous OS clipboard rewrite.
      await expect((scope === 'private' ? comments() : shell()).getByRole('status').filter({ hasText: t('Copied to clipboard') })).toBeVisible()
      await content().press('Control+End'); await content().press('Control+v')
      await expect.poll(async () => images(await snapshot()).length).toBe(6)
      expect(images(await snapshot()).sort()).toEqual([...images(saved), ...images(saved)].sort())
      expect(requests().length).toBe(downloaded)
      await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(saved))
      await content().press('Control+Shift+z'); await expect.poll(async () => images(await snapshot()).length).toBe(6)
      await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(saved)); await pixels()
    }
    await page.screenshot({ path: join(evidence, '02-local-images-dark.png') })
    await browser.close(); browser = undefined; server.available(false)
    const offline = requests().length
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(saved)); await pixels(); expect(requests().length).toBe(offline)
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await pixels(); await page.screenshot({ path: join(evidence, '03-offline-chinese-light.png') })
    if (format === 'markdown') {
      const columns = await owner().locator('.rove-markdown-table th').evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().width))
      expect(columns).toHaveLength(2); expect(columns[0]!).toBeGreaterThan(120)
      expect(columns[0]! / columns[1]!).toBeCloseTo(1, 1)
    }
    if (scope === 'private') {
      expect(await readFile(file, 'utf8')).toBe(original)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
    }
    await expect.poll(async () => (await readFile(file, 'utf8')).includes('Copied end.')).toBe(true)
    expect(await readFile(file, 'utf8')).toContain('Retained tail.')
    for (const request of requests()) { expect(request.headers.cookie).toBeUndefined(); expect(request.headers.authorization).toBeUndefined() }
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document' + (format === 'native' ? '.json' : '.md')), await readFile(file))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ format, scope, root, before, saved, requests: requests(), errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await browser?.close(); await app?.close(); await server.close()
    await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
