import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdtemp, mkdir, writeFile, rename, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { healProfilesModuleFallback, initProfile } from '../vendor/harness-app-boot/lib/index.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('an explicit desktop patch replaces a core provider and reports invalid core configuration on restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-desktop-profile-'))
  const patch = join(root, 'core.patch.yml')
  await writeFile(patch, JSON.stringify([
    { id: 'bash', disabled: true }, { id: 'system', disabled: true },
    { insert: [{ id: 'custom-bash', name: '@deepseek-ai/dsh-bash-sandbox', config: { cwd: root, maxOutputBytes: 57 } }] },
  ]))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)),
    ROVE_WORKSPACE: root, ROVE_CONFIG_PATCH: patch, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_PLUGIN_CONFIG; delete env.ROVE_PLUGIN_PROFILE; delete env.ROVE_RUNTIME_DIR
  let app: ElectronApplication | undefined
  const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
  try {
    app = await launch()
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
    await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
    await dialog.getByRole('button', { name: 'Show settings: Shell', exact: true }).click()
    await expect(dialog.getByLabel('Output cap per stream (bytes)', { exact: true })).toHaveValue('57')
    await dialog.getByRole('tab', { name: 'Plugin list', exact: true }).click()
    await dialog.getByRole('searchbox', { name: 'Search plugins', exact: true }).fill('bash')
    await dialog.locator('[data-plugin-entry="include:custom-bash"]').getByRole('button').click()
    await expect(dialog.locator('[data-plugin-entry="include:custom-bash"]')).toContainText('Running')
    await expect(dialog.locator('[data-plugin-entry="include:bash"]')).toContainText('Disabled')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-core-profile.png' })
    await app.close(); app = undefined
    await writeFile(patch, JSON.stringify([{ id: 'terminal', config: { maxOutputBytes: -1 } }]))
    app = await launch()
    const failed = await app.firstWindow()
    await waitForNativeStartup(failed)
    await expect(failed.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setBounds({ width: 980, height: 620 }))
    await expect(failed.getByRole('alert')).toContainText('terminal')
    await expect(failed.getByRole('alert')).toContainText('maxOutputBytes must be a positive integer')
    const details = failed.getByLabel('Startup error', { exact: true })
    await expect(details).toBeHidden()
    await expect(failed.getByRole('button', { name: 'Retry', exact: true })).toBeInViewport({ ratio: 1 })
    await expect(failed.getByRole('button', { name: 'Open workspace', exact: true })).toBeInViewport({ ratio: 1 })
    await failed.screenshot({ path: test.info().outputPath('startup-failure-compact.png') })
    const disclosure = failed.getByText('Error details', { exact: true })
    await disclosure.focus()
    await failed.keyboard.press('Enter')
    await expect(details).toBeVisible()
    await expect(details).toContainText('maxOutputBytes must be a positive integer')
    await failed.screenshot({ path: test.info().outputPath('startup-failure-details.png') })
    await failed.keyboard.press('Enter')
    await expect(details).toBeHidden()
    await writeFile(patch, '[]\n')
    const retryStarted = Date.now()
    await failed.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(failed.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 15000 })
    console.info(`Core profile startup recovery completed in ${Date.now() - retryStarted} ms`)
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})

test('live profile failures appear in original Host diagnostics while the active configuration survives and a later save recovers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-live-profile-'))
  const workspace = join(root, 'workspace'), profile = join(root, 'profiles/custom')
  await mkdir(workspace)
  await healProfilesModuleFallback({ home: root, installAnchor: resolve('apps/desktop/package.json') })
  initProfile(profile, ['@rove/runtime', '@rove/desktop'], 'live')
  const patch = join(profile, 'cordis.patch.yml')
  const source = (limit: number) => JSON.stringify([{ id: 'bash', config: { cwd: workspace, maxOutputBytes: limit } }])
  const save = async (text: string) => { await writeFile(patch + '.next', text); await rename(patch + '.next', patch) }
  await save(source(73))
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)),
    ROVE_WORKSPACE: workspace, ROVE_PLUGIN_PROFILE: profile, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_CONFIG_PATCH', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV']) delete env[key]
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = await page.locator('.terminal-session').getAttribute('data-terminal-id')
    const session = await page.evaluate(async () => (await window.rove.state()).sessionId)
    const outputLimit = () => page.evaluate(async () => {
      const id = crypto.randomUUID(), method = 'settings/describe'
      const response = await window.rove.remote.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args: {} } }) as { result: { ok: boolean; value: { namespaces: Array<{ ns: string; value: { maxOutputBytes?: number } }> } } }
      if (!response.result.ok) throw new Error(JSON.stringify(response))
      return response.result.value.namespaces.find(entry => entry.ns === 'shell')?.value.maxOutputBytes
    })
    expect(await outputLimit()).toBe(73)
    await save('- id: [')
    await expect(page.getByLabel('Host diagnostics', { exact: true })).toContainText('Settings → Diagnostics')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Diagnostics', exact: true }).click()
    await expect(settings).toContainText('config reload at')
    await expect(settings).toContainText(patch)
    await expect(settings).toContainText('failed to parse')
    expect(await outputLimit()).toBe(73)
    await save(source(-1))
    await expect(settings).toContainText('maxOutputBytes')
    await expect.poll(outputLimit).toBe(73)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-core-profile-live-diagnostics.png' })
    await save(source(91))
    await expect.poll(outputLimit).toBe(91)
    expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal!)
    await settings.getByRole('button', { name: 'Clear history', exact: true }).click()
    await expect(settings).toContainText('No Host warnings or errors captured.')
    await page.keyboard.press('Escape')
    await page.reload()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect(await outputLimit()).toBe(91)
  } finally { try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) } }
})
