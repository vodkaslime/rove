import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

const launch = (profile: string) => chromium.launchPersistentContext(profile, { executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'], viewport: { width: 1100, height: 800 } })
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

for (const kind of ['native', 'markdown'] as const) test(`${kind} original recovery copies reopen after browser shutdown with the owner offline`, async ({}, info) => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-recipient-offline-')), profile = await mkdtemp(join(tmpdir(), 'rove-recipient-profile-'))
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const record = kind === 'native' ? await repo.create('Offline writing') : { path: 'Notes/offline.md', ...await repo.saveSourceFile('Notes/offline.md', '\ufeff# Offline writing\r\n\r\nOriginal passage.\r\n', null) }
  const invitation = await access.create({ path: record.path, fileVersion: record.version, name: 'Writer', role: 'write', hours: 24 })
  const server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, await documentRecipientPresentation(resolve('packages/editor/lib/recipient')))
  const origin = 'http://127.0.0.1:' + server.port, errors: string[] = []
  let context: BrowserContext | undefined
  const observe = (page: Page) => { page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message)) }
  try {
    context = await launch(profile)
    let page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/#' + invitation.token)
    const content = page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
    await expect(content).toBeVisible()
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 20000 }).toBe('activated')
    await content.click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Saved before disconnect.')
    await expect.poll(() => readFile(join(root, record.path), 'utf8')).toContain('Saved before disconnect.')
    await expect(page.getByRole('status').filter({ hasText: "Saved to the owner's device" }).first()).toBeVisible()
    // Stop the real listener before private typing. A DevTools offline override
    // alone can disappear when its browser connection is being closed.
    await server.dispose()
    const owner = await readFile(join(root, record.path))
    await context.setOffline(true)
    await page.keyboard.insertText(' Private offline continuation.')
    await expect.poll(() => page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain('Private offline continuation.')
    const storage = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))
    const retained = Object.entries(storage).find(([key, raw]) => /rove\.(?:editor\.draft|documents\.pending)/.test(key) && raw.includes('Private offline continuation.'))!
    expect(retained).toBeDefined()
    expect(owner.toString()).not.toContain('Private offline continuation.')
    // Persist the real browser profile, close the whole browser and stop the
    // original Host listener. A fresh page must load without either process.
    await context.close(); context = undefined
    context = await launch(profile); await context.setOffline(true)
    page = context.pages()[0]!; observe(page)
    const responses: { path: string; worker: boolean }[] = [], privateRequests: string[] = []
    page.on('response', response => responses.push({ path: new URL(response.url()).pathname, worker: response.fromServiceWorker() }))
    page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/collaborate/')) privateRequests.push(request.url()) })
    await page.goto(origin + '/share/')
    await expect(page.locator('[data-recipient-offline=ready]')).toBeVisible()
    await expect(page.locator('[data-recipient-editor]')).toHaveCount(0)
    await expect(page.getByText('You are offline.', { exact: false })).toBeVisible()
    const copies = page.getByRole('region', { name: 'Copies on this device', exact: true })
    await copies.locator('summary').first().click()
    await expect(copies.getByLabel('Local copy preview', { exact: true })).toContainText('Private offline continuation.')
    // Original page disposal can persist the final caret/viewport. Compare the
    // raw download against that final record, while keeping the pre-close
    // document body assertion independent of this recovery reader.
    const reopenedRaw = await page.evaluate(key => localStorage.getItem(key), retained[0])
    expect(reopenedRaw).toContain('Private offline continuation.')
    const download = async (name: string) => {
      const waiting = page.waitForEvent('download'); await copies.getByRole('button', { name, exact: true }).click()
      return readFile((await (await waiting).path())!, 'utf8')
    }
    const downloadedDocument = await download('Download document copy'), beforeClose = JSON.parse(retained[1])
    if (kind === 'native') expect(JSON.parse(downloadedDocument)).toEqual(beforeClose.documents[0].document)
    else expect(downloadedDocument).toBe(beforeClose.text)
    expect(await download('Download recovery record')).toBe(reopenedRaw)
    expect(await page.evaluate(key => localStorage.getItem(key), retained[0])).toBe(reopenedRaw)
    expect(await readFile(join(root, record.path))).toEqual(owner)
    await writeFile(info.outputPath('owner-file.txt'), owner)
    await writeFile(info.outputPath('private-document.txt'), downloadedDocument)
    await writeFile(info.outputPath('recovery-before-close.json'), retained[1])
    await writeFile(info.outputPath('recovery-reopened.json'), reopenedRaw!)
    // Compare every cached body with an exact public build artifact. No token,
    // document, API response, attachment or private draft is an allowed entry.
    const cached = await page.evaluate(async () => {
      const result = []
      for (const key of await caches.keys()) {
        const cache = await caches.open(key)
        for (const request of await cache.keys()) {
          const response = (await cache.match(request))!, hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.arrayBuffer()))
          result.push({ key, path: new URL(request.url).pathname, search: new URL(request.url).search, authorization: request.headers.get('authorization'), hash: [...hash].map(byte => byte.toString(16).padStart(2, '0')).join('') })
        }
      }
      return result
    })
    expect(cached.length).toBeGreaterThan(5)
    for (const row of cached) {
      expect(row.key).toMatch(/^rove-recipient-shell-v1-[a-f\d]{64}$/)
      expect(row.path).toMatch(/^\/share\/(?:index\.html|app\.(?:js|css)|assets\/[\w.-]+)$/)
      expect(row.search).toBe(''); expect(row.authorization).toBeNull()
      expect(row.hash).toBe(sha(await readFile(resolve('packages/editor/lib/recipient', row.path.slice('/share/'.length)))))
    }
    await page.setViewportSize({ width: 1100, height: 1000 })
    await page.locator('.recipient-start').evaluate(element => { element.scrollTop = 0 })
    await page.screenshot({ path: info.outputPath('offline-dark.png') })
    await page.getByRole('combobox', { name: 'Language' }).selectOption('zh')
    await page.getByRole('button', { name: '浅色', exact: true }).click()
    await page.setViewportSize({ width: 420, height: 900 })
    await expect(page.getByRole('region', { name: '此设备上的副本', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('offline-chinese-light.png') })
    // An invitation cannot trigger admission while offline, including after a
    // fresh navigation. Its fragment is removed without persisting the bearer.
    await page.goto('about:blank'); await page.goto(origin + '/share/#' + invitation.token)
    expect(new URL(page.url()).hash).toBe('')
    await expect(page.locator('[data-recipient-offline=ready]')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open', exact: true })).toBeDisabled()
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(invitation.token)
    expect(privateRequests).toEqual([]); expect(errors).toEqual([])
    expect(responses.filter(row => row.path.startsWith('/share/')).every(row => row.worker)).toBe(true)
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, browserRestart: true, listenerStopped: true, exactDocument: true, exactRecovery: true, ownerUnchanged: true, storageUnchanged: true, cached, responses, privateRequests, errors }, null, 2))
  } finally {
    await context?.close(); await server.dispose(); await access.dispose(); await runtime.dispose()
    await rm(root, { recursive: true, force: true }); await rm(profile, { recursive: true, force: true })
  }
})
