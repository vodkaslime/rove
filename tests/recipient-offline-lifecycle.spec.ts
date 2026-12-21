import { test, expect, chromium } from '@playwright/test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'

const require = createRequire(new URL('../packages/editor/package.json', import.meta.url))
const { Context } = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href) as typeof import('../vendor/cordis/lib/types/index.js')

test('offline shell rejects incomplete updates, waits for open pages and retires only its old caches', async ({}, info) => {
  test.setTimeout(45000)
  const root = await mkdtemp(join(tmpdir(), 'rove-shell-lifecycle-')), ctx = new Context()
  const createBuild = async (version: string, corrupt = false) => {
    const app = await build({ stdin: { contents: `import { observeRecipientOffline } from './packages/editor/src/recipient/offline.ts'; observeRecipientOffline(state => document.querySelector('output').textContent = state);`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife' })
    const files = { 'index.html': '<!doctype html><title>' + version + '</title><link rel="stylesheet" href="./app.css"><h1>' + version + '</h1><output></output><script src="./app.js"></script>', 'app.js': app.outputFiles[0]!.text, 'app.css': 'body { color: black; }' }
    const assets = Object.entries(files).map(([name, value]) => ({ path: '/share/' + name, integrity: 'sha256-' + createHash('sha256').update(value).digest('base64') }))
    const worker = await build({ entryPoints: ['packages/editor/src/recipient/offline-worker.ts'], write: false, bundle: true, format: 'iife', define: { __RECIPIENT_SHELL__: JSON.stringify({ version, assets }) } })
    for (const [name, value] of Object.entries(files)) await writeFile(join(root, name), corrupt && name === 'app.css' ? 'invalid deployment' : value)
    await writeFile(join(root, 'offline-worker.js'), worker.outputFiles[0]!.contents)
    return documentRecipientPresentation(root)
  }
  let presentation = await createBuild('first')
  const server = await mountDocumentCollaboration(ctx, { guest: () => { throw new Error('No invitation') } }, { host: '127.0.0.1', port: 0 }, Date.now, (req, res) => presentation(req, res))
  const origin = 'http://127.0.0.1:' + server.port, browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true })
  try {
    const context = await browser.newContext(), page = await context.newPage()
    await page.goto(origin + '/share/'); await expect(page.locator('output')).toHaveText('ready')
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated')
    await page.evaluate(async () => { await caches.open('another-application'); localStorage.setItem('retained-private-record', 'original-data') })
    presentation = await createBuild('broken', true)
    const rejected = await page.evaluate(async () => {
      const registration = (await navigator.serviceWorker.getRegistration('/share/'))!
      const finished = new Promise<string>(resolve => registration.addEventListener('updatefound', () => {
        const worker = registration.installing!
        worker.addEventListener('statechange', () => { if (worker.state === 'redundant' || worker.state === 'installed') resolve(worker.state) })
      }, { once: true }))
      await registration.update(); return finished
    })
    expect(rejected).toBe('redundant')
    expect(await page.evaluate(() => caches.keys())).toEqual(['rove-recipient-shell-v1-first', 'another-application'])
    await context.setOffline(true); await page.reload()
    await expect(page.locator('h1')).toHaveText('first'); await expect(page.locator('output')).toHaveText('ready')
    await context.setOffline(false); presentation = await createBuild('second')
    const nextWorker = context.waitForEvent('serviceworker')
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration('/share/'))!.update() })
    const worker = await nextWorker
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/share/'))?.waiting?.state)).toBe('installed')
    await page.reload(); await expect(page.locator('h1')).toHaveText('first')
    const cachesBeforeClosing = await page.evaluate(() => caches.keys())
    expect(cachesBeforeClosing).toContain('rove-recipient-shell-v1-first'); expect(cachesBeforeClosing).toContain('rove-recipient-shell-v1-second')
    // Removing the controlled document allows the normal service-worker
    // lifecycle to activate. No skipWaiting or reload interrupts an editor.
    await page.close()
    await expect.poll(() => worker.evaluate(() => caches.keys())).not.toContain('rove-recipient-shell-v1-first')
    const reopened = await context.newPage(); await context.setOffline(true)
    await reopened.goto(origin + '/share/')
    await expect(reopened.locator('h1')).toHaveText('second'); await expect(reopened.locator('output')).toHaveText('ready')
    expect(await reopened.evaluate(() => caches.keys())).toEqual(['another-application', 'rove-recipient-shell-v1-second'])
    expect(await reopened.evaluate(() => localStorage.getItem('retained-private-record'))).toBe('original-data')
    await writeFile(info.outputPath('result.json'), JSON.stringify({ failedInstallRetainsActive: true, offlineOldBuild: true, waitsForOpenPages: true, offlineNewBuild: true, unrelatedCacheRetained: true, recoveryUntouched: true }, null, 2))
  } finally { await browser.close(); await server.dispose(); await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) }
})

test('failed first installation can retry and insecure addresses explain the offline limit', async ({}, info) => {
  test.setTimeout(30000)
  const root = await mkdtemp(join(tmpdir(), 'rove-shell-unavailable-')), ctx = new Context()
  const app = await build({ stdin: { contents: `import { observeRecipientOffline } from './packages/editor/src/recipient/offline.ts'; observeRecipientOffline(state => document.querySelector('output').textContent = state);`, resolveDir: process.cwd() }, bundle: true, write: false })
  await writeFile(join(root, 'index.html'), '<!doctype html><title>Shell</title><output></output><script src="./app.js"></script>')
  await writeFile(join(root, 'app.js'), app.outputFiles[0]!.text); await writeFile(join(root, 'app.css'), '')
  let presentation = await documentRecipientPresentation(root)
  const server = await mountDocumentCollaboration(ctx, { guest: () => { throw new Error('No invitation') } }, { host: '127.0.0.1', port: 0 }, Date.now, (req, res) => presentation(req, res))
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--host-resolver-rules=MAP rove-insecure.test 127.0.0.1', '--no-proxy-server'] })
  try {
    const page = await browser.newPage(), errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('http://127.0.0.1:' + server.port + '/share/'); await expect(page.locator('output')).toHaveText('unavailable')
    const worker = await build({ entryPoints: ['packages/editor/src/recipient/offline-worker.ts'], write: false, bundle: true, define: { __RECIPIENT_SHELL__: JSON.stringify({ version: 'retry', assets: [{ path: '/share/index.html', integrity: 'sha256-' + createHash('sha256').update('<!doctype html><title>Shell</title><output></output><script src="./app.js"></script>').digest('base64') }] }) } })
    await writeFile(join(root, 'offline-worker.js'), worker.outputFiles[0]!.contents); presentation = await documentRecipientPresentation(root)
    await page.reload(); await expect(page.locator('output')).toHaveText('ready')
    await page.goto('http://rove-insecure.test:' + server.port + '/share/')
    expect(await page.evaluate(() => isSecureContext)).toBe(false)
    await expect(page.locator('output')).toHaveText('unsupported')
    expect(errors).toEqual([])
    await writeFile(info.outputPath('result.json'), JSON.stringify({ failedRegistrationVisible: true, retryOnReopen: true, insecureAddressVisible: true, errors }, null, 2))
  } finally { await browser.close(); await server.dispose(); await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) }
})
