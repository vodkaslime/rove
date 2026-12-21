import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { attachmentFixture } from './attachment-scenarios.js'

test('window menu stays hidden through Alt, new windows and reload while accelerators and Settings updates work', async () => {
  test.skip(process.platform === 'darwin', 'macOS retains its system-wide application menu')
  test.setTimeout(60000)
  let requests = 0
  const f = await attachmentFixture(false, (_, response) => { requests++; response.writeHead(500).end() })
  await mkdir(join(f.root, 'profile'))
  await writeFile(join(f.root, 'profile/settings.json'), JSON.stringify({ locale: { preference: 'en' } }))
  try {
    const page = await f.launch({ nativePlatform: process.platform === 'linux' ? 'x11' : undefined })
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    const native = await f.app.browserWindow(page)
    const hidden = () => native.evaluate(window => ({ visible: window.isMenuBarVisible(), autoHide: window.isMenuBarAutoHide() }))
    expect(await hidden()).toEqual({ visible: false, autoHide: false })
    // sendInputEvent exercises native menu accelerators, not a direct menu click.
    const key = (keyCode: string, modifiers: string[] = []) => native.evaluate((window, { keyCode, modifiers }) => {
      window.focus()
      window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
      window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    }, { keyCode, modifiers })
    await key('Alt')
    expect(await hidden()).toEqual({ visible: false, autoHide: false })
    await key('O', ['control'])
    await expect(page.getByRole('dialog', { name: 'Workspaces', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.locator('[data-composer-input]').fill('Keep this draft')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await f.app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async (...args) => {
        Object.assign(globalThis, { menuUpdateDialog: args.at(-1) })
        return { response: 0, checkboxChecked: false }
      }
    })
    await settings.getByRole('button', { name: 'Check for Updates…', exact: true }).click()
    await expect.poll(() => f.app.evaluate(() => (globalThis as unknown as { menuUpdateDialog?: { message: string } }).menuUpdateDialog?.message)).toContain('no automatic update source')
    await settings.getByRole('button', { name: 'English', exact: true }).click()
    await page.getByRole('menuitem', { name: '中文', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('button', { name: '检查更新…', exact: true })).toBeVisible()
    expect(await hidden()).toEqual({ visible: false, autoHide: false })
    await page.screenshot({ path: test.info().outputPath('settings-updates-zh.png') })
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-composer-input]')).toHaveText('Keep this draft')
    const other = join(f.root, 'other'); await mkdir(other)
    const opening = f.app.waitForEvent('window')
    await page.evaluate(path => window.rove.workspaces.openWindow(path), other)
    const second = await opening
    await expect(second.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect(await (await f.app.browserWindow(second)).evaluate(window => window.isMenuBarVisible())).toBe(false)
    await second.close()
    await page.reload()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
    await expect(page.locator('[data-composer-input]')).toHaveText('Keep this draft')
    expect(await hidden()).toEqual({ visible: false, autoHide: false })
    await page.screenshot({ path: test.info().outputPath('workspace-no-menubar.png') })
    if (process.env.ROVE_TEST_CAPTURE_NATIVE === '1' && process.platform === 'linux') {
      const id = await native.evaluate(window => { window.focus(); return window.getNativeWindowHandle().readUInt32LE().toString(16) })
      await promisify(execFile)('import', ['-window', `0x${id}`, test.info().outputPath('native-window-no-menubar.png')])
    }
    expect(requests).toBe(0)
  } finally { await f.close() }
})
