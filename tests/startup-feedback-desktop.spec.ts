import { test, expect, _electron as electron, type ElectronApplication, type Locator } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Measure actual painted paths, not SVG boxes that can conceal internal scaling. */
async function brandGeometry(owner: Locator) {
  return owner.getByRole('img', { name: 'Rove', exact: true }).evaluate(element => {
    const paths = [...element.querySelectorAll('path')]
    const bounds = (items: Element[]) => {
      const rects = items.map(item => item.getBoundingClientRect())
      const x = Math.min(...rects.map(rect => rect.left)), y = Math.min(...rects.map(rect => rect.top))
      return { x, y, width: Math.max(...rects.map(rect => rect.right)) - x, height: Math.max(...rects.map(rect => rect.bottom)) - y }
    }
    return { symbol: bounds(paths.slice(0, 2)), wordmark: bounds(paths.slice(2)) }
  })
}
function expectSameBrand(actual: Awaited<ReturnType<typeof brandGeometry>>, expected: Awaited<ReturnType<typeof brandGeometry>>) {
  for (const part of ['symbol', 'wordmark'] as const) for (const dimension of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(actual[part][dimension] - expected[part][dimension]), `${part} ${dimension} must not jump during startup`).toBeLessThan(0.5)
  }
}

for (const appearance of ['default', 'light'] as const) test(`one startup page stays responsive through Host and Client loading and preserves the PTY (${appearance})`, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-startup-source-'))
  const workspace = join(root, 'workspace'), pause = join(root, 'pause'), attempts = join(root, 'attempts')
  const profile = join(root, 'profile')
  await mkdir(profile)
  if (appearance === 'light') await writeFile(join(profile, 'settings.json'), JSON.stringify({ 'ui-theme': { preference: 'light' } }))
  await mkdir(workspace)
  await writeFile(pause, '')
  await writeFile(attempts, '')
  const pluginDirectory = join(root, 'plugin')
  await mkdir(pluginDirectory)
  const plugin = join(pluginDirectory, 'index.js'), config = join(root, 'plugins.yml')
  await writeFile(join(pluginDirectory, 'package.json'), JSON.stringify({ name: '@rove-fixture/startup-client', version: '1.0.0', type: 'module',
    exports: { '.': './index.js', './client': './client.js', './package.json': './package.json' },
    dsh: { client: { platform: 'web', inject: [] } },
  }))
  await writeFile(join(pluginDirectory, 'client.js'), `window.__ModuleLoader__.load({ id: '@rove-fixture/startup-client', factory() {
    return { async apply() {
      window.startupClientLoading = true;
      while (!window.startupClientRelease) await new Promise(resolve => setTimeout(resolve, 25));
    } };
  } });`)
  await writeFile(plugin, `import { existsSync, appendFileSync } from 'node:fs';
    export async function apply() {
      appendFileSync(${JSON.stringify(attempts)}, process.pid + '\\n');
      while (existsSync(${JSON.stringify(pause)})) await new Promise(resolve => setTimeout(resolve, 25));
    }`)
  await writeFile(config, JSON.stringify([{ id: 'startup-fixture', name: plugin }]))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: '', ROVE_PLUGIN_CONFIG: config }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_SESSION_ID', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME']) delete env[key]
  let app: ElectronApplication | undefined
  let unblockClient: (() => Promise<void>) | undefined
  const errors: string[] = []
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    unblockClient = () => page.evaluate(() => { (window as unknown as { startupClientRelease: boolean }).startupClientRelease = true })
    page.on('pageerror', error => errors.push(error.message))
    await page.waitForURL('rove-plugin://app/index.html', { waitUntil: 'domcontentloaded' })
    const startup = page.getByRole('main', { name: 'Workspace startup' })
    await expect(startup).toBeVisible()
    await expect(page.locator('[data-dsh-boot]')).toHaveCount(1)
    await expect(startup.getByRole('status')).toHaveText('Opening workspace…')
    await expect(startup.getByRole('progressbar')).toHaveCount(0)
    await expect(startup.getByLabel('Elapsed time')).toHaveCount(0)
    await expect(startup.getByRole('button')).toHaveCount(0)
    await expect(startup).not.toContainText('first launch')
    const artifacts = resolve(process.env.ROVE_TEST_STARTUP_ARTIFACTS ?? '.artifacts/startup-feedback', appearance)
    await mkdir(artifacts, { recursive: true })
    const nativeBrand = await brandGeometry(startup)
    await page.screenshot({ path: join(artifacts, 'ordinary-loading.png') })
    await expect.poll(async () => (await readFile(attempts, 'utf8')).trim().split('\n').filter(Boolean).length, { timeout: 15000 }).toBe(1)
    // Original archive extraction is synchronous in the native process.
    // The renderer must remain responsive during that interval, without
    // turning an ordinary launch into an installation/diagnostics page.
    const busy = join(root, 'native-busy')
    const blocked = app.evaluate((_electron, file) => {
      const { writeFileSync } = process.getBuiltinModule('fs') as typeof import('node:fs')
      writeFileSync(file, 'busy')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3500)
    }, busy)
    await expect.poll(() => readFile(busy, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return ''
      throw error
    })).toBe('busy')
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
    await expect(startup.getByRole('status')).toHaveText('Opening workspace…')
    await blocked
    const original = await page.evaluate(() => window.rove.client.startup())
    await page.reload()
    await expect(startup).toBeVisible()
    expectSameBrand(await brandGeometry(startup), nativeBrand)
    expect((await page.evaluate(() => window.rove.client.startup())).progress?.startedAt).toBe(original.progress?.startedAt)
    await page.evaluate(() => { window.rove.client.retry(); window.rove.client.retry() })
    expect((await readFile(attempts, 'utf8')).trim().split('\n')).toHaveLength(1)
    const identity = await startup.evaluateHandle(element => [
      element, element.querySelector('.rove-brand'), element.querySelector('[data-dsh-boot-spinner]'),
    ])
    await rm(pause)
    const releaseClient = async (checkIdentity = false) => {
      await page.waitForFunction(() => (window as unknown as { startupClientLoading?: boolean }).startupClientLoading)
      await expect(page.locator('[data-dsh-boot]')).toHaveCount(1)
      await expect(startup).toBeVisible()
      await expect(startup).toHaveCount(1)
      await expect(startup.getByRole('status')).toHaveText('Opening workspace…')
      // The same page, artwork and spinner stay mounted across both internal
      // steps; visually similar replacement pages must not pass this check.
      if (checkIdentity) expect(await identity.evaluate(nodes => nodes.every(node => node?.isConnected))).toBe(true)
      const clientBrand = await brandGeometry(startup)
      await writeFile(join(artifacts, 'brand-geometry.json'), JSON.stringify({ native: nativeBrand, client: clientBrand }, null, 2) + '\n')
      await page.screenshot({ path: join(artifacts, 'client-loading.png') })
      expectSameBrand(clientBrand, nativeBrand)
      await unblockClient!()
    }
    await releaseClient(true)
    await identity.dispose()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(startup).toHaveCount(0)
    await expect(page.locator('[data-dsh-boot]')).toHaveCount(0)
    const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "startup-%s\\n" "ready"\n'), terminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('startup-ready')
    await page.reload()
    await releaseClient()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(startup).toHaveCount(0)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal)
    await expect.poll(() => page.evaluate(async () => (await window.rove.terminal.list()).length)).toBe(1)
    expect(errors).toEqual([])
  } finally {
    await rm(pause, { force: true })
    try { await unblockClient?.() }
    finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
  }
})
