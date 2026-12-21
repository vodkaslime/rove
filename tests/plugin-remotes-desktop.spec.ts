import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { remotePackageFixture } from './remote-package-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('an independent Client package mounts strict Remotes, streams real service changes and cancels on page reload', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remotes-desktop-'))
  let app: ElectronApplication | undefined
  try {
    const fixture = await remotePackageFixture(root)
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: fixture.config, ROVE_MODEL: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    const panel = page.getByRole('region', { name: 'Remote counter', exact: true })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('status', { name: 'Connection', exact: true })).toHaveText('Live')
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('0')
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const stats = () => page.evaluate(async () => {
      const rpcId = crypto.randomUUID()
      const response = await window.rove.remote.request(rpcId, '/api/remoteCounter/stats', {
        type: 'client-request', rpcId, method: 'remoteCounter/stats', payload: { args: {} },
      }) as { result: { ok: boolean; value: { watching: number; completed: number } } }
      if (!response.result.ok) throw new Error('Counter diagnostics failed')
      return response.result.value
    })
    await panel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await panel.getByRole('button', { name: 'Pause stream', exact: true }).click()
    await expect.poll(async () => (await stats()).watching).toBe(0)
    await panel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await panel.getByRole('button', { name: 'Resume stream', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('2')
    const before = await stats()
    await page.reload()
    await expect(panel.getByRole('status', { name: 'Connection', exact: true })).toHaveText('Live')
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('2')
    await expect.poll(async () => (await stats()).watching).toBe(1)
    expect((await stats()).completed).toBeGreaterThan(before.completed)
    await expect(panel.getByRole('alert')).toHaveCount(0)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-plugin-remotes.png' })
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
