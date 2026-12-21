import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createServer } from 'node:http'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { exportModulePackage, readModulePackage } from '../packages/runtime/dist/module-packages.js'
import { respondCompletion } from './model-fixture.js'
import { openModules } from './module-manager.js'
import { applicationDataScenario } from './application-data-scenarios.js'

const originalExecutable = process.env.ROVE_TEST_EXECUTABLE
const artifacts = process.env.ROVE_TEST_PACKAGING_ARTIFACTS ?? '.artifacts/desktop-packaging'
if (!originalExecutable) throw new Error('Set ROVE_TEST_EXECUTABLE to the packaged rove executable')
let root: string, executable: string
test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'rove-packaged-'))
  const app = join(root, 'relocated application')
  await cp(dirname(resolve(originalExecutable)), app, { recursive: true })
  executable = join(app, basename(originalExecutable))
})
test.afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }) })

test('relocated desktop uses its bundled runtime, retains work, and installs and removes a local plugin', async () => {
  test.setTimeout(900_000)
  const workspace = join(root, 'workspace'), data = join(root, 'profile'), bin = join(root, 'bin')
  for (const directory of [workspace, data, bin]) await mkdir(directory)
  const unexpected = join(root, 'system-runtime-attempts')
  for (const name of ['node', 'pnpm']) await writeFile(join(bin, name), '#!/bin/sh\nprintf "unexpected runtime\\n" >> "$ROVE_RUNTIME_ATTEMPTS"\nexit 71\n', { mode: 0o755 })
  let requests = 0
  const model = createServer(async (request, response) => {
    for await (const _chunk of request) { /* Drain actual model requests. */ }
    requests++
    respondCompletion(response, { choices: [{ message: { content: 'Packaged model request completed.' } }] })
  })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const address = model.address()
  if (!address || typeof address === 'string') throw new Error('Model fixture did not start')
  const endpoint = `http://127.0.0.1:${address.port}`
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), PATH: `${bin}:/usr/bin:/bin`, SHELL: '/bin/bash', ROVE_WORKSPACE: workspace,
    ROVE_RUNTIME_ATTEMPTS: unexpected, ROVE_MODEL: '' }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_PATH', 'NODE_OPTIONS', 'FORCE_COLOR', 'ROVE_NODE_BINARY', 'ROVE_RUNTIME_DIR', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_API_KEY']) delete env[name]
  let app: ElectronApplication | undefined
  const errors: string[] = []
  let stderr = ''
  const launch = async () => {
    app = await electron.launch({ executablePath: executable, args: ['--disable-gpu', `--user-data-dir=${data}`], chromiumSandbox: true, cwd: workspace, env, timeout: 60_000 })
    app.process().stderr?.on('data', value => { stderr += value.toString() })
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
    expect(await app.evaluate(({ app }) => app.getName())).toBe('@rove/desktop')
    expect(await app.evaluate(({ app }) => app.getAppPath())).toContain(join(root, 'relocated application/resources/app.asar'))
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.terminal-session').first()).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 })
    return page
  }
  try {
    let page = await launch()
    const terminal = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, 'printf "packaged-%s\\n" "terminal-ready"\n'), terminal)
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('packaged-terminal-ready')
    await page.getByRole('button', { name: 'Save layout', exact: true }).click()
    await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
    await page.evaluate(async endpoint => {
      const profiles = await window.rove.model.profiles()
      const saved = await window.rove.model.save({ revision: profiles.revision, name: 'Local packaged model', provider: 'openai', model: 'fixture', endpoint, key: { action: 'remove' } })
      await window.rove.model.select(saved.id, saved.snapshot.revision)
    }, endpoint)
    const composer = () => page.getByRole('textbox', { name: 'Message to agent' })
    await composer().fill('Verify the packaged model connection')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toContainText('Packaged model request completed.')
    const session = (await page.evaluate(() => window.rove.state())).sessionId
    await composer().fill('Retain this unsent packaged draft')
    await app!.close(); app = undefined
    const beforeRestart = requests
    page = await launch()
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(session)
    await expect(composer()).toHaveText('Retain this unsent packaged draft')
    expect((await page.evaluate(() => window.rove.model.profiles())).active.source).toBe('saved')
    expect(requests).toBe(beforeRestart)
    const restored = (await page.locator('.terminal-session').first().getAttribute('data-terminal-id'))!
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, restored)).toContain('packaged-terminal-ready')
    const author = join(root, 'plugin-source'); await mkdir(author)
    await writeFile(join(author, 'module.json'), JSON.stringify({ schemaVersion: 2, name: 'packaged-counter', version: '1.0.0', description: 'Packaged application counter', entry: 'index.js', clientEntry: 'client.js', source: 'generated', scope: 'workspace', capabilities: [] }))
    await writeFile(join(author, 'index.js'), "let count = 0; harness.handle('increment', () => ++count); return () => {};\n")
    await writeFile(join(author, 'client.js'), `return { inject: ['slots'], apply(ctx) {
      ctx.slots.register({ name: 'rove.workspace', id: 'packaged-counter', label: 'Packaged counter' }, function Counter() {
        const [value, setValue] = React.useState(0);
        return React.createElement('section', { 'aria-label': 'Packaged counter' }, React.createElement('output', null, String(value)),
          React.createElement('button', { onClick: async () => setValue(await host.call('increment')) }, 'Increment'));
      });
    } }`)
    const archive = join(root, 'packaged-counter.tgz')
    await exportModulePackage(await readModulePackage(author), { name: '@rove-example/packaged-counter', version: '1.0.0' }, archive)
    await rm(author, { recursive: true })
    const openManager = async () => {
      const pending = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      return pending
    }
    let manager = await openManager()
    await app!.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, archive)
    const installStarted = Date.now()
    await manager.getByRole('button', { name: 'Install from file…', exact: true }).click()
    // A fresh profile performs the original registry policy checks for the
    // complete lockfile, including pnpm's own bounded network retries.
    await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 600_000 })
    await mkdir(artifacts, { recursive: true })
    await writeFile(join(artifacts, 'local-package-install.json'), JSON.stringify({ elapsedMs: Date.now() - installStarted,
      output: await manager.locator('#progress-output').textContent() }, null, 2) + '\n')
    await rm(archive)
    await manager.close()
    await openModules(page)
    const module = page.getByRole('article', { name: 'Installed module @rove-example/packaged-counter', exact: true })
    await module.getByRole('button', { name: 'Enable', exact: true }).click()
    const counter = page.getByRole('region', { name: 'Packaged counter', exact: true })
    await expect(counter.locator('output')).toHaveText('0')
    await counter.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(counter.locator('output')).toHaveText('1')
    await mkdir(artifacts, { recursive: true })
    await page.screenshot({ path: join(artifacts, 'packaged-counter.png') })
    manager = await openManager()
    await manager.locator('#plugins li').filter({ hasText: '@rove-example/packaged-counter' }).getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 180_000 })
    await manager.close()
    await expect(counter).toHaveCount(0)
    await app!.close(); app = undefined
    expect(errors).toEqual([])
    await expect(readFile(unexpected, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  } catch (error) {
    await mkdir(artifacts, { recursive: true })
    for (const [index, window] of (app?.windows() ?? []).entries()) {
      if (window.isClosed()) continue
      await writeFile(join(artifacts, `failure-window-${index}.txt`), await window.locator('body').innerText({ timeout: 5_000 }).catch(failure => String(failure)))
      if (await window.locator('#progress-output').count()) {
        await writeFile(join(artifacts, 'failure-package-output.txt'), await window.locator('#progress-output').textContent() ?? '')
      }
      await window.screenshot({ path: join(artifacts, `failure-window-${index}.png`) }).catch(() => {})
    }
    throw error
  } finally {
    if (app) await app.close()
    model.closeAllConnections()
    await new Promise<void>(done => model.close(() => done()))
    await mkdir(artifacts, { recursive: true })
    await writeFile(join(artifacts, 'packaged-stderr.log'), stderr)
  }
})

applicationDataScenario(false, () => executable)
