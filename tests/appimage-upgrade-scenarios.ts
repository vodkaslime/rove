import { test, expect, _electron as electron, chromium, type Browser, type ElectronApplication, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer as httpsServer } from 'node:https'
import { createServer as tcpServer } from 'node:net'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { openModules } from './module-manager.js'
import { retainPredecessorPreferences, verifyUpgradedCapabilities, verifyUpgradedDeletion } from './release-capabilities.js'
import { retainUpgradeWindow, releaseProjectPage, verifyUpgradeWindow } from './release-window-state.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const targetVersion: string = require('./package.json').version
const sharp = createRequire(resolve('vendor/harness-attachment-local/package.json'))('sharp') as typeof import('../vendor/harness-attachment-local/node_modules/sharp/lib/index.js')
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const packageName = '@rove-example/appimage-counter'
const digest = async (path: string) => {
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return hash.digest('hex')
}

export function appImageUpgradeScenarios(multipleWindows = false) {
for (const profileMode of ['default', 'custom'] as const) test(`a real AppImage release replaces its executable, automatically relaunches and retains usable user work (${multipleWindows ? 'two windows; ' : ''}${profileMode} native profile)`, async () => {
  const previous = multipleWindows ? process.env.ROVE_TEST_PREVIOUS_WINDOW_APPIMAGE : process.env.ROVE_TEST_PREVIOUS_APPIMAGE, candidate = process.env.ROVE_TEST_APPIMAGE
  test.skip(!previous || !candidate, 'Select actual predecessor and candidate AppImage artifacts')
  test.skip(process.platform !== 'linux')
  test.setTimeout(600_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-appimage-upgrade-'))
  const workspace = join(root, 'workspace'), executable = join(root, 'Rove.AppImage')
  const customProfile = profileMode === 'custom' ? join(root, 'native profile with spaces Ω') : undefined
  const defaultProfile = join(root, 'config/@rove/desktop')
  const untouchedSettings = '{"unrelatedDefaultProfile":"Keep this exact file"}\n'
  if (customProfile) {
    await mkdir(defaultProfile, { recursive: true })
    await writeFile(join(defaultProfile, 'settings.json'), untouchedSettings)
  }
  const artifacts = resolve(process.env.ROVE_TEST_APPIMAGE_UPGRADE_ARTIFACTS ?? '.artifacts/appimage-upgrade', ...(multipleWindows ? ['multiple-windows'] : []), profileMode === 'default' ? 'journey' : 'custom-profile')
  await mkdir(workspace); await mkdir(artifacts, { recursive: true })
  await cp(resolve(previous!), executable)
  const targetImage = resolve(candidate!)
  const metadata = resolve(process.env.ROVE_TEST_UPDATE_METADATA ?? join(dirname(targetImage), 'alpha-linux.yml'))
  const targetHash = await digest(targetImage), predecessorHash = await digest(executable)
  const targetSize = (await stat(targetImage)).size
  expect(targetHash).not.toBe(predecessorHash)
  await promisify(execFile)('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(root, 'key.pem'), '-out', join(root, 'cert.pem'), '-days', '1', '-subj', '/CN=127.0.0.1'])
  const deliveries: Array<{ path: string; range?: string; status: number }> = []
  const server = httpsServer({ key: await readFile(join(root, 'key.pem')), cert: await readFile(join(root, 'cert.pem')) }, async (request, response) => {
    const path = decodeURIComponent(new URL(request.url!, 'https://localhost').pathname).split('/').at(-1)!
    if (path === basename(metadata)) {
      deliveries.push({ path, status: 200 }); response.writeHead(200, { 'Content-Type': 'text/yaml' }).end(await readFile(metadata)); return
    }
    if (path !== basename(targetImage)) { response.writeHead(404).end(); return }
    const range = request.headers.range
    const match = range?.match(/^bytes=(\d+)-(\d*)$/)
    if (range && !match) { deliveries.push({ path, range, status: 416 }); response.writeHead(416).end(); return }
    const start = match ? Number(match[1]) : 0, end = match?.[2] ? Number(match[2]) : targetSize - 1
    if (start > end || end >= targetSize) { response.writeHead(416).end(); return }
    const status = range ? 206 : 200
    deliveries.push({ path, range, status })
    response.writeHead(status, { 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', ...(range ? { 'Content-Range': `bytes ${start}-${end}/${targetSize}` } : {}) })
    const stream = createReadStream(targetImage, { start, end })
    response.once('close', () => stream.destroy())
    stream.on('error', error => response.destroy(error)).pipe(response)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const origin = `https://127.0.0.1:${(server.address() as { port: number }).port}/`
  const portOwner = tcpServer()
  await new Promise<void>(done => portOwner.listen(0, '127.0.0.1', done))
  const debugPort = (portOwner.address() as { port: number }).port
  await new Promise<void>(done => portOwner.close(() => done()))
  const model = await planningFixture()
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)),
    APPIMAGE_EXTRACT_AND_RUN: '1', XDG_CONFIG_HOME: join(root, 'config'), XDG_CACHE_HOME: join(root, 'cache'), ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', 'NODE_PATH', 'APPIMAGE', 'APPDIR', 'APPIMAGE_SILENT_INSTALL', 'ROVE_API_KEY', 'ROVE_BASE_URL', 'ROVE_IMAGE_INPUT', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
  for (const [name, label] of [['update-counter', 'Saved update counter'], ['export-counter', 'Installed update counter']]) {
    const directory = join(workspace, '.rove/modules', name!)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name, version: '1.0.0', description: label, entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
    await writeFile(join(directory, 'index.js'), 'let count = 0; harness.handle("increment", () => ++count); return () => {}')
    await writeFile(join(directory, 'client.js'), `return { inject: ['slots'], apply(ctx) {
      ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: ${JSON.stringify(label)}, label: ${JSON.stringify(label)} }, function Counter() {
        const [count, setCount] = React.useState(0); return React.createElement('section', { 'aria-label': ${JSON.stringify(label)} },
          React.createElement('output', null, String(count)), React.createElement('button', { onClick: async () => setCount(await host.call('increment')) }, 'Increment'));
      }));
    } }`)
  }
  let app: ElectronApplication | undefined, browser: Browser | undefined, page: Page | undefined
  let stderr = '', data = '', oldVersion = '', oldPid = 0, newPid = 0
  let passed = false
  const spawned = join(root, 'relaunch.json')
  const dialogs = join(root, 'update-dialogs.jsonl')
  try {
    app = await electron.launch({ executablePath: executable, args: ['--disable-gpu', ...(customProfile ? [`--user-data-dir=${customProfile}`] : [])], chromiumSandbox: true, cwd: workspace, env, timeout: 90_000 })
    app.process().stderr?.on('data', chunk => { stderr += chunk.toString() })
    const facts = await app.evaluate(({ app }) => ({ version: app.getVersion(), data: app.getPath('userData'), packaged: app.isPackaged, image: process.env.APPIMAGE, pid: process.pid }))
    expect(facts.packaged).toBe(true); expect(facts.image).toBe(executable); expect(facts.data.startsWith(root + '/')).toBe(true)
    expect(facts.data).toBe(customProfile ?? defaultProfile)
    expect(facts.version).not.toBe(targetVersion)
    data = facts.data; oldVersion = facts.version; oldPid = facts.pid
    page = await app.firstWindow()
    await waitForNativeStartup(page, 120_000)
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(async endpoint => {
      const profiles = await window.rove.model.profiles()
      const saved = await window.rove.model.save({ revision: profiles.revision, name: 'AppImage update model', provider: 'openai', model: 'appimage-update', imageInput: true, endpoint, key: { action: 'remove' } })
      await window.rove.model.select(saved.id, saved.snapshot.revision)
    }, model.endpoint)
    const savedProfile = (await page.evaluate(() => window.rove.model.profiles())).active.profile
    const predecessorDeletion = await retainPredecessorPreferences(page)
    await input(page).fill('Keep this conversation during the actual update.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => model.requests.length).toBe(1)
    await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    const session = (await page.evaluate(() => window.rove.state())).sessionId

    const archive = join(root, 'installed-counter.tgz')
    await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, archive)
    await page.evaluate(async name => {
      const source = await window.rove.modules.inspect('export-counter')
      await window.rove.modules.export('export-counter', source.digest, { name, version: '1.0.0' })
      await window.rove.modules.remove('export-counter')
    }, packageName)
    const pluginHash = await digest(archive)
    const opened = app.waitForEvent('window')
    await app.evaluate(({ Menu, dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
      Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click()
    }, archive)
    const manager = await opened
    await manager.getByRole('button', { name: 'Install from file…', exact: true }).click()
    await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 180_000 })
    await manager.close(); await rm(archive)
    await openModules(page)
    await page.getByRole('article', { name: /^(?:Saved|Project) module update-counter$/, exact: true }).getByRole('button', { name: 'Review source', exact: true }).click()
    await page.getByRole('dialog', { name: 'Review module', exact: true }).getByRole('button', { name: 'Run and start with workspace', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Saved update counter' }).locator('output')).toHaveText('0')
    await page.getByRole('button', { name: 'Close modules', exact: true }).click()
    const moduleSource = await page.evaluate(() => window.rove.modules.inspect('update-counter'))
    const terminal = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    const terminalPidFile = join(root, 'terminal.pid')
    await page.evaluate(({ id, file }) => window.rove.terminal.write(id, `printf '%s' "$$" > '${file}'; printf '\\033[2J\\033[HAPPIMAGE_RETAINED_OUTPUT\\n'\n`), { id: terminal, file: terminalPidFile })
    await expect.poll(() => readFile(terminalPidFile, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })).toMatch(/^\d+$/)
    await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toMatch(/(?:^|\n)APPIMAGE_RETAINED_OUTPUT(?:\r?\n|$)/)
    const terminalPid = Number(await readFile(terminalPidFile, 'utf8'))
    await page.getByRole('button', { name: 'Save layout', exact: true }).click()
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    const savedLayout = (await page.evaluate(() => window.rove.layout.read())).layout
    await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
    const image = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#467b71' } }).png().toBuffer()
    const binary = Buffer.from([0, 255, 13, 10, 128, 65, 0, 42])
    await page.getByLabel('Choose images or files', { exact: true }).setInputFiles([
      { name: 'update.png', mimeType: 'image/png', buffer: image },
      { name: 'update-α.bin', mimeType: 'application/octet-stream', buffer: binary },
    ])
    await input(page).fill('Keep this exact unsent AppImage draft.')
    await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
    const requestsBeforeUpdate = model.allRequests.length
    await page.screenshot({ path: join(artifacts, 'before.png') })
    let secondWindow = multipleWindows ? await retainUpgradeWindow(page, join(root, 'second-workspace')) : undefined
    expect(model.allRequests).toHaveLength(requestsBeforeUpdate)

    await app.evaluate(async ({ app, dialog, session }, options) => {
      const { createRequire } = process.getBuiltinModule('node:module') as typeof import('node:module')
      const fs = process.getBuiltinModule('node:fs') as typeof import('node:fs')
      const require = createRequire(app.getAppPath() + '/package.json')
      const { autoUpdater } = require('electron-updater') as typeof import('../apps/desktop/node_modules/electron-updater/out/main.js')
      session.fromPartition('electron-updater', { cache: false }).setCertificateVerifyProc((request, callback) => callback(request.hostname === '127.0.0.1' ? 0 : -3))
      const yaml = require('js-yaml') as { load(source: string): unknown }
      const feed = yaml.load(fs.readFileSync(process.resourcesPath + '/app-update.yml', 'utf8')) as Record<string, unknown>
      // Preserve the channel generated by Electron Builder when redirecting
      // transport to the local server.
      autoUpdater.setFeedURL({ ...feed, provider: 'generic', url: options.origin })
      dialog.showMessageBox = async prompt => {
        fs.appendFileSync(options.dialogs, JSON.stringify(prompt) + '\n')
        return { response: 0, checkboxChecked: false }
      }
      // Keep the real updater's file replacement and child launch. Add only a
      // debugger port to observe the automatically launched successor.
      const launcher = autoUpdater as unknown as { spawnLog(command: string, args?: string[], env?: NodeJS.ProcessEnv, stdio?: import('node:child_process').StdioOptions): Promise<boolean> }
      const spawn = launcher.spawnLog
      launcher.spawnLog = function(command, args = [], env, stdio) {
        fs.writeFileSync(options.spawned, JSON.stringify({ command, args, parentPid: process.pid, settingsPath: env?.ROVE_SETTINGS_PATH, silentInstall: env?.APPIMAGE_SILENT_INSTALL }))
        return spawn.call(this, command, [...args, '--disable-gpu', '--remote-debugging-port=' + options.debugPort], env, stdio)
      }
    }, { origin, spawned, debugPort, dialogs })
    const exit = new Promise<void>(done => app!.process().once('exit', () => done()))
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('rove-check-updates')!.click())
    await expect.poll(async () => {
      if (await readFile(spawned, 'utf8').catch(() => '')) return 'restarted'
      return (await readFile(dialogs, 'utf8').catch(() => '')).includes('"type":"error"') ? 'failed' : 'pending'
    }, { timeout: 180_000 }).not.toBe('pending')
    expect(await readFile(spawned, 'utf8').catch(() => ''), await readFile(dialogs, 'utf8').catch(() => '')).not.toBe('')
    expect(JSON.parse(await readFile(spawned, 'utf8'))).toEqual({ command: executable, args: [], parentPid: oldPid, settingsPath: join(data, 'settings.json'), silentInstall: 'true' })
    await exit
    app = undefined
    expect(await digest(executable)).toBe(targetHash)
    expect(() => process.kill(oldPid, 0)).toThrow()
    expect(() => process.kill(terminalPid, 0)).toThrow()
    if (secondWindow) {
      const secondPid = secondWindow.pid
      expect(() => process.kill(secondPid, 0)).toThrow()
    }
    await expect.poll(async () => fetch(`http://127.0.0.1:${debugPort}/json/version`).then(response => response.ok).catch(() => false), { timeout: 120_000 }).toBe(true)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`)
    const observation = await browser.newBrowserCDPSession()
    const processInfo = await observation.send('SystemInfo.getProcessInfo')
    newPid = processInfo.processInfo.find(process => process.type === 'browser')!.id
    expect(newPid).not.toBe(oldPid)
    await observation.detach()
    await expect.poll(() => browser!.contexts()[0]?.pages().filter(page => page.url().startsWith('rove-plugin://app/')).length ?? 0, { timeout: 120_000 }).toBe(multipleWindows ? 2 : 1)
    page = await releaseProjectPage(() => browser!.contexts()[0]!.pages(), workspace)
    if (secondWindow) await verifyUpgradeWindow(() => browser!.contexts()[0]!.pages(), secondWindow)
    await waitForNativeStartup(page, 120_000)
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
    const profile = join(data, 'profiles/desktop')
    expect(JSON.parse(await readFile(join(profile, 'desktop-release.json'), 'utf8')).version).toBe(targetVersion)
    if (customProfile) {
      expect(await readFile(join(defaultProfile, 'settings.json'), 'utf8')).toBe(untouchedSettings)
      await expect(stat(join(defaultProfile, 'profiles/desktop/desktop-release.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    }
    for (const name of ['desktop', 'runtime', 'cli']) expect(JSON.parse(await readFile(join(profile, 'node_modules/@rove', name, 'package.json'), 'utf8')).version).toBe(targetVersion)
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
    expect((await page.evaluate(() => window.rove.model.profiles())).active.profile).toEqual(savedProfile)
    expect(await page.evaluate(() => window.rove.modules.inspect('update-counter'))).toEqual(moduleSource)
    expect((await page.evaluate(() => window.rove.layout.read())).layout).toBe(savedLayout)
    await expect(input(page)).toHaveText('Keep this exact unsent AppImage draft.')
    await expect(page.getByRole('group', { name: 'Pending attachments', exact: true })).toContainText('update-α.bin')
    await expect(page.getByRole('img', { name: 'update.png', exact: true })).toBeVisible()
    await expect(page.getByLabel('Attached terminal context')).toContainText('APPIMAGE_RETAINED_OUTPUT')
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(1)
    expect(model.allRequests).toHaveLength(requestsBeforeUpdate)
    expect(await readdir(join(profile, 'desktop-plugin-packages'))).toEqual([`${pluginHash}.tgz`])
    expect(await digest(join(profile, 'desktop-plugin-packages', `${pluginHash}.tgz`))).toBe(pluginHash)
    await expect(page.getByRole('region', { name: 'Saved update counter' }).locator('output')).toHaveText('0')
    await page.getByRole('region', { name: 'Saved update counter' }).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Saved update counter' }).locator('output')).toHaveText('1')
    await openModules(page)
    await page.getByRole('article', { name: `Installed module ${packageName}`, exact: true }).getByRole('button', { name: 'Enable', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Installed update counter' }).locator('output')).toHaveText('0')
    await page.getByRole('region', { name: 'Installed update counter' }).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Installed update counter' }).locator('output')).toHaveText('1')
    await page.getByRole('button', { name: 'Close modules', exact: true }).click()
    await page.screenshot({ path: join(artifacts, 'after.png') })
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => model.requests.length).toBe(2)
    await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    const submitted = JSON.stringify(model.requests[1])
    expect(submitted).toContain('Keep this exact unsent AppImage draft.')
    expect(submitted).toContain(image.toString('base64'))
    expect(submitted).toContain('APPIMAGE_RETAINED_OUTPUT')
    const users = model.requests[1]!.messages.filter(message => message.role === 'user').map(message => typeof message.content === 'string' ? message.content : (message.content as Array<{ text?: string }>).map(part => part.text ?? '').join('\n')).join('\n')
    const filePaths = [...users.matchAll(/saved at ("(?:[^"\\]|\\.)*")/g)].map(match => JSON.parse(match[1]!) as string)
    expect((await Promise.all(filePaths.map(path => readFile(path)))).some(bytes => bytes.equals(binary))).toBe(true)
    expect(model.allRequests).toHaveLength(requestsBeforeUpdate + 1)
    const newCapabilities = await verifyUpgradedCapabilities(page, model, workspace, artifacts)
    secondWindow ??= await retainUpgradeWindow(page, join(root, 'second-workspace'))
    delete env.ROVE_WORKSPACE
    // The automatic successor was observed above through CDP. A normal reopen
    // additionally gives the test a native handle for the deletion confirmation.
    await page.evaluate(() => window.rove.client.quit())
    await expect.poll(() => fetch(`http://127.0.0.1:${debugPort}/json/version`).then(() => true).catch(() => false), { timeout: 30000 }).toBe(false)
    await browser.close(); browser = undefined
    const reopen = async () => {
      app = await electron.launch({ executablePath: executable, args: ['--disable-gpu', ...(customProfile ? [`--user-data-dir=${customProfile}`] : [])], chromiumSandbox: true, cwd: workspace, env, timeout: 90_000 })
      app.process().stderr?.on('data', chunk => { stderr += chunk.toString() })
      expect(await app.evaluate(({ app }) => app.getVersion())).toBe(targetVersion)
      expect(await app.evaluate(({ app }) => app.getPath('userData'))).toBe(data)
      await expect.poll(() => app!.windows().length).toBe(2)
      page = await releaseProjectPage(() => app!.windows(), workspace)
      await verifyUpgradeWindow(() => app!.windows(), secondWindow!)
      return page
    }
    page = await reopen()
    const beforeDeletionRequests = model.allRequests.length
    const deletion = await verifyUpgradedDeletion(page, app!, predecessorDeletion, artifacts)
    await verifyUpgradeWindow(() => app!.windows(), secondWindow)
    await app!.close(); app = undefined
    page = await reopen()
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(deletion.retained)
    expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id)).not.toContain(deletion.deleted)
    await expect(input(page)).toHaveText('Keep this upgraded conversation draft.')
    expect(await page.evaluate(() => window.rove.modules.inspect('update-counter'))).toEqual(moduleSource)
    await expect(page.getByRole('region', { name: 'Saved update counter' }).locator('output')).toHaveText('0')
    await page.getByRole('region', { name: 'Saved update counter' }).getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Saved update counter' }).locator('output')).toHaveText('1')
    expect(await digest(join(profile, 'desktop-plugin-packages', `${pluginHash}.tgz`))).toBe(pluginHash)
    expect(model.allRequests).toHaveLength(beforeDeletionRequests)
    await writeFile(join(artifacts, 'result.json'), JSON.stringify({ oldVersion, targetVersion, previous: resolve(previous!), candidate: targetImage, predecessorHash, targetHash, pluginHash, data, profileMode,
      inheritedRestart: JSON.parse(await readFile(spawned, 'utf8')),
      realInstaller: true, realReplacement: true, automaticRelaunch: true, oldPid, newPid, debuggerInstrumentation: 'Adds a remote-debugging port to the original spawnLog child arguments; original install and launch operations are retained.',
      modelRequests: model.requests.length, allModelRequests: model.allRequests.length, deliveries, newCapabilities, deletion, secondWindow,
      automaticRelaunchWindowCount: multipleWindows ? 2 : 1, predecessorKind: multipleWindows ? 'retained multiwindow development candidate' : 'qualified default release', status: 'passed' }, null, 2) + '\n')
    passed = true
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => undefined)
    for (const [index, window] of (app?.windows() ?? []).entries()) {
      if (window.isClosed()) continue
      const progress = window.locator('#package-progress')
      if (await progress.count().catch(() => 0)) await writeFile(join(artifacts, `package-progress-${index}.json`), JSON.stringify({
        status: await window.locator('#status').innerText(), phase: await progress.getAttribute('data-phase'),
        output: await progress.innerText(),
      }, null, 2) + '\n').catch(() => undefined)
    }
    throw error
  } finally {
    try {
      if (browser && page && !page.isClosed()) {
        await page.evaluate(() => window.rove.client.quit()).catch(() => undefined)
        await expect.poll(() => fetch(`http://127.0.0.1:${debugPort}/json/version`).then(() => true).catch(() => false), { timeout: 30000 }).toBe(false)
      }
      await browser?.close()
      await app?.close()
    } finally {
      // A successor can start before the debugger attaches. Keep failure data,
      // and terminate only a browser carrying this fixture's exact debug port
      // and isolated configuration directory if it escaped the normal close.
      for (const entry of await readdir('/proc')) {
        if (!/^\d+$/.test(entry)) continue
        const args = await readFile(`/proc/${entry}/cmdline`, 'utf8').catch(() => '')
        if (!args.split('\0').includes(`--remote-debugging-port=${debugPort}`)) continue
        const environment = await readFile(`/proc/${entry}/environ`, 'utf8').catch(() => '')
        if (environment.split('\0').includes(`XDG_CONFIG_HOME=${join(root, 'config')}`)) {
          try { process.kill(Number(entry), 'SIGTERM') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error }
        }
      }
      await writeFile(join(artifacts, 'stderr.log'), stderr)
      await writeFile(join(artifacts, 'update-dialogs.jsonl'), await readFile(dialogs, 'utf8').catch(() => ''))
      await writeFile(join(artifacts, 'deliveries.json'), JSON.stringify(deliveries, null, 2) + '\n')
      await writeFile(join(artifacts, 'fixture.txt'), root + '\n')
      await model.close(); server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
      if (passed && !process.env.ROVE_KEEP_UPGRADE_FIXTURE) await rm(root, { recursive: true, force: true })
    }
  }
})
}
