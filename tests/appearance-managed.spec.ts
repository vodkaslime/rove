import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
const require = createRequire(resolve('apps/desktop/package.json'))

test('independent Desktop Plugins follows durable local appearance and retains YAML drafts', async () => {
  test.setTimeout(120_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-manager-appearance-')), profile = join(root, 'profile')
  await mkdir(profile)
  // The retained seed is a carrier fixture, not a matching new release. Explicit
  // preference avoids asserting that its old Host already has the new default.
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ 'ui-theme': { preference: 'dark', fontSize: 14 } }))
  const env = { ...process.env, ROVE_MODEL: '', ROVE_WORKSPACE: root, ROVE_RUNTIME_DIR: process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime') }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SETTINGS_PATH', 'ROVE_DATA_HOME', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID']) delete env[key]
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    const openManager = async () => {
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      return opened
    }
    let manager = await openManager()
    await expect(manager.getByRole('heading', { name: 'Desktop Plugins', exact: true })).toBeVisible()
    await expect(manager.locator('body')).toHaveCSS('background-color', 'rgb(13, 15, 16)')
    const editor = manager.getByRole('textbox', { name: 'Core configuration YAML', exact: true })
    await expect(editor).toHaveValue('[]\n')
    await editor.fill('# Appearance must not discard this draft\n[]\n')
    await manager.screenshot({ path: test.info().outputPath('manager-dark.png') })
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Light', exact: true }).click()
    await expect(page.locator('body')).not.toHaveAttribute('data-ds-dark-theme', '')
    await expect.poll(async () => JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8'))['ui-theme']?.preference).toBe('light')
    await expect.poll(() => app!.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('light')
    await expect(manager.locator('body')).toHaveCSS('background-color', 'rgb(250, 250, 248)')
    await expect(editor).toHaveValue('# Appearance must not discard this draft\n[]\n')
    await manager.screenshot({ path: test.info().outputPath('manager-light.png') })
    await manager.reload()
    await expect(manager.locator('body')).toHaveCSS('background-color', 'rgb(250, 250, 248)')
    await expect(editor).toHaveValue('# Appearance must not discard this draft\n[]\n')
    expect(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('light')
    await page.getByRole('button', { name: 'System', exact: true }).click()
    await expect.poll(() => app!.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('system')
    await page.getByRole('button', { name: 'Dark', exact: true }).click()
    await expect(manager.locator('body')).toHaveCSS('background-color', 'rgb(13, 15, 16)')
    await expect(editor).toHaveValue('# Appearance must not discard this draft\n[]\n')
  } finally { try { await app?.close() } finally { await rm(root, { force: true, recursive: true }) } }
})
