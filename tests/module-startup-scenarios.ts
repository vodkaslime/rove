import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { waitForNativeStartup } from './native-startup.js'
import { openModules } from './module-manager.js'
import { registryFixture } from './registry-fixture.js'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const host = 'let value = 0; harness.handle("read", () => value); harness.handle("increment", () => ++value); return () => {}'
const client = (label: string) => `return { inject: ['slots'], apply(ctx) {
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'startup-counter', label: 'Startup counter' }, function Counter() {
    const [value, setValue] = React.useState(0);
    React.useEffect(() => { let live = true; host.call('read').then(value => { if (live) setValue(value) }); return () => { live = false } }, []);
    return React.createElement('section', { 'aria-label': 'Startup counter' },
      React.createElement('strong', null, ${JSON.stringify(label)}), React.createElement('output', null, String(value)),
      React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment startup counter'));
  }));
} }`

export function moduleStartupScenario(managed: boolean, executable?: string) {
  test('saved modules remember workspace startup, reattach after reload, pause changed source and keep Disable and manual startup', async () => {
    test.setTimeout(managed ? 240000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-module-startup-ui-'))
    const workspace = join(root, 'workspace'), second = join(root, 'second'), data = join(root, 'profile')
    for (const folder of [workspace, second]) {
      const directory = join(folder, '.rove/modules/startup-counter')
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'startup-counter', version: '1.0.0', description: 'A saved counter', entry: 'index.js', clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
      await writeFile(join(directory, 'index.js'), host)
      await writeFile(join(directory, 'client.js'), client(folder === workspace ? 'Original counter' : 'Second workspace'))
    }
    for (const [name, source] of [
      ['a-failed-startup', 'throw new Error("Saved startup failure fixture")'],
      ['client-only-startup', `return { inject: ['slots'], apply(ctx) {
        ctx.slots.inject('rove.status', () => ctx.slots.register({ name: 'rove.status', id: 'startup-note' }, () => React.createElement('span', null, 'Saved Client-only module ready')));
      } }`],
    ]) {
      const directory = join(workspace, '.rove/modules', name!)
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'module.json'), JSON.stringify({ schemaVersion: 2, name, version: '1.0.0', description: name, clientEntry: 'client.js', source: 'local', scope: 'workspace', capabilities: [] }))
      await writeFile(join(directory, 'client.js'), source!)
    }
    const registry = managed && !executable ? await registryFixture(root) : undefined
    let modelRequests = 0
    const server = createServer(async (request, response) => {
      for await (const _chunk of request) { /* Count unexpected model execution during module restoration. */ }
      ++modelRequests
      respondCompletion(response, { choices: [{ message: { content: 'Unexpected model request' } }] })
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    const env: NodeJS.ProcessEnv = { ...process.env }
    for (const key of Object.keys(env)) if (key.startsWith('ROVE_') || key === 'ELECTRON_RUN_AS_NODE') delete env[key]
    Object.assign(env, { ROVE_WORKSPACE: workspace, ROVE_MODEL: 'startup-fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}/v1`, SHELL: '/bin/bash' })
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined, applicationPath = resolve('apps/desktop'), diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${data}`, ...(executable ? [] : [applicationPath])], chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page, 60000)
      await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready')
      return page
    }
    try {
      let page = await launch()
      if (registry) {
        applicationPath = join(data, 'profiles/desktop/node_modules/@rove/desktop')
        await app!.close(); app = undefined; page = await launch()
      }
      const card = () => page.getByRole('article', { name: /^(?:Saved|Project) module startup-counter$/, exact: true })
      const counter = () => page.getByRole('region', { name: 'Startup counter', exact: true })
      const remember = async () => {
        await openModules(page)
        await card().getByRole('button', { name: 'Review source', exact: true }).click()
        const review = page.getByRole('dialog', { name: 'Review module', exact: true })
        await review.getByRole('button', { name: 'Run and start with workspace', exact: true }).click()
        await expect(review).toHaveCount(0)
        await expect(card()).toContainText('Starts with this workspace')
        await page.getByRole('button', { name: 'Close modules', exact: true }).click()
      }
      const restart = async () => { await app!.close(); app = undefined; page = await launch() }
      await openModules(page)
      await expect(card().locator('.module-status')).toHaveText('available')
      await expect(counter()).toHaveCount(0)
      await remember()
      // Admit exact saved bytes through the native choice API, including source
      // that will fail at activation. That failure must not block other modules.
      await page.evaluate(async () => {
        for (const name of ['a-failed-startup', 'client-only-startup']) {
          const review = await window.rove.modules.inspect(name)
          await window.rove.modules.setStartup(name, true, review.digest)
        }
      })
      await expect(counter()).toContainText('Original counter')
      await counter().getByRole('button', { name: 'Increment startup counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('1')
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      await restart()
      await expect(counter()).toContainText('Original counter')
      await expect(counter().locator('output')).toHaveText('0')
      await expect(page.getByText('Saved Client-only module ready', { exact: true })).toBeVisible()
      await openModules(page)
      const failure = page.getByRole('article', { name: /^(?:Saved|Project) module a-failed-startup$/, exact: true })
      await expect(failure.locator('.module-status')).toHaveText('error')
      await expect(failure).toContainText('Saved startup failure fixture')
      const failedRun = (await page.evaluate(() => window.rove.state())).plugins.find(row => row.name === 'a-failed-startup')!.latestRun!
      for (let index = 0; index < 3; ++index) await page.getByRole('button', { name: 'Discover', exact: true }).click()
      expect((await page.evaluate(() => window.rove.state())).plugins.find(row => row.name === 'a-failed-startup')!.latestRun!.pluginRunId).toBe(failedRun.pluginRunId)
      await failure.getByRole('button', { name: 'Use manual startup', exact: true }).click()
      await expect(failure).toContainText('Starts manually')
      await page.screenshot({ path: `.artifacts/module-startup/${executable ? 'packaged' : managed ? 'installed' : 'source'}-failure.png` })
      await page.getByRole('button', { name: 'Close modules', exact: true }).click()
      await counter().getByRole('button', { name: 'Increment startup counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('1')
      const before = (await page.evaluate(() => window.rove.state())).modules.find(row => row.name === 'startup-counter')!
      await page.reload(); await waitForNativeStartup(page, 60000)
      await expect(counter().locator('output')).toHaveText('1')
      await expect(page.getByText('Saved Client-only module ready', { exact: true })).toBeVisible()
      expect((await page.evaluate(() => window.rove.state())).modules.find(row => row.name === 'startup-counter')!.runId).toBe(before.runId)
      await counter().getByRole('button', { name: 'Increment startup counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('2')
      await app!.evaluate(({ app }) => {
        const load = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
        const { DesktopHostProcess } = load('@rove/harness-desktop') as typeof import('../vendor/harness-desktop/lib/host-process.js')
        const original = DesktopHostProcess.prototype.fetch
        DesktopHostProcess.prototype.fetch = async function (request: Request) {
          const matches = request.url.endsWith('/invoke') && (await request.clone().json()).channel === 'rove:module:startup:read'
          if (!matches) return original.call(this, request)
          DesktopHostProcess.prototype.fetch = original
          const response = await original.call(this, request)
          await new Promise<void>(resolve => { (globalThis as unknown as { releaseStartup: () => void }).releaseStartup = resolve })
          return response
        }
      })
      await page.reload(); await waitForNativeStartup(page, 60000)
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { releaseStartup?: () => void }).releaseStartup)).toBe('function')
      await openModules(page)
      await card().getByRole('button', { name: 'Disable', exact: true }).click()
      await expect(card().locator('.module-status')).toHaveText('disabled')
      await app!.evaluate(() => (globalThis as unknown as { releaseStartup: () => void }).releaseStartup())
      await page.getByRole('button', { name: 'Discover', exact: true }).click()
      await expect(card().locator('.module-status')).toHaveText('disabled')
      await expect(counter()).toHaveCount(0)
      await restart(); await openModules(page)
      await expect(card().locator('.module-status')).toHaveText('disabled')
      await expect(counter()).toHaveCount(0)
      await card().getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(counter()).toContainText('Original counter')
      await card().getByRole('button', { name: 'Use manual startup', exact: true }).click()
      await expect(counter()).toContainText('Original counter')
      await restart(); await openModules(page)
      await expect(card()).toContainText('Starts manually')
      await expect(counter()).toHaveCount(0)
      await remember()
      await app!.close(); app = undefined
      await writeFile(join(workspace, '.rove/modules/startup-counter/client.js'), client('Edited counter'))
      page = await launch(); await openModules(page)
      await expect(card()).toContainText('Automatic startup paused')
      await expect(counter()).toHaveCount(0)
      await remember(); await restart()
      await expect(counter()).toContainText('Edited counter')
      await mkdir('.artifacts/module-startup', { recursive: true })
      await page.screenshot({ path: `.artifacts/module-startup/${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      env.ROVE_WORKSPACE = second
      await restart(); await openModules(page)
      await expect(card()).toContainText('Starts manually')
      await expect(counter()).toHaveCount(0)
      expect(JSON.parse(await readFile(join(workspace, '.rove/module-state.json'), 'utf8')).startup['startup-counter']).toMatch(/^[a-f0-9]{64}$/)
      expect(modelRequests).toBe(0)
      expect(errors).toEqual([])
      if (managed) {
        const runtime = executable ? join(await app!.evaluate(() => process.resourcesPath), 'runtime') : registry!.runtime
        const result = await promisify(execFile)(join(runtime, 'node/node'), ['--test', resolve('apps/cli/test/module-startup.test.mjs')], {
          cwd: root, env: { ...env, ROVE_INTERACTIVE_CLI: join(data, 'profiles/desktop/node_modules/@rove/cli/dist/main.js') }, timeout: 45000,
        })
        await writeFile(`.artifacts/module-startup/cli-${executable ? 'packaged' : 'installed'}.log`, result.stdout + result.stderr)
      }
    } catch (error) { console.error(diagnostics); throw error }
    finally {
      await app?.evaluate(() => (globalThis as unknown as { releaseStartup?: () => void }).releaseStartup?.()).catch(() => { /* The tested application may have exited. */ })
      await app?.close(); server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
      await registry?.close(); await rm(root, { recursive: true, force: true })
    }
  })
}
