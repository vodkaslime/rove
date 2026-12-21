import { test, expect } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { remotePackageFixture } from './remote-package-fixture.js'

const read = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

test('explicit remote Host stop confirms its scope, drains remote work and reconnects saved work without changing the local workspace', async () => {
  test.setTimeout(120000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-native-host-stop-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  try {
    const plugins = await remotePackageFixture(root)
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugins.config })
    await host.invoke('rove:model:configure', { provider: 'fixture', model: 'remote-stop-draft', endpoint: f.env.ROVE_BASE_URL })
    const local = await f.launch()
    const terminals = (page: typeof local) => page.locator('.terminal-session[data-phase="ready"]')
    await expect(terminals(local)).toHaveCount(1)
    const localId = (await terminals(local).getAttribute('data-terminal-id'))!
    await local.getByRole('textbox', { name: 'Message to agent' }).fill('Local work remains available')
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const connecting = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await connecting.getByLabel('Host sign-in URL').fill(host.loginUrl)
    const opening = f.app.waitForEvent('window')
    await connecting.getByRole('button', { name: 'Connect', exact: true }).click()
    const remote = await opening
    await expect(terminals(remote)).toHaveCount(1, { timeout: 30000 })
    await expect(connecting).toHaveCount(0)
    const remoteId = (await terminals(remote).getAttribute('data-terminal-id'))!
    const proof = join(root, 'shell.pid')
    await remote.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: remoteId, command: `printf '%s' "$$" > ${quote(proof)}\n` })
    await expect.poll(() => read(proof)).toMatch(/^\d+$/)
    const pid = Number(await read(proof))
    await remote.getByRole('textbox', { name: 'Message to agent' }).fill('Retained remote draft')
    const counter = remote.getByRole('region', { name: 'Remote counter', exact: true })
    await counter.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter.getByLabel('Count', { exact: true })).toHaveText('1')
    await f.app.evaluate(({ dialog }) => {
      Reflect.set(globalThis, '__roveStopAnswer', 1)
      Reflect.set(globalThis, '__roveStopConfirmations', [])
      dialog.showMessageBox = async (...args: unknown[]) => {
        const options = args.length === 2 ? args[1] : args[0]
        Reflect.get(globalThis, '__roveStopConfirmations').push(options)
        return { response: Reflect.get(globalThis, '__roveStopAnswer'), checkboxChecked: false }
      }
    })
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    const controls = remote.getByRole('dialog', { name: 'Remote connection', exact: true })
    await controls.getByRole('button', { name: 'Stop remote Host…', exact: true }).click()
    await expect(controls.getByRole('button', { name: 'Stop remote Host…', exact: true })).toBeEnabled()
    expect(await f.app.evaluate(() => Reflect.get(globalThis, '__roveStopConfirmations'))).toEqual([
      expect.objectContaining({ message: 'Stop this remote Host?', detail: expect.stringContaining(root), defaultId: 1, cancelId: 1 }),
    ])
    process.kill(pid, 0)
    expect(await host.invoke('rove:terminal:list', root)).toEqual(expect.arrayContaining([expect.objectContaining({ id: remoteId })]))
    await expect(counter.getByLabel('Count', { exact: true })).toHaveText('1')
    await f.app.evaluate(() => Reflect.set(globalThis, '__roveStopAnswer', 0))
    await controls.getByRole('button', { name: 'Stop remote Host…', exact: true }).click()
    const recovery = remote.getByRole('region', { name: 'Remote connection recovery' })
    await expect(recovery).toContainText('Shutdown requested')
    await expect.poll(() => { try { process.kill(pid, 0); return false } catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH' } }).toBe(true)
    await expect(local.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Local work remains available')
    await expect(terminals(local)).toHaveAttribute('data-terminal-id', localId)
    const localProof = join(root, 'local-still-running')
    await local.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: localId, command: `printf usable > ${quote(localProof)}\n` })
    await expect.poll(() => read(localProof)).toBe('usable')
    await mkdir('.artifacts/remote-host-lifecycle', { recursive: true })
    await remote.screenshot({ path: '.artifacts/remote-host-lifecycle/stopped.png' })
    await host.stop()
    host = await remoteWorkspaceHost(root, { ROVE_PLUGIN_CONFIG: plugins.config })
    await recovery.getByLabel('Host sign-in URL').fill(host.loginUrl)
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(terminals(remote)).toHaveCount(1, { timeout: 30000 })
    await expect(remote.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Retained remote draft')
    await expect(counter.getByLabel('Count', { exact: true })).toHaveText('0')
    await remote.screenshot({ path: '.artifacts/remote-host-lifecycle/restarted.png' })
  } finally {
    try { await f.close() }
    finally { await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})
