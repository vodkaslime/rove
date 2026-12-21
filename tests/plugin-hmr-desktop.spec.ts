import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { remotePackageFixture, buildRemoteClient } from './remote-package-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('Client HMR releases subscriptions, reports activation failure and recovers on the next rebuild', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-hmr-desktop-'))
  let app: ElectronApplication | undefined
  try {
    const fixture = await remotePackageFixture(root)
    const sourcePath = join(fixture.packageDir, 'client-source.js')
    const source = await readFile(sourcePath, 'utf8')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_PLUGIN_CONFIG: fixture.config, ROVE_PLUGIN_DEV: '1', ROVE_MODEL: '' }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    const panel = page.getByRole('region', { name: 'Remote counter', exact: true })
    await expect(panel.getByRole('status', { name: 'Connection', exact: true })).toHaveText('Live')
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
    const before = await stats()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = (await page.evaluate(() => window.rove.terminal.list()))[0]

    await writeFile(sourcePath, source.replace('await ctx.remote.$mount(remote)', 'throw new Error("Reload fixture failed")'))
    await buildRemoteClient(fixture.packageDir)
    const failure = page.getByRole('alert', { name: 'Plugin startup failures' })
    await expect(failure).toContainText('Reload fixture failed')
    await expect(failure).toContainText('@rove-fixture/remote-counter')
    await expect.poll(async () => (await stats()).watching).toBe(0)
    await expect(panel).toHaveCount(0)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')

    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-plugin-hmr-failure.png' })

    await writeFile(sourcePath, source.replace("React.createElement('h2', null, 'Remote counter')", "React.createElement('h2', null, 'Rebuilt counter')"))
    await buildRemoteClient(fixture.packageDir)
    await expect(panel.getByRole('heading')).toHaveText('Rebuilt counter')
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await expect(failure).toHaveCount(0)
    await expect.poll(async () => (await stats()).watching).toBe(1)
    expect((await stats()).completed).toBeGreaterThan(before.completed)
    expect((await page.evaluate(() => window.rove.terminal.list()))[0].id).toBe(terminal.id)

    await page.reload()
    await expect(panel.getByRole('heading')).toHaveText('Rebuilt counter')
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await expect.poll(async () => (await stats()).watching).toBe(1)
    await panel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('2')
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
