import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileAtomic } from '../vendor/harness-atomic-write/lib/index.js'
import { registryFixture } from './registry-fixture.js'
import { attachmentFixture } from './attachment-scenarios.js'
import { planningFixture, planningReply } from './planning-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { nextDesktopVersion } from './desktop-update-version.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const url = (file: string) => pathToFileURL(resolve(file)).href
const text = (file: string) => readFile(file, 'utf8').catch(() => '')
const clickUpdates = (app: ElectronApplication) => app.evaluate(({ Menu }) => {
  const item = Menu.getApplicationMenu()!.getMenuItemById('rove-check-updates')!
  item.click()
})
const menuReady = (app: ElectronApplication) => expect.poll(() => app.evaluate(({ Menu }) => {
  const item = Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')
  return item?.enabled && item.label === 'Check for Updates…'
})).toBe(true)

export function desktopUpdateScenarios(managed: boolean) {
test('a build without an update feed explains manual installation and retains the running terminal', async () => {
  const f = await attachmentFixture(managed, (_, response) => response.writeHead(500).end())
  try {
    await f.launch()
    await f.stop()
    const page = await f.launch()
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
    const id = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    await f.app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async options => {
        Object.assign(globalThis, { roveUpdateDialog: options })
        return { response: 0, checkboxChecked: false }
      }
    })
    await clickUpdates(f.app)
    await expect.poll(() => f.app.evaluate(() => (globalThis as unknown as { roveUpdateDialog?: { message?: string } }).roveUpdateDialog?.message)).toContain('no automatic update source')
    await menuReady(f.app)
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveAttribute('data-terminal-id', id!)
  } finally { await f.close() }
})

