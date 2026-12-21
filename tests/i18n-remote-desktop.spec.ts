import { test, expect } from '@playwright/test'
import { mkdir, mkdtemp, rm, readFile, writeFile, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'

test('remote language remains Host-owned through focus, external settings changes and renderer reload', async () => {
  test.setTimeout(90000)
  let requests = 0
  const bootstrap = await mkdtemp(join(tmpdir(), 'rove-i18n-native-'))
  const f = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() }, undefined, bootstrap)
  const version = JSON.parse(await readFile('apps/desktop/package.json', 'utf8')).version
  await writeFile(join(bootstrap, 'package.json'), JSON.stringify({ name: '@rove/desktop', version, type: 'module', main: 'main.mjs' }))
  // Replace only the SSH transport boundary. Repair ownership, native IPC,
  // preload and the original package-manager renderer are the real application.
  await writeFile(join(bootstrap, 'main.mjs'), `
    import { NativeSshConnections } from ${JSON.stringify(pathToFileURL(resolve('apps/desktop/dist/electron/native-ssh-connections.js')).href)};
    NativeSshConnections.prototype.open = async (_owner, options) => {
      let finish;
      const done = new Promise(resolve => { finish = resolve });
      return { options, startupError: 'Fixture plugin needs repair', done, close: async () => finish(), error: () => 'Fixture SSH ended',
        plugins: {
          list: async () => ({ options, running: false, plugins: [{ name: '@example/repair', version: '1.0.0' }] }),
          progress: async () => null,
          readProfile: async () => ({ revision: 'fixture-revision', source: '[]', path: '/fixture/cordis.patch.yml' }),
        },
      };
    };
    await import(${JSON.stringify(pathToFileURL(resolve('apps/desktop/dist/electron/main.js')).href)});
  `)
  const root = join(f.root, 'remote'), remoteSettings = join(root, '.rove-data/settings.json')
  const localSettings = join(f.root, 'profile/settings.json')
  await mkdir(join(root, '.rove-data'), { recursive: true })
  await mkdir(join(f.root, 'profile'), { recursive: true })
  await writeFile(remoteSettings, JSON.stringify({ locale: { preference: 'zh' } }))
  await writeFile(localSettings, JSON.stringify({ locale: { preference: 'en' } }))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  try {
    host = await remoteWorkspaceHost(root)
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'i18n-fixture', endpoint: f.env.ROVE_BASE_URL })
    const local = await f.launch()
    await local.locator('[data-composer-input]').fill('Local user draft')
    const opened = f.app.waitForEvent('window')
    await local.evaluate(url => window.rove.connections.connect(url), host.loginUrl)
    const remote = await opened
    if (process.platform !== 'darwin') expect(await (await f.app.browserWindow(remote)).evaluate(window => window.isMenuBarVisible())).toBe(false)
    await expect(remote.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(remote.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(local.locator('html')).toHaveAttribute('lang', 'en')
    await remote.locator('[data-composer-input]').fill('Remote user draft')
    const terminal = await remote.locator('.terminal-session').getAttribute('data-terminal-id')
    await (await f.app.browserWindow(remote)).evaluate(window => window.focus())
    await expect.poll(() => f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')?.label)).toBe('检查更新…')
    await f.app.evaluate(({ dialog }) => {
      Object.assign(globalThis, { languageDialogs: [] })
      const capture = (options: unknown) => (globalThis as unknown as { languageDialogs: unknown[] }).languageDialogs.push(options)
      dialog.showOpenDialog = async (...args) => { capture(args.at(-1)); return { canceled: true, filePaths: [] } }
      dialog.showMessageBox = async (...args) => { capture(args.at(-1)); return { response: 1, checkboxChecked: false } }
    })
    // IPC ownership is the sender, even when the other-language window has focus.
    await (await f.app.browserWindow(local)).evaluate(window => window.focus())
    await remote.evaluate(() => window.rove.modules.importFile())
    await remote.evaluate(() => window.rove.connections.stopHost())
    const dialogs = await f.app.evaluate(() => (globalThis as unknown as { languageDialogs: { title?: string; message?: string }[] }).languageDialogs)
    expect(dialogs[0]?.title).toBe('导入已存模块源码')
    expect(dialogs[1]?.message).toBe('停止此远程主机？')
    await remote.evaluate(() => window.rove.connections.disconnect())
    await expect(remote.getByRole('heading', { name: '远程工作区已断开', exact: true })).toBeVisible()
    await expect(remote.getByText('主机登录地址（可选）', { exact: true })).toBeVisible()
    await remote.screenshot({ path: test.info().outputPath('remote-recovery-zh.png') })
    await remote.getByRole('button', { name: '重新连接', exact: true }).click()
    await expect(remote.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await (await f.app.browserWindow(remote)).evaluate(window => window.focus())
    await remote.reload()
    await expect(remote.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(remote.locator('[data-composer-input]')).toHaveText('Remote user draft')
    await expect(remote.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
    await (await f.app.browserWindow(local)).evaluate(window => window.focus())
    const managerOpening = f.app.waitForEvent('window')
    const repairError = await remote.evaluate(async () => {
      try { await window.rove.connections.openSshProject({ destination: 'fixture-host' }, '/fixture'); return '' }
      catch (error) { return String(error) }
    })
    expect(repairError).toContain('Fixture plugin needs repair')
    const manager = await managerOpening
    if (process.platform !== 'darwin') expect(await (await f.app.browserWindow(manager)).evaluate(window => window.isMenuBarVisible())).toBe(false)
    await expect(manager.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(manager.locator('#description')).toContainText('主机未能启动')
    await manager.locator('#profile-source').fill('# Retain the native editor draft\n[]')
    const expired = await manager.evaluate(async () => {
      const api = (window as unknown as { dshDesktop: { profile: { edit(revision: string, source: string): Promise<void> } } }).dshDesktop
      try { await api.profile.edit('expired', '[]'); return '' } catch (error) { return String(error) }
    })
    expect(expired).toContain('配置编辑器已更改')
    await manager.screenshot({ path: test.info().outputPath('native-manager-zh.png') })
    const settings = JSON.parse(await readFile(remoteSettings, 'utf8'))
    await writeFile(remoteSettings + '.next', JSON.stringify({ ...settings, locale: { preference: 'en' } }))
    await rename(remoteSettings + '.next', remoteSettings)
    await expect(remote.locator('html')).toHaveAttribute('lang', 'en')
    await expect(manager.locator('html')).toHaveAttribute('lang', 'en')
    await expect(manager.locator('#description')).toContainText('The Host could not start')
    await expect(manager.locator('#profile-source')).toHaveValue('# Retain the native editor draft\n[]')
    await manager.close()
    await expect.poll(() => f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('rove-check-updates')?.label)).toBe('Check for Updates…')
    await expect(local.locator('[data-composer-input]')).toHaveText('Local user draft')
    expect(JSON.parse(await readFile(localSettings, 'utf8')).locale.preference).toBe('en')
    await remote.screenshot({ path: test.info().outputPath('remote-language-en.png') })
    expect(requests).toBe(0)
  } finally { try { await f.close(); await host?.stop() } finally { await rm(bootstrap, { recursive: true, force: true }) } }
})
