import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { remoteNetworkForward } from './remote-network-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule } from './module-manager.js'
import { documentLibrary } from './editor-actions.js'
import { openWorkspacePicker } from './workbench-actions.js'
import { note, paragraph } from './native-document-fixture.js'
import type { NoteDocument } from '../packages/editor/src/shared/document.js'
import { en } from '../packages/runtime/src/i18n/en.js'

const require = createRequire(resolve('apps/desktop/package.json')), run = promisify(execFile)

for (const shared of [false, true]) for (const format of ['native', 'markdown'] as const) test(`${format}${shared ? ' invited' : ''} disconnected live drafts survive Client and Host crashes with reviewed peer changes`, async () => {
  test.setTimeout(240000)
  const directory = await mkdtemp(join(tmpdir(), 'rove-live-recovery-')), root = join(directory, 'workspace'), evidence = test.info().outputPath('evidence')
  await mkdir(join(root, 'Notes'), { recursive: true }); await mkdir(evidence, { recursive: true })
  const path = 'Notes/shared.' + (format === 'native' ? 'rove.json' : 'md')
  const native = note([paragraph('first', 'First passage'), paragraph('last', 'Last passage'),
    { id: 'opaque', type: 'provider.unavailable', props: { payload: { preserved: ['保留', true, null] } } }])
  const media = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#27d5d0"/></svg>'
  const mediaPath = 'Notes/assets/' + createHash('sha256').update(media).digest('hex') + '/recovery.svg'
  await mkdir(join(root, mediaPath, '..'), { recursive: true }); await writeFile(join(root, mediaPath), media)
  native.blocks.push({ id: 'image', type: 'image', props: { url: 'rove-asset:' + encodeURIComponent(mediaPath) + '#' + encodeURIComponent('image/svg+xml'), alt: 'Recovery image', previewWidth: 160 } })
  const markdown = '\ufeff# Shared\r\n\nFirst passage\r\n\nLast passage\r\n'
  await writeFile(join(root, path), format === 'native' ? JSON.stringify(native) : markdown)
  const applications = new Set<ElectronApplication>(), errors: string[] = [], pids: number[] = []
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined, network: Awaited<ReturnType<typeof remoteNetworkForward>> | undefined
  const editor = (page: Page) => page.getByRole('region', { name: /^(Document editor|Text editor)$/ })
  const canvas = (page: Page) => format === 'native' ? editor(page).locator('.bn-editor').first() : editor(page).getByRole('textbox', { name: en['Editor text'], exact: true })
  const block = (page: Page, id: string) => canvas(page).locator(`[data-id="${id}"] .bn-inline-content`).first()
  const live = (page: Page) => editor(page).getByRole('complementary', { name: en['Live editing'], exact: true })
  const read = () => readFile(join(root, path), 'utf8')
  const stored = (page: Page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage)
    .filter(key => key.startsWith('rove.documents.pending.v2.') || key.startsWith('rove.editor.draft.v1.')).map(key => [key, localStorage.getItem(key)])))
  const launch = async (name: string, loginUrl: string, saved?: string) => {
    const profile = join(directory, name), workspace = join(profile, 'workspace'), settings = join(profile, 'settings.json')
    await mkdir(workspace, { recursive: true })
    if (!saved) await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const env = { ...process.env, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace, ROVE_SETTINGS_PATH: settings, ROVE_DATA_HOME: join(profile, 'data'), ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_CONFIG', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key as keyof typeof env]
    const app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    applications.add(app); pids.push(app.process().pid!)
    const local = await app.firstWindow(); await waitForNativeStartup(local); await openWorkspacePicker(local)
    await local.getByRole('button', { name: en['Connect to Host'], exact: true }).click()
    const dialog = local.getByRole('dialog', { name: en['Connect to Host'], exact: true })
    if (saved) await dialog.getByLabel(en['Saved connection'], { exact: true }).selectOption(saved)
    await dialog.getByLabel(en['Host sign-in URL'], { exact: true }).fill(loginUrl)
    const opening = app.waitForEvent('window'); await dialog.getByRole('button', { name: en['Connect'], exact: true }).click()
    const page = await opening; page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('button', { name: en['Modules'], exact: true })).toBeVisible({ timeout: 45000 })
    await app.browserWindow(page).then(window => window.evaluate(win => win.setContentSize(1400, 920)))
    const hide = page.getByRole('button', { name: en['Hide Agent sidebar'], exact: true }); if (await hide.isVisible()) await hide.click()
    return { app, page }
  }
  const open = async (page: Page) => {
    await selectModule(page, en['Text editor'])
    const enable = page.getByRole('button', { name: en['Enable'], exact: true }); if (await enable.isVisible()) await enable.click()
    await page.getByRole('button', { name: en['Open view'], exact: true }).click()
    const nav = await documentLibrary(page)
    await nav.getByRole('button').filter({ has: page.getByText(path, { exact: true }) }).click()
    if (format === 'markdown') await editor(page).getByLabel(en['Markdown view'], { exact: true }).selectOption('source')
    await expect(canvas(page)).toBeVisible()
  }
  const showLive = async (page: Page) => {
    if (await live(page).isVisible()) return
    const actions = editor(page).getByLabel(en['Editor actions'], { exact: true })
    await (await actions.count() ? actions : editor(page).getByLabel(en['Document actions'], { exact: true })).click()
    await editor(page).getByRole('button', { name: en['Live editing'], exact: true }).first().click()
  }
  const joinLive = async (page: Page) => {
    await showLive(page)
    const leave = live(page).getByRole('button', { name: en['Leave live editing'], exact: true })
    if (await leave.isVisible()) {
      await leave.click()
      const compare = editor(page).getByRole('button', { name: en[format === 'native' ? 'Review disk version' : 'Compare file versions'], exact: true })
      await expect.poll(async () => await compare.isVisible() || await live(page).getByRole('button', { name: en['Join live editing'], exact: true }).isEnabled()).toBe(true)
      if (await compare.isVisible()) {
        await compare.click()
        const dialog = page.getByRole('dialog', { name: en[format === 'native' ? 'Compare external changes' : 'Compare file versions'], exact: true })
        await dialog.getByRole('button', { name: en[format === 'native' ? 'Apply merge' : 'Merge file changes'], exact: true }).click()
        await expect(dialog).toHaveCount(0)
      }
    }
    await live(page).getByRole('button', { name: en['Join live editing'], exact: true }).click()
    await expect(live(page)).toContainText(en['Live editing connected'])
    await live(page).getByRole('button', { name: en[format === 'native' ? 'Close document panel' : 'Close editor panel'], exact: true }).click()
  }
  const type = async (page: Page, side: 'first' | 'last', value: string) => {
    if (format === 'native') { await block(page, side).click(); await page.keyboard.press('End') }
    else {
      await canvas(page).click(); await page.keyboard.press(side === 'first' ? 'Control+Home' : 'Control+End')
      if (side === 'first') { await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End') }
    }
    await page.keyboard.insertText(value)
  }
  const review = async (page: Page, suffix: string) => {
    const name = format === 'native' ? 'Review disk version' : 'Compare file versions'
    await editor(page).getByRole('button', { name: en[name], exact: true }).click()
    const dialog = page.getByRole('dialog', { name: en[format === 'native' ? 'Compare external changes' : 'Compare file versions'], exact: true })
    if (format === 'native') {
      await expect(dialog).toContainText(en['These changes can be combined without conflicts.'])
      await dialog.getByText(en['Merged preview'], { exact: true }).click()
      await expect(dialog).toContainText('local-' + suffix); await expect(dialog).toContainText('peer-' + suffix)
    } else {
      await expect(dialog.getByLabel(en['Your file version'], { exact: true })).toHaveValue(new RegExp('local-' + suffix))
      await expect(dialog.getByLabel(en['Disk file version'], { exact: true })).toHaveValue(new RegExp('peer-' + suffix))
    }
    await page.screenshot({ path: join(evidence, `compare-${suffix}.png`), mask: [page.getByLabel(en['Host sign-in URL'], { exact: true })] })
    await dialog.getByRole('button', { name: en[format === 'native' ? 'Apply merge' : 'Merge file changes'], exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect.poll(read).toContain('local-' + suffix); await expect.poll(read).toContain('peer-' + suffix)
  }
  const kill = async (app: ElectronApplication) => {
    const child = app.process(), pid = child.pid!, table = (await run('ps', ['-eo', 'pid=,ppid='])).stdout.trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    const owned = new Set([pid])
    for (let count = -1; count !== owned.size;) { count = owned.size; for (const [id, parent] of table) if (owned.has(parent!)) owned.add(id!) }
    const closed = app.waitForEvent('close'); child.kill('SIGKILL')
    for (const id of owned) if (id !== pid) { try { process.kill(id, 'SIGKILL') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error } }
    await closed; applications.delete(app)
    expect(child.signalCode).toBe('SIGKILL')
    await writeFile(join(evidence, 'client-termination.json'), JSON.stringify({ pid, owned: [...owned], signal: child.signalCode }, null, 2))
  }
  try {
    host = await remoteWorkspaceHost(root); network = await remoteNetworkForward(host.loginUrl)
    let a = await launch('first', network.loginUrl(host.loginUrl)); const b = await launch('second', host.loginUrl)
    for (const { page } of [a, b]) {
      await open(page)
      if (shared && page === a.page) {
        await editor(page).getByLabel(en[format === 'native' ? 'Document actions' : 'Editor actions'], { exact: true }).click()
        await editor(page).getByRole('button', { name: en['Share document'], exact: true }).click()
        const sharing = page.getByRole('dialog', { name: en['Share document'], exact: true })
        const form = sharing.getByRole('region', { name: en['Create invitation'], exact: true })
        await form.getByLabel(en['Invitation name'], { exact: true }).fill('Recovery invitation')
        await form.getByRole('button', { name: en['Create invitation'], exact: true }).click()
        await expect(sharing.getByRole('region', { name: en['New invitation'], exact: true })).toBeVisible()
        await sharing.getByRole('button', { name: en['Close document panel'], exact: true }).click()
      }
      await joinLive(page)
      if (format === 'native') await expect(canvas(page).locator('[data-id="image"] img')).toHaveJSProperty('naturalWidth', 80)
    }
    await a.page.getByRole('button', { name: en['Remote connection'], exact: true }).click()
    const connection = a.page.getByRole('dialog', { name: en['Remote connection'], exact: true })
    await connection.getByLabel(en['Connection name'], { exact: true }).fill('Live draft recovery')
    await connection.getByRole('button', { name: en['Save connection'], exact: true }).click()
    await expect(connection).toContainText(en['Connection saved.'])
    await connection.getByRole('button', { name: en['Close'], exact: true }).click()
    const saved = (await a.page.evaluate(() => window.rove.connections.list())).connections[0]!.id
    network.freeze()
    await type(a.page, 'first', ' local-client')
    if (format === 'native') await editor(a.page).getByLabel(en['Document title'], { exact: true }).fill('Recovered local title')
    await expect.poll(() => network!.stalled()).toBeGreaterThan(0)
    expect(JSON.stringify(await stored(a.page))).toContain('local-client')
    expect(await read()).not.toContain('local-client')
    await type(b.page, 'last', ' peer-client'); await expect.poll(read).toContain('peer-client')
    await writeFile(join(evidence, 'pending-before-client-crash.json'), JSON.stringify(await stored(a.page), null, 2))
    await kill(a.app); network.available(true)
    a = await launch('first', network.loginUrl(host.loginUrl), saved); await open(a.page)
    await expect(canvas(a.page)).toContainText('local-client'); expect(await read()).not.toContain('local-client')
    await review(a.page, 'client')
    if (format === 'native') {
      const current = JSON.parse(await read()) as NoteDocument
      expect(current.title).toBe('Recovered local title'); expect(current.blocks.slice(2)).toEqual(native.blocks.slice(2))
      await expect(canvas(a.page).locator('[data-id="image"] img')).toHaveJSProperty('naturalWidth', 80)
    } else expect(await read()).toBe(markdown.replace('First passage', 'First passage local-client') + ' peer-client')
    await a.page.screenshot({ path: join(evidence, 'client-recovered.png') })
    for (const { page } of [a, b]) await joinLive(page)
    network.freeze()
    await type(a.page, 'first', ' local-host')
    if (format === 'native') await editor(a.page).getByLabel(en['Document title'], { exact: true }).fill('Title before Host crash')
    expect(JSON.stringify(await stored(a.page))).toContain('local-host')
    await type(b.page, 'last', ' peer-host'); await expect.poll(read).toContain('peer-host')
    expect(await read()).not.toContain('local-host')
    await writeFile(join(evidence, 'pending-before-host-crash.json'), JSON.stringify(await stored(a.page), null, 2))
    await host.crash(); network.available(false)
    for (const { page } of [a, b]) await expect(page.getByRole('region', { name: en['Remote connection recovery'], exact: true })).toBeVisible()
    host = await remoteWorkspaceHost(root)
    for (const { page } of [a, b]) {
      const reconnect = page.getByRole('region', { name: en['Remote connection recovery'], exact: true })
      await reconnect.getByLabel(en['Host sign-in URL'], { exact: true }).fill(host.loginUrl)
      await reconnect.getByRole('button', { name: en['Reconnect'], exact: true }).click()
      await expect(page.getByRole('button', { name: en['Modules'], exact: true })).toBeVisible({ timeout: 30000 })
      await open(page)
    }
    await expect(canvas(a.page)).toContainText('local-host'); expect(await read()).not.toContain('local-host')
    await showLive(a.page)
    const leave = live(a.page).getByRole('button', { name: en['Leave live editing'], exact: true })
    if (await leave.isVisible()) await leave.click()
    await review(a.page, 'host')
    for (const { page } of [a, b]) await joinLive(page)
    await type(a.page, 'first', ' continued'); await expect(canvas(b.page)).toContainText('continued'); await expect.poll(read).toContain('continued')
    const final = await read()
    for (const marker of ['local-client', 'peer-client', 'local-host', 'peer-host', 'continued']) expect(final.split(marker).length - 1).toBe(1)
    if (format === 'native') {
      const current = JSON.parse(final) as NoteDocument
      expect(current.title).toBe('Title before Host crash'); expect(current.blocks.slice(2)).toEqual(native.blocks.slice(2))
      expect(current.tags).toEqual(native.tags); expect(current.properties).toEqual(native.properties)
      expect(await readFile(join(root, mediaPath), 'utf8')).toBe(media)
      await expect(canvas(a.page).locator('[data-id="image"] img')).toHaveJSProperty('naturalWidth', 80)
    } else expect(final).toBe(markdown.replace('First passage', 'First passage local-client local-host continued') + ' peer-client peer-host')
    await a.page.screenshot({ path: join(evidence, 'host-recovered.png') })
    expect(errors).toEqual([])
    await writeFile(join(evidence, 'result.json'), JSON.stringify({ format, shared, pids, recovered: await read(), pageErrors: errors }, null, 2))
  } catch (error) {
    for (const [index, app] of [...applications].entries()) for (const [window, page] of app.windows().entries()) {
      await page.screenshot({ path: join(evidence, `failure-${index}-${window}.png`), mask: [page.locator('input')] }).catch(() => {})
      if (await editor(page).count()) await writeFile(join(evidence, `failure-editor-${index}-${window}.txt`), await editor(page).innerText())
    }
    throw error
  } finally {
    await network?.close()
    for (const app of applications) await app.close().catch(() => {})
    await host?.stop(); await rm(directory, { recursive: true, force: true })
  }
})
