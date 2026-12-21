import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile } from './editor-actions.js'
import { note, paragraph } from './native-document-fixture.js'
import { NativeDocumentCodec } from '../packages/editor/src/host/native-document.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { markdownMediaResources } from '../packages/editor/src/shared/markdown-resources.js'
import type { DocumentBlock, Json } from '../packages/editor/src/shared/document.js'
import type { DocumentRecovery } from '../packages/editor/src/client/documents.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const format of ['native', 'markdown'] as const) for (const scope of ['primary', 'private'] as const)
test(`${format} ${scope} image crops preserve originals, peer references and undo through restart`, async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-image-crop-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  const colors = [[230, 40, 30], [20, 180, 100], [30, 90, 220], [240, 190, 20]] as const
  const bytes = clipboardPng((x, y) => colors[(x >= 80 ? 1 : 0) + (y >= 40 ? 2 : 0)]!)
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/original.png', url = 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fpng'
  for (const directory of [profile, evidence, join(root, asset, '..')]) await mkdir(directory, { recursive: true })
  await writeFile(join(root, asset), bytes); await writeFile(join(evidence, 'original.png'), bytes)
  const words = (text: string) => [{ type: 'text', text, styles: {} }]
  const native = note([{ id: 'group', type: 'paragraph', content: words('Crop examples'), children: [
    { id: 'image', type: 'image', props: { url, alt: 'Original description', caption: 'Keep caption', name: 'original.png', previewWidth: 160 } },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [words('Image'), words('Neighbor')] },
      { cells: [[...words('Before '), { type: 'roveInlineImage', props: { url, alt: 'Cell description', caption: 'Cell caption', width: 160, height: 80, href: 'https://example.com/' } }, ...words(' after')], words('Keep cell')] }] } },
    { id: 'peer', type: 'image', props: { url, alt: 'Peer image', name: 'original.png', previewWidth: 160 } },
  ] }, paragraph('tail', 'Retained tail.')])
  const body = '## Crop examples\n\n![Original description|160x80](' + asset + ' "Keep caption")\n\n| Image | Neighbor |\n| --- | --- |\n| ![Cell description\\|160x80](' + asset + ' "Cell caption") | **Keep cell** |\n\n![Peer image](' + asset + ')\n'
  const original = format === 'native' ? JSON.stringify(native) : '# Cropping\n\nOriginal paragraph.\n\n' + (scope === 'primary' ? body : '') + '\nRetained tail.\n'
  const file = join(root, format === 'native' ? 'Notes/writing.rove.json' : 'writing.md'), settings = join(profile, 'settings.json')
  await writeFile(file, original); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], t = (key: keyof typeof en) => (chinese ? zh : en)[key]
  const shell = () => page.getByRole('region', { name: t(format === 'native' ? 'Document editor' : 'Text editor'), exact: true })
  const comments = () => shell().getByRole('complementary', { name: t('Document comments'), exact: true })
  const owner = () => scope === 'private' ? comments().locator(format === 'native' ? '[data-suggestion-editor]' : '[data-markdown-suggestion-editor]')
    : shell().locator(format === 'native' ? '[data-document-editor]' : '[data-source-pane]').first()
  const content = () => owner().locator(format === 'native' ? '.bn-editor' : '.cm-content').first()
  const form = () => page.getByRole('dialog', { name: t('Image details'), exact: true })
  const crop = () => page.getByRole('dialog', { name: t('Crop image'), exact: true })
  const pictures = () => owner().locator(format === 'native' ? '[data-content-type="image"], [data-document-inline-image]' : '.rove-markdown-image')
  const showComments = async () => {
    if (await comments().isVisible()) return
    if (format === 'markdown') await shell().getByLabel(t('Editor actions'), { exact: true }).click()
    await shell().getByRole('button', { name: t('Document comments'), exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) {
      await page.getByRole('button', { name: t('Hide Agent sidebar'), exact: true }).click()
      await selectModule(page, t('Text editor')); await page.getByRole('button', { name: t('Enable'), exact: true }).click()
      await page.getByRole('button', { name: t('Open view'), exact: true }).click()
      const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: t('Maximize pane'), exact: true })
      if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    }
    await (await app.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(1100, 900) })
    if (first && format === 'markdown') {
      const rich = page.getByRole('region', { name: t('Document editor'), exact: true })
      if (await rich.isVisible()) { await rich.getByLabel(t('Document actions'), { exact: true }).click(); await rich.getByRole('button', { name: t('Open source editor'), exact: true }).click() }
      await openSourceFile(page, 'writing.md')
    }
    first = false
    await expect(shell()).toBeVisible()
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
  const references = (value: DocumentBlock[] | string) => {
    if (typeof value === 'string') return markdownMediaResources('writing.md', value).map(image => ({ path: image.path!, alt: image.alt, caption: image.title, width: image.width, height: image.height }))
    const images: { path: string; alt: string; caption: string; width?: number; height?: number }[] = []
    const visit = (value: Json) => {
      if (Array.isArray(value)) value.forEach(visit)
      else if (value && typeof value === 'object') {
        if (['image', 'roveInlineImage'].includes(String(value.type))) {
          const props = value.props as Record<string, Json>
          images.push({ path: documentAsset(String(props.url))!.path, alt: String(props.alt), caption: String(props.caption), width: Number(props.width || props.previewWidth) || undefined, height: Number(props.height) || undefined })
        } else Object.values(value).forEach(visit)
      }
    }
    visit(value as unknown as Json); return images
  }
  const details = async (index: number) => {
    const picture = pictures().nth(index); await picture.scrollIntoViewIfNeeded(); await picture.hover()
    if (format === 'native' && index !== 1) { await picture.locator('img').click(); await page.locator('.bn-formatting-toolbar').getByRole('button', { name: t('Image details'), exact: true }).click() }
    else await picture.getByRole('button', { name: t('Image details'), exact: true }).click()
    await expect(form().locator('img')).toHaveJSProperty('naturalWidth', 160)
  }
  const beginCrop = async () => { await form().getByRole('button', { name: t('Crop image'), exact: true }).click(); await expect(crop().getByRole('img', { name: t('Image to crop'), exact: true })).toHaveJSProperty('naturalWidth', 160) }
  const precise = async (width: number, height: number, x: number, y: number) => {
    if (!await crop().getByRole('spinbutton', { name: t('Crop width'), exact: true }).isVisible()) await crop().locator('summary').click()
    for (const [key, value] of [['Crop width', width], ['Crop height', height], ['Crop left', x], ['Crop top', y]] as const)
      await crop().getByRole('spinbutton', { name: t(key), exact: true }).fill(String(value))
  }
  const pixels = async (image: Locator, width: number, height: number, color: readonly number[]) => {
    await expect(image).toHaveJSProperty('naturalWidth', width); await expect(image).toHaveJSProperty('naturalHeight', height)
    await expect.poll(() => image.evaluate(node => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.drawImage(node as HTMLImageElement, 0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data] })).toEqual([...color, 255])
  }
  const assets = async () => (await readdir(join(root, 'Notes/assets'), { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).length
  try {
    await launch()
    if (scope === 'private') {
      if (format === 'native') {
        await shell().locator('[data-document-editor] [data-id="group"] .bn-inline-content').first().hover(); await page.getByRole('button', { name: 'Open block menu', exact: true }).click()
        await page.getByRole('menuitem', { name: t('Suggest block changes'), exact: true }).click()
      } else {
        const text = shell().locator('.cm-content').first(); await text.press('Control+Home'); await text.press('Control+f')
        const find = shell().getByRole('textbox', { name: t('Find'), exact: true }); await find.fill('Original paragraph.'); await find.press('Enter'); await find.press('Escape')
        await page.keyboard.press('Control+Alt+m'); await comments().getByRole('button', { name: t('Suggest changes to this passage'), exact: true }).click()
        await owner().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('source'); await content().fill(body)
        await owner().getByLabel(t('Suggested Markdown view'), { exact: true }).selectOption('live')
      }
    }
    const before = await snapshot(); expect(references(before)).toHaveLength(3)
    await details(0)
    if (format === 'native') await form().getByRole('textbox', { name: t('Display name'), exact: true }).fill('Crop preview label')
    await beginCrop()
    await crop().getByRole('combobox', { name: t('Crop ratio'), exact: true }).selectOption('1')
    await expect(crop().getByRole('status')).toContainText('80 × 80')
    await crop().locator('summary').click()
    const left = crop().getByRole('spinbutton', { name: t('Crop left'), exact: true })
    await expect(left).toHaveValue('40')
    await crop().getByRole('group', { name: t('Move crop area'), exact: true }).press('ArrowRight')
    await expect.poll(async () => Number(await left.inputValue())).toBeGreaterThan(40)
    const handle = crop().getByRole('button', { name: t('Resize crop from bottom right'), exact: true }), bounds = await handle.boundingBox()
    expect(bounds).toBeTruthy(); await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2); await page.mouse.down()
    await page.mouse.move(bounds!.x - 20, bounds!.y - 20, { steps: 5 }); await page.mouse.up()
    await expect.poll(async () => Number(await crop().getByRole('spinbutton', { name: t('Crop width'), exact: true }).inputValue())).toBeLessThan(80)
    await crop().getByRole('button', { name: t('Reset crop'), exact: true }).click(); await expect(crop().getByRole('status')).toContainText('160 × 80')
    await crop().press('Escape'); await expect(form()).toBeVisible(); expect(await snapshot()).toEqual(before); expect(await assets()).toBe(1)
    await beginCrop(); await precise(80, 40, 80, 40); await page.screenshot({ path: join(evidence, '01-crop-dark.png') })
    await crop().getByRole('button', { name: t('Use crop'), exact: true }).click(); await pixels(form().locator('img'), 80, 40, colors[3])
    expect(await snapshot()).toEqual(before); expect(await assets()).toBe(1)
    await form().getByRole('button', { name: t('Keep current image'), exact: true }).click(); await expect(form().locator('img')).toHaveJSProperty('naturalWidth', 160)
    if (format === 'native') await expect(form().getByRole('textbox', { name: t('Display name'), exact: true })).toHaveValue('Crop preview label')
    await beginCrop(); await precise(80, 40, 80, 40); await crop().getByRole('button', { name: t('Use crop'), exact: true }).click()
    await form().getByRole('button', { name: t('Close image panel'), exact: true }).click(); expect(await snapshot()).toEqual(before); expect(await assets()).toBe(1)
    await details(0); await beginCrop(); await precise(80, 40, 80, 40); await crop().getByRole('button', { name: t('Use crop'), exact: true }).click()
    await form().getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(form()).toHaveCount(0)
    await expect.poll(async () => references(await snapshot())[0]?.path).not.toBe(asset)
    const saved = await snapshot(), firstImage = references(saved)[0]!
    expect(firstImage).toMatchObject({ alt: 'Original description', caption: 'Keep caption', width: 160 }); expect(firstImage.height).toBeUndefined()
    expect(references(saved).slice(1).map(image => image.path)).toEqual([asset, asset]); expect(await readFile(join(root, asset))).toEqual(bytes)
    if (scope === 'private') expect(await readFile(file, 'utf8')).toBe(original)
    await content().press('Control+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(before))
    await content().press('Control+Shift+z'); await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(saved))
    await details(1); await beginCrop(); await precise(40, 40, 0, 40)
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await (await app!.browserWindow(page)).evaluate(win => win.setContentSize(520, 850))
    await expect(crop().getByRole('status')).toContainText('40 × 40'); await expect(crop().getByRole('spinbutton', { name: t('Crop top'), exact: true })).toHaveValue('40')
    await expect(crop().getByRole('button', { name: t('Use crop'), exact: true })).toBeInViewport()
    await expect(crop().getByRole('button', { name: t('Close image panel'), exact: true })).toBeInViewport()
    await page.screenshot({ path: join(evidence, '02-crop-narrow-chinese.png') })
    await crop().getByRole('button', { name: t('Use crop'), exact: true }).click(); await pixels(form().locator('img'), 40, 40, colors[2])
    await expect(form().getByRole('spinbutton', { name: t('Image height'), exact: true })).toHaveValue('')
    await form().getByRole('button', { name: t('Keep current image'), exact: true }).click()
    await expect(form().getByRole('spinbutton', { name: t('Image height'), exact: true })).toHaveValue('80')
    expect(await snapshot()).toEqual(saved)
    await beginCrop(); await precise(40, 40, 0, 40); await crop().getByRole('button', { name: t('Use crop'), exact: true }).click()
    await form().getByRole('spinbutton', { name: t('Image height'), exact: true }).fill('24')
    await form().getByRole('button', { name: t('Keep current image'), exact: true }).click()
    await expect(form().getByRole('spinbutton', { name: t('Image height'), exact: true })).toHaveValue('24')
    await form().getByRole('spinbutton', { name: t('Image height'), exact: true }).fill('80')
    await beginCrop(); await precise(40, 40, 0, 40); await crop().getByRole('button', { name: t('Use crop'), exact: true }).click()
    await expect(form().getByRole('spinbutton', { name: t('Image height'), exact: true })).toHaveValue('')
    await form().getByRole('button', { name: t('Apply image details'), exact: true }).click(); await expect(form()).toHaveCount(0)
    await expect.poll(async () => references(await snapshot())[1]?.path).not.toBe(asset)
    const final = await snapshot(), images = references(final)
    expect(images[1]).toMatchObject({ alt: 'Cell description', caption: 'Cell caption', width: 160 }); expect(images[1]!.height).toBeUndefined()
    expect(images[2]!.path).toBe(asset); expect(JSON.stringify(final)).toContain('Keep cell')
    await app!.close(); app = undefined; await launch(); if (scope === 'private') await showComments()
    await expect.poll(async () => canonical(await snapshot())).toEqual(canonical(final))
    for (const [index, width, height, color] of [[0, 80, 40, colors[3]], [1, 40, 40, colors[2]]] as const) {
      await pictures().nth(index).scrollIntoViewIfNeeded(); await pixels(pictures().nth(index).locator('img'), width, height, color)
      await writeFile(join(evidence, 'cropped-' + index + '.png'), await readFile(join(root, images[index]!.path)))
    }
    if (scope === 'private') {
      expect(await readFile(file, 'utf8')).toBe(original)
      await comments().getByRole('button', { name: t('Post suggestion'), exact: true }).click(); await comments().getByRole('button', { name: t('Apply suggested edit'), exact: true }).click()
    }
    await expect.poll(async () => (await readFile(file, 'utf8')).includes(format === 'native' ? encodeURIComponent(images[1]!.path) : images[1]!.path)).toBe(true)
    expect(await readFile(file, 'utf8')).toContain('Retained tail.'); expect(await readFile(join(root, asset))).toEqual(bytes); expect(errors).toEqual([])
    await writeFile(join(evidence, 'saved-document' + (format === 'native' ? '.json' : '.md')), await readFile(file))
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ format, scope, root, original, before, final, images, errors }, null, 2))
  } finally {
    if (page && !page.isClosed()) { await page.mouse.up().catch(() => {}); await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {}); await writeFile(join(evidence, 'final.html'), await page.content()).catch(() => {}) }
    await app?.close(); await writeFile(join(evidence, 'errors.json'), JSON.stringify(errors))
  }
})
