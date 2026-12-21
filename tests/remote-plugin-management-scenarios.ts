import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { remoteManagementFixture } from './remote-management-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

export function remotePluginManagementScenarios(resolveExecutable?: () => string) {
test('native remote plugin management installs, recovers a rejected replacement and removes from the selected SSH project', async () => {
  test.setTimeout(600000)
  const artifacts = test.info().outputPath('reviewed')
  await mkdir(artifacts, { recursive: true })
  const f = await remoteManagementFixture(resolveExecutable?.())
  const ssh = await sshServerFixture({ isolatedHome: true })
  const workspace = join(ssh.remoteHome!, 'remote plugin project 雪')
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const state = join(home, 'host.json')
  const startupFailure = join(workspace, 'plugin-startup-failure')
  let managementPage: Page | undefined
  const record = async () => JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
  async function archive(version: string, broken = false) {
    const directory = join(f.root, 'archives', version + (broken ? '-broken' : '')), name = '@rove-example/native-remote-view'
    await mkdir(join(directory, 'package'), { recursive: true })
    await writeFile(join(directory, 'package/package.json'), JSON.stringify({ name, version, type: 'module', exports: { '.': './index.js' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    await writeFile(join(directory, 'package/cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'native-remote-view', name }] }]))
    await writeFile(join(directory, 'package/index.js'), broken ? "export function apply() { console.log('Candidate startup diagnostics\\n'.repeat(256)); throw new Error('Native remote fixture needs repair') }\n"
      : `import { existsSync } from 'node:fs'; export const inject = ['moduleViews']; export function apply(ctx) { if (existsSync(${JSON.stringify(startupFailure)})) throw new Error('Native installed plugin needs startup repair'); ctx.moduleViews.publish({ module: 'native-remote-view', title: 'Remote package view', text: ${JSON.stringify('Remote package ' + version)}, values: {} }); }\n`)
    const path = join(directory, 'package 雪.tgz')
    await tar.c({ gzip: true, file: path, cwd: directory }, ['package'])
    return path
  }
  try {
    await mkdir(workspace); await ssh.trust()
    const local = await f.launch()
    const localId = (await ready(local).getAttribute('data-terminal-id'))!
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > local-shell-before\n'), localId)
    await expect.poll(() => read(join(f.root, 'local-shell-before'))).toMatch(/^\d+$/)
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    const prompt = local.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await prompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    const opening = f.app.waitForEvent('window', { timeout: 120000 })
    await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    const before = await record()
    const remoteId = (await ready(remote).getAttribute('data-terminal-id'))!
    await remote.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > remote-shell-before\n'), remoteId)
    await expect.poll(() => read(join(workspace, 'remote-shell-before'))).toMatch(/^\d+$/)
    await remote.evaluate(() => window.rove.modules.create({ name: 'remote-retained-note', description: 'Keep through remote plugin changes', template: 'note' }))
    await remote.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = remote.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Models', exact: true }).click()
    await settings.getByRole('button', { name: 'Add a custom provider', exact: true }).click()
    await settings.getByLabel('Provider ID', { exact: true }).fill('remote-fixture')
    await settings.getByLabel('Display name', { exact: true }).fill('Remote fixture')
    await settings.getByLabel('Base URL', { exact: true }).fill(f.env.ROVE_BASE_URL! + '/v1')
    await settings.getByLabel('API protocol', { exact: true }).selectOption('openai-completions')
    await settings.getByLabel('API key', { exact: true }).fill('remote-fixture-key')
    await settings.getByRole('button', { name: 'Add model', exact: true }).click()
    await settings.getByLabel('Model ID 1', { exact: true }).fill('remote-fixture')
    await settings.getByRole('button', { name: 'Create provider', exact: true }).click()
    await expect(settings.getByRole('button', { name: 'Edit Remote fixture (remote-fixture)', exact: true })).toBeVisible()
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    await remote.getByRole('button', { name: /^Select model/ }).click()
    await remote.getByRole('menuitem', { name: /^Model/ }).click()
    await remote.getByRole('group', { name: 'Remote fixture', exact: true }).getByRole('menuitemradio', { name: 'remote-fixture', exact: true }).click()
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Retain this remote draft through plugin changes.')
    await f.focus(remote)
    const managerOpening = f.app.waitForEvent('window')
    await f.app.evaluate(({ Menu }) => {
      const menu = Menu.getApplicationMenu()!
      if (menu.getMenuItemById('local-plugins')!.enabled) throw new Error('Local package management must not be active in a remote workspace')
      const remote = menu.getMenuItemById('remote-plugins')!
      if (!remote.enabled) throw new Error('The SSH project must expose its remote package manager')
      remote.click()
    })
    const manager = await managerOpening
    managementPage = manager
    await expect(manager.getByRole('heading', { level: 1 })).toContainText('Remote Plugins')
    await expect(manager.locator('#description')).toContainText(workspace)
    await expect(manager.locator('#core-profile')).toBeVisible()
    await expect(manager.getByRole('button', { name: 'Core configuration', exact: true })).toBeVisible()
    const chooseArchive = (path: string) => f.app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, path)
    const row = manager.locator('#plugins li').filter({ hasText: '@rove-example/native-remote-view' })
    await chooseArchive(await archive('1.0.0'))
    await manager.getByRole('button', { name: 'Install from file…', exact: true }).click()
    await expect(manager.locator('#package-progress')).toBeVisible()
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > local-shell-during\n'), localId)
    await expect.poll(() => read(join(f.root, 'local-shell-during'))).toBe(await read(join(f.root, 'local-shell-before')))
    await expect(row).toContainText('1.0.0', { timeout: 180000 })
    await expect(manager.locator('#package-progress')).toHaveAttribute('data-phase', 'completed')
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await remote.getByRole('tab', { name: 'Remote package view', exact: true }).click()
    await expect(remote.getByRole('tabpanel', { name: 'Remote package view', exact: true }).getByText('Remote package 1.0.0', { exact: true })).toBeVisible()
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Retain this remote draft through plugin changes.')
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toBeEditable()
    expect((await record()).info.instanceId).not.toBe(before.info.instanceId)
    await manager.screenshot({ path: join(artifacts, 'installed-manager.png') })
    await remote.screenshot({ path: join(artifacts, 'installed-workspace.png') })
    await chooseArchive(await archive('2.0.0', true))
    await row.getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await expect(manager.locator('#package-progress')).toHaveAttribute('data-phase', 'failed', { timeout: 180000 })
    await expect(manager.locator('#status')).toContainText('Native remote fixture needs repair')
    await expect(manager.locator('#status')).not.toContainText('Candidate startup diagnostics')
    await expect(manager.locator('#status')).not.toContainText('Progress:')
    await expect(manager.locator('#progress-output')).toContainText('Candidate startup diagnostics')
    await expect(manager.locator('#progress-output')).toContainText('Native remote fixture needs repair')
    await expect(row).toContainText('1.0.0')
    await remote.getByRole('tab', { name: 'Remote package view', exact: true }).click()
    await expect(remote.getByRole('tabpanel', { name: 'Remote package view', exact: true }).getByText('Remote package 1.0.0', { exact: true })).toBeVisible({ timeout: 30000 })
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Retain this remote draft through plugin changes.')
    await manager.screenshot({ path: join(artifacts, 'rejected-manager.png') })
    await chooseArchive(await archive('2.0.0'))
    await row.getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await expect(row).toContainText('2.0.0', { timeout: 180000 })
    await remote.getByRole('tab', { name: 'Remote package view', exact: true }).click()
    await expect(remote.getByRole('tabpanel', { name: 'Remote package view', exact: true }).getByText('Remote package 2.0.0', { exact: true })).toBeVisible({ timeout: 30000 })
    // An installed plugin can fail on a later start. Its original installer must
    // remain reachable without a running HTTP Host or a replacement supervisor.
    await writeFile(startupFailure, 'fail on next Host startup\n')
    const running = await RemoteHostClient.connect((await record()).loginUrl)
    try { await running.stop() } finally { running.disconnect() }
    await expect.poll(() => read(state)).toBe('')
    const recovery = remote.getByRole('region', { name: 'Remote connection recovery' })
    await expect(recovery).toBeVisible()
    const repairOpening = f.app.waitForEvent('window')
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    const repairPrompt = remote.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await repairPrompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    await repairPrompt.getByRole('button', { name: 'Continue', exact: true }).click()
    const repair = await repairOpening
    managementPage = repair
    await expect(repair.locator('#description')).toContainText(workspace)
    await expect(repair.locator('#description')).toContainText('The Host could not start')
    await expect(recovery).toContainText('Native installed plugin needs startup repair')
    await expect(recovery.locator('.connection-error > p')).toContainText('Native installed plugin needs startup repair')
    await expect(recovery.locator('.connection-error pre')).toBeHidden()
    await expect(recovery.getByRole('button', { name: 'Reconnect', exact: true })).toBeInViewport()
    await recovery.getByText('Error details', { exact: true }).click()
    await expect(recovery.locator('.connection-error pre')).toContainText('index.js')
    await recovery.getByText('Error details', { exact: true }).click()
    const repairRow = repair.locator('#plugins li').filter({ hasText: '@rove-example/native-remote-view' })
    await expect(repairRow).toContainText('2.0.0')
    await expect(repair.getByRole('button', { name: 'Core configuration', exact: true })).toBeVisible()
    await repair.screenshot({ path: join(artifacts, 'startup-repair-manager.png') })
    await remote.screenshot({ path: join(artifacts, 'startup-repair-workspace.png') })
    await chooseArchive(await archive('3.0.0', true))
    await repairRow.getByRole('button', { name: 'Replace from file…', exact: true }).click()
    await expect(repair.locator('#package-progress')).toHaveAttribute('data-phase', 'failed', { timeout: 180000 })
    await expect(repair.locator('#status')).toContainText('Native remote fixture needs repair')
    await expect(repair.locator('#status')).not.toContainText('Candidate startup diagnostics')
    await expect(repairRow).toContainText('2.0.0')
    expect(await read(state)).toBe('')
    await repairRow.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(repairRow).toHaveCount(0, { timeout: 180000 })
    await expect(repair.locator('#package-progress')).toHaveAttribute('data-phase', 'completed')
    await expect.poll(() => read(state)).not.toBe('')
    await repair.screenshot({ path: join(artifacts, 'startup-repaired-manager.png') })
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect.poll(() => repair.isClosed()).toBe(true)
    await expect(remote.getByRole('dialog', { name: 'SSH authentication', exact: true })).toHaveCount(0)
    await expect(remote.getByRole('tabpanel', { name: 'Remote package view', exact: true }).getByText('Remote package 2.0.0', { exact: true })).toHaveCount(0)
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Retain this remote draft through plugin changes.')
    expect((await remote.evaluate(() => window.rove.modules.inspect('remote-retained-note'))).source).toContain('Keep through remote plugin changes')
    const remoteShell = (await ready(remote).getAttribute('data-terminal-id'))!
    await remote.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > remote-shell-after\n'), remoteShell)
    await expect.poll(() => read(join(workspace, 'remote-shell-after'))).toMatch(/^\d+$/)
    expect(await read(join(workspace, 'remote-shell-after'))).not.toBe(await read(join(workspace, 'remote-shell-before')))
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > local-shell-after\n'), localId)
    await expect.poll(() => read(join(f.root, 'local-shell-after'))).toBe(await read(join(f.root, 'local-shell-before')))
    const status = await remote.evaluate(() => window.rove.connections.status())
    expect(JSON.stringify(status)).not.toContain(new URL((await record()).loginUrl).search)
    expect(await read(join(home, 'desktop/pending.json'))).toBe('')
    await remote.screenshot({ path: join(artifacts, 'removed-workspace.png') })
  } catch (error) {
    if (managementPage && !managementPage.isClosed()) {
      await test.info().attach('management-state', { body: await managementPage.locator('body').innerText(), contentType: 'text/plain' })
      await test.info().attach('package-manager-output', { body: await managementPage.locator('#progress-output').textContent() ?? '', contentType: 'text/plain' })
      await managementPage.screenshot({ path: test.info().outputPath('management-failure.png'), fullPage: true })
    }
    throw error
  } finally {
    try { await f.close() }
    finally {
      try {
        if (await read(state)) {
          const cleanup = await RemoteHostClient.connect((await record()).loginUrl)
          try { await cleanup.stop() } finally { cleanup.disconnect() }
          await expect.poll(() => read(state)).toBe('')
        }
      } finally { await ssh.close() }
    }
  }
})
}
