import { test, expect, type ElectronApplication } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { startupInstallerFixture } from './startup-feedback-scenarios.js'
import { killRenderer, recoveredPage } from './renderer-recovery-scenarios.js'

/** The original installer continues while only the native interface restarts. */
export function rendererStartupRecoveryScenario(executable?: string) {
  test('renderer recovery during first installation preserves progress and the single original installation', async () => {
    test.setTimeout(240000)
    const f = await startupInstallerFixture(false, executable)
    let app: ElectronApplication | undefined
    try {
      app = await f.launch()
      const page = await app.firstWindow()
      await page.waitForURL('rove-plugin://app/index.html', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('main', { name: 'Workspace startup' })).toHaveAttribute('data-phase', 'installing', { timeout: 60000 })
      const original = await page.evaluate(() => window.rove.client.startup())
      await killRenderer(app, true)
      await expect.poll(() => recoveredPage(app!, `(async () => ({
        state: await window.rove.client.startup(),
        phase: document.querySelector('[aria-label="Workspace startup"]')?.getAttribute('data-phase')
      }))()`).catch(() => undefined)).toMatchObject({ state: { pending: true, progress: { startedAt: original.progress!.startedAt } }, phase: 'installing' })
      expect((await readFile(f.attempts, 'utf8')).trim().split('\n')).toHaveLength(1)
      await mkdir('.artifacts/renderer-recovery', { recursive: true })
      const image = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
      await writeFile(`.artifacts/renderer-recovery/${executable ? 'packaged' : 'bootstrap'}-installing.png`, Buffer.from(image, 'base64'))
      await f.release()
      await expect.poll(() => recoveredPage(app!, `document.querySelector('.terminal-session')?.getAttribute('data-phase')`).catch(() => undefined), { timeout: 60000 }).toBe('ready')
      const pids = (await readFile(f.hosts, 'utf8')).trim().split('\n').filter(Boolean).map(Number)
      expect(pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })).toHaveLength(1)
      await app.close(); app = undefined
      for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow()
      expect((await readFile(f.attempts, 'utf8')).trim().split('\n')).toHaveLength(1)
    } finally {
      await f.release()
      await app?.close()
      await rm(f.root, { recursive: true, force: true })
    }
  })
}
