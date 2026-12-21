import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile, cp } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentText, type NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global { interface Window { extensionProbe?: { release(): void; unregister(): void; calls: number; aborted: boolean } } }
const require = createRequire(resolve('apps/desktop/package.json'))
const client = `return { inject: ['roveEditor'], apply(ctx) {
  const service = ctx.roveEditor, workspaceId = service.getSnapshot()[0].workspaceId;
  const probe = { calls: 0, aborted: false, release() {}, unregister() {} };
  ctx.effect(() => probe.unregister = service.registerEditorExtension({ workspaceId, id: 'probe.delayed', kind: 'transform', label: 'Delayed transform', surfaces: ['document', 'markdown'],
    run(context, signal) { probe.calls++; signal.addEventListener('abort', () => probe.aborted = true, {once:true}); return new Promise(resolve => { probe.release = () => resolve(context.surface === 'document'
      ? {kind:'operations',summary:'Late title',operations:[{kind:'title',title:'LATE WRITE'}]}
      : {kind:'replace',summary:'Late source',parts:[{id:context.parts[0].id,text:'LATE WRITE'}]}); }); }
  }));
  window.extensionProbe = probe; ctx.effect(() => () => { if (window.extensionProbe === probe) delete window.extensionProbe; });
} }`;

test('independent writing extensions review, save, undo, export and withdraw across native and Markdown documents', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-editor-extensions-')), profile = join(root, 'profile'), artifacts = resolve('.artifacts/editor-extensions-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(join(root, 'media')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'), path = join(root, 'Notes/writing.rove.json'), markdownPath = join(root, 'writing.md'), exported = join(root, 'export.txt')
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="70"><rect width="160" height="70" fill="#48a0bd"/></svg>'
  const asset = 'Notes/assets/' + createHash('sha256').update(picture).digest('hex') + '/picture.svg'
  await mkdir(dirname(join(root, asset)), { recursive: true }); await writeFile(join(root, asset), picture)
  const original: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Writing extensions', createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: ['keep'], properties: { opaque: { values: [true, null, 42] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Before selected prose after.', styles: { bold: true } }] },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'Picture', caption: 'Retained image', previewWidth: 160, alt: 'Example image' } },
    { id: 'opaque', type: 'future.chart', props: { retained: [1, 2, 3] }, content: [{ type: 'text', text: 'Readable fallback', styles: {} }] },
  ] }
  const markdown = '\ufeff---\r\nkeep: [1, true]\n---\r\n# Writing\n\nBefore **selected prose** after.\r\n\n![Picture](media/picture.svg)\n'
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } })); await writeFile(path, JSON.stringify(original)); await writeFile(markdownPath, markdown); await writeFile(join(root, 'media/picture.svg'), picture)
  const modules = join(root, '.rove/modules'), probe = join(modules, 'extension-probe')
  await mkdir(probe, { recursive: true }); await cp(resolve('examples/modules/writing-tools'), join(modules, 'writing-tools'), { recursive: true })
  await writeFile(join(probe, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'extension-probe', version: '1.0.0', description: 'Delayed editor extension fixture', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] })); await writeFile(join(probe, 'client.js'), client)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = '', nativeSelections = 0
  const errors: string[] = [], consoleErrors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true }), source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const disk = async () => JSON.parse(await readFile(path, 'utf8')) as NoteDocument
  const dialog = (selection = false) => page.getByRole('dialog', { name: selection ? 'Selection extensions' : 'Document extensions', exact: true })
  const enable = async (name: string) => { await selectModule(page, name); const button = page.getByRole('button', { name: 'Enable', exact: true }); if (await button.count()) await button.click() }
  const openEditor = async () => { await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click() }
  const actions = async (label: string, markdown = false) => { const region = markdown ? source() : editor(); await region.getByLabel(markdown ? 'Editor actions' : 'Document actions', { exact: true }).click(); await region.locator('details[open]').getByRole('button', { name: label, exact: true }).click() }
  const choose = async (label: string, selection = false) => { const picker = dialog(selection); await picker.getByRole('searchbox', { name: 'Search editor extensions', exact: true }).fill(label); await picker.getByRole('searchbox').press('Enter'); await expect(picker.getByRole('button', { name: 'Close document panel', exact: true })).toBeEnabled() }
  const close = async (selection = false) => { await dialog(selection).getByRole('button', { name: 'Close document panel', exact: true }).click(); await expect(dialog(selection)).toHaveCount(0); await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))) }
  const switchTo = async (name: string) => { await page.getByRole('region', { name: /^(Document editor|Text editor)$/ }).getByRole('button', { name: 'Switch document', exact: true }).click(); const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(name); await picker.getByRole('combobox').press('Enter') }
  const selectNative = async () => {
    await editor().locator('[data-id="intro"] .bn-inline-content').scrollIntoViewIfNeeded()
    if (nativeSelections++ % 2) {
      await editor().locator('[data-id="intro"] .bn-inline-content').click()
      // ProseMirror ignores a selection jump to document start during its
      // 200 ms native-focus guard; match the established writing fixture.
      await page.waitForTimeout(220); await page.keyboard.press('Home')
      await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorOffset)).toBe(0)
      for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
      await page.keyboard.down('Shift'); for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift')
    } else {
    const points = await page.evaluate(() => {
      const element = document.querySelector('[data-id="intro"] .bn-inline-content')!, walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), node = walk.nextNode()!
      return [7, 21].map(offset => { const range = document.createRange(); range.setStart(node, offset); range.collapse(true); const rect = range.getBoundingClientRect(); return { x: rect.x + .2, y: rect.y + rect.height / 2 } })
    })
    await page.mouse.move(points[0]!.x, points[0]!.y); await page.mouse.down(); await page.mouse.move(points[1]!.x, points[1]!.y, { steps: 8 }); await page.mouse.up()
    }
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('selected prose')
    await page.getByRole('button', { name: 'Selection extensions', exact: true }).click()
    await expect(dialog(true)).toBeVisible()
    await expect(dialog(true).getByRole('searchbox')).toBeFocused()
  }
  const selectSource = async () => {
    await source().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const text = source().getByRole('textbox', { name: 'Editor text', exact: true }); await text.click(); await page.keyboard.press('Control+Home')
    for (let i = 0; i < markdown.slice(0, markdown.indexOf('selected prose')).replace(/\r\n/g, '\n').length; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Shift'); for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.up('Shift')
    await actions('Selection extensions', true)
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-18000) }); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) { await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await enable('Text editor') }
    await openEditor(); first = false
    await app.evaluate(({ BrowserWindow }, destination) => { BrowserWindow.getAllWindows()[0]!.webContents.session.on('will-download', (_, item) => item.setSavePath(destination)) }, exported)
  }
  try {
    await launch(); await switchTo('Writing extensions')
    await editor().getByLabel('Document actions', { exact: true }).click()
    await expect(editor().locator('details[open]').getByRole('button', { name: 'Document extensions', exact: true })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await enable('writing-tools'); await enable('extension-probe'); await openEditor()
    await expect(editor().locator('[data-id="image"] img').first()).toHaveJSProperty('naturalWidth', 160)
    await selectNative(); await choose('Uppercase selection', true)
    await expect(dialog(true)).toContainText('SELECTED PROSE'); expect(await disk()).toEqual(original)
    await page.screenshot({ path: join(artifacts, '01-native-review-dark.png') })
    await dialog(true).getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect.poll(async () => documentText((await disk()).blocks)).toContain('Before SELECTED PROSE after.')
    expect((await disk()).blocks.slice(1)).toEqual(original.blocks.slice(1)); expect((await disk()).properties).toEqual(original.properties)
    await dialog(true).getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks).toEqual(original.blocks); await close(true)
    console.log('Native selection acceptance and complete undo passed')
    await selectNative(); await choose('Selection length', true); await expect(dialog(true)).toContainText('14 characters selected.'); await close(true)
    await actions('Document extensions'); await choose('Add document heading'); await expect(dialog()).toContainText('Add a heading to the document.')
    await dialog().getByRole('button', { name: 'Reject proposal', exact: true }).click(); expect((await disk()).blocks).toEqual(original.blocks)
    await actions('Document extensions'); await choose('Add document heading'); await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect.poll(async () => (await disk()).blocks[0]!.type).toBe('heading'); await dialog().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks).toEqual(original.blocks); await close()
    await actions('Export document'); const transfer = page.getByRole('dialog', { name: 'Export document', exact: true })
    await transfer.getByLabel('Export format', { exact: true }).selectOption('extension:writing-tools.text'); await transfer.getByRole('button', { name: 'Preview export', exact: true }).click()
    await expect(dialog()).toContainText('Readable fallback'); await dialog().getByRole('button', { name: 'Download export', exact: true }).click()
    await expect.poll(async () => readFile(exported, 'utf8').catch(() => '')).toContain('Before selected prose after.')
    await cp(exported, join(artifacts, 'native-export.txt')); await close(); await transfer.getByRole('button', { name: 'Close document panel', exact: true }).click()
    await actions('Reading mode'); await actions('Document extensions'); await expect(dialog().getByRole('button', { name: /Add document heading/ })).toHaveCount(0)
    await choose('Plain text export'); await expect(dialog().getByRole('button', { name: 'Download export', exact: true })).toBeEnabled(); await close(); await actions('Edit document')
    console.log('Native transform, export, independent content and read mode passed')
    // Cancellation rejects a provider even when it ignores the abort signal.
    await actions('Document extensions'); await choose('Delayed transform'); await expect.poll(() => page.evaluate(() => window.extensionProbe!.calls)).toBe(1)
    await dialog().getByRole('button', { name: 'Cancel', exact: true }).click(); await page.evaluate(() => window.extensionProbe!.release())
    expect(await page.evaluate(() => window.extensionProbe!.aborted)).toBe(true); expect((await disk()).title).toBe(original.title)
    await actions('Document extensions'); await choose('Delayed transform'); await expect.poll(() => page.evaluate(() => window.extensionProbe!.calls)).toBe(2)
    await page.evaluate(() => { window.extensionProbe!.unregister(); window.extensionProbe!.release() }); await expect(dialog().getByRole('alert')).toContainText('no longer available'); await close()
    console.log('Delayed cancellation and provider withdrawal passed')
    // Markdown uses exact source and the same review interaction.
    await switchTo('writing.md'); await expect(source()).toBeVisible(); await selectSource(); await choose('Uppercase selection', true)
    await expect(dialog(true)).toContainText('SELECTED PROSE'); await page.screenshot({ path: join(artifacts, '05-markdown-review-dark.png') }); await dialog(true).getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown.replace('selected prose', 'SELECTED PROSE'))
    await dialog(true).getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown); await close(true)
    await actions('Document extensions', true); await choose('Add document heading'); await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click()
    await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown.replace('# Writing', '# writing.md\r\n\r\n# Writing'))
    await dialog().getByRole('button', { name: 'Undo accepted changes', exact: true }).click(); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown); await close()
    await actions('Document extensions', true); await choose('Plain text export'); await dialog().getByRole('button', { name: 'Download export', exact: true }).click()
    await expect.poll(() => readFile(exported, 'utf8')).toBe(markdown); await close(); await cp(exported, join(artifacts, 'markdown-export.txt'))
    console.log('Markdown selection, exact-source transform and export passed')
    await source().getByRole('button', { name: 'Editor settings', exact: true }).click()
    await source().getByLabel('Automatically save workspace files', { exact: true }).uncheck(); await source().getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await source().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await actions('Document extensions', true); await choose('Add document heading'); await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect(dialog().getByRole('status')).toContainText('Extension changes accepted.'); await close()
    await page.waitForTimeout(700); expect(await readFile(markdownPath, 'utf8')).toBe(markdown)
    await actions('Save', true); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown.replace('# Writing', '# writing.md\r\n\r\n# Writing'))
    await actions('Undo', true); await actions('Save', true); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdown)
    await source().getByRole('button', { name: 'Editor settings', exact: true }).click(); await source().getByLabel('Automatically save workspace files', { exact: true }).check(); await source().getByRole('button', { name: 'Apply editor preferences', exact: true }).click(); await source().getByRole('button', { name: 'Close editor panel', exact: true }).click()
    // The file opens in a separate consumer without the Rove preload or service.
    const consumerPromise = app!.waitForEvent('window')
    await app!.evaluate(({ BrowserWindow }, file) => { const win = new BrowserWindow({ width: 700, height: 600, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }); void win.loadFile(file) }, exported)
    const consumer = await consumerPromise; await expect(consumer.locator('body')).toContainText('selected prose'); expect(await consumer.evaluate(() => typeof window.rove)).toBe('undefined'); await consumer.screenshot({ path: join(artifacts, '03-independent-export.png') }); await consumer.close()
    // A preview cannot overwrite an outside edit.
    await actions('Document extensions', true); await choose('Add document heading'); await writeFile(markdownPath, markdown + '\nOutside change.\n')
    await expect(dialog().getByRole('button', { name: 'Accept changes', exact: true })).toBeDisabled()
    await expect(dialog().getByRole('alert')).toContainText('changed'); expect(await readFile(markdownPath, 'utf8')).toContain('Outside change.'); await close()
    await switchTo('Writing extensions')
    await selectModule(page, 'writing-tools'); await moduleAction(page, page.getByRole('article', { name: 'Saved module writing-tools', exact: true }), 'Disable'); await openEditor()
    await editor().getByLabel('Document actions', { exact: true }).click(); await expect(editor().locator('details[open]').getByRole('button', { name: 'Document extensions', exact: true })).toHaveCount(0); await page.keyboard.press('Escape')
    await enable('writing-tools'); await openEditor(); await actions('Document extensions'); await choose('Add document heading'); await dialog().getByRole('button', { name: 'Accept changes', exact: true }).click(); await expect.poll(async () => (await disk()).blocks[0]!.type).toBe('heading'); await close()
    await selectModule(page, 'writing-tools'); await moduleAction(page, page.getByRole('article', { name: 'Saved module writing-tools', exact: true }), 'Review source')
    const review = page.getByRole('dialog', { name: 'Review module', exact: true }); await review.getByRole('button', { name: 'Run and start with workspace', exact: true }).click(); await expect(review).toHaveCount(0)
    await app!.close(); app = undefined; await launch(); await switchTo('Writing extensions'); await actions('Document extensions'); await expect(dialog()).toContainText('Add document heading'); await close()
    console.log('Manual preference, outside-write refusal, provider restart and reviewed app startup passed')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const native = await app!.browserWindow(page); await native.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 850) }); await expect.poll(() => page.evaluate(() => innerWidth)).toBe(520)
    const chinese = page.getByRole('region', { name: zh['Document editor'], exact: true }); await expect(chinese).toBeVisible(); await chinese.getByLabel(zh['Document actions'], { exact: true }).click(); await chinese.locator('details[open]').getByRole('button', { name: zh['Document extensions'], exact: true }).click()
    const picker = page.getByRole('dialog', { name: zh['Document extensions'], exact: true }); await expect(picker).toContainText(zh['Add document heading']); await page.screenshot({ path: join(artifacts, '02-chinese-narrow.png') })
    const bounds = await picker.boundingBox(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(520)
    expect(bounds!.height).toBeLessThan(500)
    expect(await picker.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await picker.getByRole('searchbox').fill(zh['Add document heading']); await picker.getByRole('searchbox').press('ArrowDown'); await page.keyboard.press('Enter'); await expect(picker.getByRole('button', { name: zh['Accept changes'], exact: true })).toBeEnabled(); await page.screenshot({ path: join(artifacts, '04-chinese-review.png') })
    expect(await readFile(join(root, 'media/picture.svg'), 'utf8')).toBe(picture); expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    await writeFile(join(artifacts, 'completed.json'), JSON.stringify({ errors, consoleErrors, native: await disk(), markdown: await readFile(markdownPath, 'utf8') }, null, 2))
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.txt'), (await page.locator('body').innerText().catch(() => '')) + '\n' + stderr + '\n' + JSON.stringify({ errors, consoleErrors })) }
    throw error
  } finally { await app?.close(); await rm(root, { recursive: true, force: true }) }
})
