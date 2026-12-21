import { test, expect, chromium, type Page } from '@playwright/test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { mountDocumentCollaboration } from '../packages/editor/src/host/document-collaboration-server.js'
import { documentRecipientPresentation } from '../packages/editor/src/host/document-recipient-server.js'
import { recipientAlreadyOpen, recipientOwnershipUnavailable } from '../packages/editor/src/client/recipient-ownership.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type {} from '../vendor/harness-sandbox-policy/lib/types/index.js'

async function fixture(kind: 'native' | 'markdown') {
  const root = await mkdtemp(join(tmpdir(), 'rove-recipient-ownership-')), runtime = await createDesktopRuntime({ rootDir: root, profile: null })
  const repo = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, root, () => runtime.ctx.sandboxPolicy.resolve()), access = repo.accessScope(runtime.ctx.credentials)
  const record = kind === 'native' ? await repo.create('Shared writing') : { path: 'Notes/shared.md', ...await repo.saveSourceFile('Notes/shared.md', '\ufeff# Shared writing\r\n\r\nOriginal passage.\r\n', null) }
  const first = await access.create({ path: record.path, fileVersion: record.version, name: 'First invitation', role: 'write', hours: 24 })
  const second = await access.create({ path: record.path, fileVersion: record.version, name: 'Second invitation', role: 'write', hours: 24 })
  const presentation = await documentRecipientPresentation(resolve('packages/editor/lib/recipient'))
  let server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port: 0 }, Date.now, presentation)
  const port = server.port, origin = 'http://127.0.0.1:' + port
  return { root, record, first, second, origin, port, stop: () => server.dispose(), restart: async () => { server = await mountDocumentCollaboration(runtime.ctx, access, { host: '127.0.0.1', port }, Date.now, presentation) },
    dispose: async () => { await server.dispose(); await access.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }) } }
}

