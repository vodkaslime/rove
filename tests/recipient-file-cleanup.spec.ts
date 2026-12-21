import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { encodeRecipientRecovery } from '../packages/editor/src/client/recipient-recovery-package.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
for (const kind of ['native', 'markdown'] as const) test(`${kind} reviewed local file cleanup protects recovery and atomically removes only unused bytes`, async ({}, info) => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-recipient-cleanup-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const png = clipboardPng((x, y) => [30 + x, 90 + y, 190]), mediaPath = 'Notes/assets/' + hash(png) + '/original.png'
  await mkdir(join(root, mediaPath, '..'), { recursive: true }); await writeFile(join(root, mediaPath), png)
  const source = '\ufeff# Retained writing\r\n\r\n![Original](' + mediaPath.slice(6) + ')\r\n\r\nOriginal words\r\n'
  let record = kind === 'native' ? await repo.create('Local file review') : { path: 'Notes/local-files.md', ...await repo.saveSourceFile('Notes/local-files.md', source, null) }
  if ('document' in record) record = await repo.save(record.path, { ...record.document, blocks: [{ id: 'picture', type: 'image', props: { url: resourceUrl(mediaPath), name: 'original.png', showPreview: true } }, ...record.document.blocks] }, record.version)
  const original = await readFile(join(root, record.path))
  const invitation = await access.create({ path: record.path, fileVersion: record.version, role: 'write', name: 'Local files', hours: 24, resources: (await access.previewResources(record.path, record.version)).resources })
  const presentation = await documentRecipientPresentation(resolve('packages/editor/lib/recipient'))
  const server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, presentation), origin = 'http://127.0.0.1:' + server.port
  const launch = () => chromium.launchPersistentContext(join(root, 'browser'), { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'], viewport: { width: 1100, height: 900 } })
  let context: BrowserContext | undefined, page: Page
  const errors: string[] = [], requests: string[] = []; let privateMode = false
  const observe = (p: Page) => { p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (privateMode && r.url().startsWith(origin + '/collaborate/')) requests.push(r.url()) }) }
  const editor = () => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
  const local = () => page.getByRole('region', { name: 'Copies on this device', exact: true })
  const files = () => page.locator('.recipient-file-storage')
  const recovery = () => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([key]) => /^rove\.(editor\.draft|documents\.pending)/.test(key)))))
  const assets = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('rove.recipient.reading-copies'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
    try { const rows = await new Promise<any[]>((resolve, reject) => { const r = db.transaction('privateAssets').objectStore('privateAssets').getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) }); return Promise.all(rows.map(async row => ({ owner: row.owner, path: row.resource.path, bytes: Array.from(new Uint8Array(await row.blob.arrayBuffer())) }))) } finally { db.close() }
  })
  const close = async () => { await page.getByRole('button', { name: 'Close document', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Open a shared document', exact: true })).toBeVisible() }
  const ready = async () => { await expect(editor()).toBeVisible(); await expect(page.locator('.recipient-tools [role=status]')).toHaveText('Private draft saved on this device.') }
  const saveReading = async () => { await page.getByText('Offline reading', { exact: true }).click(); await page.getByRole('button', { name: 'Save reading copy offline', exact: true }).click(); await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible(); await page.keyboard.press('Escape') }
  const drop = async (name: string, bytes: Buffer) => {
    await page.keyboard.press('Escape'); await editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    const target = editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last(); await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    const transfer = await page.evaluateHandle(({ name, bytes }) => { const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(bytes), char => char.charCodeAt(0))], name, { type: 'text/plain' })); return value }, { name, bytes: bytes.toString('base64') })
    try { await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }) } finally { await transfer.dispose() }
    await expect.poll(() => recovery()).toContain(hash(bytes))
  }
  const undoDrop = async (bytes: Buffer) => { await editor().focus(); await page.keyboard.press('Control+z'); await expect.poll(() => recovery()).not.toContain(hash(bytes)) }
  const inspect = async () => { await files().getByRole('button', { name: 'Review local files', exact: true }).first().click(); await expect(files().getByRole('region', { name: 'Review local files', exact: true })).toBeVisible() }
  const chooseUnused = async () => { await expect(files()).toHaveAttribute('aria-busy', 'false'); await expect(files().getByRole('checkbox', { name: 'Select local file unused-one.txt', exact: true })).not.toBeChecked(); for (const name of ['unused-one.txt', 'unused-two.txt']) await files().getByRole('checkbox', { name: 'Select local file ' + name, exact: true }).check(); await files().getByRole('button', { name: 'Remove selected files', exact: true }).click() }
  const used = Buffer.from('Still used private file\n中文\n'), one = Buffer.from('Unused first bytes'), two = Buffer.from('Unused second bytes')
  try {
    context = await launch(); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/#' + invitation.token); await expect(editor()).toBeVisible(); await expect(page.locator('.recipient-tools [role=status]')).toHaveText("Saved to the owner's device")
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 25000 }).toBe('activated')
    await saveReading(); await close(); privateMode = true
    await page.getByRole('button', { name: 'Read offline copy', exact: true }).click(); await page.getByRole('button', { name: 'Edit private copy', exact: true }).click(); await ready()
    await drop('used.txt', used); await drop('unused-one.txt', one); await saveReading(); await undoDrop(one)
    await drop('unused-two.txt', two); await undoDrop(two); await close()
    const rawBeforeReview = await recovery(); expect(await assets()).toHaveLength(4)
    await files().locator('summary').first().click(); await inspect()
    await expect(files().getByRole('checkbox', { name: 'Select local file original.png', exact: true })).toBeDisabled()
    await expect(files().getByRole('checkbox', { name: 'Select local file used.txt', exact: true })).toBeDisabled()
    await expect(files().getByRole('checkbox', { name: 'Select local file unused-one.txt', exact: true })).toBeDisabled()
    await expect(files().getByRole('checkbox', { name: 'Select local file unused-two.txt', exact: true })).toBeEnabled()
    expect(await recovery()).toBe(rawBeforeReview)
    await page.screenshot({ path: info.outputPath('reading-copy-protection-dark.png') })
    await page.getByRole('button', { name: 'Remove offline copy', exact: true }).click(); await page.getByRole('region', { name: 'Offline reading copies', exact: true }).getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('No offline reading copies yet. Open an invitation to save one.', { exact: true })).toBeVisible()
    await files().getByRole('button', { name: 'Refresh file review', exact: true }).click(); await chooseUnused()
    await files().getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await assets()).toHaveLength(4); await files().getByRole('button', { name: 'Remove selected files', exact: true }).click()
    // Preview does not hold the editing lock. A real other tab may write, but
    // deletion must refuse its ownership and then the stale reviewed version.
    const first = page; page = await context.newPage(); observe(page); await page.goto(origin + '/share/')
    await local().locator(':scope > details:not(.recipient-file-storage) > summary').first().click(); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await ready()
    await editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.insertText('Changed during storage review')
    await expect.poll(() => recovery()).toContain('Changed during storage review')
    const other = page; page = first; await files().getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(files().getByRole('alert').filter({ hasText: 'already open in another tab' })).toBeVisible(); expect(await assets()).toHaveLength(4)
    page = other; await close(); await other.close(); page = first; const newer = await recovery()
    await files().getByRole('button', { name: 'Remove', exact: true }).click(); await expect(files().getByRole('alert').filter({ hasText: 'changed after this review' })).toBeVisible()
    expect(await recovery()).toBe(newer); expect(await assets()).toHaveLength(4)
    await files().getByRole('button', { name: 'Cancel', exact: true }).click(); await files().getByRole('button', { name: 'Refresh file review', exact: true }).click(); await chooseUnused()
    // Fail the second queued deletion. The first queued deletion must roll back.
    await page.evaluate(() => { const original = IDBObjectStore.prototype.delete; let calls = 0; (window as any).restoreDeletes = () => { IDBObjectStore.prototype.delete = original }; IDBObjectStore.prototype.delete = function (key) { if (this.name === 'privateAssets' && ++calls === 2) throw new DOMException('Failed storage', 'UnknownError'); return original.call(this, key) } })
    await files().getByRole('button', { name: 'Remove', exact: true }).click(); await expect(files().getByRole('alert').filter({ hasText: 'Offline copy storage is unavailable or full.' })).toBeVisible(); expect(await assets()).toHaveLength(4); expect(await recovery()).toBe(newer)
    await page.evaluate(() => (window as any).restoreDeletes())
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('zh'); await page.getByRole('button', { name: zh.Light, exact: true }).click(); await page.setViewportSize({ width: 390, height: 820 })
    await files().getByRole('button', { name: zh.Remove, exact: true }).scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath('atomic-failure-chinese-light.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.locator('.recipient-heading select').selectOption('en'); await page.setViewportSize({ width: 1100, height: 900 }); await page.getByRole('button', { name: 'Dark', exact: true }).click()
    await files().getByRole('button', { name: 'Remove', exact: true }).click(); await expect(files().getByText('Removed unused local files.', { exact: false })).toBeVisible()
    const retained = await assets(); expect(retained.map(row => row.path).sort()).toEqual([mediaPath, 'Notes/assets/' + hash(used) + '/used.txt'].sort()); expect(await recovery()).toBe(newer)
    for (const row of retained) expect(row.bytes).toEqual([...(row.path === mediaPath ? png : used)])

    // A real failed recovery import leaves binary companions without writing.
    const orphanId = 'document-invitation:' + origin + ':' + randomUUID(), orphanKey = 'rove.editor.draft.v1.' + orphanId + ':recipient'
    const orphanPath = 'Notes/assets/' + hash(one) + '/orphan.txt'
    const packed = await encodeRecipientRecovery({ key: orphanKey, raw: JSON.stringify({ path: 'Notes/orphan.md', text: '[File](assets/' + hash(one) + '/orphan.txt)', base: '', version: 'v1', anchor: 0, head: 0, eol: '\n' }) }, origin, [{ resource: { id: hash(one), path: orphanPath, version: 'private:' + hash(one), bytes: one.length, name: 'orphan.txt', mediaType: 'text/plain' }, blob: new Blob([one]) }])
    await local().locator(':scope > input[type=file]').setInputFiles({ name: 'orphan.recovery.zip', mimeType: 'application/zip', buffer: Buffer.from(packed) })
    await expect(page.getByRole('heading', { name: 'Review recovery package', exact: true })).toBeVisible()
    await page.evaluate(key => { const original = Storage.prototype.setItem; (window as any).restoreText = () => { Storage.prototype.setItem = original }; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Full', 'QuotaExceededError'); return original.call(this, name, value) } }, orphanKey)
    await page.getByRole('button', { name: 'Restore private writing', exact: true }).click(); await expect(page.getByRole('alert').filter({ hasText: 'The recovery could not be saved.' })).toBeVisible()
    await page.evaluate(() => (window as any).restoreText()); expect(await page.evaluate(key => localStorage.getItem(key), orphanKey)).toBeNull()
    await page.getByRole('region', { name: 'Review recovery package', exact: true }).getByRole('button', { name: 'Cancel', exact: true }).click()
    await files().getByRole('button', { name: 'Refresh local files', exact: true }).click()
    const orphan = files().locator('article').filter({ has: page.getByText('Retained local files', { exact: true }) }); await orphan.getByRole('button', { name: 'Review local files', exact: true }).click()
    await files().getByRole('checkbox', { name: 'Select local file orphan.txt', exact: true }).check(); await files().getByRole('button', { name: 'Remove selected files', exact: true }).click(); await files().getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(files().getByText('Removed unused local files.', { exact: false })).toBeVisible(); expect(await assets()).toHaveLength(2); expect(await recovery()).toBe(newer)
    expect(await readFile(join(root, record.path))).toEqual(original); expect(requests).toEqual([])
    await context.close(); context = undefined; await server.dispose()
    context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await local().locator(':scope > details:not(.recipient-file-storage) > summary').first().click(); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await ready()
    await expect(editor()).toContainText('Changed during storage review'); await expect.poll(() => page.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await page.screenshot({ path: info.outputPath('retained-writing-after-cleanup.png') }); expect(await assets()).toHaveLength(2); expect(errors).toEqual([]); expect(requests).toEqual([])
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, readingProtected: true, originalAndPrivateBytesRetained: true, actualUndoReleasesReferences: true, noTextChanges: true, staleReviewRefused: true, lockEnforced: true, cancelled: true, atomicFailureAndRetry: true, failedImportOrphanRemoved: true, coldOfflineRestart: true, ownerUnchanged: true, errors }, null, 2))
  } finally { await context?.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) }
})
