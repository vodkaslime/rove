import { conversationAction } from './workbench-actions.js'
import { test, expect, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { remotePackageFixture } from './remote-package-fixture.js'
import { sshServerFixture } from './ssh-server-fixture.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

async function connectForm(page: Page, ssh: Awaited<ReturnType<typeof sshServerFixture>>, url: string) {
  await page.getByRole('button', { name: 'Connect to Host', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Connect to Host', exact: true })
  await form.getByLabel('Connection method', { exact: true }).selectOption('ssh')
  await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
  await form.getByText('SSH file options', { exact: true }).click()
  await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
  await form.getByLabel('Host sign-in URL', { exact: true }).fill(url)
  await form.getByRole('button', { name: 'Connect', exact: true }).click()
  return form
}
async function unlock(page: Page, passphrase: string) {
  const prompt = page.getByRole('dialog', { name: 'SSH authentication', exact: true })
  await expect(prompt).toContainText('passphrase')
  await prompt.getByLabel('SSH response', { exact: true }).fill(passphrase)
  await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
}

test('SSH windows use actual host trust and encrypted keys, retain remote work through reconnect, and reopen a saved connection', async () => {
  test.setTimeout(120000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-ssh-workspace-')), ssh = await sshServerFixture()
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  try {
    const plugins = await remotePackageFixture(root)
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugins.config })
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'ssh-fixture', endpoint: f.env.ROVE_BASE_URL })
    let local = await f.launch()
    const localId = await ready(local).getAttribute('data-terminal-id')
    const saved = await local.evaluate(() => window.rove.connections.list())
    expect(saved.storage.available, 'This journey requires actual OS credential encryption').toBe(true)
    await connectForm(local, ssh, host.loginUrl)
    const trust = local.getByRole('dialog', { name: 'Verify SSH host', exact: true })
    await expect(trust).toContainText('SHA256:')
    await local.screenshot({ path: '.artifacts/ssh-connections/trust.png' })
    await trust.getByRole('button', { name: 'Trust this host', exact: true }).click()
    let opening = f.app.waitForEvent('window')
    await unlock(local, ssh.passphrase)
    let remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    const id = (await ready(remote).getAttribute('data-terminal-id'))!
    const counter = remote.getByRole('region', { name: 'Remote counter', exact: true })
    await counter.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter.getByLabel('Count', { exact: true })).toHaveText('1')
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Remote draft through SSH')
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
      command: `export ROVE_SSH_PROOF=retained; printf '%s|%s|%s' "$$" "$ROVE_SSH_PROOF" "$PWD" > ${quote(join(root, 'before'))}\n` })
    await expect.poll(() => read(join(root, 'before'))).toMatch(/^\d+\|retained\|/)
    const proof = await read(join(root, 'before'))
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    const controls = remote.getByRole('dialog', { name: 'Remote connection', exact: true })
    await expect(controls).toContainText(`SSH · ${ssh.destination}`)
    await controls.getByLabel('Connection name', { exact: true }).fill('SSH development')
    await controls.getByLabel('Remember sign-in in system credential storage').check()
    await controls.getByLabel('Open when Rove starts').check()
    await controls.getByRole('button', { name: 'Save connection', exact: true }).click()
    await expect(controls.getByText('Connection saved.', { exact: true })).toBeVisible()
    const record = (await remote.evaluate(() => window.rove.connections.list())).connections[0]!
    expect(record.ssh).toMatchObject({ destination: ssh.destination, configFile: ssh.configFile, remotePort: Number(new URL(host.loginUrl).port) })
    await controls.getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    await assertPortClosed(record.origin)
    expect(await host.invoke('rove:terminal:list', root)).toEqual(expect.arrayContaining([expect.objectContaining({ id })]))
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId!)
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(remote, ssh.passphrase)
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', id, { timeout: 30000 })
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Remote draft through SSH')
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
      command: `printf '%s|%s|%s' "$$" "$ROVE_SSH_PROOF" "$PWD" > ${quote(join(root, 'after'))}\n` })
    await expect.poll(() => read(join(root, 'after'))).toBe(proof)
    await remote.screenshot({ path: '.artifacts/ssh-connections/connected.png' })
    // An existing native deletion transaction restarts the local Node Host.
    // Its SSH forward closes, while the independent remote shell stays alive.
    const localSession = await local.evaluate(() => window.rove.sessions.current())
    if (!localSession) throw new Error('The local workspace must have a conversation before testing deletion')
    await f.app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    await local.getByRole('button', { name: 'Conversations', exact: true }).click()
    const restarted = local.waitForEvent('domcontentloaded', { timeout: 30000 })
    await conversationAction(local.getByRole('dialog', { name: 'Conversations', exact: true }), localSession, 'Delete')
    await restarted
    await expect(ready(local)).toHaveCount(1, { timeout: 30000 })
    await expect(ready(local)).not.toHaveAttribute('data-terminal-id', localId!)
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(remote, ssh.passphrase)
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', id, { timeout: 30000 })
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id,
      command: `printf '%s|%s|%s' "$$" "$ROVE_SSH_PROOF" "$PWD" > ${quote(join(root, 'after-local-restart'))}\n` })
    await expect.poll(() => read(join(root, 'after-local-restart'))).toBe(proof)
    await f.stop()
    await assertPortClosed(record.origin)
    local = await f.launch()
    opening = f.app.waitForEvent('window')
    await unlock(local, ssh.passphrase)
    remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Remote draft through SSH')
    const restored = (await remote.evaluate(() => window.rove.connections.list())).connections[0]!
    expect(restored.ssh).toEqual(record.ssh)
    expect(restored.hasSignIn).toBe(true)
    const settings = await readFile(join(f.root, 'profile/settings.json'), 'utf8')
    expect(settings).not.toContain(ssh.passphrase)
    expect(settings).not.toContain(new URL(host.loginUrl).search)
    expect(settings).toContain(ssh.configFile)
  } finally { await f.close(); await host?.stop(); await ssh.close(); await rm(root, { recursive: true, force: true }) }
})

