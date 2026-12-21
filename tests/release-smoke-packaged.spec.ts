import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { saveWorkspaceLayout } from './workbench-actions.js'

test('delivered native application starts a real terminal and restores it after restart', async () => {
  test.setTimeout(300_000)
  const executable = process.env.ROVE_TEST_EXECUTABLE
  if (!executable) throw new Error('Set ROVE_TEST_EXECUTABLE to the extracted native application executable')
  const root = await mkdtemp(join(tmpdir(), 'rove-release-smoke-'))
  const workspace = join(root, 'workspace'), profile = join(root, 'profile')
  await mkdir(workspace)
  const env: Record<string, string> = {
    ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash',
  }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS', 'FORCE_COLOR', 'ROVE_NODE_BINARY',
    'ROVE_RUNTIME_DIR', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV',
    'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_API_KEY']) delete env[name]
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: resolve(executable), args: ['--disable-gpu', `--user-data-dir=${profile}`],
      chromiumSandbox: true, cwd: workspace, env, timeout: 60_000 })
    app.process().stderr?.on('data', chunk => { diagnostics += chunk.toString() })
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
    page = await app.firstWindow()
    await waitForNativeStartup(page, 90_000)
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    return page
  }
  try {
    let current = await launch()
    const terminal = (await current.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    // Split the marker so command echo alone cannot satisfy the PTY assertion.
    await current.evaluate(id => window.rove.terminal.write(id, 'printf "release-%s\\n" "smoke-ready"\n'), terminal)
    await expect.poll(() => current.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal),
      { timeout: 30_000 }).toContain('release-smoke-ready')
    // Output belongs to saved tabs. A fresh, unsaved layout has no restoration owner.
    await saveWorkspaceLayout(current)
    await expect(current.locator('.layout-save-status')).toHaveText('Layout saved')
    const session = (await current.evaluate(() => window.rove.state())).sessionId
    await app!.close(); app = undefined
    current = await launch()
    expect((await current.evaluate(() => window.rove.state())).sessionId).toBe(session)
    const restored = (await current.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    await expect.poll(() => current.evaluate(async id => (await window.rove.terminal.capture(id)).text, restored),
      { timeout: 30_000 }).toContain('release-smoke-ready')
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: test.info().outputPath('native-startup-failure.png') }).catch(() => {})
    throw error
  } finally {
    await test.info().attach('native-stderr', { body: diagnostics, contentType: 'text/plain' })
    try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
  }
})
