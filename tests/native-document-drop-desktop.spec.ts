import { test, expect, _electron as electron, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { moduleAction } from './workbench-actions.js'
import { markdownResources } from '../packages/editor/src/shared/markdown-resources.js'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('actual Nautilus file drops become local document images, PDFs and attachments', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-drop-')), profile = join(root, '.profile'), source = join(root, 'Source files'), artifacts = resolve('.artifacts/native-document-drop-desktop')
  await mkdir(profile); await mkdir(source); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  const originals: Record<string, Buffer> = { '01 diagram.png': clipboardPng(), '02 report.pdf': Buffer.from(pdfFixture()), '03 notes.txt': Buffer.from('An original local attachment.\n') }
  for (const [name, data] of Object.entries(originals)) await writeFile(join(source, name), data)
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Native file drops', tags: [], properties: {}, createdAt: '2026-12-12T00:00:00Z', updatedAt: '2026-12-12T00:00:00Z', blocks: ['before', 'target', 'after'].map(id => ({ id, type: 'paragraph', content: [{ type: 'text', text: id === 'target' ? 'Drop files here.' : id + ' the imported content.', styles: {} }] })) }
  const notePath = join(root, 'Notes/native.rove.json'); await writeFile(notePath, JSON.stringify(note))
  const markdownPath = join(root, 'Notes/native.md'), markdownOriginal = '# Native Markdown drops\n\nDrop files here.\n\nAfter the imported content.\n'
  await writeFile(markdownPath, markdownOriginal)
  const settings = join(profile, 'settings.json'); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, manager: ReturnType<typeof spawn> | undefined, managerLog = '', next = 0
  const errors: string[] = [], consoleErrors: string[] = []
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
  const command = (command: string, args: Record<string, unknown> = {}) => new Promise<unknown>((resolve, reject) => {
    const id = ++next, timer = setTimeout(() => { pending.delete(id); reject(new Error('Native file-manager command timed out: ' + command)) }, 25000)
    pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value) }, reject(error) { clearTimeout(timer); reject(error) } })
    manager!.stdin!.write(JSON.stringify({ id, command, ...args }) + '\n')
  })
  const closeManager = async () => {
    if (!manager || manager.exitCode !== null || manager.signalCode !== null) return
    const child = manager; manager = undefined
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()))
    child.stdin!.end(JSON.stringify({ id: ++next, command: 'close' }) + '\n')
    const timer = setTimeout(() => child.kill('SIGTERM'), 10000)
    try { await exited } finally { clearTimeout(timer) }
  }
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const disk = async () => JSON.parse(await readFile(notePath, 'utf8')) as NoteDocument
  const launch = async (first = false) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--ozone-platform=x11', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.setDefaultTimeout(15000)
    page.on('pageerror', error => errors.push(error.stack ?? error.message)); page.on('console', entry => { if (entry.type() === 'error') consoleErrors.push(entry.text()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    const maximize = page.getByRole('button', { name: 'Maximize pane', exact: true }).last()
    if (await maximize.isVisible()) await maximize.click()
  }
  const choose = async (title: string) => {
    const region = page.getByRole('region', { name: /^(Document|Text) editor$/ })
    await region.getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true })
    await picker.getByRole('combobox').fill(title); await picker.getByRole('combobox').press('Enter')
  }
  const dragTo = async (name: string, target: Locator, all = false) => {
    await target.scrollIntoViewIfNeeded()
    const index = Object.keys(originals).indexOf(name), box = (await target.boundingBox())!
    const bounds = await app!.browserWindow(page).then(window => window.evaluate(win => win.getContentBounds()))
    const result = await command('drag', { name, all, selectionScreenshot: join(artifacts, 'file-selection.png'), source: { x: index % 2 ? 362 : 147, y: index < 2 ? 144 : 282 }, x: bounds.x + box.x + Math.min(60, box.width / 2), y: bounds.y + box.y + box.height - 2 })
    await writeFile(join(artifacts, 'last-drag.json'), JSON.stringify(result, null, 2))
  }
  try {
    await launch(true)
    await editor().getByRole('button', { name: 'Switch document', exact: true }).click()
    const picker = page.getByRole('dialog', { name: 'Switch document', exact: true }); await picker.getByRole('combobox').fill(note.title); await picker.getByRole('combobox').press('Enter')
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue(note.title)
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 400); win.setBounds({ x: 0, y: 30, width: 900, height: 880 }) }))
    await page.evaluate(() => {
      const events: unknown[] = []; Object.assign(window, { nativeDropEvents: events })
      for (const type of ['dragenter', 'dragover', 'drop']) document.addEventListener(type, event => {
        const drag = event as DragEvent
        if (events.length < 1500) events.push({ type, trusted: event.isTrusted, x: drag.clientX, y: drag.clientY, target: (event.target as Element)?.className, types: [...drag.dataTransfer?.types ?? []], files: [...drag.dataTransfer?.files ?? []].map(file => ({ name: file.name, type: file.type, bytes: file.size })) })
      }, true)
      document.addEventListener('dragover', event => {
        if (events.length < 1500) events.push({ type: 'dragover-bubble', prevented: event.defaultPrevented, effect: event.dataTransfer?.dropEffect })
      })
    })
    manager = spawn('/usr/bin/python3', [resolve('tests/fixtures/document-file-drop.py'), source], { env: { ...process.env, GSK_RENDERER: 'cairo' }, stdio: ['pipe', 'pipe', 'pipe'] })
    manager.stderr!.on('data', chunk => { managerLog = (managerLog + chunk).slice(-24000) })
    const rejectPending = (error: Error) => { for (const request of pending.values()) request.reject(error); pending.clear() }
    manager.on('error', rejectPending); manager.on('exit', code => rejectPending(new Error('Native file manager exited: ' + code)))
    const lines = createInterface({ input: manager.stdout! })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Native file manager startup timed out.\n' + managerLog)), 35000)
      manager!.once('exit', code => { clearTimeout(timer); reject(new Error('Native file manager exited: ' + code + '\n' + managerLog)) })
      lines.on('line', line => { const value = JSON.parse(line); if (value.ready) { clearTimeout(timer); resolve() } else { const request = pending.get(value.id); pending.delete(value.id); if (value.error) request?.reject(new Error(value.error)); else request?.resolve(value.result) } })
    })
    await writeFile(join(artifacts, 'file-manager-window.json'), JSON.stringify(await command('geometry'), null, 2))
    await command('screenshot', { path: join(artifacts, 'desktop-before.png') })
    const target = () => editor().locator('[data-id=target] .bn-inline-content')
    const resources = async () => (await disk()).blocks.filter(block => String(block.props?.url).startsWith('rove-asset:'))
    const checkNative = async (copies = 1) => {
      await expect.poll(async () => (await resources()).length).toBe(Object.keys(originals).length * copies)
      for (const block of await resources()) {
        const asset = documentAsset(String(block.props!.url))!
        expect(await readFile(join(root, asset.path))).toEqual(originals[String(block.props!.name)])
      }
      const blocks = (await disk()).blocks
      expect(blocks[0]?.id).toBe('before'); expect(blocks[1]?.id).toBe('target')
      expect(blocks.at(-1)?.id).toBe('after')
    }
    for (const name of Object.keys(originals)) {
      await dragTo(name, target())
      await expect.poll(async () => (await disk()).blocks.find(block => block.props?.name === name)?.props?.url).toMatch(/^rove-asset:/)
      if (name.endsWith('.png')) await expect.poll(() => editor().locator('[data-content-type=image] img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    }
    await checkNative()
    await target().click(); await page.keyboard.press('Control+z')
    await expect.poll(async () => (await resources()).some(block => block.props?.name === '03 notes.txt')).toBe(false)
    await page.keyboard.press('Control+Shift+z'); await checkNative()
    await page.screenshot({ path: join(artifacts, 'document.png') })

    // Read-only pages and non-content controls reject files locally, without
    // redirecting the app or attaching the same files to the Agent conversation.
    const saved = await disk(), url = page.url()
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Reading mode', exact: true }).click()
    await expect(editor().locator('.bn-editor')).toHaveAttribute('contenteditable', 'false')
    await dragTo('01 diagram.png', target())
    expect(await disk()).toEqual(saved); expect(page.url()).toBe(url)
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().locator('details[open]').getByRole('button', { name: 'Edit document', exact: true }).click()
    await dragTo('01 diagram.png', editor().getByRole('textbox', { name: 'Document title', exact: true }))
    expect(await disk()).toEqual(saved); expect(page.url()).toBe(url)

    await dragTo('01 diagram.png', target(), true)
    await checkNative(2)
    const batch = (await resources()).slice(0, 3).map(block => block.props!.name)
    expect(batch).toEqual(Object.keys(originals))
    await target().click(); await page.keyboard.press('Control+z'); await checkNative()
    await page.keyboard.press('Control+Shift+z'); await checkNative(2)
    await page.screenshot({ path: join(artifacts, 'document-batch.png') })

    // The exact same native drag enters ordinary Markdown through its maintained
    // CodeMirror attachment handler, not through a synthetic DataTransfer.
    await choose('native.md')
    const sourceEditor = () => page.getByRole('region', { name: 'Text editor', exact: true })
    const text = () => sourceEditor().getByRole('textbox', { name: 'Editor text', exact: true })
    await sourceEditor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const line = text().locator('.cm-line').filter({ hasText: 'Drop files here.' })
    await dragTo('01 diagram.png', line, true)
    const markdownFiles = async () => markdownResources('Notes/native.md', await readFile(markdownPath, 'utf8')).filter(item => item.path?.startsWith('Notes/assets/'))
    await expect.poll(async () => (await markdownFiles()).length).toBe(3)
    expect((await markdownFiles()).map(item => item.name)).toEqual(Object.keys(originals))
    for (const resource of await markdownFiles()) expect(await readFile(join(root, resource.path!))).toEqual(originals[resource.name])
    const markdownSaved = await readFile(markdownPath, 'utf8')
    await text().focus(); await text().press('Control+z')
    await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdownOriginal)
    await text().press('Control+Shift+z'); await expect.poll(() => readFile(markdownPath, 'utf8')).toBe(markdownSaved)
    await sourceEditor().getByLabel('Markdown view', { exact: true }).selectOption('live')
    await expect.poll(() => sourceEditor().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.some(node => (node as HTMLImageElement).naturalWidth === 160))).toBe(true)
    await page.screenshot({ path: join(artifacts, 'markdown.png') })
    const events = await page.evaluate(() => (window as unknown as { nativeDropEvents: { type: string; trusted: boolean; files: { name: string }[] }[] }).nativeDropEvents)
    expect(events.filter(event => event.type === 'drop').map(event => event.trusted)).toEqual([true, true, true, true, true])
    expect(events.filter(event => event.type === 'drop').flatMap(event => event.files.map(file => file.name))).toEqual([...Object.keys(originals), ...Object.keys(originals), ...Object.keys(originals)])
    await writeFile(join(artifacts, 'native-events.json'), JSON.stringify(events, null, 2)); await writeFile(join(artifacts, 'saved-document.json'), JSON.stringify(await disk(), null, 2))
    await command('screenshot', { path: join(artifacts, 'desktop-after.png') })
    await closeManager(); await rm(source, { recursive: true })
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await choose(note.title); await checkNative(2)
    await app!.close(); app = undefined; await launch()
    await choose(note.title); await checkNative(2)
    await expect.poll(() => editor().locator('[data-content-type=image] img').evaluateAll(nodes => nodes.length === 2 && nodes.every(node => (node as HTMLImageElement).naturalWidth === 160))).toBe(true)
    await choose('native.md'); await expect(text()).toBeVisible()
    expect(await readFile(markdownPath, 'utf8')).toBe(markdownSaved)
    await expect.poll(() => sourceEditor().locator('.rove-markdown-image img').evaluateAll(nodes => nodes.some(node => (node as HTMLImageElement).naturalWidth === 160))).toBe(true)
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
  } catch (error) {
    if (page) {
      await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {})
      await page.evaluate(() => (window as unknown as { nativeDropEvents: unknown[] }).nativeDropEvents).then(events => writeFile(join(artifacts, 'native-events.json'), JSON.stringify(events, null, 2))).catch(() => {})
      await writeFile(join(artifacts, 'failure-document.json'), await readFile(notePath)).catch(() => {})
    }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, consoleErrors, managerLog }, null, 2)); throw error
  } finally { await closeManager(); await app?.close(); await rm(root, { recursive: true, force: true }) }
})
