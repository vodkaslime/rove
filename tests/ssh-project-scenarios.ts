import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { attachmentFixture } from './attachment-scenarios.js'
import { sshServerFixture } from './ssh-server-fixture.js'
import { RemoteHostClient } from '../apps/desktop/electron/remote-host-client.js'

const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

async function unlock(page: Page, passphrase: string) {
  const prompt = page.getByRole('dialog', { name: 'SSH authentication', exact: true })
  await expect(prompt).toContainText('passphrase')
  await prompt.getByLabel('SSH response', { exact: true }).fill(passphrase)
  await prompt.getByRole('button', { name: 'Continue', exact: true }).click()
}

export function sshProjectScenarios(resolveExecutable?: () => string) {
  const artifacts = resolve(process.env.ROVE_TEST_REMOTE_HOST_ARTIFACTS ?? '.artifacts/remote-host-desktop-delivery', resolveExecutable ? 'packaged' : 'source')
  test.beforeEach(() => mkdir(artifacts, { recursive: true }))
  const fixture = async () => {
    const executable = resolveExecutable?.()
    const f = await attachmentFixture(Boolean(executable), (_, response) => response.writeHead(500).end(), executable)
    f.env.SHELL = '/bin/bash'
    if (executable) {
      // A packaged application must use its own archive even with a stale developer override.
      f.env.ROVE_REMOTE_HOST_PACKAGE = join(f.root, 'unavailable-source-package')
      for (const key of ['ROVE_NODE_BINARY', 'NODE_PATH', 'NODE_OPTIONS', 'FORCE_COLOR']) delete f.env[key]
      if (executable.endsWith('.AppImage')) f.env.APPIMAGE_EXTRACT_AND_RUN = '1'
    }
    return f
  }

test('SSH project preparation installs a Host, retains its work and reopens a saved project without a copied sign-in URL', async () => {
  test.setTimeout(240000)
  test.skip(!resolveExecutable && !process.env.ROVE_REMOTE_HOST_PACKAGE, 'Set ROVE_REMOTE_HOST_PACKAGE to a matching prepared remote runtime.')
  const f = await fixture()
  const ssh = await sshServerFixture({ isolatedHome: true })
  const workspace = join(ssh.remoteHome!, "project ' 雪 $() `literal`")
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const state = join(home, 'host.json')
  const record = async () => JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  try {
    await mkdir(workspace)
    await ssh.trust()
    let local = await f.launch()
    if (resolveExecutable) {
      const facts = await f.app.evaluate(({ app }) => ({ packaged: app.isPackaged, version: app.getVersion(), resources: process.resourcesPath,
        packageDirectory: process.env.ROVE_REMOTE_HOST_PACKAGE }))
      expect(facts.packaged).toBe(true)
      expect(facts.packageDirectory).toBe(join(facts.resources, 'remote-host'))
      const descriptor = JSON.parse(await readFile(join(facts.packageDirectory!, 'remote-host.json'), 'utf8'))
      expect(descriptor.applicationVersion).toBe(facts.version)
      await writeFile(join(artifacts, 'packaged-host.json'), JSON.stringify({ ...facts, descriptor }, null, 2) + '\n')
    }
    const localId = await ready(local).getAttribute('data-terminal-id')
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill(workspace)
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await expect(form.getByLabel('Host sign-in URL', { exact: true })).toHaveCount(0)
    await local.screenshot({ path: join(artifacts, 'project-form.png') })
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    await unlock(local, ssh.passphrase)
    await expect(form.getByRole('status', { name: 'Remote project preparation', exact: true })).toBeVisible()
    await local.screenshot({ path: join(artifacts, 'project-progress.png') })
    const opening = f.app.waitForEvent('window', { timeout: 120000 })
    let remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    const first = await record(), terminalId = (await ready(remote).getAttribute('data-terminal-id'))!
    const status = await remote.evaluate(() => window.rove.connections.status())
    expect(status).toMatchObject({ kind: 'remote', ssh: { project: workspace } })
    expect(JSON.stringify(status)).not.toContain(new URL(first.loginUrl).search)
    await expect(form).toHaveCount(0)
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId!)
    await remote.evaluate(async () => { await window.rove.modules.create({ name: 'ssh-project-note', description: 'Prepared remote project', template: 'note' }) })
    await remote.evaluate(id => window.rove.terminal.write(id, 'export ROVE_PROJECT_WORK=retained; printf "%s|%s" "$$" "$ROVE_PROJECT_WORK" > before\n'), terminalId)
    await expect.poll(() => read(join(workspace, 'before'))).toMatch(/^\d+\|retained$/)
    const proof = await read(join(workspace, 'before'))
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    let controls = remote.getByRole('dialog', { name: 'Remote connection', exact: true })
    await controls.getByLabel('Connection name', { exact: true }).fill('Prepared project')
    await controls.getByLabel('Open when Rove starts', { exact: true }).check()
    await expect(controls.getByLabel('Remember sign-in in system credential storage')).toHaveCount(0)
    await controls.getByRole('button', { name: 'Save connection', exact: true }).click()
    await expect(controls.getByText('Connection saved.', { exact: true })).toBeVisible()
    const saved = (await remote.evaluate(() => window.rove.connections.list())).connections[0]!
    expect(saved.ssh?.project).toBe(workspace)
    expect(saved.hasSignIn).toBe(false)
    await controls.getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
    await expect(remote.getByLabel('Host sign-in URL', { exact: true })).toHaveCount(0)
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(remote, ssh.passphrase)
    await expect(ready(remote)).toHaveAttribute('data-terminal-id', terminalId, { timeout: 30000 })
    expect((await record()).info.instanceId).toBe(first.info.instanceId)
    await remote.evaluate(id => window.rove.terminal.write(id, 'printf "%s|%s" "$$" "$ROVE_PROJECT_WORK" > after\n'), terminalId)
    await expect.poll(() => read(join(workspace, 'after'))).toBe(proof)
    await writeFile(join(artifacts, 'project-diagnostics.json'), JSON.stringify(await remote.evaluate(() => window.rove.diagnostics.read()), null, 2) + '\n')
    await remote.screenshot({ path: join(artifacts, 'project-connected.png') })
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    controls = remote.getByRole('dialog', { name: 'Remote connection', exact: true })
    await f.app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
    await controls.getByRole('button', { name: 'Stop remote Host…', exact: true }).click()
    await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toContainText('Reconnect to start')
    await expect.poll(() => read(state)).toBe('')
    await remote.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await unlock(remote, ssh.passphrase)
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    expect((await record()).info.instanceId).not.toBe(first.info.instanceId)
    expect((await remote.evaluate(() => window.rove.modules.inspect('ssh-project-note'))).source).toContain('Prepared remote project')
    await f.stop()
    local = await f.launch()
    const restored = f.app.waitForEvent('window', { timeout: 30000 })
    await unlock(local, ssh.passphrase)
    remote = await restored
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    expect((await remote.evaluate(() => window.rove.connections.list())).connections[0]!.ssh?.project).toBe(workspace)
    const settings = await readFile(join(f.root, 'profile/settings.json'), 'utf8')
    expect(settings).not.toContain(ssh.passphrase)
    expect(settings).not.toContain(new URL((await record()).loginUrl).search)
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

test('cancelling native preparation during installation leaves local work available and reconnects after the admitted install finishes', async () => {
  test.setTimeout(240000)
  test.skip(!resolveExecutable && !process.env.ROVE_REMOTE_HOST_PACKAGE, 'Set ROVE_REMOTE_HOST_PACKAGE to a matching prepared remote runtime.')
  const f = await fixture()
  const ssh = await sshServerFixture({ isolatedHome: true })
  const workspace = join(ssh.remoteHome!, 'cancelled native installation')
  const home = join(ssh.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const state = join(home, 'host.json'), controlLock = join(home, 'host-control.lock'), packageLock = join(home, 'desktop/lock')
  let pnpm = 0, installer = 0, held = false
  const resume = () => {
    if (!held) return
    try { process.kill(pnpm, 'SIGCONT') } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error }
    held = false
  }
  try {
    await mkdir(workspace)
    await ssh.trust()
    const local = await f.launch(), localId = (await ready(local).getAttribute('data-terminal-id'))!
    await f.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.setSize(900, 640) })
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const form = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await form.getByLabel('Connection method', { exact: true }).selectOption('ssh-project')
    await form.getByLabel('SSH destination', { exact: true }).fill(ssh.destination)
    await form.getByLabel('Remote project directory', { exact: true }).fill('~/cancelled native installation')
    await form.getByText('SSH file options', { exact: true }).click()
    await form.getByLabel('SSH configuration file', { exact: true }).fill(ssh.configFile)
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    await unlock(local, ssh.passphrase)
    await expect.poll(async () => {
      installer = Number(await read(controlLock)); pnpm = Number(await read(packageLock))
      return installer > 0 && pnpm > 0 && installer !== pnpm
    }, { timeout: 120000, intervals: [20] }).toBe(true)
    // Hold the actual admitted pnpm process so cancellation is observed during installation.
    process.kill(pnpm, 'SIGSTOP'); held = true
    await expect(form.getByRole('status', { name: 'Remote project preparation', exact: true })).toContainText('An installation already in progress finishes')
    await form.getByRole('button', { name: 'Cancel preparation', exact: true }).click()
    await expect(form.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled()
    await expect(form.getByRole('alert')).toContainText('An installation already started may finish remotely')
    await expect(form.getByRole('heading', { name: 'Connect to Host', exact: true })).toBeInViewport({ ratio: 1 })
    await expect(form.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 })
    expect(f.app.windows()).toHaveLength(1)
    process.kill(installer, 0)
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId)
    await local.screenshot({ path: join(artifacts, 'native-cancelled.png') })
    resume()
    await expect.poll(async () => !await read(controlLock) && !await read(packageLock) && Boolean(await read(state)), { timeout: 90000 }).toBe(true)
    const installed = JSON.parse(await read(state)) as { info: { instanceId: string } }
    const opening = f.app.waitForEvent('window', { timeout: 30000 })
    await form.getByRole('button', { name: 'Connect', exact: true }).click()
    await unlock(local, ssh.passphrase)
    const remote = await opening
    await expect(ready(remote)).toHaveCount(1, { timeout: 30000 })
    expect(JSON.parse(await read(state)).info.instanceId).toBe(installed.info.instanceId)
    await expect(ready(local)).toHaveAttribute('data-terminal-id', localId)
    await remote.evaluate(async () => { await window.rove.modules.create({ name: 'after-cancellation', description: 'Usable after installation cancellation', template: 'note' }) })
    await remote.screenshot({ path: join(artifacts, 'native-retried.png') })
  } finally {
    resume()
    try { await f.close() }
    finally {
      try {
        if (installer) await expect.poll(async () => !await read(controlLock), { timeout: 90000 }).toBe(true)
        if (await read(state)) {
          const record = JSON.parse(await read(state)) as { loginUrl: string }
          const cleanup = await RemoteHostClient.connect(record.loginUrl)
          try { await cleanup.stop() } finally { cleanup.disconnect() }
          await expect.poll(() => read(state)).toBe('')
        }
      } finally { await ssh.close() }
    }
  }
})
}
