import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

const require = createRequire(resolve('apps/desktop/package.json'))
for (const preference of ['fresh', 'light', 'dark', 'system'] as const) {
  test(`native first paint and Host handoff preserve ${preference} appearance`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'rove-appearance-'))
    const profile = join(root, 'profile'), pause = join(root, 'pause'), config = join(root, 'plugins.json')
    await mkdir(profile)
    if (preference !== 'fresh') await writeFile(join(profile, 'settings.json'), JSON.stringify({ 'ui-theme': { preference, fontSize: 16 } }))
    await writeFile(pause, '')
    const fixture = join(root, 'wait.mjs')
    await writeFile(fixture, `import { existsSync } from 'node:fs'; export async function apply() { while (existsSync(${JSON.stringify(pause)})) await new Promise(resolve => setTimeout(resolve, 25)); }`)
    await writeFile(config, JSON.stringify([{ id: 'appearance-wait', name: fixture }]))
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: '', ROVE_PLUGIN_CONFIG: config }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SETTINGS_PATH', 'ROVE_DATA_HOME', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID']) delete env[key]
    let app: ElectronApplication | undefined
    try {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
      const page = await app.firstWindow()
      await expect(page.getByRole('main', { name: 'Workspace startup' })).toBeVisible()
      const native = await app.evaluate(({ nativeTheme }) => ({ source: nativeTheme.themeSource, dark: nativeTheme.shouldUseDarkColors }))
      expect(native.source).toBe(preference === 'fresh' ? 'dark' : preference)
      const dark = preference === 'fresh' || preference === 'dark' || (preference === 'system' && native.dark)
      // Rove's palette registry owns the semantic canvas. The warm light
      // palette is intentionally distinct from Harness's historical #fafaf8
      // foundation token.
      const expected = dark ? 'rgb(13, 15, 16)' : 'rgb(245, 247, 242)'
      // The framework-free Harness boot page mounts before the Rove handoff and
      // intentionally has no renderer-owned `.boot-screen` class. Both phases
      // are the same startup surface and expose the stable data selector.
      await expect(page.locator('[data-dsh-boot], .boot-screen').first()).toHaveCSS('background-color', expected)
      await page.screenshot({ path: test.info().outputPath(`${preference}-native.png`) })
      // Capture every painted frame of a native reload while the actual Host is gated.
      // This samples before the original Client presenter can conceal an incorrect boot theme.
      await page.addInitScript(() => {
        const samples: Array<{ dark: boolean; background: string; font: string }> = []
        Object.assign(window, { appearanceFrames: samples })
        const sample = () => {
          if (document.body && document.querySelector('[data-dsh-boot], .boot-screen, .app-shell')) samples.push({ dark: document.body.hasAttribute('data-ds-dark-theme'), background: getComputedStyle(document.body).backgroundColor, font: document.body.style.getPropertyValue('--dsh-content-font-size') })
          if (samples.length < 240) requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
      await page.reload()
      await expect(page.getByRole('main', { name: 'Workspace startup' })).toBeVisible()
      await expect.poll(() => page.evaluate(() => (window as unknown as { appearanceFrames: unknown[] }).appearanceFrames.length)).toBeGreaterThan(2)
      await rm(pause)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 30000 })
      await expect(page.locator('body')).toHaveCSS('background-color', expected)
      const frames = await page.evaluate(() => (window as unknown as { appearanceFrames: Array<{ dark: boolean; background: string; font: string }> }).appearanceFrames)
      expect(frames.length).toBeGreaterThan(2)
      for (const frame of frames) { expect(frame.dark).toBe(dark); expect(frame.background).toBe(expected); expect(frame.font).toBe(preference === 'fresh' ? '14px' : '16px') }
      await test.info().attach('paint-sequence', { body: JSON.stringify({ native, frames }, null, 2), contentType: 'application/json' })
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await expect(page.getByRole('button', { name: preference === 'fresh' ? 'Dark' : preference[0]!.toUpperCase() + preference.slice(1), exact: true })).toHaveAttribute('aria-pressed', 'true')
      await page.screenshot({ path: test.info().outputPath(`${preference}-settings.png`) })
    } finally { await rm(pause, { force: true }); try { await app?.close() } finally { await rm(root, { force: true, recursive: true }) } }
  })
}
