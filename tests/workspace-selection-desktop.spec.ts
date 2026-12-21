import { openWorkspacePicker } from './workbench-actions.js'
import { test, expect, type ElectronApplication } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { nativeWorkspaceLauncher } from './native-workspace-launcher.js'

test('a native export retains its reviewed workspace while the user navigates to a same-name module elsewhere', async () => {
  test.skip(process.platform !== 'linux', 'The native picker fixture uses the original Linux directory backend')
  const root = await mkdtemp(join(tmpdir(), 'rove-export-selection-'))
  const first = join(root, 'first'), second = join(root, 'second'), extracted = join(root, 'extracted'), archive = join(root, 'reviewed.tgz')
  await mkdir(first); await mkdir(second); await mkdir(extracted)
  const desktop = await nativeWorkspaceLauncher(root, false)
  let app: ElectronApplication | undefined
  let exported: Promise<{ value?: unknown; error?: unknown }> | undefined
  try {
    app = await desktop.launch(first)
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const choose = async (path: string) => {
      const picker = await app!.evaluate(() => process.env.ROVE_TEST_PICKER_FILE!)
      await writeFile(picker, JSON.stringify(path))
      await openWorkspacePicker(page)
      await page.getByRole('button', { name: 'Open folder…', exact: true }).click()
      await expect(page.locator('.workspace-chip')).toHaveText(path)
      await expect.poll(() => page.evaluate(() => window.rove.workspaces.list().then(value => value.current))).toBe(path)
    }
    await page.evaluate(() => window.rove.modules.create({ name: 'same-name', description: 'Reviewed source from the first project' }))
    const reviewed = await page.evaluate(() => window.rove.modules.inspect('same-name'))
    await choose(second)
    await page.evaluate(() => window.rove.modules.create({ name: 'same-name', description: 'Different source in the second project' }))
    await choose(first)
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => new Promise(resolve => {
        ;(globalThis as typeof globalThis & { releaseReviewedExport?: () => void }).releaseReviewedExport = () => resolve({ canceled: false, filePath: path })
      })
    }, archive)
    exported = page.evaluate(digest => window.rove.modules.export('same-name', digest, { name: 'rove-reviewed-selection', version: '1.0.0' }), reviewed.digest)
      .then(value => ({ value }), error => ({ error }))
    await expect.poll(() => app!.evaluate(() => Boolean((globalThis as typeof globalThis & { releaseReviewedExport?: () => void }).releaseReviewedExport))).toBe(true)
    await choose(second)
    await app.evaluate(() => (globalThis as typeof globalThis & { releaseReviewedExport: () => void }).releaseReviewedExport())
    const result = await exported
    expect(result.error).toBeUndefined()
    expect(result.value).not.toBeNull()
    const tar = createRequire(resolve('packages/runtime/package.json'))('tar') as typeof import('../packages/runtime/node_modules/tar/dist/esm/index.js')
    await tar.x({ file: archive, cwd: extracted })
    expect(await readFile(join(extracted, 'package/index.js'), 'utf8')).toBe(reviewed.source)
    expect(JSON.parse(await readFile(join(extracted, 'package/module.json'), 'utf8')).description).toBe('Reviewed source from the first project')
    expect((await page.evaluate(() => window.rove.modules.inspect('same-name'))).manifest.description).toBe('Different source in the second project')
    await expect(page.locator('.workspace-chip')).toHaveText(second)
  } finally {
    try {
      await app?.evaluate(() => (globalThis as typeof globalThis & { releaseReviewedExport?: () => void }).releaseReviewedExport?.())
      await exported
    } finally { try { await app?.close() } finally { await desktop.close(); await rm(root, { recursive: true, force: true }) } }
  }
})
