import { test, expect, _electron as electron, chromium, type ElectronApplication, type Page, type BrowserContext } from '@playwright/test'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))


test('real Chrome, Writer and Calc clipboard content becomes locally saved editable documents', async () => {
  test.setTimeout(240000)
  const root = await mkdtemp(join(tmpdir(), 'rove-clipboard-')), profile = join(root, '.profile'), artifacts = resolve('.artifacts/cross-application-clipboard-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const files: Record<string, string> = {}
  for (const title of ['Browser', 'Writer', 'Calc']) {
    const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', tags: [], properties: {}, blocks: [{ id: 'target', type: 'paragraph', content: [] }] }
    files[title] = join(root, 'Notes', title + '.rove.json'); await writeFile(files[title]!, JSON.stringify(note))
  }
  const picture = clipboardPng(), imageUrl = 'data:image/png;base64,' + picture.toString('base64')
  const html = '<!doctype html><html><head><meta charset="utf-8"><title>Clipboard source</title></head><body><article id="source"><h2>Mixed clipboard content</h2><p>Keep <strong>bold words</strong>, <em>italic words</em>, and <a href="https://example.com/docs">the source link</a>.</p><ul><li>First item<ul><li>Nested item</li></ul></li><li>Second item</li></ul><p>Before the image <img alt="Green diagram" width="160" height="80" src="' + imageUrl + '"> after the image.</p><table border="1"><tr><th>Label</th><th>Value</th></tr><tr><td><strong>Alpha</strong></td><td>42</td></tr></table><ul><li><input type="checkbox" checked>Checked clipboard item</li><li><input type="checkbox">Unchecked clipboard item</li></ul><p>Last paragraph.</p></article></body></html>'
  const sourcePath = join(root, 'source.html'); await writeFile(sourcePath, html)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, browser: BrowserContext | undefined, page!: Page
  const errors: string[] = [], consoleErrors: string[] = [], evidence: Record<string, unknown> = {}
  const saved = new Map<string, NoteDocument>(), originals = new Map<string, Buffer>([['Browser', picture]])
  let office: ReturnType<typeof spawn> | undefined, officeLog = '', next = 0
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const command = (command: string, args: Record<string, string> = {}) => new Promise((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error('Office command timed out: ' + command)) }, 30000)
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
    office!.stdin!.write(JSON.stringify({ id, command, ...args }) + '\n')
  })
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const document = () => editor().locator('.bn-editor')
  const read = async (title: string) => JSON.parse(await readFile(files[title]!, 'utf8')) as NoteDocument
  const select = async (title: string) => {
    await page.bringToFront(); await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(title); await picker.getByRole('combobox').press('Enter'); await expect(picker).toHaveCount(0)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(title)
    await document().focus(); await page.waitForTimeout(220)
  }
  const paste = async (title: string, expected: string) => {
    await select(title)
    const clipboard = await app!.evaluate(async ({ clipboard }) => Promise.all((await clipboard.read()).map(async item => ({ types: item.types, html: item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '', plain: item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : '' }))))
    await writeFile(join(artifacts, title.toLowerCase() + '-clipboard.json'), JSON.stringify(clipboard, null, 2))
    expect(clipboard.some(item => item.plain.includes(expected) || item.html.includes(expected))).toBe(true)
    if (title === 'Writer') {
      const source = clipboard.find(item => item.html)?.html.match(/<img\s[^>]*src="(file:[^"]+)"/i)?.[1]
      expect(source).toBeTruthy(); originals.set(title, await readFile(fileURLToPath(source!)))
    }
    await page.keyboard.press('Control+v')
    await expect.poll(async () => JSON.stringify((await read(title)).blocks)).toContain(expected)
    if (title !== 'Calc') {
      await expect.poll(async () => (await read(title)).blocks.some(block => block.type === 'image' && String(block.props?.url).startsWith('rove-asset:'))).toBe(true)
      await expect.poll(() => editor().locator('[data-content-type=image] img').evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([160])
    }
    await page.screenshot({ path: join(artifacts, title.toLowerCase() + '.png') })
    const note = await read(title); await writeFile(join(artifacts, title.toLowerCase() + '-saved.json'), JSON.stringify(note, null, 2))
    evidence[title] = { blocks: note.blocks, images: await editor().locator('[data-content-type=image] img').evaluateAll(nodes => nodes.map(node => ({ source: node.getAttribute('src'), width: (node as HTMLImageElement).naturalWidth }))) }
    saved.set(title, note)
    if (title !== 'Calc') {
      const asset = documentAsset(String(note.blocks.find(block => block.type === 'image')?.props?.url))!
      expect(await readFile(join(root, asset.path))).toEqual(originals.get(title))
      await writeFile(join(artifacts, title.toLowerCase() + '-image.png'), originals.get(title)!)
      const parent = note.blocks.find(block => block.type === 'bulletListItem' && JSON.stringify(block.content).includes('First item'))!
      expect(parent.children?.[0]?.type).toBe('bulletListItem'); expect(JSON.stringify(parent.children)).toContain('Nested item')
      expect(JSON.stringify(note.blocks)).toContain('https://example.com/docs')
    }
    if (title === 'Browser') {
      const checks = note.blocks.filter(block => block.type === 'checkListItem')
      expect(checks.map(block => block.props?.checked)).toEqual([true, false])
      const checkbox = editor().locator('[data-content-type=checkListItem] input[type=checkbox]').first()
      await expect(checkbox).toBeChecked(); await checkbox.uncheck()
      await expect.poll(async () => (await read(title)).blocks.find(block => block.id === checks[0]!.id)?.props?.checked).toBe(false)
      await document().focus(); await page.keyboard.press('Control+z')
      await expect.poll(async () => (await read(title)).blocks).toEqual(note.blocks)
    }
    await document().focus(); await page.keyboard.press('Control+z')
    await expect.poll(async () => JSON.stringify((await read(title)).blocks)).not.toContain(expected)
    await expect(editor().locator('[data-content-type=image]')).toHaveCount(0)
    await page.keyboard.press('Control+Shift+z')
    await expect.poll(async () => (await read(title)).blocks).toEqual(note.blocks)
    if (title !== 'Calc') await expect.poll(() => editor().locator('[data-content-type=image] img').evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([160])
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', entry => { if (entry.type() === 'error') consoleErrors.push(entry.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
  }
  const closeOffice = async () => {
    if (!office) return
    const child = office; office = undefined
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
    child.stdin!.end(JSON.stringify({ id: ++next, command: 'close' }) + '\n')
    const timer = setTimeout(() => child.kill('SIGTERM'), 10000)
    try { await exited } finally { clearTimeout(timer) }
  }
  try {
    await launch()
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click(); await selectModule(page, 'Text editor')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await page.getByRole('button', { name: 'Maximize pane', exact: true }).last().click()
    browser = await chromium.launchPersistentContext(join(root, '.chrome'), { executablePath: '/usr/bin/google-chrome', headless: false, args: ['--disable-gpu', '--no-first-run', '--ozone-platform=x11'], viewport: { width: 1000, height: 800 } })
    const external = browser.pages()[0]!
    await external.goto(pathToFileURL(sourcePath).href); await external.bringToFront()
    await expect(external.locator('img')).toBeVisible(); await external.locator('h2').click()
    await external.locator('#source').evaluate(node => { const range = window.document.createRange(); range.selectNodeContents(node); window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range) })
    await expect.poll(() => external.evaluate(() => window.document.hasFocus())).toBe(true)
    expect(await external.evaluate(() => window.getSelection()?.toString())).toContain('Mixed clipboard content')
    await external.screenshot({ path: join(artifacts, 'browser-source.png') })
    await external.keyboard.press('Control+c')
    await expect.poll(() => app!.evaluate(({ clipboard }) => clipboard.readText())).toContain('Mixed clipboard content')
    await paste('Browser', 'Mixed clipboard content')
    office = spawn('/usr/bin/python3', [resolve('tests/fixtures/document-clipboard-office.py'), join(root, '.office')], { env: { ...process.env }, stdio: ['pipe', 'pipe', 'pipe'] })
    office.stderr!.on('data', chunk => { officeLog = (officeLog + chunk).slice(-24000) })
    const rejectPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
    office.on('error', rejectPending); office.on('exit', code => rejectPending(new Error('Office fixture exited: ' + code)))
    const lines = createInterface({ input: office.stdout! })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Office fixture startup timed out.\n' + officeLog)), 30000)
      office!.once('exit', code => reject(new Error('Office fixture exited: ' + code + '\n' + officeLog)))
      lines.on('line', line => { const value = JSON.parse(line); if (value.ready) { clearTimeout(timer); resolve() } else { const request = pending.get(value.id); pending.delete(value.id); if (value.error) request?.reject(new Error(value.error)); else request?.resolve(value.result) } })
    })
    await command('writer-copy', { path: sourcePath }); await paste('Writer', 'Mixed clipboard content')
    await command('calc-copy'); await paste('Calc', 'Alpha')
    for (const name of ['Browser', 'Writer']) {
      const note = await read(name), serialized = JSON.stringify(note.blocks)
      expect(serialized).toContain('Before the image'); expect(serialized).toContain('after the image.')
      expect(serialized).toContain('"bold":true'); expect(serialized).toContain('"italic":true'); expect(serialized).toContain('Nested item')
      expect(note.blocks.some(block => block.type === 'table')).toBe(true)
      expect(note.blocks.some(block => block.type === 'image' && String(block.props?.url).startsWith('rove-asset:'))).toBe(true)
    }
    expect((await read('Calc')).blocks.some(block => block.type === 'table')).toBe(true)
    await closeOffice(); await browser.close(); browser = undefined
    await select('Writer')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await select('Writer'); await expect.poll(() => editor().locator('[data-content-type=image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await app!.close(); app = undefined; await launch()
    for (const title of ['Browser', 'Writer', 'Calc']) {
      await select(title); expect((await read(title)).blocks).toEqual(saved.get(title)!.blocks)
      if (title !== 'Calc') {
        await expect.poll(() => editor().locator('[data-content-type=image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
        const asset = documentAsset(String((await read(title)).blocks.find(block => block.type === 'image')?.props?.url))!
        expect(await readFile(join(root, asset.path))).toEqual(originals.get(title))
      }
    }
    await select('Writer'); await page.screenshot({ path: join(artifacts, 'writer-after-restart.png') })
    await app!.close(); app = undefined
    const preferences = JSON.parse(await readFile(settings, 'utf8')); preferences.locale = { preference: 'zh' }; preferences['ui-theme'] = { preference: 'light' }
    await writeFile(settings, JSON.stringify(preferences)); await launch()
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(360, 480); win.setSize(520, 780) }))
    const localized = page.getByRole('region', { name: zh['Document editor'], exact: true })
    await expect(localized).toBeVisible()
    const image = localized.locator('[data-content-type=image] img'); await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await page.screenshot({ path: join(artifacts, 'writer-chinese-light-narrow.png') })
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ evidence, errors, consoleErrors, officeLog, lifecycle: 'undo, redo, module restart, donor exit and app restart' }, null, 2))
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, officeLog }, null, 2))
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    if (page) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, officeLog }, null, 2)); throw error
  } finally {
    await closeOffice()
    await browser?.close(); await app?.close(); await rm(root, { recursive: true, force: true })
  }
})
