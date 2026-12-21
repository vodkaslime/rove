import { test, expect, _electron as electron, chromium, type ElectronApplication, type Page, type BrowserContext } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { documentLibrary } from './editor-actions.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('delayed local clipboard images respect writing, selection, navigation, newer paste and module withdrawal', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-md-paste-lifetime-')), profile = join(root, '.profile')
  const artifacts = await mkdtemp(resolve('.artifacts/markdown-clipboard-lifetime-')), settings = join(profile, 'settings.json')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(join(root, '.donor'))
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  await writeFile(join(root, 'first.md'), 'First note.\n'); await writeFile(join(root, 'second.md'), 'Second note.\n')
  const picture = clipboardPng([40, 90, 200]), hash = createHash('sha256').update(picture).digest('hex'), path = join(root, '.donor/clipboard.png')
  await writeFile(path, picture)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, gated = false
  const errors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ }), text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const disk = (name = 'first.md') => readFile(join(root, name), 'utf8')
  const choose = async (path: string) => {
    const library = await documentLibrary(page)
    await library.getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click(); await expect(text()).toBeVisible()
    await text().press('Control+End')
  }
  const clipboard = async (html: string, plain = 'Slow local image') => app!.evaluate(({ clipboard, ClipboardItem }, value) => clipboard.write([new ClipboardItem({ 'text/html': new Blob([value.html], { type: 'text/html' }), 'text/plain': new Blob([value.plain], { type: 'text/plain' }) })]), { html, plain })
  const localHtml = '<p><strong>Local clipboard image</strong></p><p><img alt="Local blue picture" src="' + pathToFileURL(path).href + '"></p>'
  const gate = async () => {
    await app!.evaluate(({ ipcMain }) => {
      const name = 'rove:document:clipboard-images', original = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get(name)!
      if (!original) throw new Error('The original clipboard image handler is unavailable.')
      let release!: () => void
      const wait = new Promise<void>(resolve => { release = resolve })
      const state = { arrived: false, finished: false, release() { ipcMain.removeHandler(name); ipcMain.handle(name, original); release() } }
      Object.assign(globalThis, { markdownClipboardGate: state })
      ipcMain.removeHandler(name); ipcMain.handle(name, async (...args) => { state.arrived = true; await wait; try { return await original(...args) } finally { state.finished = true } })
    }); gated = true
  }
  const release = async () => { await app!.evaluate(() => (globalThis as unknown as { markdownClipboardGate: { release(): void } }).markdownClipboardGate.release()); gated = false }
  const finished = () => app!.evaluate(() => (globalThis as unknown as { markdownClipboardGate: { finished: boolean } }).markdownClipboardGate.finished)
  const begin = async () => {
    await text().press('Control+End'); await clipboard(localHtml); await gate(); await text().press('Control+v')
    await expect.poll(() => app!.evaluate(() => (globalThis as unknown as { markdownClipboardGate: { arrived: boolean } }).markdownClipboardGate.arrived)).toBe(true)
    await expect(shell().getByRole('status').filter({ hasText: 'Pasting rich content…' })).toBeVisible()
  }
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.stack || error.message)); await waitForNativeStartup(page)
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click(); await choose('first.md')

    await test.step('continued writing and cursor movement reject stale insertion without changing the new text', async () => {
      await begin(); await text().press('x'); await release(); await expect.poll(finished).toBe(true)
      await expect(shell().getByRole('alert')).toContainText('The document or insertion point changed. Paste again at the new position.')
      await expect.poll(() => disk()).toBe('First note.\nx')
      await begin(); await text().press('Control+Home'); await text().press('Control+End'); await release(); await expect.poll(finished).toBe(true)
      await expect(shell().getByRole('status').filter({ hasText: 'Pasting rich content…' })).toHaveCount(0); expect(await disk()).toBe('First note.\nx')
    })
    await test.step('switching away and back never revives an old paste', async () => {
      await begin(); await choose('second.md'); await choose('first.md'); await release(); await expect.poll(finished).toBe(true)
      await expect(shell().getByRole('status').filter({ hasText: 'Pasting rich content…' })).toHaveCount(0)
      expect(await disk()).toBe('First note.\nx'); expect(await disk('second.md')).toBe('Second note.\n')
    })
    await test.step('a newer paste supersedes preparation without overwriting the clipboard or document', async () => {
      await begin(); await clipboard('<p><strong>Newer paste</strong></p>', 'Newer paste'); await text().press('Control+v')
      await expect.poll(() => disk()).toBe('First note.\nx**Newer paste**'); await release(); await expect.poll(finished).toBe(true)
      expect(await app!.evaluate(({ clipboard }) => clipboard.readText())).toBe('Newer paste')
      expect(await disk()).toBe('First note.\nx**Newer paste**')
      await text().press('Control+z'); await expect.poll(() => disk()).toBe('First note.\nx')
    })
    await test.step('module withdrawal cancels the pending publication', async () => {
      await begin(); await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
      await release(); await expect.poll(finished).toBe(true); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await expect(text()).toContainText('First note.'); expect(await disk()).toBe('First note.\nx')
    })
    await test.step('actual OS image bytes become local and the complete paste has one undo step', async () => {
      await text().press('Control+End'); await clipboard(localHtml); await text().press('Control+v')
      await expect.poll(() => disk()).toContain('**Local clipboard image**')
      const saved = await disk(); expect(saved).toContain('(Notes/assets/' + hash + '/clipboard.png)')
      expect(await readFile(join(root, 'Notes/assets/' + hash + '/clipboard.png'))).toEqual(picture)
      await expect.poll(() => shell().locator('.cm-content img').evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toContain(160)
      await text().press('Control+z'); await expect.poll(() => disk()).toBe('First note.\nx')
      await text().press('Control+Shift+z'); await expect.poll(() => disk()).toBe(saved)
      await page.screenshot({ path: join(artifacts, '01-local-image-dark.png') })
    })
    await test.step('missing clipboard media keeps the document and makes plain paste available', async () => {
      const saved = await disk(); await rm(path); await clipboard(localHtml); await text().press('Control+End'); await text().press('Control+v')
      await expect(shell().getByRole('alert')).toContainText('The file operation did not finish. Your current text is retained.')
      await expect(shell().getByRole('alert')).toContainText('Some clipboard attachments are unavailable. Paste as plain text or copy the content again.')
      expect(await disk()).toBe(saved); await text().press('Control+Shift+v'); await expect.poll(() => disk()).toBe(saved + 'Slow local image')
      await expect(shell().getByRole('alert')).toHaveCount(0)
      await page.screenshot({ path: join(artifacts, '02-missing-image-retains-writing.png') })
    })
    expect(errors).toEqual([]); expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ pid: app.process().pid, errors, first: await disk(), second: await disk('second.md') }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, first: await disk(), second: await disk('second.md') }, null, 2)); throw error
  } finally { console.log('Markdown paste lifetime evidence: ' + artifacts); if (gated) await release().catch(() => {}); await app?.close(); await rm(root, { recursive: true, force: true }) }
})

