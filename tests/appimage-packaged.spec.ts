import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const artifacts = process.env.ROVE_TEST_PACKAGING_ARTIFACTS ?? '.artifacts/desktop-packaging'

test('the AppImage runs its extracted application with the packaged seed and Chromium sandbox', async () => {
  const source = process.env.ROVE_TEST_APPIMAGE
  test.skip(!source, 'Set ROVE_TEST_APPIMAGE after building release archives')
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-appimage-'))
  const executable = join(root, 'Rove.AppImage'), workspace = join(root, 'workspace')
  await cp(resolve(source!), executable)
  await mkdir(workspace)
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), APPIMAGE_EXTRACT_AND_RUN: '1', ROVE_WORKSPACE: workspace, ROVE_MODEL: '', SHELL: '/bin/bash' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS', 'FORCE_COLOR', 'ROVE_NODE_BINARY', 'ROVE_RUNTIME_DIR', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_SETTINGS_PATH', 'ROVE_DATA_HOME', 'ROVE_API_KEY']) delete env[key]
  let app: ElectronApplication | undefined, stderr = ''
  try {
    app = await electron.launch({ executablePath: executable, args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`],
      chromiumSandbox: true, cwd: workspace, env, timeout: 90_000 })
    app.process().stderr?.on('data', chunk => { stderr += chunk.toString() })
    const facts = await app.evaluate(({ app }) => ({ packaged: app.isPackaged, name: app.getName(), resources: process.resourcesPath, app: app.getAppPath() }))
    expect(facts.packaged).toBe(true)
    expect(facts.name).toBe('@rove/desktop')
    expect(facts.app).not.toContain(resolve('.desktop-build'))
    const report = JSON.parse(await readFile(join(resolve(source!), '..', 'release.json'), 'utf8'))
    expect(createHash('sha256').update(await readFile(join(facts.resources, 'runtime/seed/integrity.json'))).digest('hex')).toBe(report.seedInventorySha256)
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    const terminal = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "appimage-%s\\n" "ready"\n'), terminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('appimage-ready')
    await mkdir(artifacts, { recursive: true })
    await page.screenshot({ path: join(artifacts, 'appimage.png') })
    await writeFile(join(artifacts, 'appimage-launch.json'), JSON.stringify(facts, null, 2))
  } finally {
    try { await app?.close() }
    finally {
      await mkdir(artifacts, { recursive: true })
      await writeFile(join(artifacts, 'appimage-stderr.log'), stderr)
      await rm(root, { recursive: true, force: true })
    }
  }
})
