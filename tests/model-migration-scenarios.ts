import { revealProfileSection } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { cliInteractions } from './cli-interactions.mjs'
import { fixture as automation, sdkClient, acpClient } from './automation-scenarios.mjs'

const require = createRequire(resolve('apps/desktop/package.json'))

/** A reviewed native connection keeps its route in the desktop and actual CLI/SDK/ACP processes. */
export function modelMigrationScenario(managed: boolean, executable?: string) {
  test('a saved encrypted profile moves to Models and remains usable after desktop restart and from headless processes', async () => {
    test.setTimeout(180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-model-migration-ui-'))
    const workspace = join(root, 'workspace'), data = join(root, 'profile'), dataHome = join(root, 'application')
    await mkdir(workspace)
    const registry = managed && !executable ? await registryFixture(root) : undefined
    const requests: Array<{ key?: string; body: unknown }> = []
    const key = 'fixture-migration-ui-secret'
    const server = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk
      requests.push({ key: request.headers.authorization, body: JSON.parse(body) })
      respondCompletion(response, { choices: [{ message: { content: 'Migration connection works.' } }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined))
    for (const name of Object.keys(env)) if (name.startsWith('ROVE_') || name === 'ELECTRON_RUN_AS_NODE') delete env[name]
    Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: dataHome, SHELL: '/bin/bash' })
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined, applicationPath = resolve('apps/desktop'), diagnostics = ''
    const errors: string[] = [], cleanup: Array<() => Promise<unknown> | void> = []
    const hooks = { after(callback: () => Promise<unknown> | void) { cleanup.push(callback) } }
    const launch = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${data}`, ...(executable ? [] : [applicationPath])], chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page, 60000)
      await expect(page.getByRole('textbox', { name: 'Message to agent', exact: true })).toBeVisible()
      return page
    }
    try {
      let page = await launch()
      if (registry) {
        applicationPath = join(data, 'profiles/desktop/node_modules/@rove/desktop')
        await app!.close(); app = undefined
        page = await launch()
      }
      const terminalId = await page.locator('.terminal-session').getAttribute('data-terminal-id')
      const send = async (text: string) => {
        const before = requests.length
        await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill(text)
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
        await expect.poll(() => requests.length).toBe(before + 1)
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Migration connection works.')
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      }
      await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
      let dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
      await dialog.getByLabel('Profile name', { exact: true }).fill('Shared development')
      await dialog.getByLabel('Model ID', { exact: true }).fill('migration-model')
      await dialog.getByLabel('API base URL', { exact: true }).fill(`http://127.0.0.1:${port}/v1`)
      await dialog.getByLabel('API key', { exact: true }).fill(key)
      await dialog.getByRole('button', { name: 'Save and use', exact: true }).click()
      await expect(dialog.getByRole('button', { name: 'Use Shared development', exact: true })).toBeVisible()
      const source = await page.evaluate(() => window.rove.model.profiles())
      const id = source.profiles[0]!.id, route = `rove-${id}`
      expect(await readFile(join(data, 'credentials.json'), 'utf8')).not.toContain(key)
      await dialog.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
      await send('Use the encrypted desktop profile before migration.')
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
      dialog = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
      await dialog.getByLabel('Profile name', { exact: true }).fill('Uncommitted name')
      await revealProfileSection(dialog, 'actions')
      await expect(dialog.getByRole('button', { name: 'Move to Models…', exact: true })).toBeDisabled()
      await dialog.getByRole('button', { name: 'Reload editor', exact: true }).click()
      await dialog.getByRole('button', { name: 'Discard edits', exact: true }).click()
      await dialog.getByRole('button', { name: 'Move to Models…', exact: true }).click()
      const review = dialog.getByRole('region', { name: 'Review model migration', exact: true })
      await expect(review).toContainText('unencrypted credential file')
      await expect(review).toContainText(join(data, '.credentials.yaml'))
      expect(await readFile(join(data, '.credentials.yaml'), 'utf8')).not.toContain(key)
      await expect(review.getByRole('button', { name: 'Move profile and store key locally', exact: true })).toBeFocused()
      await dialog.getByRole('button', { name: 'Keep saved profile', exact: true }).click()
      await expect(dialog.getByRole('button', { name: 'Move to Models…', exact: true })).toBeFocused()
      expect((await page.evaluate(() => window.rove.model.profiles())).profiles).toHaveLength(1)
      await dialog.getByRole('button', { name: 'Move to Models…', exact: true }).click()
      await expect(review).toBeVisible()
      const mode = executable ? 'packaged' : managed ? 'managed' : 'source'
      await mkdir('.artifacts/model-migration', { recursive: true })
      await page.screenshot({ path: `.artifacts/model-migration/review-${mode}.png` })
      await review.getByRole('button', { name: 'Move profile and store key locally', exact: true }).click()
      await expect(dialog.getByRole('status')).toContainText('Profile moved to Settings → Models')
      await expect(dialog).toContainText(route)
      expect((await page.evaluate(() => window.rove.model.profiles())).profiles).toHaveLength(0)
      expect(await dialog.innerText()).not.toContain(key)
      expect(JSON.parse(await readFile(join(data, 'credentials.json'), 'utf8')).refs).toEqual([])
      expect(await readFile(join(data, '.credentials.yaml'), 'utf8')).toContain(key)
      const settings = JSON.parse(await readFile(join(data, 'settings.json'), 'utf8'))
      expect(settings['llm-pi-ai'].providers[route].baseURL).toBe(`http://127.0.0.1:${port}/v1`)
      expect(JSON.stringify(settings)).not.toContain(key)
      await page.screenshot({ path: `.artifacts/model-migration/moved-${mode}.png` })
      await dialog.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(terminalId)
      await send('Continue after the reviewed model migration.')
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const original = page.getByRole('dialog', { name: 'Settings', exact: true })
      await original.getByRole('button', { name: 'Models', exact: true }).click()
      await expect(original.getByRole('button', { name: `Edit Shared development (${route})`, exact: true })).toBeVisible()
      await page.screenshot({ path: `.artifacts/model-migration/models-${mode}.png` })
      await app!.close(); app = undefined
      page = await launch()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
      await send('Continue with the same route after desktop restart.')
      const node = managed ? join(executable ? await app!.evaluate(() => process.resourcesPath) : registry!.runtime, ...(executable ? ['runtime'] : []), 'node/node') : process.execPath
      const finishing = await page.evaluate(async endpoint => {
        const snapshot = await window.rove.model.profiles()
        const saved = await window.rove.model.save({ name: 'Move before exit', provider: 'local', model: 'migration-model', endpoint,
          revision: snapshot.revision, key: { action: 'remove' } })
        return { id: saved.id, revision: saved.snapshot.revision, review: await window.rove.model.reviewMigration(saved.id, saved.snapshot.revision) }
      }, `http://127.0.0.1:${port}/v1`)
      await app!.evaluate(({ app, BrowserWindow }) => {
        const load = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
        const { DesktopHostProcess } = load('@rove/harness-desktop') as typeof import('../vendor/harness-desktop/lib/host-process.js')
        const original = DesktopHostProcess.prototype.fetch
        const state = globalThis as unknown as { finishMigration?: () => void; stoppedBeforeMigration?: boolean }
        let released = false
        const contents = BrowserWindow.getAllWindows()[0]!.webContents, send = contents.send.bind(contents)
        contents.send = (channel: string, ...args: unknown[]) => {
          if (channel === 'rove:client:stop' && !released) state.stoppedBeforeMigration = true
          send(channel, ...args)
        }
        DesktopHostProcess.prototype.fetch = async function (request: Request) {
          if (request.url.endsWith('/invoke') && (await request.clone().json()).channel === 'rove:model:migration:move') {
            DesktopHostProcess.prototype.fetch = original
            await new Promise<void>(resolve => { state.finishMigration = () => { released = true; resolve() } })
          }
          return original.call(this, request)
        }
      })
      await page.evaluate(({ id, revision, review }) => {
        void window.rove.model.migrate(id, revision, review.providerRevision, true).catch(() => { /* Failure is checked in durable state after exit. */ })
      }, finishing)
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { finishMigration?: () => void }).finishMigration)).toBe('function')
      const quit = new Promise<number | null>(resolve => app!.process().once('exit', code => resolve(code)))
      await app!.evaluate(({ app }) => { app.quit() })
      // A second main-process turn allows before-quit to enter its drain.
      await app!.evaluate(() => new Promise<void>(resolve => setImmediate(resolve)))
      expect(await app!.evaluate(() => (globalThis as unknown as { stoppedBeforeMigration?: boolean }).stoppedBeforeMigration)).not.toBe(true)
      await app!.evaluate(() => (globalThis as unknown as { finishMigration: () => void }).finishMigration())
      expect(await quit).toBe(0)
      app = undefined
      const afterQuit = JSON.parse(await readFile(join(data, 'settings.json'), 'utf8'))
      expect(afterQuit['rove-models'].profiles[finishing.id]).toBeUndefined()
      expect(afterQuit['llm-pi-ai'].providers[`rove-${finishing.id}`].models[0].id).toBe('migration-model')
      const cli = managed ? createRequire(join(data, 'profiles/desktop/package.json')).resolve('@rove/cli/dist/main.js') : resolve('apps/cli/dist/main.js')
      const headless = { ROVE_SETTINGS_PATH: join(data, 'settings.json'), ROVE_DATA_HOME: dataHome,
        ROVE_MODEL: null, ROVE_API_KEY: null, ROVE_PROVIDER: null, ROVE_BASE_URL: null }
      const interactive = await cliInteractions(hooks, { root: workspace, sessionId: session, env: headless, cli, node })
      expect(interactive.output).toContain(`Model: ${route}/migration-model`)
      const mark = interactive.send('Continue the desktop history from the CLI.')
      await interactive.until('Migration connection works.', mark)
      await interactive.exit()
      expect(interactive.output).not.toContain(key)
      const sdk = await automation(hooks, 'sdk', { root: workspace, cli, node, env: headless }), sdkConnection = sdkClient(sdk)
      cleanup.push(() => sdkConnection.transport.close())
      await test.step('SDK initializes the migrated provider', async () => {
        try { await sdkConnection.transport.request('initialize', { cwd: workspace, provider: route, model: 'migration-model' }, AbortSignal.timeout(15000)) }
        catch (error) { throw new Error(`SDK initialization: ${String(error)}\n${sdk.stderr.replaceAll(key, '[redacted]')}`) }
      })
      await test.step('SDK executes through the migrated provider', () => sdkConnection.prompt('migration-sdk', 'use the migrated connection'), { timeout: 20000 })
      await test.step('SDK shuts down', async () => {
        await sdkConnection.transport.request('shutdown', {}, AbortSignal.timeout(15000)); await sdk.cleanExit()
      }, { timeout: 20000 })
      const acp = await automation(hooks, 'acp', { root: workspace, cli, node, env: headless }), acpConnection = acpClient(acp)
      await acpConnection.initialize()
      const fresh = await acpConnection.create()
      expect(JSON.stringify(fresh.configOptions)).toContain(route)
      await acpConnection.prompt(fresh.sessionId, 'use the migrated default')
      await acpConnection.close(fresh.sessionId); acp.child.stdin.end(); await acp.cleanExit()
      expect(requests).toHaveLength(6)
      expect(requests.every(request => request.key === `Bearer ${key}`)).toBe(true)
      expect(JSON.stringify(requests[3]!.body)).toContain('Use the encrypted desktop profile before migration.')
      expect(`${sdk.stdout}${sdk.stderr}${acp.stdout}${acp.stderr}${diagnostics}`).not.toContain(key)
      expect(errors).toEqual([])
    } catch (error) { console.error(diagnostics); throw error }
    finally {
      await app?.evaluate(() => (globalThis as unknown as { finishMigration?: () => void }).finishMigration?.()).catch(() => { /* The app may have exited. */ })
      await app?.close()
      for (const close of cleanup.reverse()) await close()
      server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
      await registry?.close(); await rm(root, { recursive: true, force: true })
    }
  })
}
