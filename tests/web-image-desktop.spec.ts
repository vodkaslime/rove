import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { webImageServer } from './fixtures/web-image-server.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { note, paragraph } from './native-document-fixture.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { readDocumentArchive } from '../packages/editor/src/shared/document-portability.js'
import { readMarkdownComments } from '../packages/editor/src/shared/markdown-comments.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const format of ['markdown', 'native'] as const) for (const scope of ['primary', 'private'] as const) test(`${format} ${scope} imports real web image bytes into original local attachment and recovery owners`, async () => {
  test.setTimeout(180000)
  const server = await webImageServer(), root = await mkdtemp(join(tmpdir(), 'rove-web-image-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'Notes')]) await mkdir(directory, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, format === 'markdown' ? 'writing.md' : 'Notes/writing.rove.json')
  const native = note([paragraph('before', 'Original paragraph.'), { id: 'image', type: 'image', props: { url: '', alt: 'Network picture' } }, paragraph('after', 'Retained tail')])
  const original = format === 'markdown' ? '# Web images\n\nOriginal paragraph.\n\nRetained tail.\n' : JSON.stringify(native)
  await writeFile(path, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '', HTTP_PROXY: server.proxy, HTTPS_PROXY: server.proxy, NO_PROXY: 'localhost,127.0.0.1', http_proxy: server.proxy, https_proxy: server.proxy, no_proxy: 'localhost,127.0.0.1', ALL_PROXY: '', all_proxy: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t(format === 'markdown' ? 'Text editor' : 'Document editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator(format === 'markdown' ? '[data-markdown-suggestion-editor]' : '[data-suggestion-editor]')
    : format === 'markdown' ? shell().locator('[data-source-pane]').first() : shell().locator('[data-document-editor]')
  const showComments = async () => {
    if (await comments().isVisible()) return
    if (format === 'markdown') { await shell().getByLabel(t('Editor actions'), { exact: true }).click(); await shell().getByRole('button', { name: t('Document comments'), exact: true }).click() }
    else await shell().getByRole('button', { name: t('Document comments'), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
    await selectModule(page, t('Text editor'))
    if (first) await page.getByRole('button', { name: t('Enable'), exact: true }).click()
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
  const snapshot = async (): Promise<string> => scope === 'primary' ? readFile(path, 'utf8') : page.evaluate(({ format, id }) => {
    for (const key of Object.keys(localStorage)) {
      if (format === 'markdown' && key.startsWith('rove.editor.draft.v1.')) {
        const value = JSON.parse(localStorage.getItem(key)!)
        for (const buffer of [value, ...value.others ?? []]) if (buffer.path === 'writing.md' && buffer.commentDrafts?.['0']) return String(buffer.commentDrafts['0'].replacement)
      }
    }
    // Native private data is inspected through the rendered document and the
    // unchanged ordinary file; its recovery storage shape stays private.
    return id
  }, { format, id: native.id })
  const pixels = async () => {
    const image = owner().locator(format === 'markdown' ? '.rove-markdown-image img' : '[data-id="image"] img').first()
    await expect(image).toHaveJSProperty('naturalWidth', 160)
    await expect.poll(() => image.evaluate(node => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]
    })).toEqual([30, 90, 220, 255])
  }
  try {
    await launch()
    if (scope === 'private' && format === 'markdown') {
      const text = shell().locator('.cm-content').first(); await text.press('Control+Home'); await text.press('Control+f')
      const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
      await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
    } else if (scope === 'private') {
      await shell().locator('[data-document-editor] [data-id="image"]').first().hover()
      await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
      await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click()
    }
    const baseline = await snapshot()
    if (format === 'markdown') {
      await owner().locator('.cm-content').first().press('Control+End')
      if (scope === 'primary') await shell().getByLabel(t('Editor actions'), { exact: true }).click()
      await (scope === 'primary' ? shell() : owner()).getByRole('button', { name: t('Insert image from URL'), exact: true }).click()
    } else {
      await owner().locator('[data-id="image"]').getByText('Add image', { exact: true }).click()
      await page.getByRole('tab', { name: t('Image URL'), exact: true }).click()
    }
    const input = () => page.getByRole('textbox', { name: t('Image URL'), exact: true })
    const download = () => page.getByRole('button', { name: t('Download image'), exact: true })
    if (format === 'markdown' && scope === 'primary') {
      await input().fill('http://images.example/corrupt'); await download().click()
      await expect(page.getByRole('alert')).toContainText(t('The downloaded image is damaged or exceeds the configured image limits.'))
      expect(await snapshot()).toBe(baseline)
      await input().fill('http://images.example/slow'); await download().click(); await expect.poll(server.pending).toBe(1)
      await page.getByRole('button', { name: t('Cancel download'), exact: true }).click(); await expect(download()).toBeEnabled()
      await expect.poll(server.pending).toBe(0); expect(await snapshot()).toBe(baseline)
    }
    await input().fill('http://images.example/redirect'); await download().click()
    if (format === 'markdown') {
      const dialog = page.getByRole('dialog', { name: t('Insert image from URL'), exact: true })
      await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 160)
      if (scope === 'primary') {
        await input().fill('http://images.example/corrupt')
        await expect(dialog.locator('img')).toHaveCount(0)
        await expect(dialog.getByRole('button', { name: t('Insert image'), exact: true })).toBeDisabled()
        await download().click(); await expect(dialog.getByRole('alert')).toContainText(t('The downloaded image is damaged or exceeds the configured image limits.'))
        await input().fill('http://images.example/redirect'); await download().click()
        await expect(dialog.locator('img')).toHaveJSProperty('naturalWidth', 160)
      }
      expect(await snapshot()).toBe(baseline)
      await page.screenshot({ path: join(evidence, '01-image-url-preview.png') })
      await dialog.getByRole('button', { name: t('Insert image'), exact: true }).click(); await expect(dialog).toHaveCount(0)
    }
    await pixels()
    let assetPath = 'Notes/assets/' + createHash('sha256').update(server.bytes).digest('hex') + '/picture.png'
    await expect.poll(() => readFile(join(root, assetPath)).catch(() => Buffer.alloc(0))).toEqual(server.bytes)
    if (scope === 'private') expect(await readFile(path, 'utf8')).toBe(original)
    if (format === 'markdown') {
      await expect.poll(async () => markdownResources('writing.md', await snapshot()).map(value => value.path)).toContain(assetPath)
      const saved = await snapshot(), text = owner().locator('.cm-content').first()
      await text.focus(); await text.press('Control+z'); await expect.poll(snapshot).toBe(baseline)
      await text.press('Control+Shift+z'); await expect.poll(snapshot).toBe(saved); await pixels()
    }
    {
      const openDetails = async () => {
        if (format === 'markdown') {
          const image = owner().locator('.rove-markdown-image').first(); await image.hover()
          await image.getByRole('button', { name: t('Image details'), exact: true }).click()
        } else {
          await owner().locator('[data-id="image"] img').click()
          await page.getByRole('button', { name: t('Image details'), exact: true }).click()
        }
        return page.getByRole('dialog', { name: t('Image details'), exact: true })
      }
      let dialog = await openDetails()
      const alt = await dialog.getByRole('textbox', { name: t('Alternative text'), exact: true }).inputValue()
      await dialog.locator('summary').filter({ hasText: t('Image URL') }).click()
      if (format === 'native') {
        await dialog.getByRole('textbox', { name: t('Image URL'), exact: true }).fill('unfinished address')
        await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click()
        await expect(dialog).toHaveCount(0)
        dialog = await openDetails(); await dialog.locator('summary').filter({ hasText: t('Image URL') }).click()
      }
      await dialog.getByRole('textbox', { name: t('Image URL'), exact: true }).fill('http://images.example/replacement.png')
      await dialog.getByRole('button', { name: t('Download image'), exact: true }).click()
      if (format === 'markdown') await expect(dialog.getByRole('button', { name: t('Keep current image'), exact: true })).toBeVisible()
      else await expect(dialog.getByLabel(t('Display name'), { exact: true })).toHaveValue('replacement.png')
      await expect(dialog.getByRole('textbox', { name: t('Alternative text'), exact: true })).toHaveValue(alt)
      await dialog.getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(dialog).toHaveCount(0)
      expect(await readFile(join(root, assetPath))).toEqual(server.bytes)
      assetPath = assetPath.replace('/picture.png', '/replacement.png')
      await expect.poll(() => readFile(join(root, assetPath)).catch(() => Buffer.alloc(0))).toEqual(server.bytes)
      if (format === 'markdown') await expect.poll(async () => markdownResources('writing.md', await snapshot())[0]?.path).toBe(assetPath)
      else if (scope === 'primary') await expect.poll(async () => JSON.parse(await readFile(path, 'utf8')).blocks.find((block: { id: string }) => block.id === 'image').props.url).toContain(encodeURIComponent(assetPath))
      else expect(await readFile(path, 'utf8')).toBe(original)
      await pixels()
    }
    await page.screenshot({ path: join(evidence, '02-local-image.png') })
    server.available(false)
    const count = server.requests.length
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await pixels(); expect(server.requests.length).toBe(count)
    if (scope === 'private') {
      expect(await readFile(path, 'utf8')).toBe(original)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click()
      await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
      await expect.poll(async () => format === 'markdown' ? markdownResources('writing.md', await readFile(path, 'utf8')).length
        : String(JSON.parse(await readFile(path, 'utf8')).blocks.find((block: { id: string }) => block.id === 'image')?.props?.url ?? '').length).toBeGreaterThan(0)
    }
    const saved = await readFile(path, 'utf8')
    if (format === 'markdown') {
      expect(markdownResources('writing.md', saved)[0]!.path).toBe(assetPath)
      expect(saved).toContain('Retained tail.')
      if (scope === 'private') expect(Object.values(readMarkdownComments(saved).threads)).toHaveLength(1)
    } else {
      const value = JSON.parse(saved); expect(value.blocks.filter((block: { id: string }) => block.id !== 'image')).toEqual(native.blocks.filter(block => block.id !== 'image'))
      expect(value.blocks.find((block: { id: string }) => block.id === 'image').props.url).toContain(encodeURIComponent(assetPath))
    }
    if (scope === 'primary') {
      await shell().getByLabel(t(format === 'markdown' ? 'Editor actions' : 'Document actions'), { exact: true }).click()
      await shell().getByRole('button', { name: t('Export document'), exact: true }).click()
      const dialog = page.getByRole('dialog', { name: t('Export document'), exact: true })
      await dialog.getByLabel(t('Export format'), { exact: true }).selectOption('html')
      const archive = join(evidence, 'offline-html.zip')
      await (await app!.browserWindow(page)).evaluate((win, file) => { win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(file)) }, archive)
      await dialog.getByRole('button', { name: t('Download package'), exact: true }).click()
      await expect.poll(() => readFile(archive).then(bytes => bytes.length, () => 0)).toBeGreaterThan(100)
      const files = readDocumentArchive(await readFile(archive)), exported = join(evidence, 'offline-html')
      expect(Object.values(files).some(bytes => Buffer.from(bytes).equals(server.bytes))).toBe(true)
      for (const [name, bytes] of Object.entries(files)) { await mkdir(dirname(join(exported, name)), { recursive: true }); await writeFile(join(exported, name), bytes) }
      await dialog.getByRole('button', { name: t('Close document panel'), exact: true }).click()
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ BrowserWindow }, path) => { const win = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(path) }, join(exported, 'document.html'))
      const consumer = await opened
      expect(await consumer.evaluate(() => 'rove' in window)).toBe(false)
      await expect(consumer.locator('img').first()).toHaveJSProperty('naturalWidth', 160)
      await expect.poll(() => consumer.locator('img').first().evaluate(node => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
        const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]
      })).toEqual([30, 90, 220, 255])
      await consumer.screenshot({ path: join(evidence, '03-independent-offline-html.png') }); await consumer.close()
      expect(server.requests.length).toBe(count)
    }
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    if (format === 'markdown' && scope === 'primary') {
      await shell().getByLabel(t('Editor actions'), { exact: true }).click()
      await shell().getByRole('button', { name: t('Insert image from URL'), exact: true }).click()
      const dialog = page.getByRole('dialog', { name: t('Insert image from URL'), exact: true })
      await expect(dialog.getByRole('textbox', { name: t('Image URL'), exact: true })).toBeInViewport()
      await expect(dialog.getByRole('button', { name: t('Download image'), exact: true })).toBeInViewport()
      await expect(dialog.getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
      await page.screenshot({ path: join(evidence, '03-image-url-narrow-chinese.png') })
      await dialog.getByRole('button', { name: t('Cancel'), exact: true }).click()
    }
    await page.screenshot({ path: join(evidence, '04-local-image-narrow.png') })
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document.txt'), saved); await writeFile(join(evidence, 'picture.png'), await readFile(join(root, assetPath)))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ format, scope, root, assetPath, requests: server.requests, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await server.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify({ errors, requests: server.requests }))
  }
})
