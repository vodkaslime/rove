import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { markdownResourceHref, resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const recovery = (page: Page) => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([key]) => /^rove\.(editor\.draft|documents\.pending)/.test(key)))))
const locations = [
  { kind: 'native', path: 'Notes/private.md', assets: 'Notes' },
  { kind: 'markdown', path: 'Notes/private.md', assets: 'Notes' },
  { kind: 'markdown', path: 'readme.md', assets: 'Notes' },
  { kind: 'markdown', path: 'Outside library/资料/subfolder/private.markdown', assets: 'Outside library/资料/subfolder' },
] as const
for (const { kind, path: sourcePath, assets } of locations) test(`${kind} cold private writing saves locally and publishes only after review${sourcePath === 'Notes/private.md' ? '' : ': ' + sourcePath}`, async ({}, info) => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-offline-writing-')), profile = join(root, 'browser')
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const sharedPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64')
  const sharedPath = 'Notes/assets/' + hash(sharedPng) + '/original.png'
  await mkdir(join(root, sharedPath, '..'), { recursive: true }); await writeFile(join(root, sharedPath), sharedPng)
  const source = '\ufeff# Original heading\r\n\r\nOriginal paragraph.\r\n\r\n![Original image](' + markdownResourceHref(sourcePath, sharedPath) + ')\r\n'
  if (sourcePath.includes('/')) await mkdir(join(root, sourcePath, '..'), { recursive: true })
  let record = kind === 'native' ? await repo.create('Offline writing') : { path: sourcePath as string, ...await repo.saveSourceFile(sourcePath, source, null) }
  if ('document' in record) record = await repo.save(record.path, { ...record.document, blocks: [{ id: 'original-image', type: 'image', props: { url: resourceUrl(sharedPath), name: 'original.png', showPreview: true } }, ...record.document.blocks] }, record.version)
  const ownerOriginal = await readFile(join(root, record.path))
  const resources = (await access.previewResources(record.path, record.version)).resources
  const invitation = await access.create({ path: record.path, fileVersion: record.version, role: 'write', name: 'Private writer', hours: 24, resources })
  const presentation = await documentRecipientPresentation(resolve('packages/editor/lib/recipient'))
  let server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, presentation)
  const port = server.port, origin = 'http://127.0.0.1:' + port
  const launch = () => chromium.launchPersistentContext(profile, { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'], viewport: { width: 1100, height: 900 } })
  let context: BrowserContext | undefined, page: Page
  const errors: string[] = [], offlineRequests: string[] = []
  let offline = false
  const observe = (value: Page) => {
    value.setDefaultTimeout(10000); value.on('pageerror', error => errors.push(error.message)); value.on('dialog', dialog => { void dialog.accept() })
    value.on('request', request => { if (offline && request.url().startsWith(origin + '/collaborate/')) offlineRequests.push(request.url()) })
  }
  const editor = () => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
  const lastLine = () => editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last()
  const privateReady = async () => {
    await expect(editor()).toBeVisible()
    await expect(page.locator('.recipient-tools [role=status]')).toHaveText('Private draft saved on this device.')
  }
  const close = async () => { await page.getByRole('button', { name: 'Close document', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Open a shared document', exact: true })).toBeVisible() }
  const drop = async (name: string, mime: string, bytes: Buffer, saved = true) => {
    await page.keyboard.press('Escape'); await lastLine().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    const target = lastLine(); await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    const transfer = await page.evaluateHandle(({ name, mime, bytes }) => { const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(bytes), char => char.charCodeAt(0))], name, { type: mime })); return value }, { name, mime, bytes: bytes.toString('base64') })
    try { await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }) } finally { await transfer.dispose() }
    if (saved) await expect.poll(async () => decodeURIComponent(await recovery(page))).toContain('assets/' + hash(bytes) + '/' + name)
  }
  try {
    context = await launch(); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/#' + invitation.token); await expect(editor()).toBeVisible()
    await expect(page.locator('.recipient-tools [role=status]')).toHaveText("Saved to the owner's device")
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 25000 }).toBe('activated')
    await page.getByText('Offline reading', { exact: true }).click(); await page.getByRole('button', { name: 'Save reading copy offline', exact: true }).click()
    await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible()
    await close()
    // Recreate the prior released schema with its saved record. The next cold
    // admission must migrate the database, retaining the exact reading snapshot.
    const migration = await page.evaluate(async () => {
      const request = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
      let db = await request(indexedDB.open('rove.recipient.reading-copies'))
      const copies = await request(db.transaction('copies').objectStore('copies').getAll())
      const summaries = await request(db.transaction('summaries').objectStore('summaries').getAll()); db.close()
      await request(indexedDB.deleteDatabase('rove.recipient.reading-copies'))
      const opening = indexedDB.open('rove.recipient.reading-copies', 1)
      opening.onupgradeneeded = () => { opening.result.createObjectStore('copies', { keyPath: 'id' }); opening.result.createObjectStore('summaries', { keyPath: 'id' }) }
      db = await request(opening)
      await new Promise<void>((resolve, reject) => { const tx = db.transaction(['copies', 'summaries'], 'readwrite'); tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error); for (const row of copies) tx.objectStore('copies').put(row); for (const row of summaries) tx.objectStore('summaries').put(row) })
      db.close(); return copies[0]
    })
    if (kind === 'markdown') expect(Buffer.from(migration.document.record.text)).toEqual(ownerOriginal)
    await context.close(); context = undefined; await server.dispose()
    offline = true; context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await page.getByRole('button', { name: 'Read offline copy', exact: true }).click()
    await page.getByRole('button', { name: 'Edit private copy', exact: true }).click(); await privateReady()
    const duplicate = await context.newPage(); observe(duplicate); await duplicate.goto(origin + '/share/')
    await duplicate.locator('.recipient-local details summary').first().click()
    await duplicate.getByRole('button', { name: 'Continue private writing', exact: true }).first().click()
    await expect(duplicate.getByRole('alert').filter({ hasText: 'already open in another tab' })).toBeVisible(); await duplicate.close()
    await lastLine().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.insertText('Private offline words')
    await expect.poll(() => recovery(page)).toContain('Private offline words')
    await page.keyboard.press('Control+z'); await expect.poll(() => recovery(page)).not.toContain('Private offline words')
    await page.keyboard.press('Control+Shift+z'); await expect.poll(() => recovery(page)).toContain('Private offline words')
    await page.keyboard.press('Enter'); await page.keyboard.insertText('Bold offline words'); await page.keyboard.press('Shift+Home'); await page.keyboard.press('Control+b'); await page.keyboard.press('ArrowRight')
    await expect.poll(() => recovery(page)).toContain(kind === 'native' ? '\\"bold\\":true' : '**Bold offline words**')
    const png = Buffer.from(await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 96; const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#80bcff'; ctx.fillRect(0, 0, 160, 96); return canvas.toDataURL('image/png').split(',')[1]! }), 'base64')
    const attachment = Buffer.from('Private attachment: exact bytes\n中文\n')
    await drop('private-image.png', 'image/png', png)
    await page.evaluate(() => { const original = IDBObjectStore.prototype.put; (window as any).restoreAssets = () => { IDBObjectStore.prototype.put = original }; IDBObjectStore.prototype.put = function (...args) { if (this.name === 'privateAssets') throw new DOMException('Storage full', 'QuotaExceededError'); return original.apply(this, args) } })
    await drop('private-source.txt', 'text/plain', attachment, false)
    if (kind === 'native') await expect(page.getByRole('alert').filter({ hasText: 'The attachment could not be uploaded. Select the file again.' })).toBeVisible()
    else {
      await page.getByRole('button', { name: 'Attachment import needs attention', exact: true }).click()
      await expect(page.getByRole('alert').filter({ hasText: 'Offline copy storage is unavailable or full.' })).toBeVisible()
    }
    expect(await recovery(page)).not.toContain(hash(attachment))
    await page.evaluate(() => (window as any).restoreAssets())
    if (kind === 'native') {
      await page.getByRole('button', { name: 'Add file', exact: true }).click()
      await page.locator('.bn-panel input[type="file"]').setInputFiles({ name: 'private-source.txt', mimeType: 'text/plain', buffer: attachment })
      await expect.poll(async () => decodeURIComponent(await recovery(page))).toContain('assets/' + hash(attachment) + '/private-source.txt')
      await expect(page.getByRole('button', { name: 'Add file', exact: true })).toHaveCount(0)
    }
    else {
      const chooser = page.waitForEvent('filechooser')
      await page.getByRole('button', { name: 'Choose file again', exact: true }).click()
      await (await chooser).setFiles({ name: 'private-source.txt', mimeType: 'text/plain', buffer: attachment })
      await expect.poll(async () => decodeURIComponent(await recovery(page))).toContain('assets/' + hash(attachment) + '/private-source.txt')
      await page.getByRole('button', { name: 'Close editor panel', exact: true }).click()
    }
    const image = page.locator('img[src^="blob:"]').last(); await image.scrollIntoViewIfNeeded(); await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    const savedFiles = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('rove.recipient.reading-copies'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
      try { const files = await new Promise<any[]>((resolve, reject) => { const request = db.transaction('privateAssets').objectStore('privateAssets').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }); return { version: db.version, files: await Promise.all(files.map(async row => ({ path: row.resource.path, bytes: Array.from(new Uint8Array(await row.blob.arrayBuffer())) }))) } } finally { db.close() }
    })
    expect(savedFiles.version).toBe(2); expect(savedFiles.files).toHaveLength(3)
    expect(Buffer.from(savedFiles.files.find(row => row.path === sharedPath)!.bytes)).toEqual(sharedPng)
    expect(Buffer.from(savedFiles.files.find(row => row.path.endsWith('private-image.png'))!.bytes)).toEqual(png)
    expect(Buffer.from(savedFiles.files.find(row => row.path.endsWith('private-source.txt'))!.bytes)).toEqual(attachment)
    // A failed original Store write is visible and prevents a misleading close.
    await page.evaluate(() => { const original = Storage.prototype.setItem; (window as any).restoreStorage = () => { Storage.prototype.setItem = original }; Storage.prototype.setItem = function (key, value) { if (key.startsWith('rove.editor.draft.') || key.startsWith('rove.documents.pending.')) return; return original.call(this, key, value) } })
    await lastLine().click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Pending persistence.')
    await expect(page.getByRole('alert').filter({ hasText: 'Draft recovery is unavailable' })).toBeVisible()
    await page.getByRole('button', { name: 'Close document', exact: true }).click(); await expect(editor()).toBeVisible()
    await page.evaluate(() => (window as any).restoreStorage()); await lastLine().click(); await page.keyboard.press('Control+s'); await privateReady()
    await expect.poll(() => recovery(page)).toContain('Pending persistence.')
    await image.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath('private-writing-dark.png') })
    expect(await readFile(join(root, record.path))).toEqual(ownerOriginal)
    await context.close(); context = undefined
    context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await page.locator('.recipient-local details summary').first().click(); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await privateReady()
    await expect.poll(() => recovery(page)).toContain('Private offline words'); await expect.poll(() => recovery(page)).toContain('Pending persistence.')
    await page.locator('img[src^="blob:"]').last().scrollIntoViewIfNeeded(); await expect.poll(() => page.locator('img[src^="blob:"]').last().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await close(); await page.getByRole('button', { name: 'Read offline copy', exact: true }).click(); await page.getByRole('button', { name: 'Edit private copy', exact: true }).click(); await privateReady()
    await expect.poll(() => recovery(page)).toContain('Private offline words')
    await page.getByRole('combobox', { name: 'Language' }).selectOption('zh'); await page.getByRole('button', { name: zh.Light, exact: true }).click(); await page.setViewportSize({ width: 420, height: 900 })
    await page.locator('img[src^="blob:"]').last().scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('private-writing-chinese-light.png') })
    await page.getByRole('combobox', { name: zh.Language }).selectOption('en'); await page.setViewportSize({ width: 1100, height: 900 }); await close()
    await page.getByRole('button', { name: 'Remove offline copy', exact: true }).click()
    await page.getByRole('region', { name: 'Offline reading copies', exact: true }).getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('No offline reading copies yet. Open an invitation to save one.', { exact: true })).toBeVisible()
    await context.close(); context = undefined
    context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await page.locator('.recipient-local details summary').first().click(); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await privateReady()
    const retainedImages = page.locator('img[src^="blob:"]')
    await retainedImages.first().scrollIntoViewIfNeeded(); await expect.poll(() => retainedImages.first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1)
    await retainedImages.last().scrollIntoViewIfNeeded(); await expect.poll(() => retainedImages.last().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await page.getByText('Offline reading', { exact: true }).click(); await page.getByRole('button', { name: 'Save reading copy offline', exact: true }).click()
    await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible(); await close()
    expect(offlineRequests).toEqual([])
    // Owner changes a separate portion while the private editor is closed.
    if (kind === 'native') { const current = await repo.open(record.path); record = await repo.save(current.path, { ...current.document, title: 'Owner changed the title' }, current.version) }
    else record = { path: record.path, ...await repo.saveSourceFile(record.path, source.replace('Original heading', 'Owner changed the heading'), record.version) }
    const beforeReview = await readFile(join(root, record.path))
    server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port }, Date.now, presentation)
    offline = false; await context.setOffline(false)
    const previousGrant = (await access.list()).find(row => row.id === invitation.grant.id)!
    const readOnly = await access.update(previousGrant.id, previousGrant.version, { name: previousGrant.name, role: 'read', hours: 24 })
    await page.getByLabel('Document invitation', { exact: true }).fill(invitation.token); await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Find in document', exact: true })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Review retained draft', exact: true })).toHaveCount(0)
    await expect.poll(() => recovery(page)).toContain('Private offline words')
    expect(await readFile(join(root, record.path))).toEqual(beforeReview)
    await close(); await access.update(readOnly.id, readOnly.version, { name: readOnly.name, role: 'write', hours: 24 })
    await page.getByLabel('Document invitation', { exact: true }).fill(invitation.token); await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Review retained draft', exact: true })).toBeVisible()
    expect(await readFile(join(root, record.path))).toEqual(beforeReview)
    let uploads = 0
    await page.route('**/resources/upload', async route => { uploads++; await new Promise(resolve => setTimeout(resolve, 900)); await route.continue() })
    await page.getByRole('button', { name: 'Review retained draft', exact: true }).click()
    await page.getByRole('button', { name: kind === 'native' ? 'Apply merge and reconnect' : 'Merge file changes', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.recipient-tools [role=status]')).toHaveText("Saved to the owner's device")
    const published = await readFile(join(root, record.path), 'utf8')
    expect(published).toContain('Private offline words'); expect(published).toContain('Owner changed the'); expect(published).toContain('Pending persistence.')
    expect(uploads).toBe(2); await page.unroute('**/resources/upload')
    for (const [name, bytes] of [['private-image.png', png], ['private-source.txt', attachment]] as const) expect(await readFile(join(root, assets + '/assets/' + hash(bytes) + '/' + name))).toEqual(bytes)
    if (kind === 'markdown') { expect(published.startsWith('\ufeff')).toBe(true); expect(published).toContain('# Owner changed the heading\r\n\r\nOriginal paragraph.\r\n') }
    await writeFile(info.outputPath('published.txt'), published)
    await page.screenshot({ path: info.outputPath('reviewed-publication.png') })
    const grant = (await access.list()).find(row => row.id === invitation.grant.id)!; await access.revoke(grant.id, grant.version)
    await close(); await page.getByRole('button', { name: 'Read offline copy', exact: true }).click(); await page.getByRole('button', { name: 'Edit private copy', exact: true }).click(); await privateReady()
    await lastLine().click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Retained after revocation.')
    await expect.poll(() => recovery(page)).toContain('Retained after revocation.')
    expect(await readFile(join(root, record.path), 'utf8')).toBe(published); expect(errors).toEqual([])
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, path: record.path, assetFolder: assets, browserRestarts: 3, noOfflineNetwork: true, migratedSchema: savedFiles.version, exactPrivateFiles: true, originalRawSource: true, deniedClose: true, ownership: true, reviewedMerge: true, slowUploads: uploads, readOnlyPreservesDraft: true, quotaFailureAndRetry: true, readingRemovalPreservesPrivateMedia: true, revokedPrivateWriting: true, errors, offlineRequests }, null, 2))
  } finally { await context?.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) }
})