for (const kind of ['native', 'markdown'] as const) test(`${kind} same-profile tabs cannot overwrite recovery and transfer ownership through the original close and review`, async ({}, info) => {
  test.setTimeout(120000)
  const f = await fixture(kind), browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true })
  const errors: string[] = [], observe = (page: Page) => { page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => { void dialog.accept() }) }
  const edit = (page: Page) => page.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
  const enter = async (page: Page, token: string) => { await page.locator('input[type=password]').fill(token); await page.getByRole('button', { name: 'Open', exact: true }).click() }
  const copy = (page: Page) => page.evaluate(({ id, prefix }) => Object.entries(localStorage).find(([key]) => key.startsWith(prefix) && key.includes(':' + id + ':recipient'))?.[1], { id: f.first.grant.id, prefix: kind === 'native' ? 'rove.documents.pending.v2.' : 'rove.editor.draft.v1.' })
  const close = async (page: Page) => { await page.getByRole('button', { name: 'Close document', exact: true }).click(); await expect(page.locator('[data-recipient-editor]')).toHaveCount(0) }
  try {
    const context = await browser.newContext({ viewport: { width: 1100, height: 850 } }), a = await context.newPage(), b = await context.newPage(), c = await context.newPage()
    const independent = await browser.newContext(), outside = await independent.newPage()
    for (const page of [a, b, c, outside]) observe(page)
    await a.goto(f.origin + '/share/#' + f.first.token); await expect(edit(a)).toBeVisible()
    await b.goto(f.origin + '/share/#' + f.first.token)
    await expect(b.getByRole('alert')).toHaveText(recipientAlreadyOpen)
    await expect(b.locator('input[type=password]')).toHaveValue(f.first.token)
    await expect(b.locator('[data-recipient-editor]')).toHaveCount(0)
    await expect(b.getByRole('region', { name: 'Copies on this device', exact: true })).toBeVisible()
    await b.screenshot({ path: info.outputPath('duplicate-dark.png') })
    // Different Store identities and browser profiles retain independent use.
    await c.goto(f.origin + '/share/#' + f.second.token); await expect(edit(c)).toBeVisible()
    await outside.goto(f.origin + '/share/#' + f.first.token); await expect(edit(outside)).toBeVisible()
    await close(c); await close(outside)
    await edit(a).click(); await a.keyboard.press('Control+End'); await a.keyboard.insertText(' Saved before disconnect.')
    await expect.poll(() => readFile(join(f.root, f.record.path), 'utf8')).toContain('Saved before disconnect.')
    await expect(a.getByRole('status').filter({ hasText: "Saved to the owner's device" }).first()).toBeVisible()
    await f.stop(); await context.setOffline(true)
    const ownerBefore = await readFile(join(f.root, f.record.path))
    await a.keyboard.insertText(' First tab private writing.')
    await expect.poll(() => copy(a)).toContain('First tab private writing.')
    const retained = await copy(a)
    await expect.poll(() => copy(b)).toBe(retained)
    await expect(b.locator('[data-recipient-editor]')).toHaveCount(0)
    const copies = b.getByRole('region', { name: 'Copies on this device', exact: true })
    const retainedCopy = copies.locator('details').filter({ hasText: 'First tab private writing.' })
    await expect(retainedCopy).toHaveCount(1); await retainedCopy.locator('summary').click()
    await expect(retainedCopy.getByLabel('Local copy preview', { exact: true })).toContainText('First tab private writing.')
    await b.getByRole('combobox', { name: 'Language' }).selectOption('zh')
    await b.getByRole('button', { name: zh.Light, exact: true }).click(); await b.setViewportSize({ width: 420, height: 1000 })
    expect(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await b.screenshot({ path: info.outputPath('duplicate-chinese-light.png') })
    await b.getByRole('combobox', { name: zh.Language }).selectOption('en'); await b.setViewportSize({ width: 1100, height: 850 })
    // Failed original Store persistence must keep both the editor and its lock.
    await a.evaluate(() => {
      const original = Storage.prototype.setItem
      ;(window as unknown as { restoreRecipientStorage: () => void }).restoreRecipientStorage = () => { Storage.prototype.setItem = original }
      Storage.prototype.setItem = function(key, value) { if (/^rove\.(?:documents|editor)\./.test(key)) throw new DOMException('Fixture storage full', 'QuotaExceededError'); return original.call(this, key, value) }
    })
    await edit(a).click(); await a.keyboard.press('Control+End'); await a.keyboard.insertText(' Undurable writing.')
    await expect(a.getByRole('alert').filter({ hasText: 'Draft recovery is unavailable.' }).first()).toBeVisible()
    await a.getByRole('button', { name: 'Close document', exact: true }).click()
    await expect(a.locator('[data-recipient-editor]')).toBeVisible()
    await expect(a.getByRole('button', { name: 'Close document', exact: true })).toBeEnabled()
    await expect(a.getByRole('alert').filter({ hasText: 'Draft recovery is unavailable.' })).toHaveCount(1)
    expect(await a.evaluate(async () => (await navigator.locks.query()).held?.filter(lock => lock.name?.startsWith('rove.recipient.recovery:')).length)).toBe(1)
    await a.screenshot({ path: info.outputPath('close-retains-undurable.png') })
    await a.evaluate(() => (window as unknown as { restoreRecipientStorage: () => void }).restoreRecipientStorage())
    await edit(a).click(); await a.keyboard.press('Control+End'); await a.keyboard.insertText(' Storage restored.')
    for (const marker of ['First tab private writing.', 'Undurable writing.', 'Storage restored.']) await expect.poll(() => copy(a)).toContain(marker)
    await writeFile(info.outputPath('retained-before-close.json'), (await copy(a))!)
    await close(a)
    expect(await a.evaluate(async () => (await navigator.locks.query()).held?.filter(lock => lock.name?.startsWith('rove.recipient.recovery:')).length)).toBe(0)
    expect(await readFile(join(f.root, f.record.path))).toEqual(ownerBefore)
    await f.restart(); await context.setOffline(false)
    await b.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(b.getByRole('button', { name: 'Review retained draft', exact: true })).toBeVisible()
    expect(await readFile(join(f.root, f.record.path))).toEqual(ownerBefore)
    await b.getByRole('button', { name: 'Review retained draft', exact: true }).click()
    await b.getByRole('button', { name: kind === 'native' ? 'Apply merge and reconnect' : 'Merge file changes', exact: true }).click()
    for (const marker of ['First tab private writing.', 'Undurable writing.', 'Storage restored.']) await expect.poll(() => readFile(join(f.root, f.record.path), 'utf8')).toContain(marker)
    await expect(edit(b)).toBeVisible(); await close(b)
    // Closing a whole tab also releases the browser-owned lock; there is no
    // durable lease to expire before another tab can continue.
    await enter(a, f.first.token); await expect(edit(a)).toBeVisible(); await a.close()
    await enter(b, f.first.token); await expect(edit(b)).toBeVisible()
    await b.screenshot({ path: info.outputPath('continued-after-tab-close.png') })
    const ownerAfter = await readFile(join(f.root, f.record.path))
    await writeFile(info.outputPath('owner-before.txt'), ownerBefore); await writeFile(info.outputPath('owner-after.txt'), ownerAfter)
    for (const marker of ['First tab private writing.', 'Undurable writing.', 'Storage restored.']) expect(ownerAfter.toString().split(marker)).toHaveLength(2)
    expect(errors).toEqual([])
    for (const page of [b, c, outside]) expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(f.first.token)
    await writeFile(info.outputPath('result.json'), JSON.stringify({ kind, duplicateRefused: true, distinctInvitations: true, independentProfiles: true, recoveryVisible: true, undurableCloseBlocked: true, lockRetainedOnFailure: true, originalReviewRequired: true, closeReleases: true, tabCloseReleases: true, ownerPrivateUntilReviewed: true, errors }, null, 2))
  } finally { await browser.close(); await f.dispose() }
})

