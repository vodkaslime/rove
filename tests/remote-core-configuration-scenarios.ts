import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { remoteManagementFixture } from './remote-management-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

export function remoteCoreConfigurationScenarios(resolveExecutable?: () => string) {
test('remote core editor retains drafts through reconnect, applies original checks and repairs startup without losing local work', async () => {
  test.setTimeout(600000)
  const f = await remoteManagementFixture(resolveExecutable?.())
  const ssh = await sshServerFixture({ isolatedHome: true })
  const workspace = join(ssh.remoteHome!, 'remote configuration 雪')
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const patch = join(home, 'profiles/desktop/cordis.patch.yml'), state = join(home, 'host.json')
  const record = async () => JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  const artifacts = test.info().outputPath('reviewed')
  await mkdir(artifacts, { recursive: true })
  let manager: Page | undefined
  const editor = () => manager!.getByRole('textbox', { name: 'Core configuration YAML', exact: true })
  const apply = () => manager!.getByRole('button', { name: 'Apply and restart', exact: true })
  const error = () => manager!.locator('#profile-error')
  async function unlock(page: Page) {
    const prompt = page.getByRole('dialog', { name: 'SSH authentication', exact: true })
    await prompt.getByLabel('SSH response', { exact: true }).fill(ssh.passphrase)
    await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
  }
  async function openManager(remote: Page) {
    await f.focus(remote)
    expect(await f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('remote-plugins')!.enabled)).toBe(true)
    const opening = f.app.waitForEvent('window')
    await f.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('remote-plugins')!.click())
    manager = await opening
    await expect(manager.locator('#description')).toContainText(workspace)
    await expect(editor()).toBeEditable()
  }
  async function complete(remote?: Page) {
    await expect(manager!.locator('#package-progress')).toHaveAttribute('data-phase', 'completed', { timeout: 180000 })
    await expect(editor()).toBeEditable()
    await expect(manager!.getByRole('button', { name: 'Reload saved configuration', exact: true })).toBeEnabled()
    await expect(apply()).toBeDisabled()
    if (remote) await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
  }
  try {
    await mkdir(workspace); await ssh.trust()
    const local = await f.launch(), localTerminal = (await ready(local).getAttribute('data-terminal-id'))!
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > profile-local-before\n'), localTerminal)
    await expect.poll(() => read(join(f.root, 'profile-local-before'))).toMatch(/^\d+$/)
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    const opening = f.app.waitForEvent('window', { timeout: 120000 })
    await unlock(local)
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    const original = await record(), remoteTerminal = (await ready(remote).getAttribute('data-terminal-id'))!
    await remote.evaluate(() => window.rove.modules.create({ name: 'configuration-note', description: 'Keep through configuration changes', template: 'note' }))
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
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Keep this conversation draft through core changes.')
    await openManager(remote)
    await expect(editor()).toHaveValue('[]\n')
    await editor().fill('- id: [')
    await apply().click()
    await expect(error()).toContainText('failed to parse', { timeout: 180000 })
    await expect(editor()).toHaveValue('- id: [')
    expect((await record()).info.instanceId).toBe(original.info.instanceId)
    // A management action drains and remounts the Client even when parsing
    // rejects before the original controller needs to restart its Host.
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    const reconnectedTerminal = (await ready(remote).getAttribute('data-terminal-id'))!
    expect(reconnectedTerminal).not.toBe(remoteTerminal)
    await manager!.close(); await openManager(remote)
    await expect(editor()).toHaveValue('- id: [')
    await manager!.reload()
    await expect(editor()).toHaveValue('- id: [')
    await manager!.close()
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Remote connection', exact: true }).getByRole('button', { name: 'Disconnect', exact: true }).click()
    const recovery = remote.getByRole('region', { name: 'Remote connection recovery' })
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(remote)
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', reconnectedTerminal, { timeout: 30000 })
    await openManager(remote)
    await expect(editor()).toHaveValue('- id: [')

    // Exercise both directions of the native pipe and SSH JSON channel beyond
    // the ordinary command-output budget, with exact escaped source bytes.
    const source = `- id: bash\n  config:\n    cwd: ${JSON.stringify(workspace)}\n    maxOutputBytes: 73\n#` + '\t'.repeat(96 * 1024) + '\n'
    const external = '# Saved in another editor\n[]\n'
    await writeFile(patch, external)
    await editor().fill(source); await apply().click()
    await expect(error()).toContainText('installed packages changed', { timeout: 60000 })
    expect(await read(patch)).toBe(external)
    await manager!.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await manager!.getByRole('button', { name: 'Keep editing', exact: true }).click()
    await expect(editor()).toHaveValue(source)
    await manager!.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await manager!.getByRole('button', { name: 'Discard edits and reload', exact: true }).click()
    await expect(editor()).toHaveValue(external)
    await editor().fill(source); await apply().click(); await complete(remote)
    expect(await read(patch)).toBe(source)
    expect((await record()).info.instanceId).not.toBe(original.info.instanceId)
    await remote.getByRole('button', { name: 'Settings', exact: true }).click()
    await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
    await settings.getByRole('button', { name: 'Show settings: Shell', exact: true }).click()
    await expect(settings.getByLabel('Output cap per stream (bytes)', { exact: true })).toHaveValue('73')
    await remote.screenshot({ path: join(artifacts, 'applied-settings.png') })
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    const invalid = '- id: terminal\n  config:\n    maxOutputBytes: -1\n'
    await editor().fill(invalid); await apply().click()
    await expect(error()).toContainText('maxOutputBytes must be a positive integer', { timeout: 180000 })
    await expect(editor()).toHaveValue(invalid)
    expect(await read(patch)).toBe(source)
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await manager!.screenshot({ path: join(artifacts, 'rejected-configuration.png'), fullPage: true })

    // Keep an unsaved draft while the Host exits, then repair its failed startup
    // through the same target's original installer without a working HTTP server.
    await manager!.close()
    const running = await RemoteHostClient.connect((await record()).loginUrl)
    try { await running.stop() } finally { running.disconnect() }
    await expect.poll(() => read(state)).toBe('')
    await writeFile(patch, invalid)
    const repairOpening = f.app.waitForEvent('window')
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(remote)
    manager = await repairOpening
    await expect(manager.locator('#description')).toContainText('The Host could not start')
    await expect(editor()).toHaveValue(invalid)
    await editor().fill('[]\n'); await apply().click()
    await expect(error()).toContainText('installed packages changed', { timeout: 60000 })
    await manager.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await manager.getByRole('button', { name: 'Discard edits and reload', exact: true }).click()
    await expect(editor()).toHaveValue(invalid)
    await editor().fill(source); await apply().click(); await complete()
    await manager.screenshot({ path: join(artifacts, 'startup-repaired.png'), fullPage: true })
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect.poll(() => manager!.isClosed()).toBe(true)
    await expect(remote.getByRole('dialog', { name: 'SSH authentication', exact: true })).toHaveCount(0)
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Keep this conversation draft through core changes.')
    expect((await remote.evaluate(() => window.rove.modules.inspect('configuration-note'))).source).toContain('Keep through configuration changes')
    await local.evaluate(id => window.rove.terminal.write(id, 'printf "%s" "$$" > profile-local-after\n'), localTerminal)
    await expect.poll(() => read(join(f.root, 'profile-local-after'))).toBe(await read(join(f.root, 'profile-local-before')))
    await remote.screenshot({ path: join(artifacts, 'recovered-workspace.png') })
  } catch (failure) {
    if (manager && !manager.isClosed()) {
      await test.info().attach('management-state', { body: await manager.locator('body').innerText(), contentType: 'text/plain' })
      await manager.screenshot({ path: test.info().outputPath('management-failure.png'), fullPage: true })
    }
    throw failure
  } finally {
    try { await f.close() }
    finally {
      try {
        if (await read(state)) {
          const host = await RemoteHostClient.connect((await record()).loginUrl)
          try { await host.stop() } finally { host.disconnect() }
          await expect.poll(() => read(state)).toBe('')
        }
      } finally { await ssh.close() }
    }
  }
})
}
