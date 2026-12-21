import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('attachment library discovers uses, restores missing originals, downloads exact bytes and survives restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-library-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = resolve(process.env.ROVE_ATTACHMENT_TEST_ARTIFACTS ?? '.artifacts/document-attachments-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  // Repository Markdown commonly links to directories. These links must not
  // become nameless attachments and crash the entire inventory during sorting.
  await mkdir(join(root, 'docs')); await mkdir(join(root, 'examples'))
  await writeFile(join(root, 'README.md'), '[Docs](docs/)\n[Examples](examples/)\n')
  const bin = join(root, 'bin'), opened = join(root, 'opened.json')
  await mkdir(bin)
  // Keep the native opener fixture independent of a parent repository's
  // module type when TMPDIR points inside that repository.
  await writeFile(join(bin, 'package.json'), JSON.stringify({ type: 'commonjs' }))
  await writeFile(join(bin, 'xdg-open'), `#!${process.execPath}\nconst fs = require('node:fs'); const path = process.argv[2]; fs.writeFileSync(${JSON.stringify(opened)}, JSON.stringify({path, bytes: fs.readFileSync(path).toString('base64')}))\n`, { mode: 0o755 })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const asset = async (name: string, data: Buffer, present = true) => {
    const path = 'Notes/assets/' + createHash('sha256').update(data).digest('hex') + '/' + name
    await mkdir(join(root, path, '..'), { recursive: true }); if (present) await writeFile(join(root, path), data)
    return { path, url: 'rove-asset:' + encodeURIComponent(path) + '#' + encodeURIComponent(name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain'), data, name }
  }
  const shared = await asset('shared.txt', Buffer.from('Shared original bytes'))
  const missing = await asset('illustration.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90"><rect width="180" height="90" fill="#a5bd24"/><text x="16" y="52">Restored image</text></svg>'), false)
  await asset('unused.txt', Buffer.from('Unreferenced stored bytes'))
  const makeNote = (title: string, attachments: typeof shared[]): NoteDocument => ({ format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title, createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: attachments.map((attachment, index) => ({ id: 'file-' + index, type: 'file', props: { url: attachment.url, name: attachment.name, caption: '' } })) })
  const active = makeNote('Active attachments', [shared, missing]), linked = makeNote('Linked attachments', [shared])
  const activePath = join(root, 'Notes/active.rove.json'), linkedPath = join(root, 'Notes/linked.rove.json')
  await writeFile(activePath, JSON.stringify(active)); await writeFile(linkedPath, JSON.stringify(linked))
  const history = join(root, '.rove/documents/history', active.id), trash = join(root, '.rove/documents/trash', crypto.randomUUID())
  await mkdir(history, { recursive: true }); await mkdir(trash, { recursive: true })
  await writeFile(join(history, 'a'.repeat(64) + '.json'), JSON.stringify({ ...active, title: 'Historical attachment', blocks: [active.blocks[0]] }))
  await writeFile(join(trash, 'document.rove.json'), JSON.stringify(makeNote('Trashed attachment', [shared])))
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const openLibrary = async () => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name: 'Document attachments', exact: true }).click(); await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled() }
  const launch = async () => {
    const env = { ...process.env, PATH: bin + ':' + process.env.PATH, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-10000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor()).toBeVisible()
  }
  try {
    await launch(); await openLibrary()
    await expect(library().getByRole('alert')).toHaveCount(0)
    await expect(library()).not.toContainText('Some attachment locations could not be inspected.')
    await expect(library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button')).toHaveCount(2)
    await library().getByLabel('Search attachments', { exact: true }).fill('shared')
    await expect(library().getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Historical attachment')
    await expect(library()).toContainText('Trashed attachment')
    await library().getByRole('button', { name: 'Linked attachments', exact: true }).click()
    await expect(library()).toHaveCount(0); await expect(editor().getByLabel('Document title', { exact: true })).toHaveValue(linked.title)
    await openLibrary(); await library().getByLabel('Attachment scope', { exact: true }).selectOption('all')
    await library().getByLabel('Attachment storage', { exact: true }).click()
    await expect(library()).toContainText('2 local files')
    await expect(library()).toContainText('1 file with no recorded uses')
    await expect(library()).toContainText('Scanned document folders')
    await library().getByLabel('Attachment usage', { exact: true }).selectOption('none')
    await expect(library().getByRole('navigation', { name: 'Attachments', exact: true }).getByRole('button')).toHaveCount(1)
    await page.screenshot({ path: join(artifacts, '03-storage-review-dark.png') })
    await library().getByLabel('Attachment usage', { exact: true }).selectOption('all')
    await library().getByLabel('Attachment storage', { exact: true }).click()
    await library().getByLabel('Search attachments', { exact: true }).fill('unused')
    await expect(library()).toContainText('No references were found in the scanned library.')
    await library().getByLabel('Search attachments', { exact: true }).fill(''); await library().getByLabel('Missing files', { exact: true }).check()
    await expect(library().getByRole('navigation', { name: 'Attachments', exact: true })).toContainText(missing.name)
    await library().getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: 'wrong.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('wrong bytes') })
    await expect(library().getByRole('alert')).toContainText('must match the missing file')
    await expect(readFile(join(root, missing.path))).rejects.toMatchObject({ code: 'ENOENT' })
    await library().getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: 'renamed-original.svg', mimeType: 'image/svg+xml', buffer: missing.data })
    await expect(library().getByRole('status').filter({ hasText: 'Attachment restored.' })).toBeVisible()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    expect(await readFile(join(root, missing.path))).toEqual(missing.data)
    expect(JSON.parse(await readFile(activePath, 'utf8'))).toEqual(active)
    await library().getByLabel('Missing files', { exact: true }).uncheck()
    await library().getByLabel('Search attachments', { exact: true }).fill('illustration')
    await expect.poll(() => library().getByRole('img', { name: missing.name }).evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true)
    // A real xdg-open subprocess consumes the file. Reveal is separately
    // checked at Electron's native shell boundary, without opening the user's file manager.
    await library().getByRole('button', { name: 'Open with default app', exact: true }).click()
    await expect.poll(async () => { try { return JSON.parse(await readFile(opened, 'utf8')) } catch { return null } }).toEqual({ path: join(root, missing.path), bytes: missing.data.toString('base64') })
    await app!.evaluate(({ shell }) => {
      Reflect.set(globalThis, '__roveAttachmentReveal', shell.showItemInFolder)
      shell.showItemInFolder = path => { Reflect.set(globalThis, '__roveRevealedAttachment', path) }
    })
    try {
      await library().getByRole('button', { name: 'Show in file manager', exact: true }).click()
      await expect.poll(() => app!.evaluate(() => Reflect.get(globalThis, '__roveRevealedAttachment'))).toBe(join(root, missing.path))
      await expect(page.evaluate(() => window.rove.files.reveal('missing-path.txt'))).rejects.toThrow('ENOENT')
      await expect(page.evaluate(() => window.rove.files.reveal(''))).rejects.toThrow('Invalid file path')
      expect(await app!.evaluate(() => Reflect.get(globalThis, '__roveRevealedAttachment'))).toBe(join(root, missing.path))
    } finally { await app!.evaluate(({ shell }) => { shell.showItemInFolder = Reflect.get(globalThis, '__roveAttachmentReveal') }) }
    await page.screenshot({ path: join(artifacts, '01-attachment-library-dark.png') })
    const destination = join(artifacts, 'restored.svg'); await rm(destination, { force: true })
    const win = await app!.browserWindow(page)
    await win.evaluate((window, destination) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, destination)
    await library().getByRole('link', { name: 'Save attachment copy', exact: true }).click()
    await expect.poll(async () => { try { return (await readFile(destination)).toString() } catch { return '' } }).toBe(missing.data.toString())
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await app!.close(); app = undefined; await launch(); await openLibrary()
    await library().getByLabel('Attachment scope', { exact: true }).selectOption('all')
    await library().getByLabel('Missing files', { exact: true }).check()
    await expect(library()).toContainText('No attachments match.')
    const incomplete = join(root, '.rove/documents/block-transfers', crypto.randomUUID())
    await mkdir(incomplete, { recursive: true }); await writeFile(join(incomplete, '0-before.txt'), 'Interrupted before its journal was written')
    await library().getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await library().getByLabel('Attachment storage', { exact: true }).click()
    await expect(library()).toContainText('The storage scan is incomplete.')
    await expect(library()).toContainText('3 local files')
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    const preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const browserWindow = await app!.browserWindow(page); await browserWindow.evaluate(window => { window.setMinimumSize(320, 360); window.setContentSize(520, 700) })
    await page.getByRole('region', { name: '文档编辑器', exact: true }).getByLabel('文档操作', { exact: true }).click()
    await page.getByRole('button', { name: '文档附件', exact: true }).click()
    const translated = page.getByRole('dialog', { name: '文档附件', exact: true })
    await expect(translated.getByRole('button', { name: '刷新', exact: true })).toBeEnabled()
    await translated.getByLabel('附件范围', { exact: true }).selectOption('all')
    await translated.getByLabel('搜索附件', { exact: true }).fill('illustration')
    await expect(translated.getByRole('img')).toBeVisible()
    expect(await translated.evaluate(node => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-attachment-library-chinese-light.png') })
    await translated.getByLabel('搜索附件', { exact: true }).fill('')
    await translated.getByLabel('附件用途', { exact: true }).selectOption('none')
    await translated.getByLabel('附件存储', { exact: true }).click()
    await expect(translated).toContainText('存储扫描不完整')
    await expect(translated.getByRole('navigation', { name: '附件', exact: true }).getByRole('button')).toHaveCount(1)
    expect(await translated.evaluate(node => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-storage-review-chinese-light.png') })
    await translated.getByRole('button', { name: '关闭文档面板', exact: true }).click()
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } finally { if (app) await app.close(); await writeFile(join(artifacts, 'stderr.log'), stderr); await rm(root, { recursive: true, force: true }) }
})

test('repair refreshes mounted image and audio blocks in both panes without changing documents or undo', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-refresh-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = resolve('.artifacts/document-attachment-refresh-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const image = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90"><rect width="180" height="90" fill="#c4df42"/></svg>')
  const audio = Buffer.alloc(44 + 16000)
  audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22)
  audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28); audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34)
  audio.write('data', 36); audio.writeUInt32LE(16000, 40)
  const assets = [{ name: 'image.svg', bytes: image, mime: 'image/svg+xml', type: 'image' }, { name: 'voice.wav', bytes: audio, mime: 'audio/wav', type: 'audio' }].map(asset => {
    const path = 'Notes/assets/' + createHash('sha256').update(asset.bytes).digest('hex') + '/' + asset.name
    return { ...asset, path, url: 'rove-asset:' + encodeURIComponent(path) + '#' + encodeURIComponent(asset.mime) }
  })
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Repair in place', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {}, blocks: [
    { id: 'text', type: 'paragraph', content: [{ type: 'text', text: 'Keep my edits', styles: {} }] },
    ...assets.map(asset => ({ id: asset.type, type: asset.type, props: { url: asset.url, name: asset.name, caption: '', showPreview: true, previewWidth: 180 } })),
  ] }
  const path = join(root, 'Notes/repair.rove.json'); await writeFile(path, JSON.stringify(note))
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, stderr = ''
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const pane = (index: number) => editor().getByRole('group', { name: index === 0 ? 'First editor pane' : 'Second editor pane', exact: true })
  const textBlock = (index: number) => pane(index).locator('[data-id="text"] .bn-inline-content').first()
  const actions = async (name: string) => { await editor().getByLabel('Document actions', { exact: true }).click(); await editor().locator('details[open]').getByRole('button', { name, exact: true }).click() }
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-10000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(editor()).toBeVisible(); await actions('Open in other pane')
    for (const index of [0, 1]) await expect(pane(index).getByRole('button', { name: 'Retry attachment', exact: true })).toBeVisible()
    await textBlock(0).click(); await page.keyboard.press('End'); await page.keyboard.insertText(' before repair')
    await expect(textBlock(1)).toHaveText('Keep my edits before repair')
    await expect.poll(() => readFile(path, 'utf8')).toContain('before repair')
    const before = await readFile(path, 'utf8'), canvases = await editor().locator('.bn-editor').elementHandles()
    expect(canvases).toHaveLength(2)
    await actions('Document attachments')
    const library = page.getByRole('dialog', { name: 'Document attachments', exact: true })
    for (const asset of assets) {
      await library.getByLabel('Search attachments', { exact: true }).fill(asset.name)
      await library.getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: asset.name, mimeType: asset.mime, buffer: asset.bytes })
      await expect(library.getByRole('status').filter({ hasText: 'Attachment restored.' })).toBeVisible()
      await expect(library.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
      expect(await readFile(join(root, asset.path))).toEqual(asset.bytes)
    }
    await library.getByRole('button', { name: 'Close document panel', exact: true }).click()
    for (const index of [0, 1]) {
      await expect.poll(() => pane(index).locator('[data-id="image"] img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 180)).toBe(true)
      await expect(pane(index).getByRole('button', { name: 'Retry attachment', exact: true })).toHaveCount(0)
      await expect.poll(() => pane(index).locator('audio').evaluate((audio: HTMLAudioElement) => audio.readyState >= 2 && audio.duration === 1)).toBe(true)
      expect(await canvases[index]!.evaluate(node => node.isConnected)).toBe(true)
    }
    await pane(0).locator('audio').evaluate(async (audio: HTMLAudioElement) => { audio.muted = true; await audio.play() })
    await expect.poll(() => pane(0).locator('audio').evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0.1)
    await pane(0).locator('audio').evaluate((audio: HTMLAudioElement) => audio.pause())
    expect(await readFile(path, 'utf8')).toBe(before)
    await pane(0).locator('.bn-editor').focus(); await page.keyboard.insertText(' caret retained')
    await expect(textBlock(1)).toHaveText('Keep my edits before repair caret retained')
    await page.keyboard.press('Control+z'); await expect(textBlock(0)).toHaveText('Keep my edits before repair')
    await page.keyboard.press('Control+z'); await expect(textBlock(1)).toHaveText('Keep my edits')
    await page.keyboard.press('Control+Shift+z'); await expect(textBlock(1)).toHaveText('Keep my edits before repair')
    await page.screenshot({ path: join(artifacts, '01-repaired-panes.png') })
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } finally { if (app) await app.close(); await writeFile(join(artifacts, 'stderr.log'), stderr); await rm(root, { recursive: true, force: true }) }
})

