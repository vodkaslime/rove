import { test, expect, _electron as electron, chromium, type ElectronApplication, type Browser, type Page, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { randomUUID, createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { openSourceFile, documentLibrary } from './editor-actions.js'
import { markdownResourceHref, resourceUrl } from '../packages/editor/src/shared/markdown-resources.js'
import { DocumentCollaborationTransport } from '../packages/editor/src/client/document-collaboration-transport.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const locations = [
  { kind: 'native', sourcePath: 'Notes/shared.md' },
  { kind: 'markdown', sourcePath: 'Notes/shared.md' },
  { kind: 'markdown', sourcePath: 'readme.md' },
  { kind: 'markdown', sourcePath: 'Outside library/资料/subfolder/shared.markdown' },
] as const
for (const { kind, sourcePath } of locations) test(`${kind} desktop invitations connect independent browsers with media, roles and module lifetime${sourcePath === 'Notes/shared.md' ? '' : ': ' + sourcePath}`, async ({}, testInfo) => {
  test.setTimeout(240000)
  const temporary = await mkdtemp(join(tmpdir(), 'rove-sharing-desktop-')), root = join(temporary, 'workspace'), profile = join(temporary, 'profile'), settings = join(profile, 'settings.json')
  const evidence = testInfo.outputPath('evidence'); await mkdir(evidence, { recursive: true }); await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(profile)
  await writeFile(settings, '{}\n')
  const nativePath = 'Notes/shared.rove.json', markdownPath = sourcePath, path = kind === 'native' ? nativePath : markdownPath
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYZkAAAAASUVORK5CYII=', 'base64'), now = new Date().toISOString()
  const assetDirectory = 'Notes/assets/' + createHash('sha256').update(png).digest('hex')
  await mkdir(join(root, assetDirectory), { recursive: true }); await writeFile(join(root, assetDirectory, 'picture.png'), png)
  await writeFile(join(root, 'Notes/picture.png'), png)
  await writeFile(join(root, nativePath), JSON.stringify({ format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Shared writing', createdAt: now, updatedAt: now, tags: [], properties: {}, blocks: [
    { id: 'image', type: 'image', props: { url: resourceUrl(assetDirectory + '/picture.png'), name: 'picture.png', alt: 'Shared picture', previewWidth: 120 } },
    { id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Original paragraph.', styles: {} }] },
  ] }))
  if (markdownPath.includes('/')) await mkdir(join(root, markdownPath, '..'), { recursive: true })
  await writeFile(join(root, markdownPath), '# Shared writing\n\n![Shared picture](' + markdownResourceHref(markdownPath, 'Notes/picture.png') + ')\n\nOriginal paragraph.\n')
  await writeFile(join(root, 'private.txt'), 'PRIVATE WORKSPACE FILE')
  let app: ElectronApplication | undefined, browser: Browser | undefined, page!: Page, chinese = false
  const errors: string[] = [], t = (key: keyof typeof zh) => chinese ? zh[key] : key
  const shell = () => page.getByRole('region', { name: new RegExp('^(' + t('Document editor') + '|' + t('Text editor') + ')$') })
  const action = async (name: keyof typeof zh) => { await shell().getByLabel(new RegExp('^(' + t('Document actions') + '|' + t('Editor actions') + ')$')).click(); await shell().getByRole('button', { name: t(name), exact: true }).click() }
  const launch = async (first = false) => {
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', '--user-data-dir=' + profile, resolve('apps/desktop')], env })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); await waitForNativeStartup(page)
    if (first) {
      await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
      await selectModule(page, 'Text editor'); await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
      await page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true }).click()
    }
    await expect(shell()).toBeVisible({ timeout: 20000 })
  }
  const manager = async () => { await action('Share document'); const dialog = page.getByRole('dialog', { name: t('Share document'), exact: true }); await expect(dialog.getByRole('button', { name: t('Refresh invitations'), exact: true })).toBeEnabled(); return dialog }
  const resourceLayout = async (dialog: Locator) => {
    const list = dialog.locator('[data-sharing-resources]').first(); await expect(list).toBeVisible()
    expect(await list.evaluate(node => {
      const check = node.querySelector('input')!.getBoundingClientRect(), text = node.querySelector('label span')!.getBoundingClientRect(), bounds = node.getBoundingClientRect()
      return node.scrollWidth <= node.clientWidth + 1 && check.width <= 24 && check.height <= 24 && text.width > 100 && text.left >= check.right && text.right <= bounds.right + 1
    })).toBe(true)
  }
  const create = async (dialog: Locator, name: string, role: 'read' | 'write') => {
    const form = dialog.getByRole('region', { name: t('Create invitation'), exact: true })
    await form.getByLabel(t('Invitation name'), { exact: true }).fill(name)
    await form.getByLabel(t('Invitation access'), { exact: true }).selectOption(role)
    await expect(form.getByRole('checkbox', { name: /picture.png/ })).toBeChecked()
    await resourceLayout(dialog)
    await form.getByRole('button', { name: t('Create invitation'), exact: true }).click()
    const created = dialog.getByRole('region', { name: t('New invitation'), exact: true })
    await expect(created).toBeVisible({ timeout: 20000 })
    await expect(dialog.getByRole('button', { name: t('Refresh invitations'), exact: true })).toBeEnabled()
    const link = await created.getByRole('link').getAttribute('href'); expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/share\/#/)
    await created.getByRole('button', { name: t('Copy invitation link'), exact: true }).click()
    await expect(created.getByRole('button', { name: t('Copied'), exact: true })).toBeVisible()
    return link!
  }
  const row = (dialog: Locator, name: string) => dialog.locator('[data-invitation]').filter({ has: page.locator('summary strong', { hasText: name }) })
  const expand = async (entry: Locator) => { if (await entry.getAttribute('open') === null) await entry.locator('summary').click() }
  const read = () => readFile(join(root, path), 'utf8')
  try {
    await launch(true)
    if (kind === 'markdown') { await action('Open source editor'); await openSourceFile(page, markdownPath) }
    let dialog = await manager()
    await expect(dialog).toContainText('Document sharing is stopped')
    const writerLink = await create(dialog, 'Writer invitation', 'write'), readerLink = await create(dialog, 'Reader invitation', 'read'), origin = new URL(writerLink).origin
    await page.screenshot({ path: join(evidence, 'owner-invitations.png') })
    await dialog.getByRole('button', { name: 'Close document panel', exact: true }).click()
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--disable-gpu'] })
    const open = async (link: string) => { const context = await browser!.newContext({ viewport: { width: 1050, height: 800 } }), guest = await context.newPage(); guest.on('pageerror', error => errors.push(error.message)); guest.on('dialog', dialog => { void dialog.accept() }); await guest.goto(link); await expect(guest.locator('[data-recipient-editor]')).toBeVisible(); return guest }
    const writer = await open(writerLink), reader = await open(readerLink)
    for (const guest of [writer, reader]) await expect.poll(() => guest.locator('img[src^="blob:"]').first().evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(1)
    await expect(reader.locator('[contenteditable=true]')).toHaveCount(0)
    for (const pathname of ['/api/rove/invoke', '/api', '/rpc', '/files/private.txt', '/private.txt', '/share/source-inputs.json']) expect((await fetch(origin + pathname)).status).toBe(404)
    const ownerContent = () => shell().locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]').first()
    await ownerContent().click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Owner writing.')
    await expect.poll(read).toContain('Owner writing.')
    const guestContent = writer.locator(kind === 'native' ? '.tiptap[contenteditable=true]' : '.cm-content[contenteditable=true]')
    await expect(guestContent).toContainText('Owner writing.'); await guestContent.click(); await writer.keyboard.press('Control+End'); await writer.keyboard.insertText(' Guest writing.')
    await expect.poll(read).toContain('Guest writing.'); await expect(ownerContent()).toContainText('Guest writing.')
    await writer.keyboard.press('Control+z'); await expect.poll(read).not.toContain('Guest writing.'); expect(await read()).toContain('Owner writing.')
    await writer.keyboard.press('Control+Shift+z'); await expect.poll(read).toContain('Guest writing.')
    await expect(reader.locator('[data-recipient-editor]')).toContainText('Guest writing.')
    await reader.screenshot({ path: join(evidence, 'independent-reader.png') })
    const persisted = JSON.parse(await readFile(settings, 'utf8')), key = Object.keys(persisted).find(key => key.endsWith('-sharing'))!
    expect(persisted[key].port).toBe(Number(new URL(writerLink).port)); expect(persisted[key].host).toBe('127.0.0.1')
    for (const link of [writerLink, readerLink]) {
      const token = new URL(link).hash.slice(1)
      expect(JSON.stringify(persisted)).not.toContain(token)
      expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(token)
    }
    const continued: string[] = []
    const livePanel = async () => {
      await shell().getByRole('button', { name: 'Live editing', exact: true }).click()
      const panel = shell().getByRole('complementary', { name: 'Live editing', exact: true })
      await expect(panel).toContainText('Live editing connected')
      return panel
    }
    const closeLive = async (panel: Locator) => panel.getByRole('button', { name: kind === 'native' ? 'Close document panel' : 'Close editor panel', exact: true }).click()
    const continueWriting = async (stage: string) => {
      await closeLive(await livePanel())
      await writer.goto(writerLink); await writer.reload(); await expect(guestContent).toBeVisible()
      await ownerContent().click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText(' Owner ' + stage + '.')
      await expect(guestContent).toContainText('Owner ' + stage + '.'); await expect.poll(read).toContain('Owner ' + stage + '.')
      await guestContent.click(); await writer.keyboard.press('Control+End'); await writer.keyboard.insertText(' Guest ' + stage + '.')
      await expect(ownerContent()).toContainText('Guest ' + stage + '.'); await expect.poll(read).toContain('Guest ' + stage + '.')
      await writer.keyboard.press('Control+z'); await expect.poll(read).not.toContain('Guest ' + stage + '.'); expect(await read()).toContain('Owner ' + stage + '.')
      await writer.keyboard.press('Control+Shift+z'); await expect.poll(read).toContain('Guest ' + stage + '.')
      await expect(ownerContent()).toContainText('Guest ' + stage + '.')
      continued.push(stage)
      await page.screenshot({ path: join(evidence, 'owner-' + stage + '.png') })
    }
    await app!.close(); app = undefined; await expect(fetch(origin + '/share/')).rejects.toThrow()
    await launch(); await expect.poll(async () => { try { return (await fetch(origin + '/share/')).status } catch { return 0 } }).toBe(200)
    await reader.goto(readerLink); await reader.reload(); await expect(reader.locator('[data-recipient-editor]')).toContainText('Guest writing.')
    await continueWriting('after restart')
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await expect(page.getByRole('button', { name: 'Enable', exact: true })).toBeEnabled()
    // Clicking starts asynchronous original module disposal. Observe listener
    // closure within a bounded deadline instead of racing the click handler.
    await expect.poll(async () => { try { const response = await fetch(origin + '/share/', { signal: AbortSignal.timeout(2000) }); await response.body?.cancel(); return false } catch { return true } }, { timeout: 5000 }).toBe(true)
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect.poll(async () => { try { return (await fetch(origin + '/share/')).status } catch { return 0 } }).toBe(200)
    await continueWriting('after module restart')
    const leaving = await livePanel(); await leaving.getByRole('button', { name: 'Leave live editing', exact: true }).click(); await closeLive(leaving)
    const closeName = 'Close document ' + (kind === 'native' ? 'Shared writing' : path)
    await shell().getByRole('button', { name: closeName, exact: true }).click(); await expect(shell().getByRole('button', { name: closeName, exact: true })).toHaveCount(0)
    if (sourcePath !== 'Notes/shared.md') await openSourceFile(page, path)
    else {
      const library = await documentLibrary(page)
      await library.getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click()
    }
    await continueWriting('after reopening')
    dialog = await manager(); await expect(dialog.getByRole('region', { name: 'New invitation', exact: true })).toHaveCount(0)
    const writerRow = row(dialog, 'Writer invitation'); await expand(writerRow)
    await writerRow.getByLabel('Invitation access', { exact: true }).selectOption('read'); await writerRow.getByRole('button', { name: 'Update invitation', exact: true }).click()
    await expect(writerRow.locator('summary')).toContainText('Can read')
    await writer.goto(writerLink); await writer.reload(); await expect(writer.locator('[data-recipient-editor]')).toBeVisible(); await expect(writer.locator('[contenteditable=true]')).toHaveCount(0)
    const readerRow = row(dialog, 'Reader invitation'); await expand(readerRow)
    await readerRow.getByRole('button', { name: 'Review shared attachments', exact: true }).click()
    await readerRow.getByRole('checkbox', { name: /picture.png/ }).uncheck(); await readerRow.getByRole('button', { name: 'Apply attachment access', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Refresh invitations', exact: true })).toBeEnabled()
    const denied = await DocumentCollaborationTransport.connect(origin, new URL(readerLink).hash.slice(1))
    expect(await denied.resources()).toEqual([]); await denied.dispose()
    expect(await readFile(join(root, 'Notes/picture.png'))).toEqual(png)
    await writerRow.getByRole('button', { name: 'Revoke invitation', exact: true }).click(); await expect(writerRow.locator('summary')).toContainText('Invitation revoked')
    await writer.goto(writerLink); await writer.reload(); await expect(writer.getByRole('alert')).toContainText('unavailable, expired or revoked')
    await writerRow.getByRole('button', { name: 'Remove revoked invitation', exact: true }).click(); await expect(writerRow).toHaveCount(0)
    await dialog.locator('summary').filter({ hasText: 'Document sharing is running' }).click()
    await dialog.getByRole('button', { name: 'Stop document sharing', exact: true }).click(); await expect(dialog).toContainText('Document sharing is stopped'); await expect(fetch(origin + '/share/')).rejects.toThrow()
    await dialog.getByRole('button', { name: 'Start document sharing', exact: true }).click(); await expect(dialog).toContainText('Document sharing is running')
    const same = await DocumentCollaborationTransport.connect(origin, new URL(readerLink).hash.slice(1)); await same.dispose()
    await dialog.locator('summary').filter({ hasText: 'Document sharing is running' }).click()
    if (await readerRow.getAttribute('open') !== null) await readerRow.locator('summary').click()
    const localized = JSON.parse(await readFile(settings, 'utf8')); localized.locale = { preference: 'zh' }; localized['ui-theme'] = { preference: 'light' }; await writeFile(settings, JSON.stringify(localized)); chinese = true
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(480, 600); win.setContentSize(520, 800) }))
    dialog = page.getByRole('dialog', { name: t('Share document'), exact: true }); await expect(dialog).toBeVisible()
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await resourceLayout(dialog)
    await dialog.getByRole('button', { name: t('Close'), exact: true }).focus(); await expect(dialog.getByRole('button', { name: t('Close'), exact: true })).toBeFocused()
    await dialog.getByRole('button', { name: t('Close document panel'), exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(evidence, 'owner-chinese-light.png') })
    const finalReader = row(dialog, 'Reader invitation'); await expand(finalReader); await finalReader.getByRole('button', { name: t('Revoke invitation'), exact: true }).click()
    await reader.goto(readerLink); await reader.reload(); await expect(reader.getByRole('alert')).toContainText('unavailable, expired or revoked')
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'owner-file.txt'), await read())
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ kind, path, desktopCreated: true, ownerAndGuestWriting: true, undoRedo: true, roles: true, attachments: true, revoked: true, stablePort: persisted[key].port, restarted: true, moduleLifecycle: true, explicitStopStart: true, noStoredBearer: true, continued, mediaDigest: createHash('sha256').update(png).digest('hex'), errors }, null, 2))
  } catch (error) { if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) } throw error }
  finally { await browser?.close(); await app?.close(); await rm(temporary, { recursive: true, force: true }) }
})
