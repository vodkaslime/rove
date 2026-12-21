import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { selectModule, returnToWorkspace } from './module-manager.js'
import { moduleAction, openWorkspacePicker } from './workbench-actions.js'
import { nativePickerEnvironment } from './native-picker-fixture.js'
import { zh } from '../packages/runtime/src/i18n/zh.js'

declare global {
  interface Window {
    quakeProbe: { freeze: boolean; records: { target: string; max: number; duration: number }[] }
  }
}
const require = createRequire(resolve('apps/desktop/package.json'))
const key = 'package:@rove/quake'

test('Quake follows trusted terminal input, settings, accessibility and the module lifecycle', async () => {
  test.skip(process.platform === 'win32', 'This terminal journey uses Bash.')
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-quake-desktop-'))
  const workspace = join(root, 'workspace'), other = join(root, 'other'), profile = join(root, 'profile'), settingsPath = join(profile, 'settings.json')
  await mkdir(workspace); await mkdir(other); await mkdir(profile)
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !entry[0].startsWith('ROVE_')))
  Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash' }, await nativePickerEnvironment(root))
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { diagnostics += chunk.toString() })
    page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page, 60_000)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    await app.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.show(); window.focus() })
    // Observe the real Web Animations boundary without introducing a product test API.
    await page.evaluate(() => {
      window.quakeProbe = { freeze: false, records: [] }
      const original = Element.prototype.animate
      Element.prototype.animate = function (frames, options) {
        const animation = original.call(this, frames, options)
        if (this.matches('.desktop-panels, .terminal-tabset') && Array.isArray(frames) && frames.some(frame => frame.translate)) {
          window.quakeProbe.records.push({ target: this.classList.contains('desktop-panels') ? 'app' : 'pane',
            max: Math.max(...frames.map(frame => Math.abs(parseFloat(String(frame.translate))))), duration: Number(animation.effect?.getTiming().duration) })
          if (window.quakeProbe.freeze) { animation.pause(); animation.currentTime = 50 }
        }
        return animation
      }
    })
  }
  const record = () => page!.evaluate(key => window.rove.state().then(state => state.modules.find(item => item.name === key)), key)
  const count = () => page!.evaluate(() => window.quakeProbe.records.length)
  const playing = () => page!.evaluate(() => document.getAnimations().filter(animation => animation.id === 'rove-workspace-motion').length)
  const focus = async () => { await page!.locator('.xterm-helper-textarea').focus(); await expect(page!.locator('.xterm-helper-textarea')).toBeFocused() }
  const configure = async () => {
    await selectModule(page!, 'Quake')
    await expect(page!.getByRole('button', { name: 'Configure', exact: true })).toHaveCount(1)
    await page!.getByRole('button', { name: 'Configure', exact: true }).click()
    await expect(page!.locator('[data-quake-settings]')).toBeVisible()
    return page!.locator('[data-quake-settings]')
  }
  const closeSettings = async () => { await page!.keyboard.press('Escape'); await returnToWorkspace(page!); await focus() }
  const enter = async (scope: string, max: number) => {
    const before = await count()
    await page!.keyboard.press('Enter')
    await expect.poll(count).toBe(before + 1)
    expect(await page!.evaluate(() => window.quakeProbe.records.at(-1))).toEqual({ target: scope, max, duration: 160 })
    await expect(page!.locator('.xterm-helper-textarea')).toBeFocused()
  }
  try {
    await launch()
    await expect.poll(record).toMatchObject({ startup: 'manual', status: 'available' })
    await focus(); await page!.keyboard.press('Enter'); expect(await count()).toBe(0)
    await selectModule(page!, 'Quake'); await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect.poll(record).toMatchObject({ startup: 'automatic', status: 'active' })
    await returnToWorkspace(page!); await focus()
    await page!.keyboard.type('printf "quake-%s\\n" "ready"')
    expect(await count()).toBe(0)
    await enter('app', 4)
    const terminal = (await page!.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('quake-ready')
    await expect.poll(playing).toBe(0)
    expect(await page!.locator('.desktop-panels').evaluate(element => getComputedStyle(element).translate)).toBe('none')

    // API writes (including output), paste, synthetic Enter and IME confirmation stay quiet.
    const before = await count()
    await page!.evaluate(id => window.rove.terminal.write(id, 'printf "api-ready\\n"\r'), terminal)
    await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('api-ready')
    await page!.keyboard.insertText('pasted\ntext')
    await page!.keyboard.press('Control+u')
    await page!.locator('.xterm-helper-textarea').dispatchEvent('keydown', { key: 'Enter', keyCode: 13 })
    await page!.locator('.xterm-helper-textarea').dispatchEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true })
    expect(await count()).toBe(before)

    // Holding Enter generates repeated keydowns, but a single shake. Re-triggering cancels the old playback.
    await page!.evaluate(() => { window.quakeProbe.freeze = true })
    await page!.keyboard.down('Enter'); await page!.keyboard.down('Enter'); await page!.keyboard.up('Enter')
    expect(await count()).toBe(before + 1); expect(await playing()).toBe(1)
    await enter('app', 4); expect(await playing()).toBe(1)
    await page!.emulateMedia({ reducedMotion: 'reduce' }); await expect.poll(playing).toBe(0)
    const reduced = await count(); await page!.keyboard.press('Enter'); expect(await count()).toBe(reduced)
    await page!.emulateMedia({ reducedMotion: 'no-preference' })
    await enter('app', 4)
    const settings = await configure()
    expect(await playing()).toBe(0)
    const namespace = (await settings.getAttribute('data-quake-settings'))!
    await expect(settings.getByLabel('Shake on Enter', { exact: true })).toHaveValue('all')
    await expect(settings.getByLabel('Shake area', { exact: true })).toHaveValue('app')
    await settings.getByLabel('Shake area', { exact: true }).selectOption('pane')
    await expect(settings.getByLabel('Shake strength', { exact: true })).toBeEnabled()
    await settings.getByLabel('Shake strength', { exact: true }).selectOption('light')
    await expect(settings.getByLabel('Shake strength', { exact: true })).toBeEnabled()
    await settings.getByRole('button', { name: 'Preview shake', exact: true }).click()
    await page!.screenshot({ path: test.info().outputPath('quake-settings-dark.png') })
    await closeSettings(); await enter('pane', 2)
    await configure()
    await settings.getByLabel('Shake strength', { exact: true }).selectOption('strong')
    await expect(settings.getByLabel('Shake strength', { exact: true })).toBeEnabled()
    await expect.poll(async () => JSON.parse(await readFile(settingsPath, 'utf8'))[namespace]).toEqual({ scope: 'pane', strength: 'strong' })
    await closeSettings(); await enter('pane', 8)

    // Loss of native focus/visibility cancels paused playback too.
    const devtools = await page!.context().newCDPSession(page!)
    await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: false })
    const nativeWindow = await app!.browserWindow(page!)
    await nativeWindow.evaluate(window => window.hide())
    await expect.poll(playing).toBe(0)
    await nativeWindow.evaluate(window => { window.show(); window.focus() })
    await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await focus(); await enter('pane', 8)

    // Switching workspaces disposes both the animation and subscription.
    await writeFile(env.ROVE_TEST_PICKER_FILE!, JSON.stringify(other))
    await app!.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, other)
    await openWorkspacePicker(page!); await page!.getByRole('button', { name: 'Open folder…', exact: true }).click()
    await expect.poll(() => page!.evaluate(() => window.rove.state().then(state => state.workspace.rootDir))).toBe(other)
    await expect.poll(record).toMatchObject({ startup: 'manual', status: 'available' })
    await expect.poll(playing).toBe(0)
    await expect(page!.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const otherCount = await count(); await focus(); await page!.keyboard.press('Enter'); expect(await count()).toBe(otherCount)
    await openWorkspacePicker(page!)
    await page!.locator('[data-workspace-path]').filter({ has: page!.locator('.workspace-path', { hasText: workspace }) }).getByRole('button').first().click()
    await expect.poll(record).toMatchObject({ startup: 'automatic', status: 'active' })
    await focus(); await enter('pane', 8)

    await app!.close(); app = undefined; await launch()
    await expect.poll(record).toMatchObject({ startup: 'automatic', status: 'active' })
    await focus(); await enter('pane', 8)
    await selectModule(page!, 'Quake')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/quake', exact: true }), 'Disable')
    await expect.poll(record).toMatchObject({ status: 'disabled' })
    await expect(page!.locator('style[data-dyn]')).toHaveCount(0)
    await returnToWorkspace(page!); await focus()
    const disabled = await count(); await page!.keyboard.press('Enter'); expect(await count()).toBe(disabled)
    await app!.close(); app = undefined
    const translated = JSON.parse(await readFile(settingsPath, 'utf8'))
    translated.locale = { preference: 'zh' }; translated['ui-theme'] = { ...translated['ui-theme'], preference: 'light' }
    await writeFile(settingsPath, JSON.stringify(translated)); await launch()
    await expect.poll(record).toMatchObject({ status: 'disabled' })
    await page!.getByRole('button', { name: zh['Modules'], exact: true }).click()
    await page!.getByRole('navigation', { name: zh['Choose a module'], exact: true }).getByRole('button').filter({ has: page!.getByText('Quake', { exact: true }) }).click()
    await page!.getByRole('button', { name: zh['Enable'], exact: true }).click()
    await page!.getByRole('button', { name: zh['Configure'], exact: true }).click()
    await expect(page!.locator('[data-quake-settings]').getByLabel(zh['Shake strength'], { exact: true })).toHaveValue('strong')
    await app!.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.setMinimumSize(480, 480); window.setSize(600, 760) })
    await expect(page!.getByLabel(zh['Shake area'], { exact: true })).toBeInViewport()
    await page!.screenshot({ path: test.info().outputPath('quake-settings-chinese-light.png') })
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: test.info().outputPath('failure.png') }).catch(() => {})
    throw error
  } finally {
    await test.info().attach('renderer-errors', { body: errors.join('\n'), contentType: 'text/plain' })
    await test.info().attach('desktop-stderr', { body: diagnostics, contentType: 'text/plain' })
    try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
  }
})
