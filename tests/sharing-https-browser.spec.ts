import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir, networkInterfaces } from 'node:os'
import { createHash } from 'node:crypto'
import { sharingCertificate, sharingHttpsRequest } from '../packages/editor/test/fixtures/sharing-certificate.js'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { DocumentSharingServer, documentSharingListener } from '../packages/editor/src/host/document-sharing-server.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

for (const kind of ['native', 'markdown'] as const) test(`${kind} HTTPS invitations edit over a non-loopback interface and retain original offline recovery`, async ({}, info) => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-sharing-https-browser-')), profile = join(root, 'browser')
  const runtime = await createDesktopRuntime({ rootDir: root, profile: null }), tls = await sharingCertificate(join(root, 'certificates'))
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const server = new DocumentSharingServer(access, documentSharingListener(runtime.ctx, resolve('packages/editor/lib/recipient')))
  const record = kind === 'native' ? await repo.create('Encrypted writing') : { path: 'Notes/secure.md', ...await repo.saveSourceFile('Notes/secure.md', '\ufeff# Encrypted writing\r\n\r\nOriginal passage.\r\n', null) }
  const writer = await access.create({ path: record.path, fileVersion: record.version, name: 'Writer', role: 'write', hours: 1 }), reader = await access.create({ path: record.path, fileVersion: record.version, name: 'Reader', role: 'read', hours: 1 })
  const settings = { enabled: true, host: '0.0.0.0' as const, port: 0, https: { hostname: tls.hostname, certificateFile: tls.certificateFile, privateKeyFile: tls.privateKeyFile } }
  const status = await server.configure(settings); expect(status.running, status.error).toBe(true)
  const address = Object.values(networkInterfaces()).flat().find(value => value?.family === 'IPv4' && !value.internal)?.address
  expect(address).toBeDefined()
  const origin = status.origins[0]!, args = ['--disable-gpu', '--no-proxy-server', '--host-resolver-rules=MAP ' + tls.hostname + ' ' + address]
  // Only this ephemeral leaf is pinned in the isolated test browser. Production
  // supplies no certificate exceptions. The Node client validates CA + hostname.
  const launch = () => chromium.launchPersistentContext(profile, { executablePath: '/usr/bin/google-chrome', headless: true, args: [...args, '--ignore-certificate-errors-spki-list=' + tls.spki], viewport: { width: 1100, height: 850 } })
  let context: BrowserContext | undefined, independent: BrowserContext | undefined
  const errors: string[] = [], observe = (page: Page) => { page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => { void dialog.accept() }) }
  const edit = (page: Page) => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
  try {
    const strict = await sharingHttpsRequest(status.port!, tls.ca, tls.hostname, '/share/', {}, undefined, address)
    expect(strict.authorized).toBe(true); expect(strict.protocol).toMatch(/^TLSv1\.[23]$/)
    const untrusted = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args })
    try { const page = await untrusted.newPage(); await expect(page.goto(origin + '/share/')).rejects.toThrow(/ERR_CERT_AUTHORITY_INVALID/) }
    finally { await untrusted.close() }
    context = await launch(); let page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/#' + writer.token); await expect(edit(page)).toBeVisible()
    expect(await page.evaluate(() => ({ secure: isSecureContext, locks: !!navigator.locks, uuid: typeof crypto.randomUUID }))).toEqual({ secure: true, locks: true, uuid: 'function' })
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 20000 }).toBe('activated')
    independent = await context.browser()!.newContext({ viewport: { width: 1100, height: 850 } }); const peer = await independent.newPage(); observe(peer)
    await peer.goto(origin + '/share/#' + reader.token); await expect(peer.locator('[data-recipient-editor]')).toBeVisible()
    await expect(peer.locator('[contenteditable=true]')).toHaveCount(0)
    await edit(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Encrypted browser writing.')
    const disk = () => readFile(join(root, record.path), 'utf8')
    await expect.poll(disk).toContain('Encrypted browser writing.'); await expect(peer.locator('[data-recipient-editor]')).toContainText('Encrypted browser writing.')
    await page.keyboard.press('Control+z'); await expect.poll(disk).not.toContain('Encrypted browser writing.')
    await page.keyboard.press('Control+Shift+z'); await expect.poll(disk).toContain('Encrypted browser writing.')
    const png = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 120
      const context = canvas.getContext('2d')!; context.fillStyle = '#344f9e'; context.fillRect(0, 0, 240, 120)
      context.fillStyle = '#e6edff'; context.font = '20px sans-serif'; context.fillText('Shared image', 20, 68)
      return canvas.toDataURL('image/png').split(',')[1]!
    }), 'base64')
    await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter')
    const target = edit(page).locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').last(); await target.scrollIntoViewIfNeeded(); const box = (await target.boundingBox())!
    const transfer = await page.evaluateHandle(data => { const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(data), char => char.charCodeAt(0))], 'secure-picture.png', { type: 'image/png' })); return transfer }, png.toString('base64'))
    try { await target.dispatchEvent('drop', { dataTransfer: transfer, clientX: box.x + 8, clientY: box.y + 8 }) } finally { await transfer.dispose() }
    await expect.poll(disk).toContain('secure-picture.png')
    await expect.poll(() => page.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(240)
    // The original verified-upload policy publishes the new resource to active
    // invitations for this exact document, retaining each invitation's role.
    await expect(page.getByRole('status').filter({ hasText: "Saved to the owner's device" }).first()).toBeVisible()
    const saved = (await runtime.ctx.fs.stat(await runtime.ctx.fs.resolve(record.path, { cwd: root })))!
    const media = await access.previewResources(record.path, saved.version), resource = media.resources.find(row => row.name === 'secure-picture.png')!
    expect(resource).toBeDefined(); const uploaded = await readFile(join(root, resource.path)); expect(uploaded).toEqual(png)
    await writeFile(info.outputPath('uploaded.png'), uploaded)
    const currentGrant = (await access.list()).find(row => row.id === reader.grant.id)!
    expect((currentGrant.resources ?? []).some(row => row.id === resource.id)).toBe(true)
    await expect.poll(() => peer.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(240)
    await peer.reload(); await peer.locator('input[type=password]').fill(reader.token); await peer.getByRole('button', { name: 'Open', exact: true }).click()
    await expect.poll(() => peer.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(240)
    await page.keyboard.press('Escape'); await edit(page).locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').first().click()
    await page.screenshot({ path: info.outputPath('secure-editor-dark.png') })
    await peer.getByRole('combobox', { name: 'Language' }).selectOption('zh'); await peer.getByRole('button', { name: zh.Light, exact: true }).click()
    await peer.setViewportSize({ width: 420, height: 900 }); expect(await peer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await peer.screenshot({ path: info.outputPath('secure-reader-chinese-light.png') })
    await independent.close(); independent = undefined
    await server.configure({ ...settings, port: status.port!, enabled: false })
    const owner = await disk(); await context.setOffline(true)
    await page.keyboard.press('Escape'); await edit(page).locator(kind === 'native' ? '.bn-inline-content' : '.cm-line').first().click()
    await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Private encrypted-origin draft.')
    await expect.poll(() => page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain('Private encrypted-origin draft.')
    await context.close(); context = undefined
    context = await launch(); await context.setOffline(true); page = context.pages()[0]!; observe(page)
    await page.goto(origin + '/share/'); await expect(page.locator('[data-recipient-offline=ready]')).toBeVisible()
    const copies = page.getByRole('region', { name: 'Copies on this device', exact: true }); await copies.locator('summary').first().click()
    await expect(copies.getByLabel('Local copy preview', { exact: true })).toContainText('Private encrypted-origin draft.')
    const waiting = page.waitForEvent('download'); await copies.getByRole('button', { name: 'Download document copy', exact: true }).click()
    const downloaded = await readFile((await (await waiting).path())!, 'utf8'); expect(downloaded).toContain('Private encrypted-origin draft.'); expect(await disk()).toBe(owner)
    const retained = await page.evaluate(() => Object.entries(localStorage).find(([key, value]) => /^rove\.(?:documents\.pending|editor\.draft)/.test(key) && value.includes('Private encrypted-origin draft.'))?.[1])
    expect(retained).toBeDefined()
    if (kind === 'native') expect(JSON.parse(downloaded)).toEqual(JSON.parse(retained!).documents[0].document)
    else expect(downloaded).toBe(JSON.parse(retained!).text)
    await writeFile(info.outputPath('retained.json'), retained!)
    await page.screenshot({ path: info.outputPath('secure-origin-offline.png') })
    await writeFile(info.outputPath('owner.txt'), owner); await writeFile(info.outputPath('private-copy.txt'), downloaded)
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, errors, address, origin, strictCertificateValidation: strict.authorized, protocol: strict.protocol,
      browserTrust: 'Only the ephemeral fixture leaf SPKI is trusted through a test launch flag; an unconfigured browser rejects its CA. No OS trust is modified.',
      untrustedRejected: true, secureContext: true, originalEditing: true, roles: true, undoRedo: true, imageHash: createHash('sha256').update(png).digest('hex'),
      originalUploadAuthorization: true, offlineBrowserRestart: true, ownerUnchanged: true }, null, 2))
    expect(errors).toEqual([])
  } finally { await independent?.close(); await context?.close(); await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) }
})