async function assertPortClosed(origin: string) {
  await expect.poll(async () => { try { await fetch(origin, { signal: AbortSignal.timeout(1000) }); return false } catch { return true } }).toBe(true)
}

test('cancelling SSH authentication leaves local work usable and changed host keys refuse reconnection', async () => {
  test.setTimeout(90000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-ssh-cancel-')), ssh = await sshServerFixture()
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  try {
    host = await remoteWorkspaceHost(root)
    const local = await f.launch(), localId = await ready(local).getAttribute('data-terminal-id')
    const form = await connectForm(local, ssh, host.loginUrl)
    const trust = local.getByRole('dialog', { name: 'Verify SSH host', exact: true })
    await trust.getByRole('button', { name: 'Cancel SSH authentication', exact: true }).click()
    await expect(trust).toHaveCount(0)
    await expect(form.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled()
    expect(await read(ssh.knownHosts)).toBe('')
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    await trust.getByRole('button', { name: 'Trust this host', exact: true }).click()
    const opening = f.app.waitForEvent('window')
    await unlock(local, ssh.passphrase)
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Remote connection', exact: true }).getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    await ssh.changeHostKey()
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toContainText('HOST IDENTIFICATION HAS CHANGED')
    await expect(remote.getByRole('dialog', { name: 'Verify SSH host', exact: true })).toHaveCount(0)
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId!)
    await local.getByRole('textbox', { name: 'Message to agent' }).fill('Local work remains available')
  } finally { await f.close(); await host?.stop(); await ssh.close(); await rm(root, { recursive: true, force: true }) }
})

test('closing an initiating window cancels its SSH prompt while another local window can connect', async () => {
  test.setTimeout(90000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-ssh-owner-')), ssh = await sshServerFixture()
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  try {
    host = await remoteWorkspaceHost(root)
    const local = await f.launch(), project = join(f.root, 'second-project')
    await mkdir(project)
    const opened = f.app.waitForEvent('window')
    await local.evaluate(path => window.rove.workspaces.openWindow(path), project)
    const second = await opened
    await expect(ready(second)).toHaveCount(1, { timeout: 30000 })
    const secondId = await ready(second).getAttribute('data-terminal-id')
    await connectForm(local, ssh, host.loginUrl)
    await expect(local.getByRole('dialog', { name: 'Verify SSH host', exact: true })).toBeVisible()
    await local.close()
    await expect.poll(() => local.isClosed()).toBe(true)
    expect(await read(ssh.knownHosts)).toBe('')
    await expect(ready(second)).toHaveAttribute('data-terminal-id', secondId!)
    await connectForm(second, ssh, host.loginUrl)
    await second.getByRole('dialog', { name: 'Verify SSH host', exact: true }).getByRole('button', { name: 'Trust this host', exact: true }).click()
    const connected = f.app.waitForEvent('window')
    await unlock(second, ssh.passphrase)
    const remote = await connected
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    expect(f.app.windows()).toHaveLength(2)
  } finally { await f.close(); await host?.stop(); await ssh.close(); await rm(root, { recursive: true, force: true }) }
})
