import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { webImageServer } from './fixtures/web-image-server.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { note, paragraph } from './native-document-fixture.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { markdownMediaResources } from '../packages/editor/src/shared/markdown-resources.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const { zipSync } = createRequire(resolve('packages/editor/package.json'))('fflate') as { zipSync(files: Record<string, Uint8Array>): Uint8Array }
const strToU8 = (text: string) => new TextEncoder().encode(text)
for (const format of ['native', 'html', 'markdown', 'collection'] as const)
test(`${format} file import keeps downloaded images locally with review, retry, cancellation and offline restart`, async () => {
  test.setTimeout(240000)
  const server = await webImageServer(), temporary = await mkdtemp(join(tmpdir(), 'rove-import-images-')), root = join(temporary, 'workspace'), profile = join(temporary, 'profile'), evidence = test.info().outputPath('evidence')
  for (const directory of [profile, evidence, join(root, 'Notes')]) await mkdir(directory, { recursive: true })
  const firstUrl = 'http://images.example/picture.png?token=fixture-private', secondUrl = 'http://images.example/second.png'
  const words = (text: string) => [{ type: 'text', text, styles: {} }]
  const native = note([
    { id: 'image', type: 'image', props: { url: firstUrl, alt: 'First image', caption: 'Keep caption', previewWidth: 160 } },
    { id: 'peer', type: 'image', props: { url: firstUrl, alt: 'Repeated image', previewWidth: 160 } },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [words('Image'), words('Neighbor')] }, { cells: [[{ type: 'roveInlineImage', props: { url: secondUrl, alt: 'Cell image', caption: 'Cell caption', width: 80, height: 40, href: firstUrl } }], words('Keep cell')] }] } },
    { id: 'link', type: 'paragraph', content: [{ type: 'link', href: firstUrl, content: words('Original web link') }] },
    paragraph('tail', 'Retained tail.'),
  ])
  const markdown = '# Imported images\n\n![First image|160x80][shared]\n\n![Repeated image][shared]\n\n| Image | Neighbor |\n| --- | --- |\n| ![Cell image\\|80x40](' + secondUrl + ' "Cell caption") | Keep cell |\n\n[Original web link][shared]\n\n[shared]: ' + firstUrl + ' "Keep caption"\n\nRetained tail.\n'
  const html = '<!doctype html><title>Imported images</title><h1>Imported images</h1><p><img src="' + firstUrl + '" alt="First image" width="160"></p><p><img src="' + firstUrl + '" alt="Repeated image"></p><table><tr><th>Image</th><th>Neighbor</th></tr><tr><td><img src="' + secondUrl + '" alt="Cell image" width="80" height="40"></td><td>Keep cell</td></tr></table><p><a href="' + firstUrl + '">Original web link</a></p><p>Retained tail.</p>'
  const guide = '\ufeff---\r\nkeep: ' + firstUrl + '\r\n---\n\n# Guide\r\n\n![Guide](' + firstUrl + ')\n\n[[../index]]\r\n\n```md\n![Code](http://images.example/never.png)\n```\n'
  const sourceBytes = format === 'collection' ? Buffer.from(zipSync({ 'index.md': strToU8(markdown), 'Nested/guide.md': strToU8(guide) })) : Buffer.from(format === 'native' ? JSON.stringify(native) : format === 'html' ? html : markdown)
  const sourcePath = join(temporary, format === 'collection' ? 'collection.zip' : format === 'native' ? 'source.rove.json' : 'source.' + (format === 'html' ? 'html' : 'md'))
  await writeFile(sourcePath, sourceBytes)
  await writeFile(join(root, 'Notes/start.rove.json'), JSON.stringify(note([paragraph('start', 'Starting note.')])) )
  const settings = join(profile, 'settings.json')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '', HTTP_PROXY: server.proxy, HTTPS_PROXY: server.proxy, NO_PROXY: 'localhost,127.0.0.1', http_proxy: server.proxy, https_proxy: server.proxy, no_proxy: 'localhost,127.0.0.1', ALL_PROXY: '', all_proxy: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], rendererRequests: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const nativeEditor = () => page.getByRole('region', { name: t('Document editor'), exact: true })
  const dialog = () => page.getByRole('dialog', { name: t('Import document'), exact: true })
  const download = () => dialog().getByRole('button', { name: t('Download remote images'), exact: true })
  const importAction = async () => { await nativeEditor().getByLabel(t('Document actions'), { exact: true }).click(); await nativeEditor().locator('details[open]').getByRole('button', { name: t('Import document'), exact: true }).click() }
  const select = async () => { await dialog().getByLabel(t('Document and attachments'), { exact: true }).setInputFiles(sourcePath); if (format === 'markdown') await dialog().getByLabel(t('Import as'), { exact: true }).selectOption('document'); await expect(download()).toBeEnabled() }
  const disk = async () => Object.fromEntries(await Promise.all((await readdir(join(root, 'Notes'), { recursive: true })).sort().map(async name => {
    try { return [name, (await readFile(join(root, 'Notes', name))).toString('base64')] } catch { return [name, '<directory>'] }
  })))
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (request.url().includes('images.example')) rendererRequests.push(request.url()) })
    await waitForNativeStartup(page)
    if (first) {
      await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: t('Enable'), exact: true }).click(); await page.getByRole('button', { name: t('Open view'), exact: true }).click()
    }
    first = false
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) })
  }
  try {
    await launch(); const baseline = await disk()
    await importAction(); await select()
    expect(server.requests).toHaveLength(0); expect(rendererRequests).toEqual([]); expect(await disk()).toEqual(baseline)
    if (format !== 'collection') {
      await expect(dialog().getByLabel(t('Import preview'), { exact: true })).toContainText(t('Remote image') + ': First image')
      await expect(dialog().getByLabel(t('Import preview'), { exact: true }).locator('img:not(.ProseMirror-separator)')).toHaveCount(0)
    }
    await page.screenshot({ path: join(evidence, '01-review-dark.png') })
    await dialog().getByRole('button', { name: t('Cancel'), exact: true }).click(); expect(await disk()).toEqual(baseline)
    await importAction()
    await dialog().getByLabel(t('Document and attachments'), { exact: true }).setInputFiles({ name: 'slow.md', mimeType: 'text/markdown', buffer: Buffer.from('![Slow](http://images.example/slow)') })
    await download().click(); await expect.poll(server.pending).toBe(1)
    await dialog().getByRole('button', { name: t('Cancel download'), exact: true }).click(); await expect.poll(server.pending).toBe(0)
    await expect(download()).toBeEnabled(); expect(await disk()).toEqual(baseline)
    await download().click(); await expect.poll(server.pending).toBe(1)
    await dialog().getByRole('button', { name: t('Close document panel'), exact: true }).click(); await expect.poll(server.pending).toBe(0)
    server.releaseSlow(); await importAction(); await select(); expect(await disk()).toEqual(baseline)
    server.fail('/second.png', true); await download().click()
    await expect(dialog().getByRole('alert')).toContainText(t('An image could not be downloaded. Retry, or import with its original web link.'))
    await expect(dialog().getByRole('alert')).not.toContainText('fixture-private')
    const firstDownloads = server.requests.filter(request => request.url === firstUrl).length
    expect(firstDownloads).toBe(1); expect(await disk()).toEqual(baseline)
    server.fail('/second.png', false)
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(560, 850))
    await download().scrollIntoViewIfNeeded(); await expect(download()).toBeInViewport(); await download().click()
    await expect(dialog().getByRole('status')).toContainText('2')
    await expect(download()).toHaveCount(0)
    expect(server.requests.filter(request => request.url === firstUrl)).toHaveLength(1)
    expect(server.requests.some(request => request.url.includes('/never.png'))).toBe(false)
    expect(await disk()).toEqual(baseline); expect(await readFile(sourcePath)).toEqual(sourceBytes)
    await page.screenshot({ path: join(evidence, '02-local-preview-chinese.png') })
    if (format !== 'collection') {
      await dialog().getByLabel(t('Import preview'), { exact: true }).locator('[data-document-inline-image]').scrollIntoViewIfNeeded()
      const images = dialog().getByLabel(t('Import preview'), { exact: true }).locator('img:not(.ProseMirror-separator)')
      await expect(images).toHaveCount(3)
      await expect.poll(() => images.evaluateAll(nodes => nodes.every(node => (node as HTMLImageElement).naturalWidth === 160))).toBe(true)
      await page.screenshot({ path: join(evidence, '03-table-image-preview.png') })
    }
    await dialog().getByRole('button', { name: t(format === 'collection' ? 'Import Markdown collection' : 'Import as new document'), exact: true }).click()
    await expect(dialog()).toHaveCount(0)
    const saved = await disk(), paths = Object.keys(saved).filter(path => !(path in baseline) && /\.(md|rove\.json)$/.test(path))
    expect(paths).toHaveLength(format === 'collection' ? 2 : 1)
    const assets: string[] = []
    for (const path of paths) {
      const source = await readFile(join(root, 'Notes', path), 'utf8')
      if (path.endsWith('.md')) {
        const images = markdownMediaResources('Notes/' + path, source).filter(image => image.image)
        expect(images.every(image => !image.remote)).toBe(true)
        for (const image of images) if (!image.remote) assets.push(image.path)
        if (path.endsWith('guide.md')) expect(source).toContain('```md\n![Code](http://images.example/never.png)\n```\n')
        else { expect(source).toContain('[Original web link][shared]'); expect(source).toContain('[shared]: ' + firstUrl) }
      } else {
        const parsed = JSON.parse(source), links: string[] = []
        const visit = (value: any) => {
          if (Array.isArray(value)) value.forEach(visit)
          else if (value && typeof value === 'object') {
            if (value.type === 'link' && typeof value.href === 'string') links.push(value.href)
            if (['image', 'roveInlineImage'].includes(value.type)) {
              expect(value.props.url).toMatch(/^rove-asset:/); assets.push(documentAsset(value.props.url)!.path)
              if (value.props.alt === 'Cell image' && format !== 'html') expect(value.props).toMatchObject({ width: 80, height: 40, caption: 'Cell caption' })
            }
            Object.values(value).forEach(visit)
          }
        }
        visit(parsed.blocks)
        expect(links).toContain(firstUrl); expect(source).toContain('Retained tail.')
      }
      await writeFile(join(evidence, path.endsWith('guide.md') ? 'saved-guide.md' : 'saved-document' + (path.endsWith('.md') ? '.md' : '.json')), source)
    }
    expect(assets).toHaveLength(format === 'collection' ? 4 : 3)
    for (const [index, path] of [...new Set(assets)].entries()) {
      const bytes = await readFile(join(root, path)); expect(bytes).toEqual(server.bytes); await writeFile(join(evidence, 'image-' + index + '.png'), bytes)
    }
    const requestCount = server.requests.length; server.available(false)
    await app!.close(); app = undefined; await launch()
    const content = format === 'collection' ? page.getByRole('region', { name: t('Text editor'), exact: true }).locator('.cm-content').first() : nativeEditor().locator('[data-document-editor] .bn-editor')
    await expect(content).toContainText('Retained tail.')
    const restoredImages = format === 'collection' ? page.locator('[data-source-pane] .rove-markdown-image img') : nativeEditor().locator('[data-document-editor] img:not(.ProseMirror-separator)')
    await expect(restoredImages).toHaveCount(3)
    await expect.poll(() => restoredImages.evaluateAll(nodes => nodes.every(node => (node as HTMLImageElement).naturalWidth === 160))).toBe(true)
    expect(server.requests).toHaveLength(requestCount); expect(rendererRequests).toEqual([])
    await content.press('Control+End'); await page.keyboard.press('End'); await page.keyboard.type(' Edited after offline reopen.')
    const editedPath = paths.find(path => !path.endsWith('guide.md'))!
    await expect.poll(() => readFile(join(root, 'Notes', editedPath), 'utf8')).toContain('Edited after offline reopen.')
    await writeFile(join(evidence, 'saved-after-reopen' + (format === 'collection' ? '.md' : '.json')), await readFile(join(root, 'Notes', editedPath)))
    expect(await readFile(sourcePath)).toEqual(sourceBytes); expect(errors).toEqual([])
    await writeFile(join(evidence, 'original-source'), sourceBytes); await writeFile(join(evidence, 'original-image.png'), server.bytes)
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ format, root, sourcePath, paths, assets, requests: server.requests, rendererRequests, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await server.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
