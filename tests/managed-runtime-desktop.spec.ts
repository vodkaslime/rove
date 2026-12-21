import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { respondCompletion } from './model-fixture.js'
import { verifyDesktopExecutables } from '../scripts/verify-desktop-executables.mjs'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const artifacts = process.env.ROVE_TEST_PACKAGE_ARTIFACTS ?? '.artifacts'

test('managed packages install, update, reject incompatible Host code, and remove through real npm transactions', async () => {
  test.setTimeout(300_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-managed-desktop-'))
  const registry = await registryFixture(root)
  let holdModel = false
  let modelAuthorization: string | undefined
  const model = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Drain the real completion request. */ }
    modelAuthorization = request.headers.authorization
    if (!holdModel) respondCompletion(response, { choices: [{ message: { content: 'The installed runtime can use its retained model.' } }] })
  })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const address = model.address()
  if (!address || typeof address === 'string') throw new Error('Model fixture did not start')
  const endpoint = `http://127.0.0.1:${address.port}`
  let app: ElectronApplication | undefined
  let passed = false
  let diagnostics = ''
  const userData = join(root, 'data')
  const workspace = join(root, 'workspace')
  await mkdir(workspace)
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: registry.runtime, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_PLUGIN_CONFIG; delete env.FORCE_COLOR
  const launch = async () => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')], env, timeout: 60_000 })
    app.process().stderr?.on('data', value => { diagnostics += value.toString() })
    const page = await app.firstWindow()
    await waitForNativeStartup(page, 60_000)
    return page
  }
  try {
    const page = await launch()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    expect(verifyDesktopExecutables(join(userData, 'profiles/desktop')).map(entry => entry.name)).toEqual(['Codex', 'Claude Agent SDK'])
    await page.evaluate(endpoint => window.rove.model.configure({ provider: 'openai', model: 'fixture-model', endpoint, apiKey: 'session-only-fixture-key' }), endpoint)
    const composer = page.getByRole('textbox', { name: 'Message to agent' })
    await composer.fill('/cordis-plugin')
    await expect(page.getByRole('listbox', { name: 'Trigger suggestions' }).getByRole('option', { name: /cordis-plugin-development/ })).toBeVisible()
    await composer.press('Escape')
    await composer.fill('')
    await composer.fill('/compact')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="compaction"], [data-chat-flow-kind="manual-compaction"])')).toContainText('No compactable history yet.')
    const terminalIdForCapture = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.list()).some(terminal => terminal.id === id), terminalIdForCapture)).toBe(true)
    const terminalCapture = await page.evaluate(id => window.rove.terminal.capture(id), terminalIdForCapture)
    expect(terminalCapture.terminal.initialCwd).toBe(workspace)
    expect(terminalCapture.kind).toBe('screen')
    let replacedShellPid: number | undefined
    if (process.platform !== 'win32') {
      const terminalId = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const pidFile = join(workspace, 'managed-shell.pid')
      const quoted = `'${pidFile.replaceAll("'", "'\\''")}'`
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
        id: terminalId, command: `trap '' HUP TERM; printf '%s' "$$" > ${quoted}\n`,
      })
      await expect.poll(async () => { try { return await readFile(pidFile, 'utf8') } catch { return '' } }).not.toBe('')
      replacedShellPid = Number(await readFile(pidFile, 'utf8'))
    }
    const composition = () => page.evaluate(async () => {
      const call = async (method: string) => {
        const id = crypto.randomUUID()
        const response = await window.rove.remote.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args: {} } }) as { result: { ok: boolean; value: any } }
        if (!response.result.ok) throw new Error(JSON.stringify(response))
        return response.result.value
      }
      const settings = await call('settings/describe')
      const inventory = await call('pluginInventory/list')
      return { outputCap: settings.namespaces.find((row: any) => row.ns === 'shell').value.maxOutputBytes,
        entries: inventory.entries as Array<{ entryId: string; enabled: boolean; fiberPhase: string | null }> }
    })
    const originalOutputCap = (await composition()).outputCap
    const baseEntries = (await composition()).entries
    for (const id of ['compaction', 'command-compact', 'token-meter', 'tool-result-pruner']) {
      expect(baseEntries.find(row => row.entryId === `include:${id}`)?.fiberPhase).toBe('active')
    }
    const userPatch = JSON.stringify([{ id: 'system', disabled: true }])
    if (process.platform !== 'win32') {
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "\\155anaged-history-ready\\n"\n'), terminalIdForCapture)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminalIdForCapture)).toContain('managed-history-ready')
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    }
    const userPatchPath = join(userData, 'profiles/desktop/cordis.patch.yml')
    await writeFile(userPatchPath, userPatch)
    // As in Harness desktop, this user layer applies on the next Host restart.
    const session = await page.evaluate(async endpoint => {
      await window.rove.model.configure({ provider: 'openai', model: 'fixture-model', endpoint, apiKey: 'session-only-fixture-key' })
      return (await window.rove.state()).sessionId
    }, endpoint)
    const managerOpened = app!.waitForEvent('window')
    await app!.evaluate(({ Menu }) => {
      const item = Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!
      item.click()
    })
    let manager = await managerOpened
    await expect(manager.getByRole('heading', { name: 'Desktop Plugins', exact: true })).toBeVisible()
    await expect(manager.getByText('No Desktop plugins are installed.')).toBeVisible()
    // The normal app frame has no manager bridge; the manager frame has no workspace bridge.
    expect(await page.evaluate(() => 'dshDesktop' in window)).toBe(false)
    expect(await manager.evaluate(() => 'rove' in window)).toBe(false)
    await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill('file:/tmp/not-a-registry-package')
    await manager.getByRole('button', { name: 'Install', exact: true }).click()
    await expect(manager.getByRole('status')).toContainText('unsupported npm package spec')
    await expect(page.getByRole('dialog', { name: 'Updating plugin packages' })).not.toBeVisible()
    await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill('@rove-example/focus-timer@0.1.0')
    const resumeInstall = await registry.pauseNextMutation()
    try {
      await manager.getByRole('button', { name: 'Install', exact: true }).click()
      const progress = () => manager.getByRole('region', { name: 'Package operation', exact: true })
      await expect(progress()).toHaveAttribute('data-phase', 'installing')
      await progress().getByText('Package manager output', { exact: true }).click()
      await expect(progress().getByLabel('Package manager output', { exact: true })).toContainText('Retrying fixture download')
      await expect(progress()).not.toContainText('package-fixture-secret')
      await manager.reload()
      await expect(progress()).toHaveAttribute('data-phase', 'installing')
      await expect(manager.getByRole('button', { name: 'Install', exact: true })).toBeDisabled()
      await manager.close()
      const reopened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      manager = await reopened
      await expect(progress()).toHaveAttribute('data-phase', 'installing')
      await expect(manager.getByRole('button', { name: 'Install', exact: true })).toBeDisabled()
      const previousClipboard = await app!.evaluate(({ clipboard }) => clipboard.readText())
      try {
        await progress().getByRole('button', { name: 'Copy details', exact: true }).click()
        await expect(progress()).toContainText('Copied package operation details.')
        const copied = await app!.evaluate(({ clipboard }) => clipboard.readText())
        expect(copied).toContain('Retrying fixture download')
        expect(copied).not.toContain('package-fixture-secret')
      } finally { await app!.evaluate(({ clipboard }, text) => clipboard.writeText(text), previousClipboard) }
      await progress().getByText('Package manager output', { exact: true }).click()
      await mkdir(artifacts, { recursive: true })
      await manager.screenshot({ path: join(artifacts, 'rove-package-progress.png') })
    } finally { await resumeInstall() }
    await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 120_000 })
    await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed')
    if (replacedShellPid !== undefined) {
      await expect.poll(async () => {
        try {
          process.kill(replacedShellPid!, 0)
          return process.platform !== 'linux' || !/\) Z /.test(await readFile(`/proc/${replacedShellPid}/stat`, 'utf8'))
        } catch (error) {
          if (['ESRCH', 'ENOENT'].includes((error as NodeJS.ErrnoException).code ?? '')) return false
          throw error
        }
      }).toBe(false)
    }
    await expect(page.getByRole('region', { name: 'Focus timer', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Save layout', exact: true }).click()
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    const savedLayout = (await page.evaluate(() => window.rove.layout.read())).layout
    expect(savedLayout).toContain('example:focus-timer')
    expect((await composition()).outputCap).toBe(32)
    expect((await composition()).entries.find(row => row.entryId === 'include:bash')?.enabled).toBe(false)
    expect((await composition()).entries.find(row => row.entryId === 'include:replacement-bash')?.fiberPhase).toBe('active')
    expect(await readFile(userPatchPath, 'utf8')).toBe(userPatch)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    if (process.platform !== 'win32') {
      const restoredId = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      expect(restoredId).not.toBe(terminalIdForCapture)
      expect((await page.evaluate(id => window.rove.terminal.capture(id), restoredId)).text).toContain('managed-history-ready')
    }
    expect(await page.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    expect(await page.evaluate(async () => (await window.rove.model.profiles()).active.source)).toBe('temporary')
    expect(await page.evaluate(async () => (await window.rove.state()).model)).toContain('fixture-model')
    await page.evaluate(() => window.rove.agent.run('Confirm that the model still works after installation.'))
    expect(modelAuthorization).toBe('Bearer session-only-fixture-key')
    const version = manager.getByRole('textbox', { name: 'Enter the target version for @rove-example/focus-timer', exact: true })
    holdModel = true
    const running = page.evaluate(() => window.rove.agent.run('Wait for cancellation.')).catch(() => undefined)
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(true)
    await version.fill('0.2.0')
    await manager.getByRole('button', { name: 'Update', exact: true }).click()
    await expect(manager.getByRole('status')).toContainText('Finish or cancel all agent tasks')
    await page.evaluate(() => window.rove.agent.cancel())
    await running
    holdModel = false
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    await version.fill('0.2.0')
    const previousVersionField = await version.elementHandle()
    await manager.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect.poll(() => previousVersionField!.evaluate(element => element.isConnected)).toBe(false)
    await expect(version).toHaveValue('0.2.0')
    await manager.getByRole('button', { name: 'Update', exact: true }).click()
    await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 60_000 })
    await expect(page.getByRole('region', { name: 'Focus timer v2', exact: true })).toBeVisible()
    expect((await page.evaluate(() => window.rove.layout.read())).layout).toBe(savedLayout)
    expect((await composition()).outputCap).toBe(64)
    expect(await readFile(userPatchPath, 'utf8')).toBe(userPatch)
    await version.fill('0.3.0')
    await manager.getByRole('button', { name: 'Update', exact: true }).click()
    await expect(manager.getByRole('status')).toContainText('Fixture incompatible Host plugin', { timeout: 60_000 })
    await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'failed')
    await expect(manager.getByText('Review the output, then retry the package action above. Refresh checks the installed versions.', { exact: true })).toBeVisible()
    await expect(manager.getByRole('button', { name: 'Update', exact: true })).toBeEnabled()
    await expect(page.getByRole('region', { name: 'Focus timer v2', exact: true })).toBeVisible()
    expect((await composition()).outputCap).toBe(64)
    expect(await readFile(userPatchPath, 'utf8')).toBe(userPatch)
    const manifest = JSON.parse(await readFile(join(userData, 'profiles/desktop/package.json'), 'utf8'))
    expect(manifest.dependencies['@rove-example/focus-timer']).toBe('0.2.0')
    await mkdir(artifacts, { recursive: true })
    await manager.screenshot({ path: join(artifacts, 'rove-package-manager.png') })
    await page.screenshot({ path: join(artifacts, 'rove-installed-package.png') })
    await manager.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 60_000 })
    await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed')
    await expect(manager.getByText('No Desktop plugins are installed.')).toBeVisible()
    // Backend completion precedes Client reload. The missing view belongs to
    // the new composition; only then can its page make original Remote calls.
    await expect(page.getByText('Focus timer is not available', { exact: true })).toBeVisible()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    expect((await composition()).outputCap).toBe(originalOutputCap)
    expect((await composition()).entries.find(row => row.entryId === 'include:bash')?.fiberPhase).toBe('active')
    expect((await composition()).entries.find(row => row.entryId === 'include:system')?.enabled).toBe(false)
    expect(await readFile(userPatchPath, 'utf8')).toBe(userPatch)
    await expect(page.getByRole('region', { name: 'Focus timer v2', exact: true })).toHaveCount(0)
    await app!.close(); app = undefined
    const reopened = await launch()
    await expect(reopened.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await expect(reopened.getByRole('region', { name: 'Focus timer v2', exact: true })).toHaveCount(0)
    await expect(reopened.getByText('Focus timer is not available', { exact: true })).toBeVisible()
    expect((await reopened.evaluate(() => window.rove.layout.read())).layout).toBe(savedLayout)
    expect(registry.requests).toContain('tarballs/focus-timer-0.2.0.tgz')
    passed = true
  } catch (error) { console.error(diagnostics, await readFile(join(root, 'pnpm.log'), 'utf8').catch(() => 'No package-manager output')); throw error }
  finally { try { await app?.close() } finally {
    model.closeAllConnections(); await new Promise<void>(done => model.close(() => done()))
    await registry.close()
    if (passed) await rm(root, { recursive: true, force: true })
    else console.error(`Managed package evidence: ${root}`)
  } }
})
