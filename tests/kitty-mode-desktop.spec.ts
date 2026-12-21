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

const require = createRequire(resolve('apps/desktop/package.json'))
const moduleKey = 'package:@rove/kitty-mode'

test('Kitty mode is optional, configurable, non-intercepting and owned by the ordinary module lifecycle', async () => {
  test.skip(process.platform === 'win32', 'This desktop shell scenario uses Bash.')
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-kitty-mode-'))
  const workspace = join(root, 'workspace'), otherWorkspace = join(root, 'other'), profile = join(root, 'profile'), settingsPath = join(profile, 'settings.json')
  await mkdir(workspace); await mkdir(otherWorkspace); await mkdir(profile)
  await writeFile(settingsPath, JSON.stringify({ locale: { preference: 'en' } }))
  const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !entry[0].startsWith('ROVE_')))
  Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash' })
  const picker = await nativePickerEnvironment(root)
  Object.assign(env, picker)
  delete env.ELECTRON_RUN_AS_NODE
  let app: ElectronApplication | undefined, page: Page | undefined, diagnostics = ''
  const errors: string[] = []
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    app.process().stderr?.on('data', chunk => { diagnostics += chunk.toString() })
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await waitForNativeStartup(page, 60_000)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    await app.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.show(); window.focus() })
    return page
  }
  const record = async () => (await page!.evaluate(() => window.rove.state())).modules.find(item => item.name === moduleKey)
  const style = () => page!.locator('style[data-dyn]')
  const cat = () => page!.locator('.rove-kitty-layer')
  try {
    await launch()
    await expect.poll(record).toMatchObject({ packageName: '@rove/kitty-mode', startup: 'manual', status: 'available' })
    await expect(cat()).toHaveCount(0); await expect(style()).toHaveCount(0)
    await selectModule(page!, 'Kitty mode')
    await page!.getByRole('button', { name: 'Enable', exact: true }).click()
    await expect.poll(record).toMatchObject({ startup: 'automatic', status: 'active' })
    await expect(style()).toHaveCount(1)
    await returnToWorkspace(page!)
    await expect(page!.locator('.terminal-session')).toBeVisible()
    await app!.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.show(); window.focus() })
    await expect.poll(() => page!.evaluate(() => document.hasFocus())).toBe(true)
    await expect(cat()).toHaveAttribute('data-mode', 'walking')
    await expect.poll(() => page!.locator('.rove-kitty-visitor .rove-kitty-core img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 512 && img.naturalHeight === 40)).toBe(true)
    await expect(cat().locator('.rove-kitty-sprite')).toHaveAttribute('data-glow', 'vivid')
    await expect(cat().locator('.rove-kitty-emission')).toHaveCount(2)
    await expect.poll(() => cat().locator('.rove-kitty-emission img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth === 512))).toBe(true)
    await expect(cat().locator('.rove-kitty-trail')).toHaveCount(1)
    const lightOpacity = await cat().locator('.rove-kitty-light').evaluate(light => getComputedStyle(light).opacity)
    await expect.poll(() => cat().locator('.rove-kitty-light').evaluate(light => getComputedStyle(light).opacity)).not.toBe(lightOpacity)
    await expect.poll(async () => (await page!.locator('.rove-kitty-visitor').boundingBox())?.x).toBeGreaterThan(40)
    const x = (await page!.locator('.rove-kitty-visitor').boundingBox())!.x
    await expect.poll(async () => (await page!.locator('.rove-kitty-visitor').boundingBox())?.x).toBeGreaterThan(x + 20)
    expect(await cat().evaluate(layer => {
      const actor = layer.querySelector('.rove-kitty-visitor')!, rect = actor.getBoundingClientRect()
      const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return target !== null && !layer.contains(target) && getComputedStyle(layer).pointerEvents === 'none'
    })).toBe(true)
    await page!.locator('.terminal-session').click({ position: { x: 120, y: 90 } })
    await page!.locator('.xterm-helper-textarea').focus()
    await expect(page!.locator('.xterm-helper-textarea')).toBeFocused()
    await page!.keyboard.type('printf "kitty-%s\\n" "terminal-ready"')
    await page!.keyboard.press('Enter')
    const terminal = (await page!.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('kitty-terminal-ready')
    await expect(page!.locator('.xterm-helper-textarea')).toBeFocused()
    await page!.screenshot({ path: test.info().outputPath('kitty-dark-workspace.png') })
    const sprite = page!.locator('.rove-kitty-visitor .rove-kitty-sprite')
    const frameGeometry = () => sprite.locator('.rove-kitty-core img').evaluate((image: HTMLImageElement) => ({
      sourceWidth: image.naturalWidth / 8, sourceHeight: image.naturalHeight,
      frameWidth: image.getBoundingClientRect().width / 8, frameHeight: image.getBoundingClientRect().height,
    }))
    const cyberGeometry = await frameGeometry()
    expect(cyberGeometry).toEqual({ sourceWidth: 64, sourceHeight: 40, frameWidth: 51, frameHeight: 32 })
    expect(await sprite.locator('.rove-kitty-core img').evaluate(image => getComputedStyle(image).imageRendering)).toBe('pixelated')
    expect(await sprite.locator('.rove-kitty-core').evaluate(core => getComputedStyle(core).filter)).toBe('none')
    // Inspect every actual Chromium-rendered frame at the shipping size.
    await cat().evaluate(layer => layer.getAnimations({ subtree: true }).forEach(animation => animation.pause()))
    for (let frame = 0; frame < 8; frame++) {
      await sprite.locator('.rove-kitty-frames img').evaluateAll((images, frame) => { for (const image of images) image.getAnimations()[0]!.currentTime = frame * 40 + 1 }, frame)
      await sprite.screenshot({ path: test.info().outputPath(`cybercat-frame-${frame}.png`) })
    }
    await cat().evaluate(layer => layer.getAnimations({ subtree: true }).forEach(animation => animation.play()))

    await selectModule(page!, 'Kitty mode')
    await page!.getByRole('button', { name: 'Configure', exact: true }).click()
    const settings = page!.locator('[data-kitty-settings]')
    await expect(settings).toBeVisible()
    const namespace = (await settings.getAttribute('data-kitty-settings'))!
    const preview = async (name: string) => {
      const box = (await page!.locator('[data-kitty-settings] .rove-kitty-sprite').boundingBox())!
      await page!.screenshot({ path: test.info().outputPath(name), clip: { x: box.x - 12, y: box.y - 12, width: box.width + 24, height: box.height + 24 } })
    }
    const choose = async (label: string, next: string) => {
      await expect(settings.getByLabel(label, { exact: true })).toBeEnabled()
      await settings.getByLabel(label, { exact: true }).selectOption(next)
      await expect(settings.getByLabel(label, { exact: true })).toBeEnabled()
    }
    const setInterval = async (seconds: string) => {
      await settings.getByLabel('Seconds between visits', { exact: true }).fill(seconds)
      await settings.getByLabel('Seconds between visits', { exact: true }).press('Enter')
      await expect(settings.getByLabel('Seconds between visits', { exact: true })).toBeEnabled()
    }
    const saved = async () => JSON.parse(await readFile(settingsPath, 'utf8'))[namespace]
    await expect(settings.getByLabel('Cat type', { exact: true }).locator('option')).toHaveCount(3)
    await expect(settings.getByLabel('Cat type', { exact: true })).toHaveValue('cyber')
    await expect(settings.getByLabel('Cat palette', { exact: true }).locator('option')).toHaveCount(3)
    await expect(settings.getByLabel('Neon glow', { exact: true })).toHaveValue('vivid')
    await preview('cyber-vivid.png')
    await choose('Neon glow', 'off')
    await expect(settings.locator('.rove-kitty-light')).toHaveCount(0)
    await expect(cat().locator('.rove-kitty-light')).toHaveCount(0)
    await preview('cyber-off.png')
    await choose('Neon glow', 'soft')
    for (const coat of ['tuxedo', 'ginger', 'cream']) {
      await choose('Cat palette', coat)
      await expect(settings.locator('.rove-kitty-sprite')).toHaveAttribute('data-coat', coat)
    }
    await choose('Cat size', '24')
    await choose('Walking edge', 'bottom')
    await setInterval('11')
    await expect.poll(saved).toMatchObject({ cyber: { coat: 'cream', size: 24, edge: 'bottom', intervalSeconds: 11, glow: 'soft' } })

    await choose('Cat type', 'siamese')
    await expect(settings.getByLabel('Neon glow', { exact: true })).toHaveCount(0)
    await expect(settings.getByLabel('Cat palette', { exact: true })).toHaveCount(0)
    await expect(settings.getByLabel('Fur color', { exact: true })).toHaveValue('seal')
    await expect(settings.getByLabel('Cat size', { exact: true })).toHaveValue('32')
    await expect(settings.getByLabel('Walking edge', { exact: true })).toHaveValue('top')
    await expect(settings.getByLabel('Seconds between visits', { exact: true })).toHaveValue('30')
    await preview('siamese-seal.png')
    for (const coat of ['seal', 'chocolate', 'blue']) {
      await choose('Fur color', coat)
      for (const accessory of ['none', 'ribbon']) {
        await choose('Accessory', accessory)
        await expect(settings.locator('.rove-kitty-sprite')).toHaveAttribute('data-artwork', `siamese-${coat}-${accessory}`)
        await expect.poll(() => settings.locator('.rove-kitty-core img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 64 && img.naturalHeight === 40)).toBe(true)
      }
    }
    await choose('Fur color', 'chocolate')
    await choose('Walking pace', 'gentle')
    await choose('Cat size', '40')
    await choose('Walking edge', 'bottom')
    await setInterval('17')
    await preview('siamese-configured.png')
    const captureWalk = async (type: string) => {
      // Compare all three cats at the same screen size and native pixel pitch.
      const selectedSize = await settings.getByLabel('Cat size', { exact: true }).inputValue()
      if (selectedSize !== '32') await choose('Cat size', '32')
      // Inspect the running sprite without the Settings dialog's dimming layer.
      await page!.keyboard.press('Escape')
      await returnToWorkspace(page!)
      await expect(cat()).toHaveAttribute('data-mode', 'walking')
      await expect(cat().locator('.rove-kitty-sprite')).toHaveAttribute('data-type', type)
      await expect(cat().locator('.rove-kitty-sprite')).toHaveAttribute('data-glow', 'off')
      await expect(cat().locator('.rove-kitty-light')).toHaveCount(0)
      await expect.poll(() => cat().locator('.rove-kitty-core img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 512)).toBe(true)
      expect(await sprite.locator('.rove-kitty-core img').evaluate(image => getComputedStyle(image).imageRendering)).toBe('pixelated')
      expect(await frameGeometry()).toEqual(cyberGeometry)
      // Pause the crossing in view and inspect the actual eight Chromium frames.
      await cat().evaluate(layer => {
        for (const animation of layer.getAnimations({ subtree: true })) {
          animation.pause()
          if ((animation as CSSAnimation).animationName === 'rove-kitty-cross') animation.currentTime = Number(animation.effect!.getTiming().duration) * .3
        }
      })
      for (let frame = 0; frame < 8; frame++) {
        await sprite.locator('.rove-kitty-frames img').evaluateAll((images, frame) => {
          for (const image of images) {
            const animation = image.getAnimations()[0]!
            animation.currentTime = Number(animation.effect!.getTiming().duration) / 8 * frame + 1
          }
        }, frame)
        await sprite.screenshot({ path: test.info().outputPath(`${type}-frame-${frame}.png`) })
      }
      await page!.screenshot({ path: test.info().outputPath(`${type}-workspace.png`) })
      await cat().evaluate(layer => layer.getAnimations({ subtree: true }).forEach(animation => animation.play()))
      await page!.emulateMedia({ reducedMotion: 'reduce' })
      await expect(cat()).toHaveAttribute('data-mode', 'resting')
      await expect(cat().locator('.rove-kitty-sprite')).toHaveAttribute('data-type', type)
      await expect.poll(() => cat().locator('.rove-kitty-core img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 64 && img.naturalHeight === 40)).toBe(true)
      await cat().locator('.rove-kitty-sprite').screenshot({ path: test.info().outputPath(`${type}-rest-desktop.png`) })
      await page!.emulateMedia({ reducedMotion: 'no-preference' })
      await expect(cat()).toHaveAttribute('data-mode', 'walking')
      await selectModule(page!, 'Kitty mode')
      await page!.getByRole('button', { name: 'Configure', exact: true }).click()
      await expect(settings).toBeVisible()
      if (selectedSize !== '32') await choose('Cat size', selectedSize)
    }
    await captureWalk('siamese')
    const siameseSaved = (await saved()).siamese

    await choose('Cat type', 'big-orange')
    await expect(settings.getByLabel('Accessory', { exact: true })).toHaveCount(0)
    await expect(settings.getByLabel('Neon glow', { exact: true })).toHaveCount(0)
    await expect(settings.getByLabel('Cat size', { exact: true })).toHaveValue('32')
    await expect(settings.getByLabel('Expression', { exact: true })).toHaveValue('bright')
    await preview('orange-honey.png')
    for (const coat of ['honey', 'marmalade']) {
      await choose('Fur color', coat)
      for (const expression of ['bright', 'curious']) {
        await choose('Expression', expression)
        await expect(settings.locator('.rove-kitty-sprite')).toHaveAttribute('data-artwork', `orange-${coat}-${expression}`)
        await expect.poll(() => settings.locator('.rove-kitty-core img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 64)).toBe(true)
      }
    }
    await choose('Walking pace', 'stroll')
    await setInterval('10')
    await preview('orange-configured.png')
    await captureWalk('big-orange')
    await expect.poll(saved).toMatchObject({ type: 'big-orange',
      cyber: { coat: 'cream', size: 24, edge: 'bottom', intervalSeconds: 11, glow: 'soft' },
      siamese: { coat: 'chocolate', accessory: 'ribbon', pace: 'gentle', size: 40, edge: 'bottom', intervalSeconds: 17 },
      orange: { coat: 'marmalade', expression: 'curious', pace: 'stroll', intervalSeconds: 10 },
    })
    expect((await saved()).siamese).toEqual(siameseSaved)
    await page!.screenshot({ path: test.info().outputPath('kitty-settings.png') })
    await choose('Cat type', 'cyber')
    await expect(settings.getByLabel('Cat palette', { exact: true })).toHaveValue('cream')
    await expect(settings.getByLabel('Neon glow', { exact: true })).toHaveValue('soft')
    await expect(settings.getByLabel('Cat size', { exact: true })).toHaveValue('24')
    await expect(settings.getByLabel('Seconds between visits', { exact: true })).toHaveValue('11')

    // The existing provider also propagates external nested profile changes.
    const external = JSON.parse(await readFile(settingsPath, 'utf8'))
    external[namespace].type = 'siamese'
    external[namespace].siamese.coat = 'seal'
    await writeFile(settingsPath, JSON.stringify(external))
    await expect(settings.getByLabel('Cat type', { exact: true })).toHaveValue('siamese')
    await expect(settings.getByLabel('Fur color', { exact: true })).toHaveValue('seal')
    await expect(settings.getByLabel('Accessory', { exact: true })).toHaveValue('ribbon')
    await expect(settings.getByLabel('Cat size', { exact: true })).toHaveValue('40')
    await expect(settings.getByLabel('Seconds between visits', { exact: true })).toHaveValue('17')
    await page!.keyboard.press('Escape')
    await returnToWorkspace(page!)
    await expect(cat()).toHaveAttribute('data-edge', 'bottom')
    await page!.emulateMedia({ reducedMotion: 'reduce' })
    await expect(cat()).toHaveAttribute('data-mode', 'resting')
    expect(await cat().evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0)
    await page!.screenshot({ path: test.info().outputPath('kitty-reduced-motion.png') })
    // Disable Playwright's focus emulation only for the native visibility check.
    // Other steps must not race another app taking focus on the shared desktop.
    const devtools = await page!.context().newCDPSession(page!)
    await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: false })
    const nativeWindow = await app!.browserWindow(page!)
    // Release native focus before hiding, exercising the real blur event as
    // well as the hide transition. No document state or DOM events are mocked.
    await nativeWindow.evaluate(window => { window.blur(); window.hide() })
    expect(await nativeWindow.evaluate(window => window.isVisible())).toBe(false)
    await writeFile(test.info().outputPath('native-hidden-state.json'), JSON.stringify({
      windows: await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(window => ({ id: window.id, visible: window.isVisible(), focused: window.isFocused(), url: window.webContents.getURL() }))),
      renderer: await page!.evaluate(() => ({ hidden: document.hidden, focused: document.hasFocus(), url: location.href })),
    }, null, 2))
    // Native visibility is the contract here. Chromium may retain a focused
    // renderer document when an Electron window is hidden by the host desktop.
    await nativeWindow.evaluate(window => { window.show(); window.focus() })
    await expect(cat()).toHaveAttribute('data-mode', 'resting')
    await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await page!.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(cat()).toHaveAttribute('data-mode', 'walking')

    // Native navigation must hide the old workspace's companion, then restore it.
    await writeFile(picker.ROVE_TEST_PICKER_FILE, JSON.stringify(otherWorkspace))
    await app!.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, otherWorkspace)
    await openWorkspacePicker(page!)
    await page!.getByRole('button', { name: 'Open folder…', exact: true }).click()
    await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).workspace.rootDir)).toBe(otherWorkspace)
    await expect(cat()).toHaveCount(0)
    await expect.poll(record).toMatchObject({ startup: 'manual', status: 'available' })
    await openWorkspacePicker(page!)
    await page!.locator('[data-workspace-path]').filter({ has: page!.locator('.workspace-path', { hasText: workspace }) }).getByRole('button').first().click()
    await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).workspace.rootDir)).toBe(workspace)
    await expect(cat()).toHaveAttribute('data-kitty-workspace', workspace)
    await expect(style()).toHaveCount(1)

    await app!.close(); app = undefined
    await launch()
    await expect(cat()).toHaveAttribute('data-edge', 'bottom', { timeout: 30_000 })
    await expect(page!.locator('.rove-kitty-visitor')).toHaveAttribute('data-type', 'siamese')
    await expect(cat().locator('.rove-kitty-sprite')).toHaveAttribute('data-glow', 'off')
    await expect(style()).toHaveCount(1)
    await selectModule(page!, 'Kitty mode')
    await moduleAction(page!, page!.getByRole('article', { name: 'Installed module @rove/kitty-mode', exact: true }), 'Disable')
    await expect.poll(record).toMatchObject({ status: 'disabled' })
    await expect(cat()).toHaveCount(0); await expect(style()).toHaveCount(0)
    await page!.waitForTimeout(1_000)
    await expect(cat()).toHaveCount(0)
    await app!.close(); app = undefined
    const translated = JSON.parse(await readFile(settingsPath, 'utf8')); translated.locale = { preference: 'zh' }
    translated['ui-theme'] = { ...translated['ui-theme'], preference: 'light' }
    await writeFile(settingsPath, JSON.stringify(translated))
    await launch()
    await expect.poll(record).toMatchObject({ status: 'disabled' })
    await page!.getByRole('button', { name: zh['Modules'], exact: true }).click()
    await page!.getByRole('navigation', { name: zh['Choose a module'], exact: true }).getByRole('button').filter({ has: page!.getByText(zh['Kitty mode'], { exact: true }) }).click()
    await page!.getByRole('button', { name: zh['Enable'], exact: true }).click()
    await page!.getByRole('button', { name: zh['Configure'], exact: true }).click()
    await expect(page!.locator('[data-kitty-settings]').getByLabel(zh['Cat type'], { exact: true })).toHaveValue('siamese')
    for (const coat of ['siamese', 'big-orange']) {
      await page!.locator('[data-kitty-settings]').getByLabel(zh['Cat type'], { exact: true }).selectOption(coat)
      await expect(page!.locator('[data-kitty-settings]').getByLabel(zh['Cat type'], { exact: true })).toBeEnabled()
      await expect(page!.locator('[data-kitty-settings] .rove-kitty-sprite')).toHaveAttribute('data-type', coat)
      await preview(`${coat}-light-theme.png`)
    }
    await preview('kitty-light-theme.png')
    await page!.screenshot({ path: test.info().outputPath('kitty-chinese.png') })
    await app!.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]!
      window.setMinimumSize(480, 480); window.setSize(600, 760)
    })
    await expect.poll(() => page!.evaluate(() => innerWidth)).toBeLessThanOrEqual(600)
    await expect(page!.locator('[data-kitty-settings]').getByLabel(zh['Seconds between visits'], { exact: true })).toBeInViewport()
    await page!.screenshot({ path: test.info().outputPath('kitty-chinese-narrow.png') })
    expect(errors).toEqual([])
  } catch (error) {
    if (page && !page.isClosed()) {
      const state = await page.evaluate(() => ({ focused: document.hasFocus(), hidden: document.hidden,
        activeElement: document.activeElement?.tagName, slotErrors: [...document.querySelectorAll('[data-slot-error]')].map(element => element.getAttribute('data-slot-error')) })).catch(() => null)
      await writeFile(test.info().outputPath('renderer-state.json'), JSON.stringify(state, null, 2))
      await app?.evaluate(({ BrowserWindow }) => { const window = BrowserWindow.getAllWindows()[0]!; window.show(); window.focus() }).catch(() => {})
      await page.screenshot({ path: test.info().outputPath('failure.png') }).catch(() => {})
    }
    throw error
  } finally {
    await test.info().attach('renderer-errors', { body: errors.join('\n'), contentType: 'text/plain' })
    await test.info().attach('desktop-stderr', { body: diagnostics, contentType: 'text/plain' })
    try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
  }
})
