import { test, expect, chromium, type Page } from '@playwright/test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { pdfFixture } from '../vendor/harness-client-ui-sidebar-documentpreview/tests/pdf-fixture.js'
import { createHash } from 'node:crypto'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

for (const kind of ['native', 'markdown'] as const) test(`${kind} recipients use the original editor and save to the owner`, async ({}, testInfo) => {
  test.setTimeout(60000)
  const root = await mkdtemp(join(tmpdir(), 'rove-recipient-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const record = kind === 'native' ? await repo.create('Shared writing') : { path: 'Notes/shared.md', ...await repo.saveSourceFile('Notes/shared.md', '# Shared writing\n\nOriginal paragraph.\n', null) }
  const writer = await access.create({ path: record.path, fileVersion: record.version, name: 'Writer', role: 'write', hours: 24 })
  const reader = await access.create({ path: record.path, fileVersion: record.version, name: 'Reader', role: 'read', hours: 24 })
  const presentation = await documentRecipientPresentation(resolve('packages/editor/lib/recipient'))
  const server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, presentation), origin = 'http://127.0.0.1:' + server.port
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'] })
  const pages: Page[] = [], errors: string[] = [], consoleErrors: string[] = [], checks: Promise<boolean>[] = [], responses: { path: string; status: number }[] = []
  const requestsByPage = new Map<Page, number>()
  try {
    const connect = async (token: string) => {
      const context = await browser.newContext({ viewport: { width: 1100, height: 800 } }), page = await context.newPage(); pages.push(page)
      page.setDefaultTimeout(5000)
      page.on('pageerror', error => errors.push(error.message))
      page.on('response', response => { responses.push({ path: new URL(response.url()).pathname, status: response.status() }) })
      page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
      page.on('dialog', dialog => { void dialog.accept() })
      page.on('request', request => {
        if (request.url().startsWith(origin + '/collaborate/')) {
          requestsByPage.set(page, (requestsByPage.get(page) ?? 0) + 1)
          checks.push(request.allHeaders().then(headers => !headers.cookie && !headers.referer && !!headers.authorization && !request.url().includes(token)))
        }
      })
      await page.goto(origin + '/share/#' + token)
      await expect(page.locator('[data-recipient-editor]')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Find in document', exact: true })).toBeEnabled()
      await expect(page.getByRole('alert')).toHaveCount(0)
      expect(new URL(page.url()).hash).toBe('')
      return page
    }
    const a = await connect(writer.token), b = await connect(reader.token)
    const content = a.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
    await expect(content).toBeVisible(); await content.click(); await a.keyboard.press('Control+End'); await a.keyboard.insertText(' Written through the invitation.')
    await expect.poll(() => readFile(join(root, record.path), 'utf8')).toContain('Written through the invitation.')
    await expect(b.locator(kind === 'native' ? '.tiptap' : '.cm-content')).toContainText('Written through the invitation.')
    await expect(b.locator('[contenteditable=true]')).toHaveCount(0)
    await a.keyboard.press('Control+z')
    await expect.poll(() => readFile(join(root, record.path), 'utf8')).not.toContain('Written through the invitation.')
    await a.keyboard.press('Control+Shift+z')
    await expect.poll(() => readFile(join(root, record.path), 'utf8')).toContain('Written through the invitation.')
    await a.getByRole('combobox', { name: 'Language' }).selectOption('zh')
    await expect(a.getByRole('button', { name: '下载文档副本', exact: true })).toBeVisible()
    await a.getByRole('button', { name: '浅色', exact: true }).click()
    await a.screenshot({ path: testInfo.outputPath('recipient-light-zh.png') })
    await a.getByRole('combobox', { name: '语言' }).selectOption('en')
    await a.context().setOffline(true)
    await content.click(); await a.keyboard.press('Control+End'); await a.keyboard.insertText(' Retained offline writing.')
    await expect.poll(() => a.evaluate(() => JSON.stringify({ ...localStorage }))).toContain('Retained offline writing.')
    await expect(a.getByRole('button', { name: 'Review retained draft', exact: true })).toBeVisible()
    expect(await readFile(join(root, record.path), 'utf8')).not.toContain('Retained offline writing.')
    const c = await connect(writer.token), peerContent = c.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
    await peerContent.click(); await c.keyboard.press('Control+Home'); await c.keyboard.insertText('Peer current version. ')
    await expect.poll(() => readFile(join(root, record.path), 'utf8')).toContain('Peer current version.')
    await a.context().setOffline(false)
    await a.goto(origin + '/share/#' + writer.token)
    // Fragment navigation alone keeps the old editor alive. Require an actual
    // new page to prove restoration from the original persistent draft stores.
    await a.reload()
    expect(new URL(a.url()).hash).toBe('')
    await expect(a.getByRole('button', { name: 'Review retained draft', exact: true })).toBeVisible()
    expect(await readFile(join(root, record.path), 'utf8')).not.toContain('Retained offline writing.')
    await a.getByRole('button', { name: 'Review retained draft', exact: true }).click()
    await a.getByRole('button', { name: kind === 'native' ? 'Apply merge and reconnect' : 'Merge file changes', exact: true }).click()
    await expect.poll(() => readFile(join(root, record.path), 'utf8')).toContain('Retained offline writing.')
    expect(await readFile(join(root, record.path), 'utf8')).toContain('Peer current version.')
    await expect(b.locator(kind === 'native' ? '.tiptap' : '.cm-content')).toContainText('Retained offline writing.')
    await expect(a.getByRole('dialog')).toHaveCount(0)
    await expect(a.getByRole('alert')).toHaveCount(0)
    await a.screenshot({ path: testInfo.outputPath('recipient-recovered.png') })
    const png = Buffer.from(await a.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8
      const context = canvas.getContext('2d')!; context.fillStyle = '#e02030'; context.fillRect(0, 0, 8, 8)
      return canvas.toDataURL('image/png').split(',')[1]!
    }), 'base64')
    const pdf = Buffer.from(pdfFixture()), attachment = Buffer.from('Verified shared file.\n'), wav = Buffer.alloc(44 + 48000)
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28)
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(48000, 40)
    const video = Buffer.from(await a.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48
      const context = canvas.getContext('2d')!, stream = canvas.captureStream(12), recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const chunks: BlobPart[] = [], result = new Promise<Blob>(resolve => { recorder.ondataavailable = event => chunks.push(event.data); recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start(); const timer = setInterval(() => { context.fillStyle = '#e02030'; context.fillRect(0, 0, 64, 48) }, 80)
      await new Promise(resolve => setTimeout(resolve, 1000)); clearInterval(timer); recorder.stop()
      const blob = await result; stream.getTracks().forEach(track => track.stop())
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))
    }), 'base64')
    const drop = async (name: string, mime: string, bytes: Buffer) => {
      await a.keyboard.press('Escape')
      await content.locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last().click()
      await a.keyboard.press('Control+End'); await a.keyboard.press('Enter'); await a.keyboard.press('Enter')
      const target = content.locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last()
      await target.scrollIntoViewIfNeeded(); const rect = (await target.boundingBox())!
      const transfer = await a.evaluateHandle(({ name, mime, data }) => {
        const value = new DataTransfer(); value.items.add(new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], name, { type: mime })); return value
      }, { name, mime, data: bytes.toString('base64') })
      try { await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: rect.x + 8, clientY: rect.y + 8 }) } finally { await transfer.dispose() }
      await expect.poll(() => readFile(join(root, record.path), 'utf8')).toContain(name)
      await expect(a.getByRole('status').filter({ hasText: "Saved to the owner's device" }).first()).toBeVisible()
    }
    await drop('recipient-image.png', 'image/png', png)
    await writeFile(testInfo.outputPath('image-intake.json'), JSON.stringify(await Promise.all([a, b].map(page => page.evaluate(() => ({
      images: [...document.images].map(image => ({ html: image.outerHTML, width: image.naturalWidth, rect: image.getBoundingClientRect().toJSON() })),
      drafts: Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('rove.documents.pending'))),
    })))), null, 2))
    for (const page of [a, b]) {
      const picture = page.locator('img[src^="blob:"]').first(); await expect(picture).toBeVisible(); await picture.scrollIntoViewIfNeeded()
      await expect.poll(() => picture.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(8)
    }
    await drop('recipient-file.txt', 'text/plain', attachment)
    await drop('recipient-audio.wav', 'audio/wav', wav)
    await drop('recipient-video.webm', 'video/webm', video)
    const playback = []
    for (const page of [a, b]) for (const type of ['audio', 'video']) {
      const player = page.locator(type).first(); await player.scrollIntoViewIfNeeded()
      await expect.poll(() => player.evaluate(node => (node as HTMLMediaElement).readyState)).toBeGreaterThanOrEqual(2)
      await player.evaluate(async node => { const media = node as HTMLMediaElement; media.muted = true; await media.play() })
      await expect.poll(() => player.evaluate(node => (node as HTMLMediaElement).currentTime)).toBeGreaterThan(0.15)
      if (type === 'video') expect(await player.evaluate(node => {
        const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1
        const context = canvas.getContext('2d')!; context.drawImage(node as HTMLVideoElement, 0, 0, 1, 1); return context.getImageData(0, 0, 1, 1).data[0]
      })).toBeGreaterThan(180)
      playback.push(await player.evaluate(node => { const media = node as HTMLMediaElement; media.pause(); return { type: node.tagName, ready: media.readyState, time: media.currentTime, duration: media.duration } }))
    }
    await drop('recipient-report.pdf', 'application/pdf', pdf)
    for (const page of [a, b]) {
      const preview = page.locator('[data-inline-pdf]').first(); await preview.scrollIntoViewIfNeeded()
      await expect(preview.locator('[data-ready=true]')).toBeVisible()
      await expect(preview.getByRole('spinbutton', { name: 'PDF page', exact: true })).toBeEnabled()
    }
    const resources = (await access.list()).find(grant => grant.id === writer.grant.id)!.resources ?? []
    const digests = []
    for (const [name, bytes] of [['recipient-image.png', png], ['recipient-file.txt', attachment], ['recipient-report.pdf', pdf], ['recipient-audio.wav', wav], ['recipient-video.webm', video]] as const) {
      const asset = resources.find(resource => resource.name === name)!
      const digest = createHash('sha256').update(await readFile(join(root, asset.path))).digest('hex')
      expect(digest).toBe(createHash('sha256').update(bytes).digest('hex')); digests.push({ name, digest })
    }
    await a.screenshot({ path: testInfo.outputPath('recipient-pdf.png') })
    const writerGrant = (await access.list()).find(grant => grant.id === writer.grant.id)!
    await access.revoke(writerGrant.id, writerGrant.version)
    await expect(a.getByRole('alert').filter({ hasText: 'This document invitation is unavailable, expired or revoked.' }).first()).toBeVisible()
    await a.keyboard.press('Escape'); await content.locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').first().click()
    await a.keyboard.press('Control+Home'); await a.keyboard.insertText('Revoked private draft. ')
    await expect.poll(() => a.evaluate(() => JSON.stringify({ ...localStorage }))).toContain('Revoked private draft.')
    expect(await readFile(join(root, record.path), 'utf8')).not.toContain('Revoked private draft.')
    const download = a.waitForEvent('download'); await a.getByRole('button', { name: 'Download document copy', exact: true }).click()
    const downloaded = await (await download).path()
    expect(downloaded).not.toBeNull(); expect(await readFile(downloaded!, 'utf8')).toContain('Revoked private draft.')
    // Start a new page after revocation: retained copies must be available even
    // though admission fails, without constructing an editor or losing drafts.
    await a.goto(origin + '/share/#' + writer.token); await a.reload()
    await expect(a.getByRole('alert').filter({ hasText: 'This document invitation is unavailable, expired or revoked.' })).toBeVisible()
    await expect(a.locator('[data-recipient-editor]')).toHaveCount(0)
    const copies = a.getByRole('region', { name: 'Copies on this device', exact: true })
    await copies.locator('summary').first().click()
    await expect(copies.getByLabel('Local copy preview', { exact: true })).toContainText('Revoked private draft.')
    // A second actual reload has no fragment or invitation at all. It must
    // still offer the original local record and require no authentication.
    await a.reload()
    await expect(a.locator('input[type=password]')).toHaveValue('')
    await expect(a.getByRole('alert')).toHaveCount(0)
    await copies.locator('summary').first().click()
    const retained = await a.evaluate(() => Object.entries(localStorage).find(([key, value]) => /rove\.(?:editor\.draft|documents\.pending)/.test(key) && value.includes('Revoked private draft.')))
    expect(retained).toBeDefined()
    const ownerBeforeCopy = await readFile(join(root, record.path)), requestsBeforeCopy = requestsByPage.get(a) ?? 0
    const recoveryRequests: string[] = []
    const observeRecoveryRequest = (request: { url(): string }) => { if (/^https?:/.test(request.url())) recoveryRequests.push(request.url()) }
    a.on('request', observeRecoveryRequest)
    await a.context().setOffline(true)
    const localDocumentDownload = a.waitForEvent('download'); await copies.getByRole('button', { name: 'Download document copy', exact: true }).click()
    const localDocumentPath = await (await localDocumentDownload).path(), localDocument = await readFile(localDocumentPath!, 'utf8')
    expect(localDocument).toContain('Revoked private draft.')
    const storedDraft = JSON.parse(retained![1]!)
    if (kind === 'native') expect(JSON.parse(localDocument)).toEqual(storedDraft.documents[0].document)
    else expect(localDocument).toBe(storedDraft.text)
    const rawDownload = a.waitForEvent('download'); await copies.getByRole('button', { name: 'Download recovery record', exact: true }).click()
    const rawPath = await (await rawDownload).path()
    expect(await readFile(rawPath!, 'utf8')).toBe(retained![1])
    expect(await a.evaluate(key => localStorage.getItem(key), retained![0]!)).toBe(retained![1])
    expect(await readFile(join(root, record.path))).toEqual(ownerBeforeCopy)
    expect(requestsByPage.get(a) ?? 0).toBe(requestsBeforeCopy)
    expect(recoveryRequests).toEqual([])
    a.off('request', observeRecoveryRequest)
    await a.getByRole('combobox', { name: 'Language' }).selectOption('zh')
    await a.getByRole('button', { name: '浅色', exact: true }).click()
    await a.setViewportSize({ width: 420, height: 900 })
    await expect(a.getByRole('region', { name: '此设备上的副本', exact: true })).toBeVisible()
    expect(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await a.screenshot({ path: testInfo.outputPath('recipient-local-copy.png') })
    await a.context().setOffline(false)
    for (const page of pages) {
      const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
      expect(stored).not.toContain(writer.token); expect(stored).not.toContain(reader.token)
    }
    expect(errors).toEqual([]); expect(await Promise.all(checks)).not.toContain(false)
    await writeFile(testInfo.outputPath('recipient.json'), JSON.stringify({ kind, ownerSaved: true, independentContexts: pages.length, concurrentReader: true, peerChangesMerged: true, undoRedo: true, offlineReloadReview: true, imageDecoded: true, renderedPdf: true, playback, revokedDraftDownloaded: true, localCopies: { revokedReopen: true, invitationFreeReload: true, exactDocument: true, exactRecovery: true, noNetwork: true, storageUnchanged: true, ownerUnchanged: true }, digests, requests: checks.length, errors }, null, 2))
  } finally {
    await writeFile(testInfo.outputPath('owner-file.txt'), await readFile(join(root, record.path), 'utf8'))
    await writeFile(testInfo.outputPath('image-dom.json'), JSON.stringify(await Promise.all(pages.map(page => page.locator('.rove-image-presentation').evaluateAll(nodes => nodes.map(node => node.outerHTML)).catch(() => []))), null, 2))
    await writeFile(testInfo.outputPath('page-errors.json'), JSON.stringify(errors, null, 2))
    await writeFile(testInfo.outputPath('console-errors.json'), JSON.stringify(consoleErrors, null, 2))
    await writeFile(testInfo.outputPath('responses.json'), JSON.stringify(responses, null, 2))
    await browser.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true })
  }
})
