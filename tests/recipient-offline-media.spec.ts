import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const stored = (page: Page) => page.evaluate(async () => {
  const database = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('rove.recipient.reading-copies'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
  try {
    const copies = await new Promise<any[]>((resolve, reject) => { const request = database.transaction('copies').objectStore('copies').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    return Promise.all(copies.map(async copy => ({ ...copy, attachments: await Promise.all(copy.attachments.map(async ({ resource, blob }: { resource: unknown; blob: Blob }) => ({ resource,
      hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('') }))) })))
  } finally { database.close() }
})

for (const kind of ['native', 'markdown'] as const) test(`${kind} offline reading retains exact shared media across browser restart`, async ({}, info) => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-offline-media-')), profile = join(root, 'browser')
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const launch = () => chromium.launchPersistentContext(profile, { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'], viewport: { width: 1100, height: 900 } })
  let context: BrowserContext | undefined, server: Awaited<ReturnType<typeof mountDocumentCollaboration>> | undefined
  const errors: string[] = [], observe = (page: Page) => { page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => { void dialog.accept() }) }
  try {
    context = await launch(); let page = context.pages()[0]!; observe(page)
    const generated = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 160
      const context = canvas.getContext('2d')!; context.fillStyle = '#304d82'; context.fillRect(0, 0, 320, 160)
      context.fillStyle = '#f2f5ff'; context.font = '24px sans-serif'; context.fillText('Offline field notes', 30, 86)
      const png = canvas.toDataURL('image/png').split(',')[1]!
      const stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const chunks: BlobPart[] = [], done = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#e02030'; context.fillRect(0, 0, 320, 160) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1000)); clearInterval(timer); recorder.stop()
      const video = await done; stream.getTracks().forEach(track => track.stop())
      return { png, video: btoa(String.fromCharCode(...new Uint8Array(await video.arrayBuffer()))) }
    })
    const wav = Buffer.alloc(44 + 48000)
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(48000, 40)
    const fixtures = [
      { name: 'field-notes.png', type: 'image', bytes: Buffer.from(generated.png, 'base64') },
      { name: 'report.pdf', type: 'file', bytes: Buffer.from(pdfFixture()) },
      { name: 'recording.wav', type: 'audio', bytes: wav },
      { name: 'demo.webm', type: 'video', bytes: Buffer.from(generated.video, 'base64') },
      { name: 'source.txt', type: 'file', bytes: Buffer.from('Exact offline attachment.\n') },
    ].map(row => ({ ...row, path: 'Notes/assets/' + hash(row.bytes) + '/' + row.name }))
    for (const file of fixtures) { await mkdir(join(root, file.path, '..'), { recursive: true }); await writeFile(join(root, file.path), file.bytes) }
    let record
    if (kind === 'native') {
      const original = await repo.create('Offline field notes')
      record = await repo.save(original.path, { ...original.document, blocks: [
        { id: 'opening', type: 'paragraph', content: [{ type: 'text', text: 'A complete reading copy, with media.', styles: {} }] },
        ...fixtures.map(file => ({ id: file.name, type: file.type, props: { url: resourceUrl(file.path), name: file.name, showPreview: true, previewWidth: 480 } })),
        { id: 'ending', type: 'paragraph', content: [{ type: 'text', text: 'End of field notes.', styles: {} }] },
      ] }, original.version)
    } else {
      record = { path: 'Notes/field-notes.md', ...await repo.saveSourceFile('Notes/field-notes.md', '\ufeff# Offline field notes\r\n\r\nA complete reading copy, with media.\r\n\r\n'
        + fixtures.map(file => '![' + file.name + '](' + file.path.slice(6) + ')').join('\r\n\r\n') + '\r\n\r\nEnd of field notes.\r\n', null) }
    }
    const resources = (await access.previewResources(record.path, record.version)).resources; expect(resources).toHaveLength(5)
    const invitation = await access.create({ path: record.path, fileVersion: record.version, role: 'write', name: 'Offline reader', hours: 24, resources })
    server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, await documentRecipientPresentation(resolve('packages/editor/lib/recipient')))
    const origin = 'http://127.0.0.1:' + server.port
    await page.goto(origin + '/share/#' + invitation.token)
    const editor = () => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
    await expect(editor()).toBeVisible(); await expect(page.getByRole('button', { name: 'Find in document', exact: true })).toBeEnabled()
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 25000 }).toBe('activated')
    await page.getByText('Offline reading', { exact: true }).click()
    await page.getByRole('button', { name: 'Save reading copy offline', exact: true }).click()
    await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible()
    const first = await stored(page); expect(first).toHaveLength(1); expect(JSON.stringify(first)).not.toContain(invitation.token)
    expect(Object.keys(first[0]).sort()).toEqual(['attachments', 'base', 'document', 'id', 'savedAt', 'schema'])
    expect(first[0].attachments.map((row: any) => row.hash).sort()).toEqual(fixtures.map(row => hash(row.bytes)).sort())
    // Failed replacement must leave the last committed copy byte-for-byte intact.
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put
      ;(window as any).restorePut = () => { IDBObjectStore.prototype.put = original }
      IDBObjectStore.prototype.put = function (...args) { if (this.name === 'copies') throw new DOMException('Injected quota exhaustion', 'QuotaExceededError'); return original.apply(this, args) }
    })
    await page.getByRole('button', { name: 'Update offline copy', exact: true }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Offline copy storage is unavailable or full.' })).toBeVisible()
    expect(await stored(page)).toEqual(first)
    await page.evaluate(() => (window as any).restorePut())
    await page.getByRole('button', { name: 'Retry saving offline copy', exact: true }).click()
    await expect(page.getByText('Reading copy saved on this device.', { exact: false })).toBeVisible()
    const replacement = await stored(page); expect(replacement[0].savedAt).toBeGreaterThan(first[0].savedAt)
    // A cancelled network preparation cannot publish an incomplete replacement.
    let blocked = false; await page.route('**/collaborate/*/resources/read', async route => { blocked = true; await new Promise(resolve => setTimeout(resolve, 4000)); await route.abort().catch(() => {}) })
    await page.getByRole('button', { name: 'Update offline copy', exact: true }).click()
    await expect.poll(() => blocked).toBe(true)
    await page.locator('.recipient-save-copy').getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Save reading copy offline', exact: true })).toBeEnabled({ timeout: 1500 })
    await expect(page.getByText('Offline saving cancelled. Your previous copy is unchanged.', { exact: true })).toBeVisible()
    expect(await stored(page)).toEqual(replacement); await page.unroute('**/collaborate/*/resources/read')
    await page.screenshot({ path: info.outputPath('online-save-dark.png') })
    await page.getByText('Offline reading', { exact: true }).click()
    // Keep a newer private draft under the original recovery owner; the reading
    // snapshot must remain separately dated, and removal must not discard it.
    await context.setOffline(true); await editor().locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').first().click()
    await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Private writing after snapshot.')
    await expect.poll(() => page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain('Private writing after snapshot.')
    const ownerBytes = await readFile(join(root, record.path))
    const grant = (await access.list()).find(row => row.id === invitation.grant.id)!
    await access.revoke(grant.id, grant.version); await server.dispose()
    await context.close(); context = undefined
    context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    const privateRequests: string[] = []
    page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/collaborate/')) privateRequests.push(request.url()) })
    await page.goto(origin + '/share/'); await expect(page.locator('[data-recipient-offline=ready]')).toBeVisible()
    const recovery = await page.evaluate(() => ({ ...localStorage })); expect(JSON.stringify(recovery)).toContain('Private writing after snapshot.')
    await page.getByRole('button', { name: 'Read offline copy', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Offline reading copy', exact: true })).toBeVisible()
    await expect(page.locator('[contenteditable=true]')).toHaveCount(0)
    const picture = page.locator('img[src^="blob:"]').first(); await picture.scrollIntoViewIfNeeded()
    await expect.poll(() => picture.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(320)
    const pdf = page.locator('[data-inline-pdf]').first(); await pdf.scrollIntoViewIfNeeded(); await expect(pdf.locator('[data-ready=true]')).toBeVisible()
    await picture.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath('offline-image-dark.png') })
    const playback = []
    for (const type of ['audio', 'video']) {
      const player = page.locator(type).first(); await player.scrollIntoViewIfNeeded()
      await expect.poll(() => player.evaluate(node => (node as HTMLMediaElement).readyState)).toBeGreaterThanOrEqual(2)
      await player.evaluate(async node => { const player = node as HTMLMediaElement; player.muted = true; await player.play() })
      await expect.poll(() => player.evaluate(node => (node as HTMLMediaElement).currentTime)).toBeGreaterThan(0.15)
      playback.push(await player.evaluate(node => { const player = node as HTMLMediaElement; player.pause(); return { type: node.tagName, time: player.currentTime, duration: player.duration } }))
    }
    await page.screenshot({ path: info.outputPath('offline-playback-dark.png') })
    const downloads = page.getByRole('region', { name: 'Saved attachments', exact: true })
    for (const file of fixtures) {
      const waiting = page.waitForEvent('download'); await downloads.getByRole('button', { name: file.name, exact: true }).click()
      const bytes = await readFile((await (await waiting).path())!); expect(bytes).toEqual(file.bytes); await writeFile(info.outputPath(file.name), bytes)
    }
    const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download document copy', exact: true }).click()
    const source = await readFile((await (await waiting).path())!, 'utf8')
    if (kind === 'native') expect(JSON.parse(source)).toEqual(replacement[0].document.record.document)
    else { expect(source).toBe(replacement[0].document.record.text); expect(Buffer.from(source)).toEqual(ownerBytes) }
    expect(source).not.toContain('Private writing after snapshot.')
    await page.getByRole('combobox', { name: 'Language' }).selectOption('zh'); await page.getByRole('button', { name: zh.Light, exact: true }).click()
    await page.setViewportSize({ width: 420, height: 900 }); await picture.scrollIntoViewIfNeeded()
    await pdf.scrollIntoViewIfNeeded(); await expect(pdf.locator('[data-ready=true]')).toBeVisible(); await picture.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('offline-chinese-light.png') })
    await page.getByRole('button', { name: zh['Close document'], exact: true }).click()
    await page.getByRole('button', { name: zh['Remove offline copy'], exact: true }).click()
    const copies = page.getByRole('region', { name: zh['Offline reading copies'], exact: true })
    await copies.getByRole('button', { name: zh.Cancel, exact: true }).click(); expect(await stored(page)).toHaveLength(1)
    await page.getByRole('button', { name: zh['Remove offline copy'], exact: true }).click(); await copies.getByRole('button', { name: zh.Remove, exact: true }).click()
    await expect.poll(() => stored(page)).toEqual([])
    expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(recovery)
    expect(await readFile(join(root, record.path))).toEqual(ownerBytes)
    const cachePaths = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)))).flat())
    expect(cachePaths.every(path => path.startsWith('/share/'))).toBe(true)
    expect(privateRequests).toEqual([]); expect(errors).toEqual([])
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, original: first, replacement, playback, cachePaths, errors, privateRequests,
      quotaFailurePreservesCopy: true, cancellationPreservesCopy: true, exactDownloads: true, privateRecoveryPreserved: true, revokedOfflineRead: true, browserRestart: true, ownerUnchanged: true }, null, 2))
  } finally { await context?.close(); await server?.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) }
})
