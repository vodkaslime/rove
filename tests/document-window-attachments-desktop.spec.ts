import { test, expect, type Page } from '@playwright/test'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { remoteNetworkForward } from './remote-network-fixture.js'
import { selectModule } from './module-manager.js'
import { openSourceFile } from './editor-actions.js'
import { moduleAction, openWorkspacePicker } from './workbench-actions.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

test('editor windows retain references and recover crashed owners across carrier loss, profile reopen and Host crash', async () => {
  test.setTimeout(300000)
  let requests = 0
  const a = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const b = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  const root = await mkdtemp(join(tmpdir(), 'rove-window-attachments-')), artifacts = await mkdtemp(resolve('.artifacts/crashed-attachment-windows-'))
  console.log('Attachment window evidence: ' + artifacts)
  await mkdir(artifacts, { recursive: true }); await mkdir(join(root, 'Notes'))
  const bytes = Buffer.from('Keep this attachment across editor windows.\n'), asset = 'Notes/assets/' + createHash('sha256').update(bytes).digest('hex') + '/peer.txt'
  await mkdir(join(root, asset, '..'), { recursive: true }); await writeFile(join(root, asset), bytes)
  const unusedBytes = Buffer.from('Unused across both windows'), unused = 'Notes/assets/' + createHash('sha256').update(unusedBytes).digest('hex') + '/unused-window.txt'
  await mkdir(join(root, unused, '..'), { recursive: true }); await writeFile(join(root, unused), unusedBytes)
  const path = join(root, 'Notes/peer.md'); await writeFile(path, '# Peer\n')
  const linked = '# Peer\n[Peer](' + asset.slice('Notes/'.length) + ')\n'
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined, forward: Awaited<ReturnType<typeof remoteNetworkForward>> | undefined
  let first: Page | undefined, second: Page | undefined
  const errors: string[] = []
  const warnings: string[] = []
  const shell = (page: Page) => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const library = (page: Page) => page.getByRole('dialog', { name: 'Document attachments', exact: true })
  const text = (page: Page) => shell(page).getByRole('textbox', { name: 'Editor text', exact: true })
  const sourceText = async (page: Page) => (await text(page).locator('.cm-line').allTextContents()).join('\n')
  const ownsBrowserLock = (page: Page) => page.evaluate(async () => {
    const pageId = sessionStorage.getItem('rove.editor.attachment-window.v1')
    return Boolean(pageId && (await navigator.locks.query()).held?.some(lock => lock.name?.endsWith(':' + pageId)))
  })
  const action = async (page: Page, name: string) => { await shell(page).getByLabel(/^(Document actions|Editor actions)$/).click(); await shell(page).getByRole('button', { name, exact: true }).click() }
  const review = async (page: Page) => {
    await action(page, 'Document attachments')
    await expect(library(page).getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled({ timeout: 20000 })
    await library(page).getByLabel('Attachment storage', { exact: true }).click()
    await library(page).getByLabel('Attachment scope', { exact: true }).selectOption('all')
    await library(page).getByLabel('Search attachments', { exact: true }).fill('peer.txt')
  }
  const closeReview = (page: Page) => library(page).getByRole('button', { name: 'Close document panel', exact: true }).click()
  const openEditor = async (page: Page, enable = false) => {
    await selectModule(page, 'Text editor')
    if (enable) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click()
  }
  const connect = async (fixture: typeof a, local: Page, loginUrl: string) => {
    await openWorkspacePicker(local)
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Host sign-in URL').fill(loginUrl)
    const opening = fixture.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const page = await opening; page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'warning' || message.type() === 'error') {
        // Bundled module URLs can contain the complete source. Retain readable
        // diagnostics without copying those payloads into the evidence file.
        warnings.push(message.text().replace(/(?:rove-plugin|https?|file):\/\/\S{250,}/g, '<bundled-url>').slice(0,4000))
      }
    })
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1, { timeout: 30000 })
    const hide = page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }); if (await hide.isVisible()) await hide.click()
    return page
  }
  try {
    host = await remoteWorkspaceHost(root); forward = await remoteNetworkForward(new URL(host.loginUrl).origin)
    first = await connect(a, await a.launch(), host.loginUrl)
    second = await connect(b, await b.launch(), forward.loginUrl(host.loginUrl))
    await openEditor(first, true); await openEditor(second)
    await action(second, 'Open source editor'); await openSourceFile(second, 'Notes/peer.md')
    await shell(second).getByLabel('Markdown view', { exact: true }).selectOption('source')
    await shell(second).getByRole('button', { name: 'Editor settings', exact: true }).click()
    await shell(second).getByLabel('Automatically save workspace files', { exact: true }).uncheck()
    await shell(second).getByRole('button', { name: 'Apply editor preferences', exact: true }).click()
    await expect(shell(second)).toContainText('Editor preferences applied.')
    await shell(second).getByRole('button', { name: 'Close editor panel', exact: true }).click()
    await text(second).fill(linked)
    expect(await readFile(path, 'utf8')).toBe('# Peer\n')
    await review(first)
    await expect(library(first)).toContainText('2 of 2 editor windows responded.')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Another editor window')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft')
    await expect(library(first).getByRole('button', { name: 'peer.md', exact: true })).toHaveCount(0)
    await first.screenshot({ path: join(artifacts, '01-peer-draft.png') })
    await library(first).getByRole('button', { name: 'Unused attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Review unused files', exact: true }).click()
    const cleanup = library(first).getByRole('region', { name: 'Unused attachments', exact: true })
    await expect(cleanup.getByRole('checkbox', { name: /^unused-window\.txt/ })).toBeVisible()
    await expect(cleanup.getByRole('checkbox', { name: /^peer\.txt/ })).toHaveCount(0)
    await cleanup.getByRole('checkbox', { name: /^unused-window\.txt/ }).check()
    await cleanup.getByRole('button', { name: 'Move selected files to attachment Trash', exact: true }).click()
    await expect(cleanup.getByRole('status')).toContainText('Files moved to attachment Trash.')
    await expect.poll(async () => readFile(join(root, unused)).then(() => false, error => error.code === 'ENOENT')).toBe(true)
    expect(await readFile(join(root, asset))).toEqual(bytes); expect(await readFile(path, 'utf8')).toBe('# Peer\n')
    await first.screenshot({ path: join(artifacts, '05-cleanup-two-windows.png') })
    await library(first).getByRole('button', { name: 'Back to attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Attachment Trash', exact: true }).click()
    await library(first).getByText(/^unused-window\.txt ·/).click()
    await library(first).getByRole('button', { name: 'Restore reviewed copy', exact: true }).click()
    await expect.poll(() => readFile(join(root, unused), 'utf8').catch(error => { if (error.code === 'ENOENT') return undefined; throw error })).toBe(unusedBytes.toString())
    await closeReview(first)

    // Delete the link as a user edit. Two rapid fill() insertions can coalesce
    // into one CodeMirror undo event, leaving no intermediate link to retain.
    await text(second).press('Control+Home'); await text(second).press('ArrowDown')
    await text(second).press('Control+Shift+End'); await text(second).press('Backspace')
    await expect.poll(() => sourceText(second!)).toBe('# Peer\n')
    await review(first); await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Editing session')
    await library(first).getByRole('button', { name: 'Unused attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Review unused files', exact: true }).click()
    await expect(library(first).getByRole('status')).toContainText('No unused managed attachments were found.')
    await closeReview(first); await text(second).press('Control+z'); await expect.poll(() => sourceText(second!)).toBe(linked)
    await text(second).press('Control+Shift+z'); await expect.poll(() => sourceText(second!)).toBe('# Peer\n')
    expect(await readFile(path, 'utf8')).toBe('# Peer\n')

    const disconnectedPageId = await second.evaluate(() => sessionStorage.getItem('rove.editor.attachment-window.v1'))
    expect(await ownsBrowserLock(second)).toBe(true)
    forward.available(false)
    await expect(second.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible({ timeout: 30000 })
    // Native recovery reloads the whole page, releasing its browser locks. The
    // original window session identity and Host references survive that reload.
    expect(await second.evaluate(() => sessionStorage.getItem('rove.editor.attachment-window.v1'))).toBe(disconnectedPageId)
    expect(await ownsBrowserLock(second)).toBe(false)
    await review(first); await expect(library(first)).toContainText('1 of 2 editor windows responded.')
    await library(first).getByText('Some attachment locations could not be inspected.', { exact: true }).click()
    await expect(library(first)).toContainText('An editor window disconnected.')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Editing session')
    await first.screenshot({ path: join(artifacts, '02-disconnected-retention.png') })
    await library(first).getByRole('button', { name: 'Unused attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Review unused files', exact: true }).click()
    await expect(library(first).getByRole('alert')).toContainText('reconnect')
    await library(first).getByRole('button', { name: 'Back to attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Attachment Trash', exact: true }).click()
    await library(first).getByRole('button', { name: 'Manage retained copies', exact: true }).click()
    await library(first).getByLabel('Review copies older than', { exact: true }).selectOption('0')
    await library(first).getByRole('button', { name: 'Review retained copies', exact: true }).click()
    await expect(library(first).getByRole('region', { name: 'Attachment retention', exact: true }).getByRole('alert')).toContainText('reconnect')
    await closeReview(first)
    forward.available(true)
    await second.getByRole('region', { name: 'Remote connection recovery' }).getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(second.getByRole('region', { name: 'Remote connection recovery' })).toHaveCount(0, { timeout: 30000 })
    await openEditor(second)
    expect(await ownsBrowserLock(second)).toBe(true)
    await review(first)
    await expect(library(first)).toContainText('2 of 2 editor windows responded.')
    await expect(library(first).getByText('Some attachment locations could not be inspected.', { exact: true })).toHaveCount(0)
    await first.screenshot({ path: join(artifacts, '03-reconnected.png') }); await closeReview(first)
    if (!(await text(second).isVisible())) await action(second, 'Open source editor')
    await openSourceFile(second, 'Notes/peer.md')
    await shell(second).getByLabel('Markdown view', { exact: true }).selectOption('source')
    await text(second).fill(linked)
    await review(first)
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft')
    await closeReview(first)
    // The shared module stops on both Clients. Only the first opens a new view;
    // the second must still answer from its inactive local recovery owner.
    await selectModule(second, 'Text editor')
    await moduleAction(second, second.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect(shell(second)).toHaveCount(0)
    expect(await ownsBrowserLock(second)).toBe(true)
    await openEditor(first, true)
    await review(first)
    await expect(library(first)).toContainText('2 of 2 editor windows responded.')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Another editor window')
    await closeReview(first)
    await b.stop()
    await review(first); await expect(library(first)).toContainText('1 of 1 editor windows responded.')
    await expect(library(first)).toContainText('1 closed editor window retains recovery drafts.')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Unsaved draft')
    await expect(library(first).getByRole('region', { name: 'Attachment details', exact: true })).toContainText('Closed editor window')
    await expect(library(first).getByText('Some attachment locations could not be inspected.', { exact: true })).toHaveCount(0)
    const ownersPath = join(root, '.rove-data/storage/rove_editor_attachment_owners.json')
    const stored = async () => (JSON.parse(await readFile(ownersPath, 'utf8')) as { global: { peers: Array<{ pageId: string; recoveryLock?: boolean; closed: boolean; references: { references: Array<{ reference: { path: string } }> } }> } }).global.peers
    expect((await stored()).filter(peer => peer.closed)).toHaveLength(1)
    expect((await stored()).some(peer => peer.closed && peer.references.references.some(row => row.reference.path === asset))).toBe(true)
    await first.screenshot({ path: join(artifacts, '04-closed-recovery.png') }); await closeReview(first)

    // Reopening the same original browser partition restores its real local
    // draft and lets a fresh complete scan supersede the closed-window record.
    second = await connect(b, await b.launch(), forward.loginUrl(host.loginUrl))
    await openEditor(second)
    await expect.poll(() => sourceText(second!)).toBe(linked)
    await review(first); await expect(library(first)).toContainText('2 of 2 editor windows responded.')
    await expect(library(first).getByText('Closed editor window', { exact: true })).toHaveCount(0)
    expect((await stored()).filter(peer => peer.closed)).toHaveLength(0)
    await first.screenshot({ path: join(artifacts, '05-profile-reopened.png') }); await closeReview(first)

    const crashedPageId = await second.evaluate(() => sessionStorage.getItem('rove.editor.attachment-window.v1'))
    expect(crashedPageId).toBeTruthy()
    expect((await stored()).find(peer => peer.pageId === crashedPageId)?.recoveryLock).toBe(true)
    await b.crash()
    const crashBytes = Buffer.from('Cleanup after genuine Client termination'), crashUnused = 'Notes/assets/' + createHash('sha256').update(crashBytes).digest('hex') + '/crash-unused.txt'
    await mkdir(join(root, crashUnused, '..'), { recursive: true }); await writeFile(join(root, crashUnused), crashBytes)
    await review(first); await expect(library(first)).toContainText('1 of 2 editor windows responded.')
    await library(first).getByRole('button', { name: 'Unused attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Review unused files', exact: true }).click()
    await expect(library(first).getByRole('alert')).toContainText('reconnect')
    await first.screenshot({ path: join(artifacts, '08-crashed-window-retained.png') }); await closeReview(first)
    second = await connect(b, await b.launch(), forward.loginUrl(host.loginUrl))
    await openEditor(second); await expect.poll(() => sourceText(second!)).toBe(linked)
    await review(second)
    await expect(library(second)).toContainText('2 of 2 editor windows responded.')
    await expect(library(second).getByText('Some attachment locations could not be inspected.', { exact: true })).toHaveCount(0)
    expect((await stored()).some(peer => peer.pageId === crashedPageId)).toBe(false)
    await second.screenshot({ path: join(artifacts, '09-crashed-profile-recovered.png') }); await closeReview(second)
    await review(first); await expect(library(first)).toContainText('2 of 2 editor windows responded.')
    await library(first).getByRole('button', { name: 'Unused attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Review unused files', exact: true }).click()
    await library(first).getByRole('checkbox', { name: /^crash-unused\.txt/ }).check()
    await expect(library(first).getByRole('checkbox', { name: /^peer\.txt/ })).toHaveCount(0)
    await library(first).getByRole('button', { name: 'Move selected files to attachment Trash', exact: true }).click()
    await expect(cleanup.getByRole('status')).toContainText('Files moved to attachment Trash.')
    await expect.poll(() => readFile(join(root, crashUnused)).then(() => false, error => error.code === 'ENOENT')).toBe(true)
    expect(await readFile(join(root, asset))).toEqual(bytes); expect(await readFile(path, 'utf8')).toBe('# Peer\n')
    await library(first).getByRole('button', { name: 'Back to attachments', exact: true }).click()
    await library(first).getByRole('button', { name: 'Attachment Trash', exact: true }).click()
    await library(first).getByRole('button', { name: 'Manage retained copies', exact: true }).click()
    const retention = library(first).getByRole('region', { name: 'Attachment retention', exact: true })
    await retention.getByLabel('Review copies older than', { exact: true }).selectOption('0')
    await retention.getByRole('button', { name: 'Review retained copies', exact: true }).click()
    await retention.getByRole('checkbox', { name: /^crash-unused\.txt/ }).check()
    await retention.getByRole('button', { name: 'Delete selected copies…', exact: true }).click()
    await retention.getByRole('button', { name: 'Delete copies permanently', exact: true }).click()
    await expect(retention.getByRole('status')).toContainText('of retained copies from Trash.')
    expect(await readFile(join(root, asset))).toEqual(bytes); expect(await readFile(path, 'utf8')).toBe('# Peer\n')
    await closeReview(first); await expect.poll(() => sourceText(second!)).toBe(linked)
    await b.stop()
    await host.crash()
    await expect(first.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible({ timeout: 30000 })
    expect((await stored()).some(peer => peer.closed && peer.references.references.some(row => row.reference.path === asset))).toBe(true)
    host = await remoteWorkspaceHost(root)
    await first.getByLabel('Host sign-in URL', { exact: true }).fill(host.loginUrl)
    await first.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(first.getByRole('region', { name: 'Remote connection recovery' })).toHaveCount(0, { timeout: 30000 })
    await openEditor(first)
    await review(first); await expect(library(first)).toContainText('1 of 1 editor windows responded.')
    await expect(library(first).getByText('Closed editor window', { exact: true })).toBeVisible()
    await expect(library(first).getByText('Some attachment locations could not be inspected.', { exact: true })).toHaveCount(0)
    await first.screenshot({ path: join(artifacts, '06-host-restarted.png') })
    const settings = join(root, '.rove-data/settings.json'), preferences = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...preferences, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(first.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const nativeWindow = await a.app.browserWindow(first)
    await nativeWindow.evaluate(window => { window.setMinimumSize(320, 360); window.setContentSize(520, 700) })
    const translated = first.getByRole('dialog', { name: zh['Document attachments'], exact: true })
    await expect(translated.getByText(zh['{responding} of {count} editor windows responded.'].replace('{responding}', '1').replace('{count}', '1'), { exact: true })).toBeVisible()
    await translated.getByText(zh['Closed editor window'], { exact: true }).scrollIntoViewIfNeeded()
    await expect(translated.getByText(zh['Closed editor window'], { exact: true })).toBeVisible()
    expect(await translated.evaluate(node => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true)
    await first.screenshot({ path: join(artifacts, '07-closed-peer-chinese-light.png') })
    await a.stop()
    expect((await stored()).every(peer => peer.closed)).toBe(true)
    expect((await stored()).length).toBe(1)
    expect(await readFile(join(root, asset))).toEqual(bytes)
    expect(await readFile(path, 'utf8')).toBe('# Peer\n'); expect(requests).toBe(0); expect(errors).toEqual([])
    expect(warnings.filter(message => /subscriber failed|Attachment reference stream failed|cannot get property.*without inject/.test(message))).toEqual([])
  } catch (error) {
    if (first && !first.isClosed()) { await first.screenshot({ path: join(artifacts, 'failure-first.png') }); await writeFile(join(artifacts, 'failure-first.html'), await first.content()) }
    if (second && !second.isClosed()) { await second.screenshot({ path: join(artifacts, 'failure-second.png') }); await writeFile(join(artifacts, 'failure-second.html'), await second.content()) }
    throw error
  } finally {
    await writeFile(join(artifacts, 'errors.json'), JSON.stringify({ errors, warnings, requests }, null, 2))
    try { await a.close(); await b.close() } finally { await forward?.close(); await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})
