import { test, expect } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { remoteWorkspaceHost } from './remote-workspace-fixture.js'
import { remoteNetworkForward } from './remote-network-fixture.js'

test('cancelling connection after the remote page starts closes its shells without stopping the Host', async () => {
  test.setTimeout(60000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-cancel-connection-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  try {
    host = await remoteWorkspaceHost(root)
    const local = await f.launch()
    // Delay only the native completion notification. The actual remote page,
    // transport, Host and shell start normally before the user cancels.
    await f.app.evaluate(({ app }) => {
      const held = new Promise<void>(resolve => Reflect.set(globalThis, '__roveReleaseRemoteLoad', resolve))
      app.once('browser-window-created', (_event, window) => {
        const original = window.loadURL.bind(window)
        let next = true
        window.loadURL = async (...args) => {
          const result = await original(...args)
          if (next) { next = false; await held }
          return result
        }
      })
    })
    await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
    const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
    await dialog.getByLabel('Host sign-in URL').fill(host.loginUrl)
    const opening = f.app.waitForEvent('window')
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
    const remote = await opening
    await expect(remote.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1, { timeout: 30000 })
    const id = await remote.locator('.terminal-session').getAttribute('data-terminal-id')
    expect(await host.invoke('rove:terminal:list', root)).toEqual(expect.arrayContaining([expect.objectContaining({ id })]))
    await dialog.getByRole('button', { name: 'Cancel connection', exact: true }).click()
    await expect.poll(() => remote.isClosed()).toBe(true)
    await f.app.evaluate(() => { Reflect.get(globalThis, '__roveReleaseRemoteLoad')() })
    await expect.poll(() => host!.invoke('rove:terminal:list', root)).toEqual([])
    await expect(local.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
    expect(await host.invoke('rove:activity')).toMatchObject({ agentBusy: false })
    await mkdir('.artifacts/remote-connection-lifecycle', { recursive: true })
    await local.screenshot({ path: '.artifacts/remote-connection-lifecycle/cancelled.png' })
  } finally {
    if (f.app) await f.app.evaluate(() => { Reflect.get(globalThis, '__roveReleaseRemoteLoad')?.() }).catch(() => undefined)
    try { await f.close() } finally { await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})

test('offline window closure retries when the network returns and survives desktop restart without saved credentials', async () => {
  test.setTimeout(120000)
  const f = await attachmentFixture(false, (_, response) => response.writeHead(500).end())
  const root = await mkdtemp(join(tmpdir(), 'rove-offline-cleanup-'))
  let host: Awaited<ReturnType<typeof remoteWorkspaceHost>> | undefined
  let network: Awaited<ReturnType<typeof remoteNetworkForward>> | undefined
  try {
    host = await remoteWorkspaceHost(root)
    network = await remoteNetworkForward(new URL(host.loginUrl).origin)
    const loginUrl = network.loginUrl(host.loginUrl)
    let local = await f.launch()
    const open = async () => {
      await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
      const dialog = local.getByRole('dialog', { name: 'Connect to Host', exact: true })
      await dialog.getByLabel('Host sign-in URL').fill(loginUrl)
      const opening = f.app.waitForEvent('window')
      await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
      const page = await opening
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1, { timeout: 30000 })
      await expect(dialog).toHaveCount(0)
      return page
    }
    let remote = await open()
    const retained = await remote.locator('.terminal-session').getAttribute('data-terminal-id')
    await remote.getByRole('button', { name: 'Remote connection', exact: true }).click()
    await remote.getByRole('dialog', { name: 'Remote connection', exact: true }).getByRole('button', { name: 'Disconnect', exact: true }).click()
    const recovery = remote.getByRole('region', { name: 'Remote connection recovery' })
    await expect(recovery).toBeVisible()
    network.stall()
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect.poll(() => network!.stalled()).toBeGreaterThan(0)
    await recovery.getByRole('button', { name: 'Cancel connection', exact: true }).click()
    await expect(recovery.getByRole('button', { name: 'Reconnect', exact: true })).toBeEnabled()
    expect(await host.invoke('rove:terminal:list', root)).toEqual(expect.arrayContaining([expect.objectContaining({ id: retained })]))
    network.available(true)
    await recovery.getByRole('button', { name: 'Reconnect', exact: true }).click()
    await expect(remote.locator('.terminal-session[data-phase="ready"]')).toHaveAttribute('data-terminal-id', retained!)
    await host.invoke('rove:terminal:create', 'unrelated-shell', 'Independent owner', { tabId: 'unrelated-shell', workspace: root, restore: false })
    const rows = () => host!.invoke('rove:terminal:list', root) as Promise<Array<{ id: string }>>
    for (const restart of [false, true]) {
      const id = (await remote.locator('.terminal-session').getAttribute('data-terminal-id'))!
      network.available(false)
      await expect(remote.getByRole('region', { name: 'Remote connection recovery' })).toBeVisible()
      expect(await rows()).toEqual(expect.arrayContaining([expect.objectContaining({ id })]))
      await remote.close()
      await expect.poll(() => remote.isClosed()).toBe(true)
      expect(await rows()).toEqual(expect.arrayContaining([expect.objectContaining({ id })]))
      const statePath = join(f.root, 'profile/remote-window-cleanup.json')
      // Page.close can destroy the native window directly. Its closed event
      // starts asynchronous durable cleanup; browser destruction is not its commit.
      await expect.poll(async () => JSON.parse(await readFile(statePath, 'utf8')).windows).toHaveLength(1)
      const saved = await readFile(statePath, 'utf8')
      expect(JSON.parse(saved).windows).toHaveLength(1)
      expect(saved).not.toContain(new URL(loginUrl).searchParams.get('token'))
      expect(saved).not.toMatch(/cookie|dsh-auth|token/i)
      if (restart) {
        await f.stop()
        network.available(true)
        local = await f.launch()
        await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
        await expect(local.getByRole('status', { name: 'Pending remote cleanup' })).toBeVisible()
        await local.getByRole('dialog', { name: 'Connect to Host', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
        remote = await open()
      } else {
        await local.getByRole('button', { name: 'Connect to Host', exact: true }).click()
        await expect(local.getByRole('status', { name: 'Pending remote cleanup' })).toBeVisible()
        await local.screenshot({ path: '.artifacts/remote-connection-lifecycle/pending.png' })
        network.available(true)
        await expect(local.getByRole('status', { name: 'Pending remote cleanup' })).toHaveCount(0, { timeout: 20000 })
        await local.getByRole('dialog', { name: 'Connect to Host', exact: true }).getByRole('button', { name: 'Close', exact: true }).click()
      }
      await expect.poll(async () => (await rows()).some(row => row.id === id)).toBe(false)
      expect(await rows()).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'unrelated-shell' })]))
      // A reopened window may retain its live identity for crash recovery.
      // The acknowledged closed owner must be gone and no cleanup remain pending.
      expect(JSON.parse(await readFile(statePath, 'utf8')).windows).not.toEqual(expect.arrayContaining(JSON.parse(saved).windows))
      const status = await local.evaluate(() => window.rove.connections.status())
      expect(status.kind).toBe('local')
      if (status.kind === 'local') expect(status.pendingCleanup).toEqual([])
      await expect(local.locator('.terminal-session[data-phase="ready"]')).toHaveCount(1)
      if (!restart) remote = await open()
    }
    await remote.close()
    await expect.poll(() => rows()).toEqual([expect.objectContaining({ id: 'unrelated-shell' })])
  } finally {
    network?.available(true)
    try { await f.close() } finally { await network?.close(); await host?.stop(); await rm(root, { recursive: true, force: true }) }
  }
})