test('rich browser and native clipboard becomes editable local Markdown with exact undo, manual saving and restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-md-clipboard-')), profile = join(root, '.profile')
  const artifacts = await mkdtemp(resolve('.artifacts/markdown-clipboard-desktop-')), settings = join(profile, 'settings.json')
  const put = async (path: string, content: string | Buffer) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content) }
  const disk = (path: string) => readFile(join(root, path), 'utf8')
  await mkdir(profile); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const original = '\ufeff# Existing note\r\n\nKeep exact trailing bytes.\r\n', picture = clipboardPng(), hash = createHash('sha256').update(picture).digest('hex')
  await put('drafts/nested/writing.md', original); await put('root.md', '# Root note\n\n'); await put('inline.md', 'Before after'); await put('plain.txt', 'Code: ')
  const nativeAsset = 'Notes/assets/' + hash + '/native.png', now = new Date().toISOString(), id = crypto.randomUUID()
  await put(nativeAsset, picture)
  // Use the explicit defaults written by ordinary native editing so cut/undo
  // compares complete saved blocks, rather than absent versus default props.
  const prose = { backgroundColor: 'default', textAlignment: 'left', textColor: 'default' }
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Rich clipboard source', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [
    { id: 'native-title', type: 'heading', props: { ...prose, level: 2, isToggleable: false }, content: [{ type: 'text', text: 'Native heading', styles: {} }] },
    { id: 'native-body', type: 'paragraph', props: { ...prose, retained: { original: true } }, content: [{ type: 'text', text: 'Native emphasis', styles: { bold: true } }] },
    { id: 'native-link', type: 'paragraph', props: prose, content: [{ type: 'link', href: documentLink({ documentId: id, blockId: 'native-body' }), content: [{ type: 'text', text: 'Original passage', styles: {} }] }] },
    { id: 'native-image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(nativeAsset) + '#image%2Fpng', name: 'native.png', previewWidth: 160, backgroundColor: 'default', textAlignment: 'left', alt: '', caption: '', showPreview: true } },
  ] }
  await put('Notes/native.rove.json', JSON.stringify(native))
  const html = '<!doctype html><html><body><article id="source"><h2>Mixed clipboard content</h2><p>Keep <strong>bold words</strong>, <em>italic words</em>, and <a href="https://example.com/docs">the source link</a>.</p><ul><li>First item<ul><li>Nested item</li></ul></li><li>Second item</li></ul><p>Before the image <img alt="Green diagram" width="160" height="80" src="data:image/png;base64,' + picture.toString('base64') + '"> after the image.</p><table><tr><th>Label</th><th>Value</th></tr><tr><td><strong>Alpha</strong></td><td>42</td></tr></table><ul><li><input type="checkbox" checked>Checked clipboard item</li><li><input type="checkbox">Unchecked clipboard item</li></ul><p>Last paragraph.</p></article></body></html>'
  await put('.donor/source.html', html)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, browser: BrowserContext | undefined, page!: Page, first = true
  const pids: number[] = [], errors: string[] = [], consoleErrors: string[] = []
  const shell = () => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const text = () => shell().getByRole('textbox', { name: 'Editor text', exact: true })
  const choose = async (path: string) => {
    const library = await documentLibrary(page)
    const entry = library.getByRole('button').filter({ has: page.getByText(path, { exact: true }) })
    await entry.click()
    // Compact navigation closes after choosing. The selected tab still exposes
    // the actual file path while the previous textbox may remain mounted.
    await expect.poll(async () => (await shell().getByRole('tab', { selected: true }).getAttribute('title'))?.split('\n').includes(path)).toBe(true)
    if (path.endsWith('.md') || path.endsWith('.txt')) await expect(text()).toBeVisible()
  }
  const writeClipboard = async (html: string, plain: string, mime?: string) => app!.evaluate(({ clipboard, ClipboardItem }, value) => {
    const data: Record<string, Blob> = { 'text/html': new Blob([value.html], { type: 'text/html' }), 'text/plain': new Blob([value.plain], { type: 'text/plain' }) }
    if (value.mime) data[value.mime] = new Blob(['{}'], { type: value.mime })
    return clipboard.write([new ClipboardItem(data)])
  }, { html, plain, mime })
  const paste = async () => { await page.bringToFront(); await text().focus(); await page.keyboard.press('Control+v') }
  const preferences = async (automatic: boolean) => {
    await shell().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const panel = shell().getByRole('complementary', { name: 'Editor settings', exact: true })
    await panel.getByLabel('Automatically save workspace files', { exact: true }).setChecked(automatic)
    await panel.getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(panel.getByRole('status')).toHaveText('Editor preferences applied.')
    await panel.getByRole('button', { name: 'Close editor panel', exact: true }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    if (first) await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    first = false
  }
  try {
    await launch(); await choose('drafts/nested/writing.md'); await text().press('Control+End')
    browser = await chromium.launchPersistentContext(join(root, '.chrome'), { executablePath: '/usr/bin/google-chrome', headless: false, args: ['--disable-gpu', '--ozone-platform=x11'], viewport: { width: 1000, height: 800 } })
    const donor = browser.pages()[0]!
    await donor.goto(pathToFileURL(join(root, '.donor/source.html')).href); await donor.bringToFront(); await donor.locator('h2').click()
    await donor.locator('#source').evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range) })
    await donor.keyboard.press('Control+c'); await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('Mixed clipboard content')
    await donor.screenshot({ path: join(artifacts, '01-browser-donor.png') })
    await paste()
    await expect.poll(() => disk('drafts/nested/writing.md')).toContain('## Mixed clipboard content')
    const rich = await disk('drafts/nested/writing.md')
    expect(rich.startsWith(original)).toBe(true); expect(rich).toContain('**bold words**'); expect(rich).toMatch(/\*italic words\*/)
    expect(rich).toContain('[the source link](https://example.com/docs)'); expect(rich).toMatch(/\n\s{2,}[-*] Nested item/)
    expect(rich).toContain('| Label'); expect(rich).toContain('**Alpha**'); expect(rich).toMatch(/[-*] \[x\] Checked clipboard item/i); expect(rich).toMatch(/[-*] \[ \] Unchecked clipboard item/)
    expect(rich).toContain('../../Notes/assets/' + hash + '/pasted-image-1.png'); expect(rich).not.toContain('data:image')
    expect(await readFile(join(root, 'Notes/assets/' + hash + '/pasted-image-1.png'))).toEqual(picture)
    await shell().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect.poll(() => shell().locator('.cm-content img').evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toContain(160)
    await text().press('Control+z'); await expect.poll(() => disk('drafts/nested/writing.md')).toBe(original)
    await text().press('Control+Shift+z'); await expect.poll(() => disk('drafts/nested/writing.md')).toBe(rich)
    await page.screenshot({ path: join(artifacts, '02-rich-markdown-dark.png') })

    await test.step('inline, plain-text, source-code and explicit plain paste retain their intended behavior', async () => {
      await choose('inline.md'); await text().press('Control+Home'); for (let index = 0; index < 7; index++) await text().press('ArrowRight')
      await writeClipboard('<strong>bold</strong>', 'bold'); await paste(); await expect.poll(() => disk('inline.md')).toBe('Before **bold**after')
      await text().press('Control+z'); await expect.poll(() => disk('inline.md')).toBe('Before after')
      await text().press('Control+End'); await donor.bringToFront(); await donor.locator('h2').click()
      await donor.locator('#source').evaluate(node => {
        const range = document.createRange(); range.selectNodeContents(node); window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range)
        document.addEventListener('copy', event => { event.preventDefault(); event.clipboardData!.setData('vscode-editor-data', '{}'); event.clipboardData!.setData('text/plain', 'const source = 1;'); event.clipboardData!.setData('text/html', '<strong>Not source text</strong>') }, { once: true })
      })
      await donor.keyboard.press('Control+c'); await paste()
      await expect.poll(() => disk('inline.md')).toBe('Before afterconst source = 1;'); await text().press('Control+z')
      await text().press('Control+End'); await writeClipboard('<strong>plain</strong>', 'plain'); await text().press('Control+Shift+v')
      await expect.poll(() => disk('inline.md')).toBe('Before afterplain'); await text().press('Control+z')
      await app!.evaluate(({ clipboard }) => clipboard.writeText('ordinary')); await text().press('Control+End'); await paste()
      await expect.poll(() => disk('inline.md')).toBe('Before afterordinary'); await text().press('Control+z')
      await text().fill('```js\n\n```\n'); await text().press('Control+Home'); await text().press('ArrowDown'); await text().press('Home')
      await writeClipboard('<strong>code</strong>', 'const value = 1;'); await paste()
      await expect.poll(() => disk('inline.md')).toBe('```js\nconst value = 1;\n```\n')
      // Use the editor's selection command so the final empty source line is included.
      await text().press('Control+a'); await page.keyboard.insertText('Before after'); await expect.poll(() => disk('inline.md')).toBe('Before after')
    })
    await browser.close(); browser = undefined

    await test.step('a native selection keeps its canonical link and root-relative image', async () => {
      await choose('Notes/native.rove.json')
      await expect.poll(() => shell().locator('[data-id=native-image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
      // BlockNote selects the current block first, then the complete document.
      await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c')
      await writeFile(join(artifacts, 'native-clipboard.json'), JSON.stringify(await app!.evaluate(async ({ clipboard }) => Promise.all((await clipboard.read()).filter(item => item.types.length).map(async item => ({ types: item.types, html: item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '', plain: item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : '' })))), null, 2))
      await writeFile(join(artifacts, 'native-selection.json'), JSON.stringify(await page.evaluate(() => ({ selection: window.getSelection()?.toString(), focus: document.activeElement?.outerHTML })), null, 2))
      await expect(shell().getByRole('status').filter({ hasText: 'Copied to clipboard' })).toBeVisible()
      await choose('root.md'); await text().press('Control+End'); await paste()
      await expect.poll(() => disk('root.md')).toContain('## Native heading')
      const rootText = await disk('root.md'); expect(rootText).toContain('**Native emphasis**'); expect(rootText).toContain(documentLink({ documentId: id, blockId: 'native-body' }))
      expect(rootText).toContain('(Notes/assets/' + hash + '/'); expect(rootText).not.toContain('../Notes/')
      await text().press('Control+z'); await expect.poll(() => disk('root.md')).toBe('# Root note\n\n')
      await text().press('Control+Shift+z'); await expect.poll(() => disk('root.md')).toBe(rootText)
      await choose('Notes/native.rove.json')
      // Hold only completion, so paste consumes the actual internal workspace
      // URLs while the original portable clipboard is still being prepared.
      await app!.evaluate(({ ipcMain }) => {
        const name = 'rove:document:complete-clipboard', original = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers.get(name)!
        let release!: () => void
        const wait = new Promise<void>(resolve => { release = resolve })
        const state = { arrived: false, release() { ipcMain.removeHandler(name); ipcMain.handle(name, original); release() } }
        Object.assign(globalThis, { nativeMarkdownClipboardGate: state }); ipcMain.removeHandler(name)
        ipcMain.handle(name, async (...args) => { state.arrived = true; await wait; return original(...args) })
      })
      try {
        await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c')
        await expect.poll(() => app!.evaluate(() => (globalThis as unknown as { nativeMarkdownClipboardGate: { arrived: boolean } }).nativeMarkdownClipboardGate.arrived)).toBe(true)
        await choose('root.md'); await text().press('Control+End'); await paste()
        await expect.poll(async () => (await disk('root.md')).match(/## Native heading/g)?.length).toBe(2)
        expect(await disk('root.md')).toContain('(Notes/assets/' + hash + '/native.png)')
        await text().press('Control+z'); await expect.poll(() => disk('root.md')).toBe(rootText)
      } finally { await app!.evaluate(() => (globalThis as unknown as { nativeMarkdownClipboardGate: { release(): void } }).nativeMarkdownClipboardGate.release()) }
      await choose('Notes/native.rove.json')
      const beforeCut = JSON.parse(await disk('Notes/native.rove.json')).blocks
      await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+x')
      await expect.poll(() => disk('Notes/native.rove.json')).not.toContain('native-image')
      await shell().locator('.bn-editor').focus(); await page.keyboard.press('Control+z')
      await expect.poll(async () => JSON.parse(await disk('Notes/native.rove.json')).blocks).toEqual(beforeCut)
      await expect.poll(() => shell().locator('[data-id=native-image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    })

    await test.step('manual saving retains the whole rich paste through module and app restart', async () => {
      await choose('inline.md'); await preferences(false); await text().press('Control+End')
      await writeClipboard('<p><strong>Manual rich text</strong></p>', 'Manual rich text'); await paste(); await expect(text()).toContainText('**Manual rich text**')
      await expect(shell().getByRole('status').filter({ hasText: 'Draft kept on this device.' })).toBeVisible(); expect(await disk('inline.md')).toBe('Before after')
      await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
      await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await expect(text()).toContainText('**Manual rich text**'); expect(await disk('inline.md')).toBe('Before after')
      await app!.close(); app = undefined; await launch(); await expect(text()).toContainText('**Manual rich text**'); expect(await disk('inline.md')).toBe('Before after')
      await text().press('Control+s'); await expect.poll(() => disk('inline.md')).toBe('Before after**Manual rich text**')
      await preferences(true); await choose('drafts/nested/writing.md'); expect(await disk('drafts/nested/writing.md')).toBe(rich)
      await expect.poll(() => shell().locator('.cm-content img').evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toContain(160)
    })

    const saved = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 400); win.setContentSize(720, 850) }))
    const localized = page.getByRole('region', { name: zh['Text editor'], exact: true })
    await localized.getByRole('textbox', { name: zh['Editor text'], exact: true }).press('Control+End')
    await writeClipboard('<p><strong>中文富文本粘贴</strong></p>', '中文富文本粘贴'); await page.keyboard.press('Control+v')
    await expect.poll(() => disk('drafts/nested/writing.md')).toContain('**中文富文本粘贴**')
    await page.screenshot({ path: join(artifacts, '03-rich-markdown-chinese-light.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ pids, errors, consoleErrors, rich, rootText: await disk('root.md'), manual: await disk('inline.md') }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ pids, errors, consoleErrors, markdown: await disk('drafts/nested/writing.md') }, null, 2)); throw error
  } finally { console.log('Markdown rich clipboard evidence: ' + artifacts); await browser?.close(); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
