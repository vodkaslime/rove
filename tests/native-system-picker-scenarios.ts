import { openWorkspacePicker } from './workbench-actions.js'
import { test, expect, type ElectronApplication } from '@playwright/test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { nativeWorkspaceLauncher } from './native-workspace-launcher.js'

/** Opt-in real GNOME chooser qualification on a desktop with AT-SPI and Zenity. */
export function nativeSystemPickerScenario(managed: boolean) {
  test('the actual OS directory chooser cancels and selects a project through original native navigation', async () => {
    test.skip(process.platform !== 'linux' || !process.env.ROVE_TEST_CHOOSER_DIRECTORY, 'Set the GNOME chooser current directory to run actual OS accessibility interaction')
    test.setTimeout(managed ? 240000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-system-picker-'))
    const target = await mkdtemp(join(process.env.ROVE_TEST_CHOOSER_DIRECTORY!, 'rove picker project-'))
    const project = join(root, 'original')
    await mkdir(project)
    const desktop = await nativeWorkspaceLauncher(root, managed)
    let app: ElectronApplication | undefined
    const act = (value: string) => promisify(execFile)('/usr/bin/python3', [resolve('tests/native-system-picker.py'), value], { timeout: 20000 })
    try {
      // Remove only the deterministic command fixture. The original provider
      // launches the real system Zenity/portal with its unchanged arguments.
      app = await desktop.launch(project, { PATH: process.env.PATH })
      const page = await app.firstWindow()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      await openWorkspacePicker(page)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await act('cancel')
      await expect(page.getByRole('button', { name: 'Open folder…', exact: true })).toBeEnabled()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await act(basename(target))
      await expect(page.locator('.workspace-chip')).toHaveText(target)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await page.evaluate(id => window.rove.terminal.write(id, "printf 'native-picker-kept-shell\\n'\n"), terminal)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('native-picker-kept-shell')
      expect((await page.evaluate(() => window.rove.diagnostics.read())).entries).toEqual([])
    } finally { try { await app?.close() } finally { await desktop.close(); await rm(root, { recursive: true, force: true }); await rm(target, { recursive: true, force: true }) } }
  })
}
