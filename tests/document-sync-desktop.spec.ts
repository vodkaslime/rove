import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { startWebDav } from './webdav-server.js'
import { selectModule } from './module-manager.js'
import { moduleAction } from './workbench-actions.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('desktop WebDAV settings, offline conflicts, local media and restart use independent document stores', async () => {
  test.setTimeout(360000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-library-sync-desktop-')), root = join(directory, 'a'), other = join(directory, 'b'), remote = join(directory, 'remote')
  const profile = join(root, '.profile'), settings = join(profile, 'settings.json'), artifacts = await mkdtemp(resolve('.artifacts/library-sync-desktop-'))
  for (const path of [profile, join(root, 'Notes'), join(other, 'Notes'), remote]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const behavior = { lockSeconds: 5, historyDelay: 2 }
  const password = randomUUID(); let server = await startWebDav(remote, password, 0, false, behavior)
  const servers = [server]
  let desktopRenewals = 0
  const serverPids = [server.pid], pids: number[] = [], bytes = clipboardPng(), hash = createHash('sha256').update(bytes).digest('hex'), asset = 'Notes/assets/' + hash + '/image.png'
  await mkdir(join(root, 'Notes/assets', hash), { recursive: true }); await writeFile(join(root, asset), bytes)
  const now = new Date().toISOString(), native = { format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Native media', createdAt: now, updatedAt: now, tags: [], properties: {},
    blocks: [{ id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(asset), caption: 'Local media' } }] }
  await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(native))
  await writeFile(join(root, 'Notes/photo.png'), bytes)
  await writeFile(join(root, 'Notes/shared.md'), '# A local note\n\nReady to synchronize.\n\n![Local image](photo.png)\n')
  const runtime = await createDesktopRuntime({ rootDir: other, profile: null }), repository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, other, () => runtime.ctx.sandboxPolicy.resolve())
  const peer = repository.syncScope({ ...server.settings, enabled: false })
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true
  const errors: string[] = [], consoleErrors: string[] = []
  const source = () => page.getByRole('region', { name: 'Text editor', exact: true })
  const text = () => source().getByRole('textbox', { name: 'Editor text', exact: true })
  const controls = () => page.getByRole('region', { name: 'Synchronization settings', exact: true })
  const disk = (path = 'Notes/shared.md') => readFile(join(root, path), 'utf8')
  const openNote = async (path: string) => {
    const library = await documentLibrary(page)
    await library.getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click()
  }
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page); await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor'); if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
  }
  const closePanel = async () => { await page.getByRole('button', { name: 'Close editor panel', exact: true }).click() }
  const openSync = async () => {
    await source().getByRole('button', { name: /^(Synced|Ready to sync|Synchronizing…|Sync needs attention|Review sync conflicts)$/ }).click()
    await expect(controls().getByRole('button', { name: 'Sync now', exact: true })).toBeVisible()
    await expect(controls().getByLabel('WebDAV folder URL', { exact: true })).not.toBeVisible()
    await expect(source().getByRole('complementary', { name: 'Attachment imports', exact: true })).toHaveCount(0)
    await expect(source().getByRole('complementary', { name: 'Sync across devices', exact: true })).toHaveCount(1)
  }
  const syncA = async () => { const button = controls().getByRole('button', { name: 'Sync now', exact: true }); await button.click(); await expect(button).toBeEnabled(); await expect(controls().getByRole('status')).not.toHaveText('Synchronizing…') }
  const syncB = async () => { const state = await peer.run(); expect(state.phase, JSON.stringify(state)).toBe('ready') }
  try {
    await launch()
    await openNote('Notes/shared.md')
    await source().getByLabel('Editor actions', { exact: true }).click(); await source().getByRole('button', { name: 'Editor settings', exact: true }).click()
    const preferences = page.getByRole('complementary', { name: 'Editor settings', exact: true })
    await preferences.locator('summary').filter({ hasText: 'Sync across devices' }).click()
    await controls().getByLabel('WebDAV folder URL', { exact: true }).fill(server.endpoint)
    await controls().getByLabel('WebDAV username', { exact: true }).fill(server.settings.username)
    await controls().getByLabel('WebDAV password', { exact: true }).fill(password)
    await controls().getByLabel('Sync interval (seconds)', { exact: true }).fill('3600')
    await controls().getByLabel('Enable synchronization', { exact: true }).check()
    await controls().getByRole('button', { name: 'Apply sync settings', exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText('Synced', { timeout: 20000 })
    await expect(controls().getByLabel('WebDAV password', { exact: true })).toHaveValue('')
    await expect(controls().getByLabel('WebDAV password', { exact: true })).toHaveAttribute('placeholder', 'Saved password; enter to replace')
    await peer.configure(server.settings); await syncB()
    expect(await readFile(join(other, asset))).toEqual(bytes)
    expect(await readFile(join(other, 'Notes/native.rove.json'))).toEqual(await readFile(join(root, 'Notes/native.rove.json')))
    await closePanel()
    await writeFile(join(other, 'Notes/shared.md'), '# From the other device\n'); await syncB()
    await openSync(); await syncA(); await closePanel()
    await expect(text()).toContainText('From the other device'); expect(await disk()).toBe('# From the other device\n')
    await page.screenshot({ path: join(artifacts, '01-connected-local-writing-dark.png') })

    const replacement = Buffer.concat([bytes, Buffer.from('remote replacement')])
    await writeFile(join(other, 'Notes/photo.png'), replacement); await syncB()
    await openSync(); await syncA()
    await controls().locator('summary').filter({ hasText: 'Preserved attachments' }).click()
    const retained = controls().locator('details').filter({ has: page.locator('summary').filter({ hasText: /^Notes\/photo\.png ·/ }) }).last()
    await retained.locator('summary').click()
    const download = join(directory, 'preserved.png')
    await app!.browserWindow(page).then(window => window.evaluate((win, path) => {
      win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path))
    }, download))
    await retained.getByRole('link', { name: 'Save preserved copy', exact: true }).click()
    await expect.poll(async () => { try { return (await readFile(download)).toString('base64') } catch { return '' } }).toBe(bytes.toString('base64'))
    await retained.getByRole('button', { name: 'Restore a copy', exact: true }).click()
    await expect(retained.getByRole('status')).toHaveText('Restored copy: Notes/photo (restored 1).png')
    expect(await readFile(join(root, 'Notes/photo (restored 1).png'))).toEqual(bytes)
    expect(await readFile(join(root, 'Notes/photo.png'))).toEqual(replacement)
    expect((await controls().boundingBox())!.height).toBeLessThan(500)
    await page.screenshot({ path: join(artifacts, '02-preserved-attachment-dark.png') })
    await closePanel()

    const port = server.port; await server.stop()
    await text().fill('# Written on this device offline\n'); await expect.poll(() => disk()).toBe('# Written on this device offline\n')
    await openSync(); await syncA(); await expect(controls().getByRole('alert')).toContainText('Cannot reach WebDAV')
    await writeFile(join(other, 'Notes/shared.md'), '# Written on the other device offline\n')
    server = await startWebDav(remote, password, port, false, behavior); servers.push(server); serverPids.push(server.pid); await syncB()
    await syncA(); await expect(controls().getByRole('status')).toHaveText('Review sync conflicts')
    await controls().getByRole('button', { name: 'Compare versions', exact: true }).click()
    const comparison = () => page.getByRole('dialog', { name: 'Compare versions', exact: true })
    await expect(comparison().locator('[data-version=before]')).toContainText('Written on this device offline')
    await expect(comparison().locator('[data-version=after]')).toContainText('Written on the other device offline')
    await expect(comparison().locator('[data-version=before]')).toBeInViewport({ ratio: 1 })
    await expect(comparison().locator('[data-version=after]')).toBeInViewport({ ratio: 1 })
    await expect(comparison().getByRole('button', { name: 'Keep both versions', exact: true })).toBeInViewport({ ratio: 1 })
    await expect(comparison().locator('[contenteditable=true]')).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '03-offline-conflict-dark.png') })
    const beforePublication = server.events.length
    await comparison().getByRole('button', { name: 'Keep both versions', exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText('Synced')
    desktopRenewals = server.events.slice(beforePublication).filter(event => event.refresh && event.phase === 'response' && event.status === 200).length
    expect(desktopRenewals).toBeGreaterThan(0)
    await expect(controls()).toContainText('Other version saved as Notes/shared (conflict 1).md')
    await expect.poll(() => disk()).toBe('# Written on this device offline\n')
    expect(await disk('Notes/shared (conflict 1).md')).toBe('# Written on the other device offline\n')
    await syncB(); expect(await readFile(join(other, 'Notes/shared (conflict 1).md'), 'utf8')).toBe('# Written on the other device offline\n')
    await closePanel(); await expect(text()).toContainText('Written on this device offline')
    await openNote('Notes/shared (conflict 1).md')
    await expect(text()).toContainText('Written on the other device offline')
    await openNote('Notes/shared.md')
    await expect(text()).toContainText('Written on this device offline')
    // Rich comparisons must use each version's bytes at the same workspace path.
    const otherImage = clipboardPng([210, 110, 50]), latestImage = clipboardPng([60, 90, 210])
    const rich = (title: string, local: boolean) => ({ ...native, title, tags: [local ? 'local' : 'remote'], properties: { rating: local ? 1 : 2 }, blocks: [
      { id: 'paragraph', type: 'paragraph', content: [{ type: 'text', text: 'Formatted comparison', styles: local ? { bold: true } : { italic: true } }] },
      { id: 'image-download', type: 'file', props: { url: 'rove-file:' + encodeURIComponent('Notes/photo.png'), name: 'photo.png', showPreview: false } },
      { id: 'shared-image', type: 'image', props: { url: 'rove-file:' + encodeURIComponent('Notes/photo.png'), name: 'photo.png', caption: local ? 'Local picture' : 'Remote picture' } },
    ] })
    await writeFile(join(root, 'Notes/native.rove.json'), JSON.stringify(rich('This device rich note', true)))
    await writeFile(join(other, 'Notes/native.rove.json'), JSON.stringify(rich('Other device rich note', false)))
    await writeFile(join(other, 'Notes/photo.png'), otherImage); await syncB()
    await openSync(); await syncA()
    await controls().getByRole('button', { name: 'Compare versions', exact: true }).click()
    await expect(comparison().locator('[data-version=before] strong')).toContainText('Formatted comparison')
    await expect(comparison().locator('[data-version=after] em')).toContainText('Formatted comparison')
    await expect(comparison().locator('[data-version=before]')).toContainText('rating1')
    await expect(comparison().locator('[data-version=after]')).toContainText('rating2')
    const imageColor = async (version: string) => comparison().locator(`[data-version=${version}] [data-id=shared-image] img`).evaluate(image => {
      const img = image as HTMLImageElement
      if (!img.complete || img.naturalWidth !== 160 || !img.src.startsWith('blob:')) return []
      const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1
      const context = canvas.getContext('2d')!; context.drawImage(img, 0, 0)
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
    })
    const comparedDownload = async (version: string, bytes: Buffer) => {
      const path = join(directory, version + '-compared.png')
      await app!.browserWindow(page).then(window => window.evaluate((win, path) => {
        win.webContents.session.once('will-download', (_event: unknown, item: { setSavePath(path: string): void }) => item.setSavePath(path))
      }, path))
      await comparison().locator(`[data-version=${version}]`).getByRole('link', { name: 'Save attachment copy', exact: true }).click()
      await expect.poll(async () => { try { return (await readFile(path)).toString('base64') } catch { return '' } }).toBe(bytes.toString('base64'))
    }
    await expect.poll(() => imageColor('before')).toEqual([20, 180, 100])
    await expect.poll(() => imageColor('after')).toEqual([210, 110, 50])
    await comparedDownload('before', replacement); await comparedDownload('after', otherImage)
    await expect(comparison().locator('[data-history-kind=changed]')).not.toHaveCount(0)
    await expect(comparison().locator('[contenteditable=true]')).toHaveCount(0)
    await page.screenshot({ path: join(artifacts, '05-native-media-comparison-dark.png') })
    await comparison().locator('summary').filter({ hasText: 'Complete saved source' }).click()
    await expect(comparison().locator('pre').first()).toContainText('This device rich note')
    await expect(comparison().locator('pre').last()).toContainText('Other device rich note')
    await comparison().locator('summary').filter({ hasText: 'Complete saved source' }).click()
    await writeFile(join(other, 'Notes/photo.png'), latestImage); await syncB()
    expect(await imageColor('after')).toEqual([210, 110, 50])
    await comparison().getByRole('button', { name: 'Use other version', exact: true }).click()
    await expect(comparison().getByRole('alert')).toContainText('The synchronization versions changed.')
    expect(JSON.parse(await disk('Notes/native.rove.json')).title).toBe('This device rich note')
    await comparison().getByRole('button', { name: 'Refresh comparison', exact: true }).click()
    await expect.poll(() => imageColor('after')).toEqual([60, 90, 210])
    const beforeLocale = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...beforeLocale, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(520, 780) }))
    const narrowComparison = page.getByRole('dialog', { name: zh['Compare versions'], exact: true })
    await expect(narrowComparison.locator('[data-version=before]')).toBeVisible()
    await expect(narrowComparison.locator('[data-version=after]')).not.toBeVisible()
    await narrowComparison.getByRole('button', { name: zh['Other devices'], exact: true }).click()
    await expect(narrowComparison.locator('[data-version=after]')).toBeVisible()
    await expect.poll(() => narrowComparison.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await expect(narrowComparison.getByRole('button', { name: zh['Use other version'], exact: true })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: join(artifacts, '06-native-media-comparison-chinese-light-narrow.png') })
    await page.keyboard.press('Escape'); await expect(narrowComparison).toHaveCount(0)
    await expect(page.getByRole('button', { name: zh['Compare versions'], exact: true })).toBeFocused()
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'en' }, 'ui-theme': { preference: 'dark' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', /^en/)
    await app!.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 900)))
    await controls().getByRole('button', { name: 'Compare versions', exact: true }).click()
    await comparison().getByRole('button', { name: 'Use other version', exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText('Synced')
    expect(JSON.parse(await disk('Notes/native.rove.json')).title).toBe('Other device rich note')
    expect(await readFile(join(root, 'Notes/photo.png'))).toEqual(latestImage)
    await closePanel()
    await selectModule(page, 'Text editor'); await moduleAction(page, page.getByRole('article', { name: 'Installed module @rove/editor', exact: true }), 'Disable')
    await page.getByRole('button', { name: 'Enable', exact: true }).click(); await page.getByRole('button', { name: 'Open view', exact: true }).click()
    await expect(text()).toContainText('Written on this device offline')
    await app!.close(); app = undefined; await launch()
    await expect(text()).toContainText('Written on this device offline')
    await openSync(); await controls().locator('summary').filter({ hasText: 'Connection settings' }).click()
    await expect(controls().getByLabel('Enable synchronization', { exact: true })).toBeChecked()
    await expect(controls().getByLabel('WebDAV password', { exact: true })).toHaveValue('')
    await expect(controls().getByRole('status')).toHaveText('Synced', { timeout: 20000 })
    const saved = JSON.parse(await readFile(settings, 'utf8'))
    await writeFile(settings, JSON.stringify({ ...saved, locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(720, 780) }))
    const localized = page.getByRole('complementary', { name: zh['Sync across devices'], exact: true })
    await expect(localized.getByLabel(zh['WebDAV folder URL'], { exact: true })).toHaveValue(server.endpoint)
    await expect.poll(() => localized.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(artifacts, '04-sync-settings-chinese-light-narrow.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(artifacts, 'server-events.json'), JSON.stringify(servers.flatMap(instance => instance.events), null, 2))
    await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ pids, serverPids, native: native.id, mediaHash: hash, desktopRenewals, errors, consoleErrors, viewport: await page.evaluate(() => ({ width: innerWidth, height: innerHeight })) }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => {}); await writeFile(join(artifacts, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await app?.close(); await peer.dispose(); await runtime.dispose(); await server.stop(); await rm(directory, { recursive: true, force: true })
  }
})
