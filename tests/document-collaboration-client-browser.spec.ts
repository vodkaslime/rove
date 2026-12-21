import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { build } from 'esbuild'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import type { DocumentCollaborationTransport } from '../packages/editor/src/client/document-collaboration-transport.js'
import type { DocumentResources } from '../packages/editor/src/client/document-resources.js'
import { resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'

interface FixtureWindow extends Window {
  SharedDocumentFixture: { DocumentCollaborationTransport: typeof DocumentCollaborationTransport; DocumentResources: typeof DocumentResources };
  sharedClient?: DocumentCollaborationTransport;
  sharedResources?: DocumentResources;
}

test('independent browsers use the scoped carrier for verified upload, image decoding and revoked attachment reads', async ({}, testInfo) => {
  test.setTimeout(60000)
  const root = await mkdtemp(join(tmpdir(), 'rove-guest-browser-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const note = await repo.create('Browser resource delivery')
  const writer = await access.create({ path: note.path, fileVersion: note.version, name: 'Writer', role: 'write', hours: 24 })
  const reader = await access.create({ path: note.path, fileVersion: note.version, name: 'Reader', role: 'read', hours: 24 })
  const server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }), origin = 'http://127.0.0.1:' + server.port
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'] })
  const contexts: BrowserContext[] = [], pages: Page[] = [], errors: string[] = [], checks: Promise<boolean>[] = []
  try {
    const bundle = await build({ absWorkingDir: resolve('.'), stdin: { contents: [
      "export { DocumentCollaborationTransport } from './packages/editor/src/client/document-collaboration-transport.ts';",
      "export { DocumentResources } from './packages/editor/src/client/document-resources.ts';",
    ].join('\n'), resolveDir: resolve('.'), loader: 'ts' }, platform: 'browser', bundle: true, write: false, format: 'iife', globalName: 'SharedDocumentFixture', logLevel: 'silent' })
    const connect = async (token: string) => {
      const context = await browser.newContext(); contexts.push(context)
      await context.addCookies([{ name: 'workspace-cookie', value: 'must-not-be-sent', url: origin }])
      const page = await context.newPage(); pages.push(page); page.on('pageerror', error => errors.push(error.message))
      page.on('request', request => {
        if (!request.url().startsWith(origin + '/collaborate/')) return
        checks.push(request.allHeaders().then(headers => !headers.cookie && !headers.referer && !!headers.authorization && !request.url().includes(token)))
      })
      await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"><title>Scoped transport fixture</title></head><body></body></html>' }))
      await page.goto(origin + '/'); await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
      return { page, identity: await page.evaluate(async ({ origin, token }) => {
        const target = window as unknown as FixtureWindow
        target.sharedClient = await target.SharedDocumentFixture.DocumentCollaborationTransport.connect(origin, token)
        target.sharedResources = new target.SharedDocumentFixture.DocumentResources(target.sharedClient.resourceRequest)
        return target.sharedClient.recoveryIdentity
      }, { origin, token }) }
    }
    const a = await connect(writer.token), b = await connect(reader.token)
    expect(a.identity).not.toBe(b.identity)
    const asset = await a.page.evaluate(async () => {
      const target = window as unknown as FixtureWindow
      return (await target.sharedClient!.upload(new File([new Uint8Array(700000).fill(37)], '附件.bin', { type: 'application/octet-stream' }))).asset
    })
    const expected = createHash('sha256').update(Buffer.alloc(700000, 37)).digest('hex')
    expect(createHash('sha256').update(await readFile(join(root, asset.path))).digest('hex')).toBe(expected)
    const downloaded = await b.page.evaluate(async url => {
      const target = window as unknown as FixtureWindow, lease = target.sharedResources!.acquireBlob(url)
      try {
        const blob = await lease.blob
        return { bytes: blob.size, digest: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('') }
      } finally { lease.release() }
    }, resourceUrl(asset.path))
    expect(downloaded).toEqual({ bytes: 700000, digest: expected })
    const picture = await a.page.evaluate(async () => {
      const target = window as unknown as FixtureWindow, canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8
      const context = canvas.getContext('2d')!; context.fillStyle = '#e02030'; context.fillRect(0, 0, 8, 8)
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
      return (await target.sharedClient!.upload(new File([blob], 'picture.png', { type: 'image/png' }))).asset
    })
    const pixels = await b.page.evaluate(async url => {
      const target = window as unknown as FixtureWindow, lease = target.sharedResources!.acquire(url)
      try {
        const image = new Image(); image.src = await lease.url; document.body.append(image); await image.decode()
        const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1
        const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0, 1, 1)
        return { width: image.naturalWidth, height: image.naturalHeight, rgba: [...context.getImageData(0, 0, 1, 1).data] }
      } finally { lease.release() }
    }, resourceUrl(picture.path))
    expect(pixels).toEqual({ width: 8, height: 8, rgba: [224, 32, 48, 255] })
    const current = (await access.list()).find(grant => grant.id === reader.grant.id)!
    await access.revoke(current.id, current.version)
    const denied = await b.page.evaluate(async url => {
      const target = window as unknown as FixtureWindow, lease = target.sharedResources!.acquireBlob(url)
      try { await lease.blob; return 'Unexpected access' } catch (error) { return (error as Error).message } finally { lease.release() }
    }, resourceUrl(picture.path))
    expect(denied).toBe('This document invitation is unavailable, expired or revoked.')
    for (const page of pages) expect(await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }))).toEqual({ local: [], session: [] })
    expect(await Promise.all(checks)).not.toContain(false); expect(checks.length).toBeGreaterThan(8); expect(errors).toEqual([])
    const record = testInfo.outputPath('browser-transport.json')
    await writeFile(record, JSON.stringify({ independentContexts: contexts.length, uploaded: downloaded, image: pixels, checkedRequests: checks.length, noBrowserStorage: true, denied, pageErrors: errors,
      boundary: 'Actual browser fetch and resource decoding through original carrier; no recipient editor UI or persistent draft recovery acceptance.' }, null, 2))
  } finally {
    for (const page of pages) await page.evaluate(async () => {
      const target = window as unknown as FixtureWindow; target.sharedResources?.dispose(); await target.sharedClient?.dispose()
    }).catch(() => {})
    await browser.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true })
  }
})