test('original update checks, failures, active-work refusal and installer shutdown preserve both workspace windows', async () => {
  test.setTimeout(managed ? 240000 : 120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-native-updates-'))
  const bootstrap = join(root, 'bootstrap'), control = join(root, 'control.json'), log = join(root, 'events.jsonl')
  const fixture = await planningFixture()
  const registry = managed ? await registryFixture(root) : undefined
  await mkdir(bootstrap)
  await writeFile(join(bootstrap, 'package.json'), JSON.stringify({ name: '@rove/desktop', version: require('./package.json').version, type: 'module', main: 'main.mjs' }))
  await writeFile(join(bootstrap, 'main.mjs'), `
    import { app, dialog } from 'electron';
    import { appendFileSync, readFileSync } from 'node:fs';
    import { setTimeout as delay } from 'node:timers/promises';
    import updater from ${JSON.stringify(url('vendor/harness-desktop/node_modules/electron-updater/out/main.js'))};
    import { DesktopUpdateCoordinator } from ${JSON.stringify(url('vendor/harness-desktop/lib/update-coordinator.js'))};
    import { DesktopUpdates } from ${JSON.stringify(url('apps/desktop/dist/electron/desktop-updates.js'))};
    const control = () => JSON.parse(readFileSync(${JSON.stringify(control)}, 'utf8'));
    const log = value => appendFileSync(${JSON.stringify(log)}, JSON.stringify(value) + '\\n');
    // Only deployment detection and the external updater boundary are replaced.
    // The original coordinator, prompt and complete Rove Host remain in use.
    DesktopUpdates.prototype.unavailableReason = () => undefined;
    const nativeCheck = DesktopUpdates.prototype.check;
    DesktopUpdates.prototype.check = function(manual) {
      if (!manual) log({ type: 'automatic-check' });
      return nativeCheck.call(this, manual);
    };
    const check = DesktopUpdateCoordinator.prototype.check;
    DesktopUpdateCoordinator.prototype.check = function() { this.enabled = () => true; return check.call(this); };
    updater.autoUpdater.checkForUpdates = async () => {
      log({ type: 'check' });
      while (control().check === 'hold') await delay(20);
      if (control().check === 'error') throw new Error('Fixture update endpoint is unavailable');
      return { isUpdateAvailable: control().check !== 'none', updateInfo: { version: ${JSON.stringify(nextDesktopVersion)} } };
    };
    updater.autoUpdater.downloadUpdate = async () => {
      log({ type: 'download' });
      while (control().download === 'hold') await delay(20);
      if (control().download === 'error') throw new Error('Fixture download checksum mismatch');
      return [];
    };
    updater.autoUpdater.quitAndInstall = (silent, restart) => {
      if (control().install === 'error') {
        updater.autoUpdater.emit('error', new Error('Fixture installer could not replace the application'));
        log({ type: 'install-error' });
        return;
      }
      log({ type: 'install', silent, restart });
      app.quit();
    };
    dialog.showMessageBox = async options => {
      log({ ...options, type: 'dialog', dialogType: options.type });
      return { response: control().response ?? 1, checkboxChecked: false };
    };
    await import(${JSON.stringify(url('apps/desktop/dist/electron/main.js'))});
  `)
  const set = (value: { check?: string; download?: string; response?: number; install?: string }) => writeFileAtomic(control, JSON.stringify(value), { mode: 0o600 })
  const events = async (): Promise<Array<{ type: string; message?: string; silent?: boolean; restart?: boolean }>> => (await text(log)).trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  const count = async (type: string) => (await events()).filter(row => row.type === type).length
  const env = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)),
    ROVE_WORKSPACE: root, ROVE_MODEL: 'update-fixture', ROVE_BASE_URL: fixture.endpoint, ROVE_API_KEY: '', SHELL: '/bin/bash' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key as keyof typeof env]
  if (registry) Object.assign(env, { ROVE_RUNTIME_DIR: registry.runtime })
  let application: ElectronApplication | undefined, diagnostics = ''
  try {
    await set({ check: 'hold', response: 1 })
    application = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, bootstrap], env })
    application.process().stderr?.on('data', chunk => { diagnostics += chunk })
    const page = await application.firstWindow()
    await waitForNativeStartup(page, 30000)
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
    const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    const proof = join(root, 'pid')
    await page.evaluate(({ id, proof }) => window.rove.terminal.write(id, `export ROVE_UPDATE_STATE=retained; printf '%s' "$$" > '${proof}'\n`), { id, proof })
    await expect.poll(() => text(proof)).toMatch(/^\d+$/)
    const pid = Number(await text(proof))
    const editor = page.getByRole('textbox', { name: 'Message to agent' })
    await editor.fill('Retain this update draft.')
    const session = (await page.evaluate(() => window.rove.state())).sessionId
    const otherProject = join(root, 'second-project')
    await mkdir(otherProject)
    const opened = application.waitForEvent('window')
    await page.evaluate(path => window.rove.workspaces.openWindow(path), otherProject)
    const other = await opened
    await waitForNativeStartup(other, 30000)
    await expect(other.locator('.workspace-chip')).toHaveText(otherProject)
    await expect(other.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const otherSession = (await other.evaluate(() => window.rove.state())).sessionId
    const otherId = (await other.locator('.terminal-session').getAttribute('data-terminal-id'))!
    const otherProof = join(otherProject, 'pid')
    await other.evaluate(({ id, proof }) => window.rove.terminal.write(id, `printf '%s' "$$" > '${proof}'\n`), { id: otherId, proof: otherProof })
    await expect.poll(() => text(otherProof)).toMatch(/^\d+$/)
    const otherPid = Number(await text(otherProof))
    const otherEditor = other.getByRole('textbox', { name: 'Message to agent' })
    await otherEditor.fill('Retain the second workspace draft.')

    // Duplicate gestures and the automatic check share one operation/dialog.
    await clickUpdates(application); await clickUpdates(application)
    await expect.poll(() => count('check')).toBe(1)
    // Consume the original startup timer while this check is held. Otherwise
    // it can begin a second update during the later installer-error recovery.
    await expect.poll(() => count('automatic-check'), { timeout: 15000 }).toBe(1)
    expect(await count('check')).toBe(1)
    // Checking a release does not change committed history. Reconnecting a
    // Client must still read deletion records before restoring its drafts.
    expect(await page.evaluate(async id => {
      try { await window.rove.sessions.delete(id!); return 'Unexpected deletion admission' }
      catch (error) { return String(error) }
    }, session)).toContain('Another desktop operation is in progress')
    expect(await page.evaluate(() => window.rove.sessions.deleted())).toEqual([])
    expect(await other.evaluate(() => window.rove.sessions.deleted())).toEqual([])
    await page.reload()
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveAttribute('data-terminal-id', id)
    await expect(editor).toHaveText('Retain this update draft.')
    await expect(otherEditor).toHaveText('Retain the second workspace draft.')
    expect(fixture.requests).toHaveLength(0)
    await set({ check: 'error' })
    await menuReady(application)
    expect((await events()).filter(row => row.type === 'dialog')).toEqual(expect.arrayContaining([expect.objectContaining({ message: 'Fixture update endpoint is unavailable' })]))
    process.kill(pid, 0)
    process.kill(otherPid, 0)
    await expect(editor).toHaveText('Retain this update draft.')
    await expect(otherEditor).toHaveText('Retain the second workspace draft.')

    await set({ check: 'none' }); await clickUpdates(application); await menuReady(application)
    expect((await events()).some(row => row.message === 'You already have the latest version.')).toBe(true)
    await set({ check: 'available', response: 1 }); await clickUpdates(application); await menuReady(application)
    expect(await count('download')).toBe(0)

    await set({ check: 'available', download: 'error', response: 0 })
    await clickUpdates(application); await menuReady(application)
    expect((await events()).some(row => row.message === 'Fixture download checksum mismatch')).toBe(true)
    expect(await count('install')).toBe(0)
    process.kill(pid, 0)
    process.kill(otherPid, 0)
    await expect(editor).toHaveText('Retain this update draft.')

    // Work that starts during download prevents restart without cancelling the Agent.
    await set({ check: 'available', download: 'hold', response: 0 })
    await clickUpdates(application)
    await expect.poll(() => count('download')).toBe(2)
    await expect.poll(() => application!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('rove-check-updates')!.label)).toBe('Downloading Update…')
    let complete: (() => void) | undefined
    fixture.respond((_body, response) => { complete = () => planningReply(response, 'Work completed before updating.') })
    await otherEditor.fill('Keep working while an update downloads.'); await otherEditor.press('Enter')
    await expect.poll(() => fixture.requests.length).toBe(1)
    await set({ check: 'available', download: 'ok', response: 0 })
    await menuReady(application)
    expect((await events()).some(row => row.message === 'Finish or cancel all agent tasks before installing an update.')).toBe(true)
    expect(await count('install')).toBe(0)
    process.kill(pid, 0)
    process.kill(otherPid, 0)
    complete!()
    await expect(other.getByText('Work completed before updating.', { exact: true })).toBeVisible()
    await expect(other.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(0)
    await otherEditor.fill('Draft after the postponed update.')
    const artifacts = process.env.ROVE_TEST_DESKTOP_UPDATE_ARTIFACTS ?? '.artifacts/desktop-updates'
    await mkdir(artifacts, { recursive: true })
    await other.screenshot({ path: join(artifacts, `${managed ? 'managed' : 'source'}-retained.png`) })

    // electron-updater can emit an installation error without throwing.
    // The old application must reopen after its Host has already drained.
    await set({ check: 'available', download: 'ok', response: 0, install: 'error' })
    await clickUpdates(application)
    await expect.poll(async () => (await events()).some(row => row.type === 'dialog' && row.message?.includes('installer could not replace')), { timeout: 30000 }).toBe(true)
    for (const window of [page, other]) await expect(window.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
    await expect(editor).toHaveText('Retain this update draft.')
    await expect(otherEditor).toHaveText('Draft after the postponed update.')
    await expect(other.getByText('Work completed before updating.', { exact: true })).toBeVisible()
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
    expect((await other.evaluate(() => window.rove.state())).sessionId).toBe(otherSession)
    expect(() => process.kill(pid, 0)).toThrow()
    expect(() => process.kill(otherPid, 0)).toThrow()
    await menuReady(application)

    const recoveredPids: number[] = []
    for (const [view, directory] of [[page, root], [other, otherProject]] as const) {
      const current = (await view.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const proof = join(directory, 'recovered.pid')
      await view.evaluate(({ id, proof }) => window.rove.terminal.write(id, `printf '%s' "$$" > '${proof}'\n`), { id: current, proof })
      await expect.poll(() => text(proof)).toMatch(/^\d+$/)
      recoveredPids.push(Number(await text(proof)))
    }

    // The real Client/Host/settings drain runs before the external installer owns quit.
    await set({ check: 'available', download: 'ok', response: 0 })
    const exited = new Promise<void>(resolve => application!.process().once('exit', () => resolve()))
    await clickUpdates(application)
    await exited
    expect((await events()).filter(row => row.type === 'install')).toEqual([{ type: 'install', silent: false, restart: true }])
    for (const recoveredPid of recoveredPids) expect(() => process.kill(recoveredPid, 0)).toThrow()
    expect(fixture.requests).toHaveLength(1)
    application = undefined

    // Reopen the same application/profile: the fixture replaces no release bytes.
    const reopenEnv = Object.fromEntries(Object.entries(env).filter(([key]) => key !== 'ROVE_WORKSPACE'))
    application = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, managed ? join(root, 'profile/profiles/desktop/node_modules/@rove/desktop') : resolve('apps/desktop')], env: reopenEnv })
    await expect.poll(() => application!.windows().length).toBe(2)
    for (const reopened of application.windows()) {
      await waitForNativeStartup(reopened, 30000)
      await expect(reopened.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const project = (await reopened.evaluate(() => window.rove.workspaces.list())).current
      expect([root, otherProject]).toContain(project)
      expect((await reopened.evaluate(() => window.rove.state())).sessionId).toBe(project === root ? session : otherSession)
      await expect(reopened.getByRole('textbox', { name: 'Message to agent' })).toHaveText(project === root ? 'Retain this update draft.' : 'Draft after the postponed update.')
      if (project === otherProject) await expect(reopened.getByText('Work completed before updating.', { exact: true })).toBeVisible()
    }
    expect(fixture.requests).toHaveLength(1)
  } catch (error) {
    console.error(diagnostics)
    for (const view of application?.windows() ?? []) console.log('Update window at failure', await view.locator('body').innerText().catch(error => String(error)))
    throw error
  }
  finally {
    await set({ check: 'none', response: 1 })
    await application?.close(); await fixture.close(); await registry?.close(); console.log(`Native update evidence: ${root}`)
  }
})
}