test('damaged attachments repair from reviewed bytes, preserve downloads and resume interrupted repairs after restart', async () => {
  test.setTimeout(180000)
  const root = await mkdtemp(join(tmpdir(), 'rove-attachment-corruption-')), profile = join(root, 'profile'), settings = join(profile, 'settings.json')
  const artifacts = resolve('.artifacts/document-corruption-desktop')
  await mkdir(profile); await mkdir(join(root, 'Notes')); await mkdir(artifacts, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const svg = (color: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="${color}"/></svg>`)
  const correct = svg('#bddf37'), damaged = svg('#a84054'), outside = svg('#ba9323')
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  const path = 'Notes/assets/' + digest(correct) + '/diagram.svg', resumePath = 'Notes/assets/' + digest(correct) + '/resume.svg'
  await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), damaged)
  const note: NoteDocument = { format: 'rove-document', schemaVersion: 1, id: crypto.randomUUID(), title: 'Repairable media', createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z', tags: [], properties: {},
    blocks: [path, resumePath].map((path, index) => ({ id: 'image-' + index, type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(path) + '#image%2Fsvg%2Bxml', name: path.split('/').at(-1)!, caption: '', alt: 'Original diagram', previewWidth: 160, showPreview: true } })) }
  const notePath = join(root, 'Notes/media.rove.json'), before = JSON.stringify(note)
  await writeFile(notePath, before)
  // A captured-on-disk recovery fixture complements the real killed-Host test.
  const key = crypto.randomUUID(), captured = join(root, '.rove/documents/attachment-recovery', key)
  await mkdir(captured, { recursive: true })
  await writeFile(join(captured, 'entry.json'), JSON.stringify({ format: 'rove-attachment-repair', originalPath: resumePath, createdAt: '2026-12-11T00:00:00Z', mediaType: 'image/svg+xml',
    observed: { version: 'before-capture', digest: digest(damaged), bytes: damaged.length }, replacement: { attachmentId: 'sha256:' + digest(correct), name: 'resume.svg', bytes: correct.length } }))
  await writeFile(join(captured, 'original'), damaged); await writeFile(join(captured, 'replacement'), correct)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = ''
  const errors: string[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true })
  const library = () => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-10000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    await expect(editor()).toBeVisible()
  }
  const open = async (name: string) => {
    await editor().getByLabel('Document actions', { exact: true }).click()
    await editor().locator('details[open]').getByRole('button', { name: 'Document attachments', exact: true }).click()
    await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await library().getByLabel('Search attachments', { exact: true }).fill(name)
  }
  const check = async () => { await library().getByRole('button', { name: 'Check file integrity', exact: true }).click(); await expect(library().getByRole('button', { name: 'Check file integrity', exact: true })).toBeEnabled() }
  const repaired = async () => { await expect(library().getByRole('status').filter({ hasText: 'Attachment restored.' })).toBeVisible(); await expect(library().getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled() }
  const download = async (name: string, bytes: Buffer) => {
    const destination = join(artifacts, name); await rm(destination, { force: true })
    const win = await app!.browserWindow(page)
    await win.evaluate((window, destination) => { window.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(destination)) }, destination)
    await library().getByRole('link', { name: 'Save preserved copy', exact: true }).click()
    await expect.poll(async () => { try { return (await readFile(destination)).toString('base64') } catch { return '' } }).toBe(bytes.toString('base64'))
  }
  try {
    await launch(); await open('diagram.svg'); await check()
    await expect(library()).toContainText('This file no longer matches the original attachment.')
    await library().getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: 'wrong.svg', mimeType: 'image/svg+xml', buffer: damaged })
    await expect(library().getByRole('alert').filter({ hasText: 'must match' })).toBeVisible()
    expect(await readFile(join(root, path))).toEqual(damaged)
    // A second app changes the file after the displayed integrity check.
    await writeFile(join(root, path), outside)
    await library().getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: 'original.svg', mimeType: 'image/svg+xml', buffer: correct })
    await expect(library().getByRole('alert').filter({ hasText: 'changed after inspection' })).toBeVisible()
    expect(await readFile(join(root, path))).toEqual(outside)
    await check()
    await library().getByLabel('Original attachment file', { exact: true }).setInputFiles({ name: 'original.svg', mimeType: 'image/svg+xml', buffer: correct })
    await repaired(); expect(await readFile(join(root, path))).toEqual(correct)
    await library().locator('summary').filter({ hasText: 'Preserved file' }).click()
    await expect(library().getByRole('link', { name: 'Save preserved copy', exact: true })).toBeVisible()
    await download('preserved-outside.svg', outside)
    expect(await readFile(notePath, 'utf8')).toBe(before)
    await page.screenshot({ path: join(artifacts, '01-preserved-original-dark.png') })
    await library().getByRole('button', { name: 'Close document panel', exact: true }).click()
    await expect.poll(() => editor().locator('[data-id="image-0"] img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 160)).toBe(true)
    expect(await editor().locator('[data-id="image-0"] img').evaluate((image: HTMLImageElement) => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0, 1, 1)
      return [...context.getImageData(0, 0, 1, 1).data]
    })).toEqual([189, 223, 55, 255])
    await app!.close(); app = undefined; await launch(); await open('diagram.svg'); await check()
    await expect(library()).toContainText('This file matches the original attachment.')
    await library().locator('summary').filter({ hasText: 'Preserved file' }).click(); await download('preserved-after-restart.svg', outside)
    await library().getByLabel('Search attachments', { exact: true }).fill('resume.svg')
    await library().locator('summary').filter({ hasText: 'Preserved file' }).click()
    await library().getByRole('button', { name: 'Continue attachment repair', exact: true }).click(); await repaired()
    expect(await readFile(join(root, resumePath))).toEqual(correct)
    await library().locator('summary').filter({ hasText: 'Preserved file' }).click(); await download('preserved-interrupted.svg', damaged)
    expect(await readFile(notePath, 'utf8')).toBe(before)
    const prefs = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const win = await app!.browserWindow(page); await win.evaluate(window => { window.setMinimumSize(320, 360); window.setContentSize(520, 700) })
    const translated = page.getByRole('dialog', { name: '文档附件', exact: true })
    await expect(translated.getByRole('link', { name: '另存保留的副本', exact: true })).toBeVisible()
    expect(await translated.evaluate(node => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await page.screenshot({ path: join(artifacts, '02-preserved-original-chinese-light.png') })
    await translated.getByRole('button', { name: '关闭文档面板', exact: true }).click()
    expect(errors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
  } finally { if (app) await app.close(); await writeFile(join(artifacts, 'stderr.log'), stderr); await rm(root, { recursive: true, force: true }) }
})
