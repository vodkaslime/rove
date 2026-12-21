import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { moduleAction } from './workbench-actions.js'
import { openSourceFile } from './editor-actions.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { documentAsset } from '../packages/editor/src/shared/media.js'
import { documentLink } from '../packages/editor/src/shared/document-links.js'
import { markMarkdownReuse, markdownReuse } from '../packages/editor/src/shared/markdown-reuse.js'
import { markdownMetadata } from '../packages/editor/src/shared/markdown-metadata.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('one reusable library converts all four directions with reviewed media, metadata, exact undo and restart', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-cross-reuse-')), profile = join(root, '.profile'), artifacts = test.info().outputPath('evidence')
  const settings = join(profile, 'settings.json'), put = async (path: string, value: string | Buffer) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), value) }, read = (path: string) => readFile(join(root, path), 'utf8')
  await mkdir(profile); await mkdir(artifacts, { recursive: true }); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70"><rect width="120" height="70" fill="#54a5b8"/></svg>')
  const asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/picture.svg'
  await put(asset, bytes); await put('media/picture.svg', bytes); await put('media/readme.txt', 'Attachment bytes stay local.\n')
  const id = crypto.randomUUID(), now = new Date().toISOString()
  const native: NoteDocument = { format: 'rove-document', schemaVersion: 1, id, title: 'Native starter', reuse: 'template', createdAt: now, updatedAt: now, tags: ['native'], properties: { Language: 'TypeScript', nested: { keep: [1, true] } }, blocks: [
    { id: 'intro', type: 'paragraph', content: [{ type: 'text', text: 'Native bold passage', styles: { bold: true } }] },
    { id: 'table', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'Name', styles: {} }], [{ type: 'text', text: 'Value', styles: {} }]] }, { cells: [[{ type: 'text', text: 'Alpha', styles: {} }], [{ type: 'text', text: '42', styles: {} }]] }] } },
    { id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset) + '#image%2Fsvg%2Bxml', name: 'picture.svg', previewWidth: 120 } },
    { id: 'math', type: 'math', props: { source: 'a+b' } },
    { id: 'self', type: 'paragraph', content: [{ type: 'link', href: documentLink({ documentId: id, blockId: 'intro' }), content: [{ type: 'text', text: 'Original introduction', styles: {} }] }] },
    { id: 'custom', type: 'custom-example', content: [{ type: 'text', text: 'Custom readable fallback', styles: {} }], props: { retained: true } },
  ] }
  const nativeText = JSON.stringify(native), fragmentText = JSON.stringify({ ...native, id: crypto.randomUUID(), title: 'Native piece', reuse: 'fragment' })
  const target: NoteDocument = { ...native, id: crypto.randomUUID(), title: 'Writing', reuse: undefined, tags: ['destination'], properties: { Keep: true }, blocks: [{ id: 'destination', type: 'paragraph', props: { backgroundColor: 'default', textAlignment: 'left', textColor: 'default' }, content: [{ type: 'text', text: 'Keep this paragraph.', styles: {} }] }] }
  await put('Notes/native.rove.json', nativeText); await put('Notes/piece.rove.json', fragmentText); await put('Notes/writing.rove.json', JSON.stringify(target))
  const body = '# Markdown heading\n\n**Markdown bold passage**\n\n| Name | Value |\n| --- | --- |\n| Beta | 84 |\n\n![Local](../media/picture.svg)\n\n[Download](../media/readme.txt)\n\n$$\nx+y\n$$\n\n![[Linked]]\n\n![Remote](https://example.invalid/remote.png)\n\n[[Linked]]\n\n[Linked heading](linked.md#linked)\n\n[Native original](' + documentLink({ documentId: id, blockId: 'intro' }) + ')\n'
  const mdTemplate = markMarkdownReuse('---\ntags: [markdown]\nLanguage: Rust\nnested: {keep: [2, true]}\n---\n' + body, 'template', 'Markdown starter')
  const mdFragment = markMarkdownReuse('---\ntags: [not-inserted]\n---\n' + body, 'fragment', 'Markdown piece')
  const destination = '\ufeff# Markdown destination\r\n\nKeep exact trailing bytes.\r\n'
  await put('Notes/template.md', mdTemplate); await put('Notes/fragment.md', mdFragment); await put('Notes/linked.md', '# Linked\n\nEmbedded snapshot text.\n'); await put('drafts/destination.md', destination)
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, stderr = '', succeeded = false
  const errors: string[] = [], remoteRequests: string[] = [], pids: number[] = []
  const editor = () => page.getByRole('region', { name: 'Document editor', exact: true }), source = () => page.getByRole('region', { name: 'Text editor', exact: true }), text = () => source().getByRole('textbox', { name: 'Editor text', exact: true })
  const action = async (name: string, markdown = false) => { const region = markdown ? source() : editor(); await region.getByLabel(markdown ? 'Editor actions' : 'Document actions', { exact: true }).click(); await region.getByRole('button', { name, exact: true }).click() }
  const switchTo = async (title: string) => { await page.getByRole('button', { name: 'Switch document', exact: true }).click(); const dialog = page.getByRole('dialog', { name: 'Switch document', exact: true }); await dialog.getByRole('option').filter({ hasText: title }).click() }
  const choose = async (kind: 'template' | 'fragment', name: string, markdown = false) => {
    await action(kind === 'template' ? 'New from template' : 'Insert fragment', markdown)
    const dialog = page.getByRole('dialog', { name: kind === 'template' ? 'New from template' : 'Insert fragment', exact: true })
    await dialog.getByRole('searchbox', { name: 'Find reusable content', exact: true }).fill(name)
    await dialog.getByRole('navigation').getByRole('button').filter({ hasText: name }).click()
    await expect(dialog.getByRole('button', { name: kind === 'template' ? 'Create document' : 'Insert fragment', exact: true })).toBeEnabled()
    return dialog
  }
  const records = async () => Promise.all((await readdir(join(root, 'Notes'))).filter(name => name.endsWith('.rove.json')).map(async name => ({ path: 'Notes/' + name, document: JSON.parse(await read('Notes/' + name)) as NoteDocument })))
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); app.process().stderr?.on('data', chunk => { stderr = (stderr + chunk).slice(-20000) })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('request', request => { if (request.url().includes('example.invalid')) remoteRequests.push(request.url()) })
    await waitForNativeStartup(page); await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false; await expect(page.getByRole('button', { name: 'Switch document', exact: true })).toBeVisible()
  }
  try {
    await launch(); await switchTo('Writing')
    let picker = await choose('template', 'Markdown starter')
    await expect(picker.getByText('Preview as rich document', { exact: true })).toBeVisible()
    await expect(picker.locator('.bn-editor table')).toHaveCount(1); await expect(picker.locator('.bn-editor')).toContainText('Embedded snapshot text.')
    await expect.poll(() => picker.locator('.bn-editor img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await page.screenshot({ path: join(artifacts, '01-markdown-to-native-dark.png') })
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    expect((await records()).length).toBe(3); expect(await read('Notes/template.md')).toBe(mdTemplate)
    picker = await choose('template', 'Markdown starter'); await picker.getByRole('textbox', { name: 'New document title', exact: true }).fill('Converted rich note')
    await picker.getByRole('button', { name: 'Create document', exact: true }).click(); await expect(picker).toHaveCount(0)
    await expect(editor().getByRole('textbox', { name: 'Document title', exact: true })).toHaveValue('Converted rich note')
    const created = (await records()).find(row => row.document.title === 'Converted rich note')!
    expect(created.document.reuse).toBeUndefined(); expect(created.document.tags).toEqual(['markdown']); expect(created.document.properties).toEqual({ Language: 'Rust', nested: { keep: [2, true] } })
    expect(created.document.blocks.some(block => block.type === 'table')).toBe(true); expect(created.document.blocks.some(block => block.type === 'math')).toBe(true)
    expect(JSON.stringify(created.document.blocks)).toContain('Embedded snapshot text.'); expect(JSON.stringify(created.document.blocks)).toContain('https://example.invalid/remote.png')
    const imported = documentAsset(String(created.document.blocks.find(block => block.type === 'image')!.props!.url))!
    expect(JSON.stringify(created.document)).toContain(documentLink({ documentId: id, blockId: 'intro' })); expect(JSON.stringify(created.document)).toContain('rove-file:Notes%2Flinked.md'); expect(JSON.stringify(created.document)).toContain('rove-file:Notes%2Flinked.md#linked'); expect(JSON.stringify(created.document)).toContain('readme.txt'); expect(imported).toBeTruthy(); expect(await readFile(join(root, imported.path))).toEqual(bytes)
    await switchTo('Writing'); await editor().locator('[data-id="destination"] .bn-inline-content').click()
    picker = await choose('fragment', 'Markdown piece'); await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await expect.poll(async () => JSON.parse(await read('Notes/writing.rove.json')).blocks.length).toBeGreaterThan(1)
    const inserted = JSON.parse(await read('Notes/writing.rove.json')) as NoteDocument
    expect(inserted.properties).toEqual(target.properties); expect(inserted.tags).toEqual(target.tags); expect(inserted.blocks[0]).toEqual(target.blocks[0]); expect(inserted.blocks.some(block => block.type === 'table')).toBe(true)
    await page.keyboard.press('Control+z'); await expect.poll(async () => JSON.parse(await read('Notes/writing.rove.json')).blocks).toEqual(target.blocks)
    await page.keyboard.press('Control+Shift+z'); await expect.poll(async () => JSON.parse(await read('Notes/writing.rove.json')).blocks).toEqual(inserted.blocks)
    // The reviewed source and its embedded dependencies must both remain current.
    picker = await choose('fragment', 'Markdown piece')
    await put('Notes/linked.md', '# Linked\n\nChanged after preview.\n')
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    expect(JSON.parse(await read('Notes/writing.rove.json')).blocks).toEqual(inserted.blocks)
    picker = await choose('fragment', 'Markdown piece')
    await put('media/picture.svg', bytes.toString().replace('#54a5b8', '#ad5533'))
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('attachment has changed')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click(); await put('media/picture.svg', bytes)
    expect(JSON.parse(await read('Notes/writing.rove.json')).blocks).toEqual(inserted.blocks)
    picker = await choose('template', 'Markdown starter'); await picker.getByRole('button', { name: 'Edit reusable content', exact: true }).click(); await expect(picker).toHaveCount(0); await expect(source()).toBeVisible()
    await openSourceFile(page, 'drafts/destination.md'); await source().getByLabel('Markdown view', { exact: true }).selectOption('source'); await text().press('Control+End')
    picker = await choose('template', 'Native starter', true)
    await expect(picker.getByText('Preview as Markdown', { exact: true })).toBeVisible(); await expect(picker.getByLabel('Conversion details')).toContainText('Custom blocks become readable text.')
    await expect(picker.locator('.bn-editor table')).toHaveCount(1); await expect.poll(() => picker.locator('.bn-editor img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await page.screenshot({ path: join(artifacts, '02-native-to-markdown-dark.png') })
    await picker.getByRole('textbox', { name: 'New file name', exact: true }).fill('Converted Markdown')
    await picker.getByRole('button', { name: 'Create document', exact: true }).click(); await expect(picker).toHaveCount(0)
    const createdMdPath = 'Notes/' + (await readdir(join(root, 'Notes'))).find(name => name.startsWith('Converted Markdown-') && name.endsWith('.md'))!, createdMd = await read(createdMdPath)
    expect(markdownReuse(createdMd)).toBeUndefined(); expect(markdownMetadata(createdMd).tags).toEqual(['native']); expect(markdownMetadata(createdMd).properties.nested).toEqual({ keep: [1, true] })
    expect(createdMd).toContain('**Native bold passage**'); expect(createdMd).toContain('Custom readable fallback'); expect(createdMd).toContain('assets/'); expect(createdMd).not.toContain('rove-asset:')
    expect(createdMd).toContain(documentLink({ documentId: id, blockId: 'intro' }))
    await openSourceFile(page, 'drafts/destination.md'); await text().press('Control+End')
    picker = await choose('fragment', 'Native piece', true); await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker).toHaveCount(0)
    await expect.poll(() => read('drafts/destination.md')).toContain('Native bold passage')
    const mdInserted = await read('drafts/destination.md'); expect(mdInserted.startsWith(destination)).toBe(true); expect(mdInserted).not.toContain('Language:'); expect(mdInserted).toContain('../Notes/assets/')
    await text().press('Control+z'); await expect.poll(() => read('drafts/destination.md')).toBe(destination)
    await text().press('Control+Shift+z'); await expect.poll(() => read('drafts/destination.md')).toBe(mdInserted)
    picker = await choose('fragment', 'Native piece', true)
    await put('drafts/destination.md', mdInserted + '\nOutside edit.\n')
    await expect(page.locator('.cm-content')).toContainText('Outside edit.', { timeout: 10000 })
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click()
    expect(await read('drafts/destination.md')).toBe(mdInserted + '\nOutside edit.\n'); await put('drafts/destination.md', mdInserted)
    await expect(page.locator('.cm-content')).not.toContainText('Outside edit.', { timeout: 10000 })
    picker = await choose('fragment', 'Native piece', true)
    await put('Notes/piece.rove.json', fragmentText.replace('Native bold passage', 'Updated native passage'))
    await picker.getByRole('button', { name: 'Insert fragment', exact: true }).click(); await expect(picker.getByRole('alert')).toContainText('changed')
    await picker.getByRole('button', { name: 'Close reusable content', exact: true }).click(); expect(await read('drafts/destination.md')).toBe(mdInserted)
    expect(await read('Notes/native.rove.json')).toBe(nativeText); expect(await read('Notes/template.md')).toBe(mdTemplate); expect(await read('Notes/fragment.md')).toBe(mdFragment)
    await app!.close(); app = undefined; await launch(); await switchTo('Converted rich note')
    await expect(editor().locator('.bn-editor')).toContainText('Embedded snapshot text.'); await expect.poll(() => editor().locator('.bn-editor img').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120)
    await switchTo('Markdown destination'); await expect(text()).toContainText('Native bold passage'); expect(await read('drafts/destination.md')).toBe(mdInserted)
    // Restarted module instances retain the shared library and conversion previews.
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await switchTo('Writing'); picker = await choose('template', 'Markdown starter')
    const prefs = JSON.parse(await readFile(settings, 'utf8')); await writeFile(settings, JSON.stringify({ ...prefs, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    const win = await app!.browserWindow(page); await win.evaluate(window => { window.setMinimumSize(520, 640); window.setSize(520, 820) })
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(550)
    const localized = page.getByRole('dialog', { name: zh['New from template'], exact: true })
    await expect(localized.getByText(zh['Preview as rich document'], { exact: true })).toBeVisible()
    await expect(localized.getByRole('button', { name: zh['Create document'], exact: true })).toBeVisible()
    await expect.poll(() => localized.getByRole('navigation').evaluate(nav => nav.nextElementSibling!.getBoundingClientRect().top >= nav.getBoundingClientRect().bottom)).toBe(true)
    await expect(localized.getByLabel(zh['Conversion details'], { exact: true })).toBeVisible()
    await expect.poll(() => localized.evaluate(node => { const box = node.getBoundingClientRect(); return node.scrollWidth <= node.clientWidth + 1 && box.left >= 0 && box.right <= innerWidth })).toBe(true)
    await page.screenshot({ path: join(artifacts, '03-conversion-chinese-light-narrow.png') })
    await localized.getByRole('button', { name: zh['Close reusable content'], exact: true }).click()
    expect(errors).toEqual([]); expect(remoteRequests).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ root, pids, created, createdMdPath, createdMd, mdInserted, imported, errors, remoteRequests, viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight })) }, null, 2))
    succeeded = true
  } catch (error) {
    if (page!) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ root, pids, errors, remoteRequests, stderr }, null, 2)); throw error
  } finally { await app?.close(); if (succeeded) await rm(root, { recursive: true, force: true }); else await writeFile(join(artifacts, 'workspace.txt'), root) }
})
