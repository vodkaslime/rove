import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('a failed package download retains progress across window replacement and leaves the workspace available for retry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-package-feedback-'))
  const workspace = join(root, 'workspace')
  await mkdir(workspace)
  const registry = await registryFixture(root, process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime'))
  const release = await registry.pauseNextMutation({ fail: true })
  let app: ElectronApplication | undefined
  try {
    const env = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: registry.runtime, ROVE_MODEL: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    const openManager = async () => {
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      return opened
    }
    let manager = await openManager()
    await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill('@rove-example/focus-timer@0.1.0')
    await manager.getByRole('button', { name: 'Install', exact: true }).click()
    const progress = () => manager.getByRole('region', { name: 'Package operation', exact: true })
    await expect(progress()).toHaveAttribute('data-phase', 'installing')
    await progress().getByText('Package manager output', { exact: true }).click()
    await expect(progress().getByLabel('Package manager output', { exact: true })).toContainText('Retrying fixture download')
    await expect(progress()).not.toContainText('package-fixture-secret')
    await manager.close()
    manager = await openManager()
    await expect(progress()).toHaveAttribute('data-phase', 'installing')
    await expect(manager.getByRole('button', { name: 'Install', exact: true })).toBeDisabled()
    await release()
    await expect(progress()).toHaveAttribute('data-phase', 'failed')
    await expect(manager.getByRole('status')).toContainText('Package download fixture failed')
    await expect(manager.getByRole('button', { name: 'Install', exact: true })).toBeEnabled()
    await expect(manager.getByText('No Desktop plugins are installed.')).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Updating plugin packages', exact: true })).not.toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await mkdir('.artifacts', { recursive: true })
    await manager.screenshot({ path: '.artifacts/rove-package-download-failure.png' })
  } finally {
    await release()
    await app?.close()
    await registry.close()
    await rm(root, { recursive: true, force: true })
  }
})