test('failed construction releases browser ownership and insecure addresses explain the requirement', async ({}, info) => {
  test.setTimeout(45000)
  const f = await fixture('markdown'), browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--host-resolver-rules=MAP rove-insecure.test 127.0.0.1', '--no-proxy-server'] })
  try {
    const context = await browser.newContext(), page = await context.newPage(), errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(f.origin + '/share/')
    const key = 'rove.editor.draft.v1.document-invitation:' + f.origin + ':' + f.first.grant.id + ':recipient', raw = '{"path":null}'
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw })
    await page.locator('input[type=password]').fill(f.first.token); await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('The saved editor draft is invalid')
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(raw)
    expect(await page.evaluate(async () => (await navigator.locks.query()).held?.filter(lock => lock.name?.startsWith('rove.recipient.recovery:')).length)).toBe(0)
    await expect(page.locator('[data-recipient-editor]')).toHaveCount(0)
    // The fixture alone removes its malformed record after asserting retention.
    await page.evaluate(key => localStorage.removeItem(key), key)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.locator('.cm-content[contenteditable=true]')).toBeVisible()
    await page.getByRole('button', { name: 'Close document', exact: true }).click()
    await expect(page.locator('[data-recipient-editor]')).toHaveCount(0)
    await page.goto('about:blank')
    const contender = await page.context().newPage()
    contender.on('pageerror', error => errors.push(error.message))
    await Promise.all([page, contender].map(candidate => candidate.goto(f.origin + '/share/#' + f.first.token)))
    await expect.poll(async () => (await Promise.all([page, contender].map(candidate => candidate.locator('[data-recipient-editor]').count()))).reduce((a, b) => a + b, 0)).toBe(1)
    const winner = await page.locator('[data-recipient-editor]').count() ? page : contender, loser = winner === page ? contender : page
    await expect(loser.getByRole('alert')).toHaveText(recipientAlreadyOpen)
    await winner.getByRole('button', { name: 'Close document', exact: true }).click()
    await expect(winner.locator('[data-recipient-editor]')).toHaveCount(0)
    await contender.close()
    await page.goto('http://rove-insecure.test:' + f.port + '/share/#' + f.first.token)
    expect(await page.evaluate(() => isSecureContext)).toBe(false)
    await expect(page.getByRole('alert')).toHaveText(recipientOwnershipUnavailable)
    await expect(page.getByRole('region', { name: 'Copies on this device', exact: true })).toBeVisible()
    await expect(page.locator('[data-recipient-editor]')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('insecure-address.png') })
    expect(errors).toEqual([])
    await writeFile(info.outputPath('result.json'), JSON.stringify({ failedConstructionReleased: true, malformedRecordRetained: true, simultaneousExclusive: true, insecureRequirementVisible: true, noUnprotectedEditor: true, errors }, null, 2))
  } finally { await browser.close(); await f.dispose() }
})
