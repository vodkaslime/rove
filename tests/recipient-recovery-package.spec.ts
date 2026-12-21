import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

for (const kind of ['native', 'markdown'] as const) test(`${kind} recovery package restores private writing and media in a different browser`, async ({}, info) => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-recovery-package-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const png = clipboardPng((x, y) => [32 + x, 90 + y, 200])
  const privateBytes = Buffer.from('Private portable attachment\n中文\n'), privateHash = createHash('sha256').update(privateBytes).digest('hex'), privatePath = 'Notes/assets/' + privateHash + '/private.txt'
  const hash = createHash('sha256').update(png).digest('hex'), mediaPath = 'Notes/assets/' + hash + '/shared.png'
  await mkdir(join(root, mediaPath, '..'), { recursive: true }); await writeFile(join(root, mediaPath), png)
  const source = '\ufeff# Original heading\r\n\r\n![Retained picture](' + mediaPath.slice(6) + ')\r\n\r\nOriginal words\r\n'
  let record = kind === 'native' ? await repo.create('Portable private writing') : { path: 'Notes/portable.md', ...await repo.saveSourceFile('Notes/portable.md', source, null) }
  if ('document' in record) record = await repo.save(record.path, { ...record.document, blocks: [{ id: 'picture', type: 'image', props: { url: resourceUrl(mediaPath), name: 'shared.png', showPreview: true } }, ...record.document.blocks] }, record.version)
  const original = await readFile(join(root, record.path))
  const invitation = await access.create({ path: record.path, fileVersion: record.version, role: 'write', name: 'Package writer', hours: 24, resources: (await access.previewResources(record.path, record.version)).resources })
  const presentation = await documentRecipientPresentation(resolve('packages/editor/lib/recipient'))
  let server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, presentation)
  const origin = 'http://127.0.0.1:' + server.port
  const launch = (profile: string) => chromium.launchPersistentContext(join(root, profile), { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'], viewport: { width: 1100, height: 900 } })
  let exporting: BrowserContext | undefined, importing: BrowserContext | undefined, page: Page
  const errors: string[] = [], requests: string[] = []
  const observe = (p: Page) => { p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (r.url().startsWith(origin + '/collaborate/')) requests.push(r.url()) }) }
  const editor = () => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
  const storage = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => /^rove\.(documents\.pending|editor\.draft)/.test(key))))
  const local = () => page.getByRole('region', { name: 'Copies on this device', exact: true })
  const expand = async () => { await local().locator(':scope > details > summary').first().click() }
  const close = async () => { await page.getByRole('button', { name: 'Close document', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Open a shared document', exact: true })).toBeVisible() }
  const privateReady = async () => { await expect(editor()).toBeVisible(); await expect(page.locator('.recipient-tools [role=status]')).toHaveText('Private draft saved on this device.') }
  const type = async (text: string) => { await editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.insertText(text); await expect.poll(async () => JSON.stringify(await storage())).toContain(text) }
  const importFile = async (bytes: Buffer) => { await local().locator('input[type=file]').setInputFiles({ name: 'document.recovery.zip', mimeType: 'application/zip', buffer: bytes }); await expect(page.getByRole('heading', { name: 'Review recovery package', exact: true })).toBeFocused() }
  const restore = async () => { await page.getByRole('button', { name: 'Restore private writing', exact: true }).click() }
  try {
    exporting = await launch('export'); page = exporting.pages()[0]!; observe(page)
    await page.goto(origin + '/share/#' + invitation.token); await expect(editor()).toBeVisible()
    await expect(page.locator('.recipient-tools [role=status]')).toHaveText("Saved to the owner's device")
    await page.getByText('Offline reading', { exact: true }).click(); await page.getByRole('button', { name: 'Save reading copy offline', exact: true }).click()
    await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible(); await close()
    await page.getByRole('button', { name: 'Read offline copy', exact: true }).click(); await page.getByRole('button', { name: 'Edit private copy', exact: true }).click(); await privateReady()
    await type('Exported private words 中文')
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    const target = editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last(); await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    const transfer = await page.evaluateHandle(bytes => { const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(bytes), char => char.charCodeAt(0))], 'private.txt', { type: 'text/plain' })); return value }, privateBytes.toString('base64'))
    try { await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }) } finally { await transfer.dispose() }
    await expect.poll(async () => decodeURIComponent(JSON.stringify(await storage()))).toContain(kind === 'native' ? privatePath : privatePath.slice(6))
    await close(); await expand()
    const beforeExport = await storage(), key = Object.keys(beforeExport).find(key => key.startsWith(kind === 'native' ? 'rove.documents.pending.v2.' : 'rove.editor.draft.v1.'))!, raw = beforeExport[key]!
    if (kind === 'markdown') { expect(JSON.parse(raw).base).toBe(source); expect(JSON.parse(raw).text.startsWith('\ufeff')).toBe(true) }
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download recovery package', exact: true }).click()
    const downloaded = await download, bytes = await readFile((await downloaded.path())!)
    expect(downloaded.suggestedFilename()).toBe('document.recovery.zip'); expect(await storage()).toEqual(beforeExport)
    await writeFile(info.outputPath('exported.recovery.zip'), bytes)
    await exporting.close(); exporting = undefined

    importing = await launch('import'); page = importing.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 25000 }).toBe('activated')
    const empty = await storage(), requestCount = requests.length
    await importFile(bytes); await expect(page.getByRole('region', { name: 'Review recovery package' })).toContainText('Exported private words 中文')
    await page.getByRole('region', { name: 'Review recovery package' }).getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await storage()).toEqual(empty)
    await importFile(bytes)
    await page.screenshot({ path: info.outputPath('recovery-review-dark.png') })
    // Binary persistence must finish before the original text record is installed.
    await page.evaluate(() => { const original = IDBObjectStore.prototype.put; (window as any).restoreAssets = () => { IDBObjectStore.prototype.put = original }; IDBObjectStore.prototype.put = function (...args) { if (this.name === 'privateAssets') throw new DOMException('Full', 'QuotaExceededError'); return original.apply(this, args) } })
    await restore(); await expect(page.getByRole('alert').filter({ hasText: 'Offline copy storage is unavailable or full.' })).toBeVisible(); expect(await storage()).toEqual(empty)
    await page.evaluate(() => (window as any).restoreAssets())
    await page.evaluate(() => { const original = Storage.prototype.setItem; (window as any).restoreText = () => { Storage.prototype.setItem = original }; Storage.prototype.setItem = function (key, value) { if (/^rove\.(documents\.pending|editor\.draft)/.test(key)) throw new DOMException('Full', 'QuotaExceededError'); return original.call(this, key, value) } })
    await restore(); await expect(page.getByRole('alert').filter({ hasText: 'The recovery could not be saved.' })).toBeVisible(); expect(await storage()).toEqual(empty)
    await page.evaluate(() => (window as any).restoreText()); await restore()
    await expect(page.getByText('Recovery restored on this device. Expand the local copy below to continue private writing.', { exact: true })).toBeVisible()
    expect((await storage())[key]).toBe(raw)
    const assets = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('rove.recipient.reading-copies'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
      try { const rows = await new Promise<any[]>((resolve, reject) => { const r = db.transaction('privateAssets').objectStore('privateAssets').getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) }); return Promise.all(rows.map(async row => ({ path: row.resource.path, bytes: Array.from(new Uint8Array(await row.blob.arrayBuffer())) }))) } finally { db.close() }
    })
    expect(assets.sort((a, b) => a.path.localeCompare(b.path))).toEqual([{ path: mediaPath, bytes: [...png] }, { path: privatePath, bytes: [...privateBytes] }].sort((a, b) => a.path.localeCompare(b.path))); expect(requests.length).toBe(requestCount)
    // Exact duplicate recovery is a retry, not a conflict or a new identity.
    await importFile(bytes); await restore(); await expect(page.getByText('Recovery restored on this device. Expand the local copy below to continue private writing.', { exact: true })).toBeVisible()
    await expand(); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await privateReady()
    await expect(editor()).toContainText('Exported private words 中文')
    await expect.poll(() => page.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await page.screenshot({ path: info.outputPath('restored-private-editor.png') })
    // An editor in another same-profile tab owns recovery even during import.
    const other = await importing.newPage(); observe(other); const originalPage = page; page = other
    await page.goto(origin + '/share/'); await importFile(bytes); await restore()
    await expect(page.getByRole('alert').filter({ hasText: 'already open in another tab' })).toBeVisible(); await other.close(); page = originalPage
    await type('Newer writing must survive'); await close(); const newer = await storage()
    await importFile(bytes); await restore(); await expect(page.getByRole('alert').filter({ hasText: 'Different writing or attachments already exist' })).toBeVisible(); expect(await storage()).toEqual(newer)
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('zh'); await page.getByRole('button', { name: zh.Light, exact: true }).click(); await page.setViewportSize({ width: 390, height: 820 })
    await page.getByRole('alert').filter({ hasText: zh['Different writing or attachments already exist for this invitation. Nothing was replaced. Keep both recovery files.'] }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('recovery-conflict-chinese-light.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await readFile(join(root, record.path))).toEqual(original)
    await importing.close(); importing = undefined; await server.dispose()
    importing = await launch('import'); await importing.setOffline(true); page = importing.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await page.locator('.recipient-heading select').selectOption('en')
    await expand(); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await privateReady()
    await expect(editor()).toContainText('Newer writing must survive')
    await expect.poll(() => page.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    expect(errors).toEqual([]); expect(requests.length).toBe(requestCount)
    await close(); await importing.setOffline(false)
    server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: Number(new URL(origin).port) }, Date.now, presentation)
    await page.getByRole('textbox', { name: 'Document invitation', exact: true }).fill(invitation.token); await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Review retained draft', exact: true })).toBeVisible()
    expect(await readFile(join(root, record.path))).toEqual(original)
    await page.getByRole('button', { name: 'Review retained draft', exact: true }).click()
    await page.getByRole('button', { name: kind === 'native' ? 'Apply merge and reconnect' : 'Merge file changes', exact: true }).click()
    await expect(page.locator('.recipient-tools [role=status]')).toHaveText("Saved to the owner's device")
    expect(await readFile(join(root, privatePath))).toEqual(privateBytes)
    expect(await readFile(join(root, record.path), 'utf8')).toContain('Newer writing must survive')
    await page.screenshot({ path: info.outputPath('reviewed-restored-publication.png') })
    expect(errors).toEqual([])
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, key, exactRawRestored: true, exactBinaryRestored: true, cancelled: true, quotaRetry: true, lockEnforced: true, newerPreserved: true, ownerUnchangedBeforeReview: true, coldOfflineRestart: true, reviewedPrivateMediaPublication: true, errors }, null, 2))
  } finally {
    await importing?.close(); await exporting?.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true })
  }
})
