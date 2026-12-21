import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { DocumentRepository } from '../packages/editor/src/host/documents.js'
import { startWebDav } from './webdav-server.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { waitForNativeStartup } from './native-startup.js'
import { clipboardPng } from './fixtures/document-clipboard-image.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'
import type { MessageKey } from '../packages/runtime/src/i18n/index.js'
import type {} from '../vendor/harness-sandbox-policy/src/index.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('writing continues across devices while related media waits for review and survives restart', async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-sync-continuation-'))
  const root = join(directory, 'a'), other = join(directory, 'b'), remote = join(directory, 'remote')
  const profile = join(root, '.profile'), settings = join(profile, 'settings.json'), evidence = test.info().outputPath('evidence')
  for (const path of [profile, join(root, 'Notes'), join(other, 'Notes'), remote, evidence]) await mkdir(path, { recursive: true })
  await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
  const password = randomUUID(), server = await startWebDav(remote, password)
  const runtime = await createDesktopRuntime({ rootDir: other, profile: null })
  const repository = new DocumentRepository(runtime.ctx.fs, runtime.ctx.attachments, other, () => runtime.ctx.sandboxPolicy.resolve())
  const peer = repository.syncScope({ ...server.settings, enabled: false })
  const now = new Date().toISOString(), native = { format: 'rove-document', schemaVersion: 1, id: randomUUID(), title: 'Companion', createdAt: now, updatedAt: now, tags: [], properties: {},
    blocks: [{ id: 'image', type: 'image', props: { url: 'rove-file:' + encodeURIComponent('Notes/photo.png'), caption: 'Shared picture' } }] }
  const original = '# Shared writing\n\n![Picture](photo.png)\n', local = original + '\nThis device version.\n', incoming = original + '\nOther device version.\n'
  const related = '# Related writing\n\n![Picture](photo.png)\n'
  const localImage = clipboardPng([50, 80, 200]), remoteImage = clipboardPng([220, 120, 60])
  for (const [path, contents] of Object.entries({ 'shared.md': original, 'related.md': related, 'local.md': '# Local\n', 'remote.md': '# Remote\n', 'companion.rove.json': JSON.stringify(native) }))
    await writeFile(join(root, 'Notes', path), contents)
  await writeFile(join(root, 'Notes/photo.png'), clipboardPng())
  const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app: ElectronApplication | undefined, page!: Page, first = true, chinese = false
  const errors: string[] = [], consoleErrors: string[] = [], pids: number[] = []
  const label = (key: MessageKey) => chinese ? zh[key] : key
  const editor = () => page.getByRole('region', { name: label('Text editor'), exact: true })
  const controls = () => page.getByRole('region', { name: label('Synchronization settings'), exact: true })
  const comparison = () => page.getByRole('dialog', { name: label('Compare versions'), exact: true })
  const disk = (path: string, device = root) => readFile(join(device, 'Notes', path), 'utf8')
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    pids.push(app.process().pid!); page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.stack || error.message))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await waitForNativeStartup(page)
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 900)))
    if (first) await page.getByRole('button', { name: 'Hide Agent sidebar', exact: true }).click()
    await selectModule(page, 'Text editor')
    if (first) await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await page.getByRole('button', { name: 'Open view', exact: true }).click(); first = false
    const maximize = page.locator('.terminal-tabset').filter({ has: page.getByRole('button', { name: 'Pane actions for Text editor', exact: true }) }).getByRole('button', { name: 'Maximize pane', exact: true })
    if (await maximize.isVisible()) await maximize.click()
  }
  const openNote = async (path: string) => {
    const library = await documentLibrary(page)
    await library.getByRole('button').filter({ has: page.getByText('Notes/' + path, { exact: true }) }).click()
  }
  const closePanel = () => page.getByRole('button', { name: label('Close editor panel'), exact: true }).click()
  const openSync = () => editor().getByRole('button', { name: /^(Synced|Ready to sync|Synchronizing…|Sync needs attention|Review sync conflicts)$/ }).click()
  const sync = async () => {
    const button = controls().getByRole('button', { name: label('Sync now'), exact: true })
    await button.click(); await expect(button).toBeEnabled()
    await expect(controls().getByRole('status')).not.toHaveText(label('Synchronizing…'))
    await expect(controls().getByRole('alert')).toHaveCount(0)
  }
  const syncPeer = async () => { const state = await peer.run(); expect(state.phase, JSON.stringify(state)).toBe('ready') }
  try {
    await launch(); await openNote('local.md')
    await editor().getByLabel('Editor actions', { exact: true }).click()
    await editor().getByRole('button', { name: 'Editor settings', exact: true }).click()
    await page.getByRole('complementary', { name: 'Editor settings', exact: true }).locator('summary').filter({ hasText: 'Sync across devices' }).click()
    await controls().getByLabel('WebDAV folder URL', { exact: true }).fill(server.endpoint)
    await controls().getByLabel('WebDAV username', { exact: true }).fill(server.settings.username)
    await controls().getByLabel('WebDAV password', { exact: true }).fill(password)
    await controls().getByLabel('Sync interval (seconds)', { exact: true }).fill('3600')
    await controls().getByLabel('Enable synchronization', { exact: true }).check()
    await controls().getByRole('button', { name: 'Apply sync settings', exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText('Synced', { timeout: 20000 })
    await peer.configure(server.settings); await syncPeer(); await closePanel()

    await writeFile(join(root, 'Notes/shared.md'), local)
    await writeFile(join(root, 'Notes/photo.png'), localImage)
    await writeFile(join(root, 'Notes/companion.rove.json'), JSON.stringify({ ...native, title: 'Local companion' }))
    await writeFile(join(other, 'Notes/shared.md'), incoming)
    await writeFile(join(other, 'Notes/photo.png'), remoteImage)
    await writeFile(join(other, 'Notes/related.md'), related + '\nRelated remote writing.\n')
    await writeFile(join(other, 'Notes/remote.md'), '# Independently received\n')
    await syncPeer()
    await editor().getByLabel('Markdown view', { exact: true }).selectOption('source')
    const text = editor().getByRole('textbox', { name: 'Editor text', exact: true })
    await text.click(); await page.keyboard.press('Control+a')
    await app!.evaluate(({ clipboard }) => clipboard.writeText('# Independently saved\n\nWriting continues.\n'))
    await page.keyboard.press('Control+v')
    await expect.poll(() => disk('local.md')).toBe('# Independently saved\n\nWriting continues.\n')
    await openSync(); await sync()
    await expect(controls().getByRole('status')).toHaveText('Review sync conflicts')
    await expect(controls()).toContainText('Other changes synchronized: 1 sent, 1 received.')
    await expect(controls().getByRole('button', { name: 'Compare versions', exact: true })).toHaveCount(2)
    const waiting = () => controls().locator('details').filter({ has: page.locator('summary').filter({ hasText: label('{count} related files are waiting').split('{count}')[1] }) }).first()
    await expect(waiting()).not.toHaveAttribute('open')
    await waiting().locator('summary').click()
    await expect(waiting()).toContainText('Notes/companion.rove.json'); await expect(waiting()).toContainText('Notes/related.md')
    expect(await disk('remote.md')).toBe('# Independently received\n')
    expect(await disk('related.md')).toBe(related)
    expect(JSON.parse(await disk('companion.rove.json', other)).title).toBe('Companion')
    expect(await disk('shared.md')).toBe(local)
    expect(await readFile(join(root, 'Notes/photo.png'))).toEqual(localImage)
    await syncPeer(); expect(await disk('local.md', other)).toBe('# Independently saved\n\nWriting continues.\n')
    await page.screenshot({ path: join(evidence, '01-partial-exchange-dark.png') })

    await app!.close(); app = undefined; await launch(); await openSync()
    await expect(controls().getByRole('status')).toHaveText('Review sync conflicts', { timeout: 20000 })
    await expect(controls().getByRole('button', { name: 'Compare versions', exact: true })).toHaveCount(2)
    expect(await disk('shared.md')).toBe(local); expect(await disk('related.md')).toBe(related)
    expect(await disk('remote.md')).toBe('# Independently received\n')
    expect(await readFile(join(root, 'Notes/photo.png'))).toEqual(localImage)
    await writeFile(settings, JSON.stringify({ ...JSON.parse(await readFile(settings, 'utf8')), locale: { preference: 'zh' }, 'ui-theme': { preference: 'light' } }))
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN'); chinese = true
    await app!.browserWindow(page).then(window => window.evaluate(win => { win.setMinimumSize(320, 360); win.setContentSize(700, 820) }))
    await waiting().locator('summary').click()
    await expect(waiting()).toContainText('Notes/companion.rove.json')
    await expect.poll(() => controls().evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: join(evidence, '02-pending-chinese-light-narrow.png') })
    await controls().getByRole('region', { name: 'Notes/shared.md', exact: true }).getByRole('button', { name: label('Compare versions'), exact: true }).click()
    await expect(comparison().locator('[data-version=before]')).toContainText('This device version.')
    await expect(comparison().getByRole('button', { name: label('Keep both versions'), exact: true })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: join(evidence, '03-comparison-chinese-light-narrow.png') })
    await comparison().getByRole('button', { name: label('Keep both versions'), exact: true }).click()
    await expect(comparison()).toHaveCount(0)
    await expect(controls().getByRole('button', { name: label('Compare versions'), exact: true })).toHaveCount(1)
    await expect(waiting()).toContainText('Notes/shared.md')
    expect(await disk('shared.md')).toBe(local)
    await controls().getByRole('region', { name: 'Notes/photo.png', exact: true }).getByRole('button', { name: label('Compare versions'), exact: true }).click()
    await comparison().getByRole('button', { name: label('Use other version'), exact: true }).click()
    await expect(controls().getByRole('status')).toHaveText(label('Synced'))
    await expect(controls().getByRole('button', { name: label('Compare versions'), exact: true })).toHaveCount(0)
    expect(await disk('shared.md')).toBe(local)
    expect(await disk('shared (conflict 1).md')).toBe(incoming)
    expect(await readFile(join(root, 'Notes/photo.png'))).toEqual(remoteImage)
    expect(JSON.parse(await disk('companion.rove.json')).title).toBe('Local companion')
    expect(await disk('related.md')).toBe(related + '\nRelated remote writing.\n')
    await syncPeer()
    for (const path of ['shared.md', 'shared (conflict 1).md', 'companion.rove.json', 'related.md', 'local.md', 'remote.md']) expect(await disk(path, other)).toBe(await disk(path))
    expect(await readFile(join(other, 'Notes/photo.png'))).toEqual(remoteImage)
    await page.screenshot({ path: join(evidence, '04-resolved-chinese-light-narrow.png') })
    expect(errors).toEqual([]); expect(consoleErrors).toEqual([])
    expect((await page.evaluate(() => window.rove.state())).events.filter(event => event.type === 'model/request')).toEqual([])
    await writeFile(join(evidence, 'evidence.json'), JSON.stringify({ pids, serverPid: server.pid, errors, consoleErrors, nativeId: native.id, files: await Promise.all(['shared.md', 'shared (conflict 1).md', 'companion.rove.json', 'related.md', 'local.md', 'remote.md'].map(async path => ({ path, source: await disk(path) }))) }, null, 2))
  } catch (error) {
    if (page && !page.isClosed()) { await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {}); await writeFile(join(evidence, 'failure.html'), await page.content()).catch(() => {}) }
    throw error
  } finally {
    await app?.close(); await peer.dispose(); await runtime.dispose(); await server.stop(); await rm(directory, { recursive: true, force: true })
  }
})
