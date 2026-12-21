import { test, expect, chromium, type BrowserContext, type Page, type Locator } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
for (const kind of ['native', 'markdown'] as const) test(`${kind} reviewed recovery removal preserves reading and files and restores exported private writing`, async ({}, info) => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-recovery-removal-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const png = clipboardPng((x, y) => [40 + x, 90 + y, 180]), mediaPath = 'Notes/assets/' + hash(png) + '/original.png'
  await mkdir(join(root, mediaPath, '..'), { recursive: true }); await writeFile(join(root, mediaPath), png)
  const source = '\ufeff# Retained writing\r\n\r\n![Original](' + mediaPath.slice(6) + ')\r\n\r\nOriginal words\r\n'
  let record = kind === 'native' ? await repo.create('Recovery review') : { path: 'Notes/recovery.md', ...await repo.saveSourceFile('Notes/recovery.md', source, null) }
  if ('document' in record) record = await repo.save(record.path, { ...record.document, blocks: [{ id: 'picture', type: 'image', props: { url: resourceUrl(mediaPath), name: 'original.png', showPreview: true } }, ...record.document.blocks] }, record.version)
  const earlier = await repo.create('Earlier local writing'), original = await readFile(join(root, record.path))
  const invitation = await access.create({ path: record.path, fileVersion: record.version, role: 'write', name: 'Recovery owner', hours: 24, resources: (await access.previewResources(record.path, record.version)).resources })
  const presentation = await documentRecipientPresentation(resolve('packages/editor/lib/recipient'))
  const server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, presentation), origin = 'http://127.0.0.1:' + server.port
  const identity = 'document-invitation:' + origin + ':' + invitation.grant.id
  const key = (kind === 'native' ? 'rove.documents.pending.v2.' : 'rove.editor.draft.v1.') + identity + ':recipient'
  const launch = () => chromium.launchPersistentContext(join(root, 'browser'), { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'], viewport: { width: 1100, height: 900 } })
  let context: BrowserContext | undefined, page: Page, privateMode = false, chinese = false
  const errors: string[] = [], requests: string[] = [], t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const observe = (value: Page) => { value.setDefaultTimeout(10000); value.on('pageerror', e => errors.push(e.message)); value.on('request', r => { if (privateMode && r.url().startsWith(origin + '/collaborate/')) requests.push(r.url()) }) }
  const editor = () => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
  const local = () => page.getByRole('region', { name: t('Copies on this device'), exact: true })
  const review = () => page.getByRole('region', { name: t('Remove local recovery'), exact: true })
  const entries = () => local().locator(':scope > details:not(.recipient-file-storage)')
  const expand = async (entry: Locator) => { if (await entry.getAttribute('open') === null) await entry.locator(':scope > summary').click() }
  const begin = async (entry = entries().first()) => { await expand(entry); await entry.getByRole('button', { name: t('Remove local recovery'), exact: true }).click(); await expect(review().getByRole('heading')).toBeFocused() }
  const remove = async () => { await review().getByRole('button', { name: t('Remove'), exact: true }).click() }
  const close = async () => { await page.getByRole('button', { name: t('Close document'), exact: true }).click(); await expect(page.getByRole('heading', { name: t('Open a shared document'), exact: true })).toBeVisible() }
  const storage = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => /^rove\.(documents\.pending|editor\.draft)/.test(key))))
  const files = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('rove.recipient.reading-copies'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
    try {
      const request = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
      const [copies, summaries, assets] = await Promise.all(['copies', 'summaries', 'privateAssets'].map(name => request(db.transaction(name).objectStore(name).getAll())))
      const binary = async (row: any) => ({ ...row, blob: Array.from(new Uint8Array(await row.blob.arrayBuffer())) })
      return { summaries, copies: await Promise.all(copies!.map(async (copy: any) => ({ ...copy, attachments: await Promise.all(copy.attachments.map(binary)) }))), assets: await Promise.all(assets!.map(binary)) }
    } finally { db.close() }
  })
  const type = async (text: string) => { await editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.insertText(text); await expect.poll(async () => (await storage())[key]).toContain(text) }
  const privateReady = async () => { await expect(editor()).toBeVisible(); await expect(page.locator('.recipient-tools [role=status]')).toHaveText(t('Private draft saved on this device.')) }
  const attachment = Buffer.from('Private file survives recovery removal\n中文\n')
  try {
    context = await launch(); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/#' + invitation.token); await expect(editor()).toBeVisible()
    await expect(page.locator('.recipient-tools [role=status]')).toHaveText("Saved to the owner's device")
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 25000 }).toBe('activated')
    await page.getByText('Offline reading', { exact: true }).click(); await page.getByRole('button', { name: 'Save reading copy offline', exact: true }).click()
    await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible(); await close(); privateMode = true
    await page.getByRole('button', { name: 'Read offline copy', exact: true }).click(); await page.getByRole('button', { name: 'Edit private copy', exact: true }).click(); await privateReady()
    await type('Private writing to keep independently')
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    const target = editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last(); await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
    const transfer = await page.evaluateHandle(bytes => { const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], 'private.txt', { type: 'text/plain' })); return value }, attachment.toString('base64'))
    try { await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }) } finally { await transfer.dispose() }
    await expect.poll(async () => (await storage())[key]).toContain(hash(attachment)); await close()
    const before = await storage(), retainedFiles = await files()
    expect(retainedFiles.assets).toHaveLength(2); expect(retainedFiles.copies).toHaveLength(1)
    await begin(); await page.screenshot({ path: info.outputPath('removal-review-dark.png') })
    await review().getByRole('button', { name: 'Cancel', exact: true }).click(); expect(await storage()).toEqual(before); expect(await files()).toEqual(retainedFiles)
    await begin()
    const first = page, other = await context.newPage(); observe(other); page = other
    await page.goto(origin + '/share/'); await expand(entries().first()); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await privateReady()
    await type('Changed during recovery review')
    page = first; await remove(); await expect(review().getByRole('alert')).toContainText('already open in another tab')
    page = other; await close(); await other.close(); page = first
    const newer = await storage(); await remove(); await expect(review().getByRole('alert')).toHaveText('This recovery record changed. Review its current contents before removing it.')
    expect(await storage()).toEqual(newer); expect(await files()).toEqual(retainedFiles)
    await review().getByRole('button', { name: 'Cancel', exact: true }).click(); await expand(entries().first())
    const download = page.waitForEvent('download'); await entries().first().getByRole('button', { name: 'Download recovery package', exact: true }).click()
    const zip = await readFile((await (await download).path())!); await writeFile(info.outputPath('retained.recovery.zip'), zip)
    await expect(local()).toHaveAttribute('aria-busy', 'false'); await begin()
    await page.evaluate(key => { const original = Storage.prototype.removeItem; (window as any).restoreRemoval = () => { Storage.prototype.removeItem = original }; Storage.prototype.removeItem = function (name) { if (name === key) throw new DOMException('Denied', 'SecurityError'); return original.call(this, name) } }, key)
    await remove(); await expect(review().getByRole('alert')).toHaveText('The recovery record could not be removed. Refresh local copies and retry.')
    expect(await storage()).toEqual(newer); expect(await files()).toEqual(retainedFiles)
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('zh'); chinese = true
    await page.getByRole('button', { name: zh.Light, exact: true }).click(); await page.setViewportSize({ width: 390, height: 820 })
    await review().getByRole('alert').scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath('removal-retry-chinese-light.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.evaluate(() => (window as any).restoreRemoval()); await remove()
    await expect(local().getByRole('heading', { name: zh['Copies on this device'], exact: true })).toBeFocused()
    await expect(local().getByRole('status').filter({ hasText: zh['Local recovery removed. Reading copies, attachments and the owner’s document are kept.'] })).toBeVisible()
    const remaining = { ...newer }; delete remaining[key]
    expect(await storage()).toEqual(remaining); expect(await files()).toEqual(retainedFiles)
    expect(await readFile(join(root, record.path))).toEqual(original)
    await context.close(); context = undefined; await server.dispose()
    context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page); chinese = false
    await page.goto(origin + '/share/'); await page.locator('.recipient-heading select').selectOption('en'); expect(await storage()).toEqual(remaining); expect(await files()).toEqual(retainedFiles)
    await expect(entries()).toHaveCount(0)
    await page.getByRole('button', { name: 'Read offline copy', exact: true }).click()
    await expect.poll(() => page.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await close()
    await local().locator('input[type=file]').setInputFiles({ name: 'retained.recovery.zip', mimeType: 'application/zip', buffer: zip })
    await page.getByRole('button', { name: 'Restore private writing', exact: true }).click()
    await expect(page.getByText('Recovery restored on this device. Expand the local copy below to continue private writing.', { exact: true })).toBeVisible()
    expect((await storage())[key]).toBe(newer[key]); expect(await files()).toEqual(retainedFiles)
    const legacyKey = 'rove.documents.pending.v1.' + identity + ':recipient', damagedKey = 'rove.editor.draft.v1.document-invitation:' + origin + ':' + randomUUID() + ':recipient'
    const legacyRaw = JSON.stringify({ dirty: false, current: earlier }), damagedRaw = '{ retained damaged writing'
    await page.evaluate(({ legacyKey, legacyRaw, damagedKey, damagedRaw }) => { localStorage.setItem(legacyKey, legacyRaw); localStorage.setItem(damagedKey, damagedRaw) }, { legacyKey, legacyRaw, damagedKey, damagedRaw })
    await local().getByRole('button', { name: 'Refresh', exact: true }).click()
    const legacy = entries().filter({ has: page.locator(':scope > summary', { hasText: 'Earlier local writing' }) })
    await expand(legacy); await expect(legacy.getByText('Earlier local recovery', { exact: true })).toBeVisible(); await begin(legacy); await remove(); await expect(review()).toHaveCount(0)
    expect((await storage())[legacyKey]).toBeUndefined(); expect((await storage())[key]).toBe(newer[key])
    const damaged = entries().filter({ has: page.locator(':scope > summary', { hasText: 'Retained recovery record' }) })
    await begin(damaged)
    const rawDownload = page.waitForEvent('download'); await review().getByRole('button', { name: 'Download recovery record', exact: true }).click()
    expect(await readFile((await (await rawDownload).path())!, 'utf8')).toBe(damagedRaw); await remove(); await expect(review()).toHaveCount(0)
    expect((await storage())[damagedKey]).toBeUndefined(); expect((await storage())[key]).toBe(newer[key]); expect(await files()).toEqual(retainedFiles)
    await context.close(); context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await page.locator('.recipient-heading select').selectOption('en'); expect((await storage())[legacyKey]).toBeUndefined(); expect((await storage())[damagedKey]).toBeUndefined()
    await expand(entries().first()); await page.getByRole('button', { name: 'Continue private writing', exact: true }).first().click(); await privateReady()
    await expect(editor()).toContainText('Changed during recovery review')
    await expect.poll(() => page.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(160)
    await type('Continued after removal and restoration')
    expect(await files()).toEqual(retainedFiles); expect(await readFile(join(root, record.path))).toEqual(original)
    expect(requests).toEqual([]); expect(errors).toEqual([])
    await page.screenshot({ path: info.outputPath('restored-writing-after-restart.png') })
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, cancelled: true, activeOwnerRefused: true, staleReviewRefused: true, deniedRemovalRetried: true, exactRecordOnly: true, binaryAndReadingUnchanged: true, removalSurvivesColdRestart: true, exportedWritingRestored: true, legacyAndDamagedManaged: true, privateContinuation: true, ownerUnchanged: true, requests, errors }, null, 2))
  } catch (error) {
    await page!.screenshot({ path: info.outputPath('failure.png') }).catch(() => {})
    throw error
  } finally { await context?.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) }
})
