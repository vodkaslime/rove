import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('built-in documents save blocks and pasted images to disk and reopen after restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-document-desktop-'))
  const profile = join(root, 'profile'), artifacts = resolve('.artifacts/document-editor-desktop')
  await mkdir(profile); await mkdir(artifacts, { recursive: true })
  const settingsPath = join(profile, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settingsPath, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page: Page
  const errors: string[] = [], consoleErrors: string[] = []; let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  }
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const body = () => editor().locator('.tiptap[contenteditable=true]')
  const images = () => body().locator('img:not(.ProseMirror-separator)')
  let path: string
  const disk = async () => JSON.parse(await readFile(join(root, path), 'utf8'))
  try {
    await launch()
    await page!.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page!, 'Text editor')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor()).toBeVisible()
    await editor().getByRole('button', { name: 'New document', exact: true }).first().click()
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Local writing')
    await body().click()
    await page!.keyboard.insertText('A note that saves itself. 中文也能写。')
    await expect.poll(async () => (await readdir(join(root, 'Notes'))).filter(name => name.endsWith('.rove.json')).length).toBe(1)
    path = 'Notes/' + (await readdir(join(root, 'Notes'))).find(name => name.endsWith('.rove.json'))!
    await expect.poll(async () => JSON.stringify(await disk())).toContain('A note that saves itself.')
    await expect.poll(async () => (await disk()).title).toBe('Local writing')
    await page!.keyboard.press('End'); await page!.keyboard.press('Enter')
    await page!.keyboard.type('/heading')
    await page!.keyboard.press('Enter')
    await page!.keyboard.insertText('A section')
    await expect(body().locator('h1, h2, h3')).toContainText('A section')
    await expect.poll(() => body().locator('h1').evaluate(heading => parseFloat(getComputedStyle(heading).fontSize))).toBeLessThan(30)
    await page!.keyboard.press('End'); await page!.keyboard.press('Enter')
    await page!.keyboard.type('/table'); await page!.keyboard.press('Enter')
    await expect(body().locator('table')).toBeVisible()
    await body().locator('table tr').first().locator('td, th').first().click()
    await page!.keyboard.insertText('A table cell')
    await expect.poll(async () => JSON.stringify(await disk())).toContain('A table cell')
    // Use Electron's actual system clipboard, then the editor's paste handling.
    const image = await editor().getByRole('textbox', { name: 'Document title', exact: true }).screenshot()
    const previousClipboard = await app!.evaluateHandle(async ({ clipboard, ClipboardItem }) => Promise.all((await clipboard.read()).filter(item => item.types.length > 0).map(async item =>
      new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)])))))))
    try {
      await app!.evaluate(({ clipboard, ClipboardItem }, data) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(data, 'base64')], { type: 'image/png' }) })]), image.toString('base64'))
      await body().click(); await page!.keyboard.press('Control+End'); await page!.keyboard.press('ArrowDown'); await page!.keyboard.press('Control+v')
      await expect(images()).toHaveCount(1, { timeout: 15000 })
      await expect(images()).toBeVisible()
    } finally { await app!.evaluate(({ clipboard }, items) => items.length ? clipboard.write(items) : clipboard.clear(), previousClipboard); await previousClipboard.dispose() }
    await expect.poll(async () => JSON.stringify(await disk()), { timeout: 15000 }).toContain('rove-asset:')
    await expect.poll(() => images().evaluateAll(images => images.every(image => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await page!.screenshot({ path: join(artifacts, '01-blocks-and-image.png') })
    const beforeRestart = await disk()
    const uploaded = JSON.stringify(beforeRestart).match(/rove-asset:([^#"]+)/)![1]!
    const savedImage = await readFile(join(root, decodeURIComponent(uploaded)))
    // The native clipboard can re-encode PNG compression. Compare decoded pixels,
    // then require the captured file itself to stay byte-identical after restart.
    const decoded = await app!.evaluate(({ nativeImage }, data) => {
      const expected = nativeImage.createFromBuffer(Buffer.from(data.original, 'base64'))
      const actual = nativeImage.createFromBuffer(Buffer.from(data.saved, 'base64'))
      return { size: actual.getSize(), expectedSize: expected.getSize(), samePixels: actual.toBitmap().equals(expected.toBitmap()) }
    }, { original: image.toString('base64'), saved: savedImage.toString('base64') })
    expect(decoded.size).toEqual(decoded.expectedSize)
    expect(decoded.size.width).toBeGreaterThan(0)
    expect(decoded.size.height).toBeGreaterThan(0)
    expect(decoded.samePixels).toBe(true)
    await app!.close(); app = undefined
    const missingBlock = { id: 'external-block', type: 'test.future-widget', props: { provider: 'future-module', values: [1, 2, { retained: true }] }, content: [{ type: 'text', text: 'Readable fallback content', styles: {} }] }
    const saved = await disk()
    await writeFile(join(root, path), JSON.stringify({ ...saved, blocks: [...saved.blocks, missingBlock] }))
    await launch(); await selectModule(page!, 'Text editor')
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(body()).toContainText('A note that saves itself.')
    await expect(body().locator('table')).toContainText('A table cell')
    await expect.poll(() => images().evaluateAll(images => images.length === 1 && (images[0] as HTMLImageElement).naturalWidth > 0)).toBe(true)
    expect(await readFile(join(root, decodeURIComponent(uploaded)))).toEqual(savedImage)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Local writing')
    await expect(editor().locator('[data-preserved-block]')).toContainText('Readable fallback content')
    await writeFile(join(root, path), JSON.stringify({ ...await disk(), title: 'External change' }))
    await editor().getByRole('textbox', { name: 'Document title', exact: true }).fill('Retained draft')
    await expect(editor().getByRole('alert')).toContainText('changed outside')
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Retained draft')
    expect((await disk()).title).toBe('External change')
    await page!.screenshot({ path: join(artifacts, '02-conflict.png') })
    await selectModule(page!, 'Text editor')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await page!.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Retained draft')
    await expect(editor().getByRole('alert')).toContainText('Both versions are retained')
    await editor().getByRole('button', { name: 'Save a separate copy', exact: true }).click()
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Retained draft (Copy)')
    const copyPath = (await readdir(join(root, 'Notes'))).find(name => name.endsWith('.rove.json') && 'Notes/' + name !== path)!
    const copied = JSON.parse(await readFile(join(root, 'Notes', copyPath), 'utf8'))
    expect(copied.blocks.find((block: { id: string }) => block.id === missingBlock.id)).toEqual(missingBlock)
    expect((await disk()).title).toBe('External change')
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    settings.locale = { preference: 'zh' }; settings['ui-theme'] = { preference: 'light' }
    await writeFile(settingsPath, JSON.stringify(settings))
    const chinese = page!.getByRole('region', { name: '文档编辑器', exact: true })
    await expect(chinese).toBeVisible()
    await expect(chinese.locator('.bn-container')).toHaveAttribute('data-color-scheme', 'light')
    await expect(chinese.locator('[data-preserved-block]')).toContainText('暂不可用的内容块')
    await page!.screenshot({ path: join(artifacts, '03-chinese-light.png') })
    await app!.browserWindow(page!).then(window => window.evaluate(win => win.setSize(760, 740)))
    await chinese.getByLabel('文档操作', { exact: true }).click()
    await chinese.getByRole('button', { name: '编辑器设置', exact: true }).click()
    const preferences = chinese.getByRole('complementary', { name: '编辑器设置', exact: true })
    await preferences.getByLabel('字号', { exact: true }).fill('18')
    await preferences.getByLabel('行高', { exact: true }).fill('1.8')
    await preferences.getByRole('button', { name: '应用编辑器设置', exact: true }).click()
    await expect(chinese.locator('.bn-editor')).toHaveCSS('font-size', '18px')
    const outside = JSON.parse(await readFile(settingsPath, 'utf8'))
    const namespace = Object.keys(outside).find(key => key.startsWith('rove-builtin-editor-'))!
    outside[namespace].documentFontSize = 19
    await writeFile(settingsPath, JSON.stringify(outside))
    await expect(chinese.locator('.bn-editor')).toHaveCSS('font-size', '19px')
    await preferences.getByRole('button', { name: '应用编辑器设置', exact: true }).click()
    await expect(preferences.getByRole('alert')).toContainText('重新加载')
    await expect(chinese.getByRole('button', { name: '关闭编辑器面板', exact: true })).toBeVisible()
    await page!.screenshot({ path: join(artifacts, '04-narrow-settings.png') })
    await chinese.getByRole('button', { name: '关闭编辑器面板', exact: true }).click()
    expect(errors).toEqual([])
    expect(consoleErrors).toEqual([])
    expect((await page!.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, stderr, state: await page!.evaluate(() => window.rove.state()).catch(() => null) }, null, 2))
    throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
