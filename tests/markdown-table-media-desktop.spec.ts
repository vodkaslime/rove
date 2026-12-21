import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { moduleAction } from './workbench-actions.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { en } from '../packages/runtime/src/i18n/en.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
function wave() {
  const bytes = Buffer.alloc(44 + 160000)
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40); return bytes
}

test('Markdown table media uses local resources, original cell imports, playback, exact undo and restart', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-table-media-')), profile = join(root, '.profile'), evidence = test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(join(root, 'media')); await mkdir(evidence, { recursive: true })
  const settings = join(profile, 'settings.json'), file = join(root, 'table.md')
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#34bb98"/></svg>'
  await writeFile(join(root, 'media/image.svg'), svg); await writeFile(join(root, 'media/sound.wav'), wave()); await writeFile(join(root, 'media/pages.pdf'), pdfFixture()); await writeFile(join(root, 'media/file.txt'), 'Original file bytes.\n')
  const original = '\ufeff# Table media\r\n\n| Media | Details |\r\n| --- | --- |\n| **Before** ![Picture][pic] after | Neighbor words |\r\n| ![Audio](media/sound.wav) | ![Video](media/clip.webm) |\n| ![Pages](media/pages.pdf#page=2) | ![File](media/file.txt) |\r\n| ![[media/image.svg\\|60]] | ![Missing](media/missing.svg) |\n| ![Remote](https://example.invalid/image.png) | `<img src=x onerror=alert(1)>` |\n| Empty | |\n\nAfter media.\r\n\n[pic]: media/image.svg "Local picture"\n'
  await writeFile(file, original)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], network: string[] = [], pids: number[] = []
  const t = (key: keyof typeof en) => chinese ? zh[key] : en[key]
  const shell = () => page.getByRole('region', { name: t('Text editor'), exact: true }), table = () => shell().locator('[data-markdown-table]').first()
  const cell = (row: number, column: number) => table().locator(`[data-row="${row}"][data-column="${column}"]`)
  const disk = () => readFile(file, 'utf8')
  const blur = async () => { await shell().getByLabel(t('Markdown view'), { exact: true }).focus() }
  const focus = async (row: number, column: number) => {
    await cell(row, column).locator('.rove-markdown-cell-preview').focus()
    if (!await cell(row, column).locator('textarea').isVisible()) await cell(row, column).locator('.rove-markdown-cell-preview').press('Enter')
    const input = cell(row, column).locator('textarea'); await expect(input).toBeFocused(); return input
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env }); pids.push(app.process().pid!)
    page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); page.on('request', request => { if (request.url().includes('example.invalid')) network.push(request.url()) })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }).click()
    await selectModule(page, en['Text editor'])
    if (first) await page.getByRole('button', { name: en['Enable'], exact: true }).click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: en['Pane actions for {value}'].replace('{value}', en['Text editor']), exact: true }) }).getByRole('button', { name: en['Maximize pane'], exact: true })
    if (await maximize.getAttribute('aria-pressed') !== 'true') await maximize.click()
    if (!await shell().isVisible()) {
      const rich = page.getByRole('region', { name: en['Document editor'], exact: true })
      await rich.getByLabel(en['Document actions'], { exact: true }).click(); await rich.getByRole('button', { name: en['Open source editor'], exact: true }).click()
    }
    first = false
  }
  try {
    await launch()
    const video = Buffer.from(await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 96; canvas.height = 64
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }), chunks: BlobPart[] = []
      const stopped = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#34bb98'; context.fillRect(0, 0, 96, 64) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1200)); clearInterval(timer); recorder.stop()
      const result = await stopped; stream.getTracks().forEach(track => track.stop()); return [...new Uint8Array(await result.arrayBuffer())]
    }))
    await writeFile(join(root, 'media/clip.webm'), video)
    await openSourceFile(page, 'table.md'); await blur()
    await expect.poll(() => cell(2, 0).locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(cell(2, 0)).toContainText('Before'); await expect(cell(2, 0)).toContainText('after')
    expect(await disk()).toBe(original)
    const image = await cell(2, 0).locator('img').elementHandle(), audio = await cell(3, 0).locator('audio').elementHandle()
    await cell(3, 0).locator('audio').evaluate(async node => { await (node as HTMLAudioElement).play() })
    await expect.poll(() => cell(3, 0).locator('audio').evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(0)
    const input = await focus(2, 1); await input.press('End'); await page.keyboard.type(' edited')
    await expect.poll(disk).toBe(original.replace('Neighbor words', 'Neighbor words edited'))
    expect(await image!.evaluate(node => node.isConnected)).toBe(true); expect(await audio!.evaluate(node => node.isConnected && !(node as HTMLAudioElement).paused)).toBe(true)
    await input.press('Control+z'); await expect.poll(disk).toBe(original); await blur()
    // Column-only transactions must preserve the existing playing media nodes.
    const separator = table().getByRole('separator', { name: en['Resize column {column}'].replace('{column}', '1'), exact: true })
    await separator.focus(); await separator.press('ArrowRight')
    await expect.poll(disk).toBe(original.replace('| --- | --- |', '| ' + '-'.repeat(52) + ' | ' + '-'.repeat(48) + ' |'))
    expect(await image!.evaluate(node => node.isConnected)).toBe(true)
    expect(await audio!.evaluate(node => node.isConnected && !(node as HTMLAudioElement).paused)).toBe(true)
    await separator.press('Control+z'); await expect.poll(disk).toBe(original)
    expect(await audio!.evaluate(node => node.isConnected && !(node as HTMLAudioElement).paused)).toBe(true)
    await blur()
    await cell(3, 0).locator('audio').evaluate(node => (node as HTMLAudioElement).pause())
    await cell(3, 1).locator('video').evaluate(async node => { await (node as HTMLVideoElement).play() })
    await expect.poll(() => cell(3, 1).locator('video').evaluate(node => (node as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
    await cell(3, 1).locator('video').evaluate(node => (node as HTMLVideoElement).pause())
    await page.screenshot({ path: join(evidence, '01-table-local-media.png') })
    await cell(4, 0).scrollIntoViewIfNeeded(); await expect(cell(4, 0).locator('[data-ready=true] canvas')).toBeVisible()
    await expect(cell(4, 0).getByLabel(en['PDF page'], { exact: true })).toHaveValue('2')
    await cell(4, 0).getByRole('button', { name: en['Previous PDF page'], exact: true }).click(); await expect(cell(4, 0).getByLabel(en['PDF page'], { exact: true })).toHaveValue('1')
    await expect(cell(4, 1)).toContainText('File')
    await expect.poll(() => cell(5, 0).locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)
    expect((await cell(5, 0).locator('img').boundingBox())!.width).toBeLessThanOrEqual(60)
    await expect(cell(5, 1)).toContainText(en['Image unavailable']); await writeFile(join(root, 'media/missing.svg'), svg)
    await cell(5, 1).getByRole('button', { name: en['Retry image'], exact: true }).click()
    await expect.poll(() => cell(5, 1).locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)
    await expect(cell(6, 0)).toContainText('Remote'); expect(network).toEqual([]); expect(await disk()).toBe(original)

    await cell(2, 0).locator('.rove-markdown-cell-preview').focus(); await page.keyboard.press('Tab')
    await expect(cell(2, 0).getByRole('slider', { name: en['Resize image'], exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(cell(2, 0).getByRole('button', { name: en['Image details'], exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(cell(2, 0).getByRole('button', { name: en['Edit image source'], exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    const sourceInput = cell(2, 0).locator('textarea'); await expect(sourceInput).toBeFocused()
    expect(await sourceInput.evaluate(node => (node as HTMLTextAreaElement).value.slice((node as HTMLTextAreaElement).selectionStart, (node as HTMLTextAreaElement).selectionEnd))).toBe('![Picture][pic]')
    await blur()
    const pastedInput = await focus(7, 1), png = await pastedInput.screenshot()
    // Use the actual system clipboard, retaining all original formats.
    const prior = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length).map(async item => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    let pasted = ''
    try {
      const bytes = png
      await app!.evaluate(({ clipboard, ClipboardItem }, value) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(value)], { type: 'image/png' }) })]), [...bytes])
      await pastedInput.press('Control+v'); await expect.poll(async () => markdownResources('table.md', await disk()).some(resource => resource.path.startsWith('Notes/assets/'))).toBe(true)
      pasted = await disk(); expect(pasted.split('\n').length).toBe(original.split('\n').length)
      const resource = markdownResources('table.md', pasted).find(resource => resource.path.startsWith('Notes/assets/'))!
      const imported = await readFile(join(root, resource.path))
      expect(await app!.evaluate(({ nativeImage }, pair) => nativeImage.createFromBuffer(Buffer.from(pair[0]!)).toBitmap().equals(nativeImage.createFromBuffer(Buffer.from(pair[1]!)).toBitmap()), [[...bytes], [...imported]])).toBe(true)
      await pastedInput.press('Control+z'); await expect.poll(disk).toBe(original)
      await pastedInput.press('Control+Shift+z'); await expect.poll(disk).toBe(pasted); await blur()
      await expect.poll(() => cell(7, 1).locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), prior); await prior.dispose() }

    const transfer = await page.evaluateHandle(svg => { const value = new DataTransfer(); value.items.add(new File([svg], 'drop|cell.svg', { type: 'image/svg+xml' })); return value }, svg)
    try { await cell(7, 0).dispatchEvent('drop', { dataTransfer: transfer }) } finally { await transfer.dispose() }
    await expect.poll(disk).toContain('drop_cell.svg')
    expect((await disk()).split('\n').length).toBe(original.split('\n').length)
    const importedDrop = markdownResources('table.md', await disk()).find(resource => resource.name === 'drop_cell.svg')!
    expect(await readFile(join(root, importedDrop.path), 'utf8')).toBe(svg)
    const dropInput = await focus(7, 0); await dropInput.press('Control+z'); await expect.poll(disk).toBe(pasted)
    await dropInput.press('Control+z'); await expect.poll(disk).toBe(original); await blur()

    const oldAudio = await cell(3, 0).locator('audio').elementHandle()
    await shell().getByLabel(en['Markdown view'], { exact: true }).selectOption('source')
    expect(await oldAudio!.evaluate(node => (node as HTMLAudioElement).paused && !node.getAttribute('src'))).toBe(true)
    await shell().getByLabel(en['Markdown view'], { exact: true }).selectOption('reading')
    await expect(table().locator('.rove-markdown-table-tools')).toBeHidden()
    await expect(cell(2, 0).getByRole('button', { name: en['Edit image source'], exact: true })).toBeHidden()
    expect(await disk()).toBe(original)
    await shell().getByLabel(en['Markdown view'], { exact: true }).selectOption('live')
    await selectModule(page, en['Text editor']); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), en['Disable'])
    await page.getByRole('button', { name: en['Enable'], exact: true }).click(); await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    await expect.poll(() => cell(2, 0).locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160)
    await app!.close(); app = undefined; await launch(); await blur()
    await expect.poll(() => cell(2, 0).locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(160); expect(await disk()).toBe(original)
    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } })); chinese = true
    await (await app!.browserWindow(page)).evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 850) })
    await expect(page.getByRole('button', { name: zh['Modules'], exact: true })).toBeVisible(); await cell(2, 0).scrollIntoViewIfNeeded()
    await expect.poll(() => shell().locator('.cm-scroller').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-table-media-chinese-light.png') })
    expect(errors).toEqual([]); expect(network).toEqual([])
    await writeFile(join(evidence, 'qualification.json'), JSON.stringify({ root, pids, errors, network, actualClipboard: true, fileDrop: 'DOM dispatch through the cell handler', originalBytesRetained: await disk() === original }, null, 2))
  } finally {
    if (app) await page.screenshot({ path: join(evidence, 'final.png') }).catch(() => {})
    await app?.close()
    await writeFile(join(evidence, 'cleanup.json'), JSON.stringify({ errors, pids: pids.map(pid => { try { process.kill(pid, 0); return { pid, running: true } } catch { return { pid, running: false } } }) }, null, 2))
  }
})
