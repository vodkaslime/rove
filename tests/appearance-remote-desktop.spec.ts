import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
const require = createRequire(resolve('apps/desktop/package.json'))

test('remote Host appearance stays independent of local native chrome and drafts', async () => {
  test.setTimeout(90_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-appearance-')), remoteRoot = join(root, 'remote')
  await mkdir(join(remoteRoot, '.rove-data'), { recursive: true })
  await writeFile(join(remoteRoot, '.rove-data/settings.json'), JSON.stringify({ 'ui-theme': { preference: 'light', fontSize: 14 } }))
  const fixture = createServer((_request, response) => response.writeHead(500).end())
  await new Promise<void>(done => fixture.listen(0, '127.0.0.1', done))
  const endpoint = `http://127.0.0.1:${(fixture.address() as { port: number }).port}`
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined, app: ElectronApplication | undefined
  try {
    host = await remoteWorkspaceHost(remoteRoot, { ROVE_MODEL: 'appearance-fixture', ROVE_BASE_URL: endpoint })
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'appearance-fixture', endpoint })
    const env = { ...process.env, ROVE_MODEL: 'appearance-fixture', ROVE_BASE_URL: endpoint, ROVE_WORKSPACE: root }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SETTINGS_PATH', 'ROVE_DATA_HOME', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const local = await app.firstWindow()
    await expect(local.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await local.getByRole('textbox', { name: 'Message to agent' }).fill('Local draft stays here')
    const opened = app.waitForEvent('window')
    await local.evaluate(url => window.rove.connections.connect(url), host.loginUrl)
    const remote = await opened
    await expect(remote.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(remote.locator('body')).not.toHaveAttribute('data-ds-dark-theme', '')
    await expect(local.locator('body')).toHaveAttribute('data-ds-dark-theme', '')
    expect(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Remote draft stays here')
    const remotePty = await remote.locator('.terminal-session').getAttribute('data-terminal-id')
    await remote.getByRole('button', { name: 'Settings', exact: true }).click()
    await remote.getByRole('button', { name: 'Dark', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Settings', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
    await local.getByRole('button', { name: 'Settings', exact: true }).click()
    await local.getByRole('button', { name: 'Light', exact: true }).click()
    await local.getByRole('dialog', { name: 'Settings', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
    await expect.poll(() => app!.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('light')
    await expect(remote.locator('body')).toHaveAttribute('data-ds-dark-theme', '')
    await expect(local.locator('body')).not.toHaveAttribute('data-ds-dark-theme', '')
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Remote draft stays here')
    await expect(local.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Local draft stays here')
    await expect(remote.locator('.terminal-session')).toHaveAttribute('data-terminal-id', remotePty!)
    await remote.screenshot({ path: test.info().outputPath('remote-dark.png') })
    await local.screenshot({ path: test.info().outputPath('local-light.png') })
  } finally { try { await app?.close(); await host?.stop(); fixture.closeAllConnections(); await new Promise<void>(done => fixture.close(() => done())) } finally { await rm(root, { recursive: true, force: true }) } }
})
