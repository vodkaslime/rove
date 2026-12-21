import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, writeFile, mkdir, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { planningFixture } from './planning-fixture.js'
import { clientInspector, verifyClientComposition } from './client-reflection.js'
import { pluginAction } from './plugin-panel.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const repository = resolve('.')

/** Bound captured output while retaining useful build and dependency diagnostics. */
function run(args: string[], cwd: string) {
  return new Promise<{ code: number | null; output: string }>((resolve, reject) => {
    const child = spawn('pnpm', args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const append = (data: Buffer) => { output = (output + data.toString()).slice(-24000) }
    child.stdout.on('data', append); child.stderr.on('data', append)
    child.once('error', reject)
    child.once('close', code => resolve({ code, output }))
  })
}

test('an independent author builds typed Remotes and TSX/CSS, rejects bad source, packs and runs the installed plugin', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-authoring-'))
  const workspace = join(root, 'author')
  const model = await planningFixture()
  let app: ElectronApplication | undefined
  let watcher: ReturnType<typeof spawn> | undefined
  let watcherExit: Promise<number | null> | undefined
  try {
    const created = await run(['plugin:create', workspace], repository)
    expect(created.code, created.output).toBe(0)
    // A package with no Client face must participate in the same build watch.
    // The typed counter consumes it through an ordinary Cordis dependency.
    const factorDir = join(workspace, 'packages/example/factor')
    await mkdir(join(factorDir, 'src'), { recursive: true })
    await writeFile(join(factorDir, 'package.json'), JSON.stringify({ name: '@rove-example/factor', version: '0.1.0', type: 'module',
      exports: { '.': './lib/index.js', './package.json': './package.json' } }))
    await writeFile(join(factorDir, 'tsdown.config.mjs'), `export default ({ env }) => env?.DSH_BUILD_FACE === 'client'
      ? { entry: '' } : { entry: { index: 'src/index.js' }, outDir: 'lib', format: 'esm', platform: 'node', fixedExtension: false, dts: false, clean: false }\n`)
    const factorPath = join(factorDir, 'src/index.js')
    const factor = 'export function apply(ctx) { ctx.provide("exampleFactor", { value: 1 }) }\n'
    await writeFile(factorPath, factor)
    const authorManifestPath = join(workspace, 'package.json')
    const authorManifest = JSON.parse(await readFile(authorManifestPath, 'utf8'))
    authorManifest.dependencies['@rove-example/factor'] = 'workspace:*'
    await writeFile(authorManifestPath, JSON.stringify(authorManifest))
    const authorConfig = join(workspace, 'plugins.cordis.yml')
    await writeFile(authorConfig, '- id: factor\n  name: "@rove-example/factor"\n' + await readFile(authorConfig, 'utf8'))
    const counterSourcePath = join(workspace, 'packages/example/counter/src/index.ts')
    await writeFile(counterSourcePath, (await readFile(counterSourcePath, 'utf8'))
      .replace('  private value =', "  static inject = ['exampleFactor']\n  private value =")
      .replace('this.value += amount', "this.value += amount * this.ctx.get('exampleFactor').value"))
    const linked = await run(['install', '--ignore-scripts', '--no-frozen-lockfile'], workspace)
    expect(linked.code, linked.output).toBe(0)
    const build = () => run(['build'], workspace)
    let result = await build()
    expect(result.code, result.output).toBe(0)
    expect(await readFile(join(factorDir, 'lib/index.js'), 'utf8')).toContain('exampleFactor')
    const packageDir = join(workspace, 'packages/example/counter')
    const bundle = await readFile(join(packageDir, 'lib/client.js'), 'utf8')
    expect(bundle).toContain('window.__ModuleLoader__.load(')
    expect(bundle).not.toContain(workspace)
    // Rebuild the same published SDK consumer at a different path, with its
    // own install and no carried-over compiler output or incremental caches.
    const relocated = join(root, 'relocated author')
    await cp(workspace, relocated, { recursive: true, filter: path =>
      !['node_modules', 'lib'].includes(basename(path)) && !path.endsWith('.tsbuildinfo') })
    const reinstalled = await run(['install', '--ignore-scripts', '--offline', '--frozen-lockfile'], relocated)
    expect(reinstalled.code, reinstalled.output).toBe(0)
    const rebuilt = await run(['build'], relocated)
    expect(rebuilt.code, rebuilt.output).toBe(0)
    for (const artifact of ['index.js', 'client.js', 'client.js.map', 'typert.host.js', 'typert.client.js', 'typert.remote-client.js']) {
      expect(await readFile(join(relocated, 'packages/example/counter/lib', artifact), 'utf8'), artifact)
        .toBe(await readFile(join(packageDir, 'lib', artifact), 'utf8'))
    }
    await rm(relocated, { recursive: true, force: true })
    const map = JSON.parse(await readFile(join(packageDir, 'lib/client.js.map'), 'utf8'))
    expect(map.sourcesContent.some((source: string | null) => source?.includes('function CounterView'))).toBe(true)
    const remote = await readFile(join(packageDir, 'lib/typert.remote-client.d.ts'), 'utf8')
    expect(remote).toContain('increment: (amount: number)')
    const clientMetadata = await readFile(join(packageDir, 'lib/typert.client.js'), 'utf8')
    expect(clientMetadata).toContain("face: 'client'")
    expect(clientMetadata).toContain('rename(label: string): CounterViewSnapshot')
    expect(clientMetadata).toContain('example/counter-view')
    const packageManifestPath = join(packageDir, 'package.json')
    const packageManifestText = await readFile(packageManifestPath, 'utf8')
    const brokenManifest = JSON.parse(packageManifestText)
    delete brokenManifest.exports['./client/typert']
    await writeFile(packageManifestPath, JSON.stringify(brokenManifest))
    result = await build()
    expect(result.code, result.output).not.toBe(0)
    expect(result.output).toContain('must export ./client/typert')
    await writeFile(packageManifestPath, packageManifestText)
    const viewStatePath = join(packageDir, 'src/client/view-state.ts')
    const viewState = await readFile(viewStatePath, 'utf8')
    await writeFile(viewStatePath, viewState.replace('private label =', 'private label: number ='))
    result = await build()
    expect(result.code, result.output).not.toBe(0)
    expect(result.output).toContain('not assignable to type')
    expect(await readFile(join(packageDir, 'lib/client.js'), 'utf8')).toBe(bundle)
    await writeFile(viewStatePath, viewState)
    const hostPath = join(packageDir, 'src/index.ts')
    const host = await readFile(hostPath, 'utf8')
    await writeFile(hostPath, host.replace('private value = 0', 'private value: number = "invalid"'))
    result = await build()
    expect(result.code, result.output).not.toBe(0)
    expect(result.output).toContain('not assignable to type')
    expect(await readFile(join(packageDir, 'lib/client.js'), 'utf8')).toBe(bundle)
    await writeFile(hostPath, host.replaceAll('  @Remote\n', ''))
    result = await build()
    expect(result.code, result.output).not.toBe(0)
    expect(result.output).toContain('publishes Remote artifacts but has no Remote methods')
    await writeFile(hostPath, host)
    const clientPath = join(packageDir, 'src/client/counter.tsx')
    const client = await readFile(clientPath, 'utf8')
    await writeFile(clientPath, "import Gateway from '@deepseek-ai/dsh-api-gateway'\nconsole.log(Gateway)\n" + client)
    result = await build()
    expect(result.code, result.output).not.toBe(0)
    expect(result.output).toContain('client bundle purity')
    await writeFile(clientPath, client)
    result = await build()
    expect(result.code, result.output).toBe(0)

    // Exercise the actual standalone watch command and original HMR chain
    // before replacing the workspace package with its exported tarball.
    const sdk = createRequire(join(workspace, 'package.json'))
    const cli = join(dirname(sdk.resolve('@rove/plugin-tools/package.json')), 'cli.mjs')
    let watchOutput = ''
    watcher = spawn(process.execPath, [cli, 'dev', '--poll=100'], { cwd: workspace, stdio: ['ignore', 'pipe', 'pipe'] })
    watcherExit = new Promise(resolve => watcher!.once('close', resolve))
    watcher.stdout!.on('data', data => { watchOutput = (watchOutput + data.toString()).slice(-24000) })
    watcher.stderr!.on('data', data => { watchOutput = (watchOutput + data.toString()).slice(-24000) })
    await expect.poll(() => {
      if (watcher!.exitCode !== null) throw new Error(watchOutput)
      return watchOutput
    }, { timeout: 45000 }).toContain('Plugin watcher ready:')
    const devEnv: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_PLUGIN_CONFIG: join(workspace, 'plugins.cordis.yml'), ROVE_PLUGIN_DEV: '1', ROVE_MODEL: 'reflection-fixture', ROVE_BASE_URL: model.endpoint }
    delete devEnv.ELECTRON_RUN_AS_NODE; delete devEnv.ROVE_SESSION_ID; delete devEnv.ROVE_RUNTIME_DIR
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'dev-data')}`, resolve('apps/desktop')], env: devEnv })
    const developmentPage = await app.firstWindow()
    const devPanel = developmentPage.getByRole('region', { name: 'Example counter', exact: true })
    await expect(devPanel).toBeVisible()
    await devPanel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('1')
    const sessionId = await developmentPage.evaluate(() => window.rove.state().then(state => state.sessionId))
    await expect(developmentPage.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const terminal = (await developmentPage.evaluate(() => window.rove.terminal.list()))[0]
    await developmentPage.evaluate(id => window.rove.terminal.write(id, 'rove_hmr_marker=survived\r'), terminal.id)
    let navigations = 0
    developmentPage.on('framenavigated', frame => { if (frame === developmentPage.mainFrame()) navigations++ })
    await writeFile(clientPath, client.replace('A shared counter beside your terminal.', 'Updated without restarting.'))
    await expect(devPanel).toContainText('Updated without restarting.', { timeout: 20000 })
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('1')
    const cssPath = join(packageDir, 'src/client/counter.module.css')
    const css = await readFile(cssPath, 'utf8')
    await writeFile(cssPath, css.replace('16px', '24px'))
    await expect(devPanel).toHaveCSS('padding', '24px', { timeout: 20000 })
    await expect(developmentPage.locator('style[data-plugin="@rove-example/counter"]')).toHaveCount(1)
    await devPanel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('2')
    const inspectDev = clientInspector(developmentPage, model)
    expect(JSON.parse(await inspectDev.query('services')).data.services.filter((row: { key: string }) => row.key === 'exampleCounterView')).toHaveLength(1)
    await writeFile(clientPath, client.replace('  ctx.typert.register(TYPERT as TypertContribution)', '  throw new Error("Client reflection activation failed")\n  ctx.typert.register(TYPERT as TypertContribution)'))
    await expect(developmentPage.getByRole('alert', { name: 'Plugin startup failures' })).toContainText('Client reflection activation failed', { timeout: 20000 })
    await expect(devPanel).toHaveCount(0)
    expect(await inspectDev.query('services')).not.toContain('exampleCounterView')
    expect(await inspectDev.query('events')).not.toContain('example/counter-view')
    expect(JSON.parse(await inspectDev.query('services', { service: 'exampleCounterView' })).data).toMatchObject({ key: 'exampleCounterView', available: false })
    expect(JSON.parse(await inspectDev.query('events', { event: 'example/counter-view' })).data).toMatchObject({ requestedEvent: { available: false }, events: [] })
    await writeFile(clientPath, client)
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('2', { timeout: 20000 })
    expect(JSON.parse(await inspectDev.query('events', { event: 'example/counter-view' })).data.events).toHaveLength(1)

    // A changed public Client API reaches both the model's live discovery and
    // a generated consumer without restarting the page or its retained Host.
    const liveClientMetadata = await readFile(join(packageDir, 'lib/typert.client.js'), 'utf8')
    watchOutput = ''
    await writeFile(viewStatePath, viewState.replace('private label =', 'private label: number ='))
    await expect.poll(() => watchOutput, { timeout: 20000 }).toContain('not assignable to type')
    expect(await readFile(join(packageDir, 'lib/typert.client.js'), 'utf8')).toBe(liveClientMetadata)
    const decoratedView = viewState.replace("    'example/counter-view':", "    'example/counter-decoration': (prefix: string, snapshot: CounterViewSnapshot) => void\n    'example/counter-view':")
      .replace('  /** Rename the counter', `  /** Decorate the heading and notify observers of the applied prefix. */
  decorate(prefix: string): CounterViewSnapshot {
    const snapshot = this.rename(prefix + ' ' + this.label)
    this.ctx.emit('example/counter-decoration', prefix, snapshot)
    return snapshot
  }

  /** Rename the counter`)
    await writeFile(viewStatePath, decoratedView)
    await expect.poll(() => readFile(join(packageDir, 'lib/typert.client.js'), 'utf8'), { timeout: 20000 }).toContain('decorate(prefix: string): CounterViewSnapshot')
    await expect.poll(() => inspectDev.query('services', { service: 'exampleCounterView' }), { timeout: 20000 }).toContain('decorate(prefix: string): CounterViewSnapshot')
    expect(await inspectDev.query('events', { event: 'example/counter-decoration' })).toContain('prefix: string, snapshot: CounterViewSnapshot')
    // An erased, type-only edit must refresh reflection too; watching only the
    // emitted implementation would leave these public declarations stale.
    await writeFile(viewStatePath, decoratedView.replace('  label: string\n', '  label: string\n  annotation?: string\n'))
    await expect.poll(() => inspectDev.query('services', { service: 'exampleCounterView' }), { timeout: 20000 }).toContain('annotation?: string')
    const defined = await inspectDev.call('cordis_define', { plugin: { kind: 'new', idPrefix: 'watch' }, name: 'watch-observer',
      purpose: 'Use the newly published Client method and event', code: { client: `return { inject: ['exampleCounterView', 'slots'], apply(ctx) {
        function View() {
          const [result, setResult] = React.useState('Waiting');
          React.useEffect(() => ctx.on('example/counter-decoration', (prefix, snapshot) => setResult(prefix + ': ' + snapshot.label)), []);
          return React.createElement('section', { 'aria-label': 'Watched API observer' },
            React.createElement('output', null, result),
            React.createElement('button', { onClick: () => ctx.exampleCounterView.decorate('Watched') }, 'Use watched method'));
        }
        ctx.slots.register({ name: 'rove.workspace', id: 'watch-observer', label: 'Watch observer' }, View);
      } }` } })
    const [, pluginId, packageId] = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(defined)!
    await inspectDev.call('cordis_run', { pluginId, packageId, mode: 'run' })
    await pluginAction(developmentPage, 'watch-observer', 'Allow future versions of this plugin')
    const observer = developmentPage.getByRole('region', { name: 'Watched API observer', exact: true })
    await expect(observer).toBeVisible()
    await observer.getByRole('button', { name: 'Use watched method', exact: true }).click()
    await expect(observer.locator('output')).toHaveText('Watched: Watched Example counter')
    await developmentPage.screenshot({ path: '.artifacts/rove-watched-client-api.png' })
    await pluginAction(developmentPage, 'watch-observer', 'Stop')
    await developmentPage.getByRole('tab', { name: 'Counter', exact: true }).click()
    await writeFile(viewStatePath, viewState)
    await expect.poll(() => readFile(join(packageDir, 'lib/typert.client.js'), 'utf8'), { timeout: 20000 }).not.toContain('decorate(prefix: string)')
    await expect.poll(() => inspectDev.query('services', { service: 'exampleCounterView' }), { timeout: 20000 }).not.toContain('decorate(prefix: string)')
    expect(JSON.parse(await inspectDev.query('events', { event: 'example/counter-decoration' })).data).toMatchObject({ requestedEvent: { available: false }, events: [] })
    await expect(devPanel.getByRole('heading')).toHaveText('Example counter')

    // The Host compiler feeds the original bundler; HMR replaces only this
    // Loader plugin. Type errors must not publish a broken Host implementation.
    const hostBundle = await readFile(join(packageDir, 'lib/index.js'), 'utf8')
    watchOutput = ''
    await writeFile(hostPath, host.replace('private value = 0', 'private value: number = "invalid"'))
    await expect.poll(() => watchOutput, { timeout: 20000 }).toContain('not assignable to type')
    expect(await readFile(join(packageDir, 'lib/index.js'), 'utf8')).toBe(hostBundle)
    await devPanel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('3')
    const hostMetadata = await readFile(join(packageDir, 'lib/typert.host.js'), 'utf8')
    watchOutput = ''
    await writeFile(hostPath, host.replaceAll('  @Remote\n', ''))
    await expect.poll(() => watchOutput, { timeout: 20000 }).toContain('Host API generation failed:')
    expect(watchOutput).toContain('publishes Remote artifacts but has no Remote methods')
    expect(await readFile(join(packageDir, 'lib/typert.host.js'), 'utf8')).toBe(hostMetadata)
    const readHost = () => developmentPage.evaluate(async () => {
      const rpcId = crypto.randomUUID()
      const response = await window.rove.remote.request(rpcId, '/api/exampleCounter/read', {
        type: 'client-request', rpcId, method: 'exampleCounter/read', payload: { args: {} },
      }) as { result: { ok: boolean; value?: number; error?: { message: string } } }
      return response.result
    })
    const replacement = host.replace('private value = 0', 'private value = 100').replace('this.value += amount', 'this.value += amount * 10')
    await writeFile(hostPath, replacement)
    await expect.poll(async () => (await readHost()).value, { timeout: 20000 }).toBe(100)
    await devPanel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('110')

    await writeFile(hostPath, replacement.replace("super(ctx, 'exampleCounter')", "super(ctx, 'exampleCounter'); throw new Error('Host development activation failed')"))
    await expect.poll(async () => (await readHost()).ok, { timeout: 20000 }).toBe(false)
    await developmentPage.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = developmentPage.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Plugins', exact: true }).click()
    await settings.getByRole('tab', { name: 'Plugin list', exact: true }).click()
    await settings.getByRole('searchbox', { name: 'Search plugins', exact: true }).fill('@rove-example/counter')
    await expect(settings.locator('[data-plugin-entry="include:extensions:example-counter"]')).toHaveAttribute('data-failed', 'true')
    await settings.getByRole('button', { name: 'Close', exact: true }).click()
    await writeFile(hostPath, host.replace('private value = 0', 'private value = 7').replace('this.value += amount', 'this.value += amount * 2'))
    await expect.poll(async () => (await readHost()).value, { timeout: 20000 }).toBe(7)
    await devPanel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('9')
    await writeFile(factorPath, factor.replace('value: 1', 'value: 3'))
    // The original dependency lifecycle restarts the counter when its Host-only
    // provider changes; the counter then calls the newly provided factor.
    await expect.poll(async () => (await readHost()).value, { timeout: 20000 }).toBe(7)
    await devPanel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(devPanel.getByLabel('Count', { exact: true })).toHaveText('13')
    expect(await developmentPage.evaluate(() => window.rove.state().then(state => state.sessionId))).toBe(sessionId)
    expect((await developmentPage.evaluate(() => window.rove.terminal.list()))[0].id).toBe(terminal.id)
    await developmentPage.evaluate(id => window.rove.terminal.write(id, "printf 'hmr-%s-end\\n' \"$rove_hmr_marker\"\r"), terminal.id)
    await expect.poll(() => developmentPage.evaluate(id => window.rove.terminal.capture(id).then(capture => capture.text), terminal.id)).toContain('hmr-survived-end')
    expect(navigations).toBe(0)
    await mkdir('.artifacts', { recursive: true })
    await developmentPage.screenshot({ path: '.artifacts/rove-plugin-hmr.png' })

    // Host artifacts update during watch, but original Loader metadata remains
    // process-cached. The new Remote becomes usable after an ordinary restart.
    const multipliedHost = host.replace('private value = 0', 'private value = 2').replace('  /** Add an amount', `  /** Multiply the count and return its new value. */
  @Remote
  multiply(factor: number): number { this.value *= factor; return this.value }

  /** Add an amount`)
    watchOutput = ''
    await writeFile(hostPath, multipliedHost)
    await expect.poll(() => readFile(join(packageDir, 'lib/typert.remote-client.d.ts'), 'utf8'), { timeout: 20000 }).toContain('multiply: (factor: number)')
    expect(watchOutput).toContain('Restart Rove to load changed Host contracts.')
    const inspectHost = (inspector: ReturnType<typeof clientInspector>) => inspector.call('cordis_inspect_query', {
      platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'exampleCounter' },
    })
    expect(await inspectHost(inspectDev)).not.toContain('multiply(factor: number)')
    await writeFile(clientPath, client.replace('ctx.remote.exampleCounter.increment(1)', 'ctx.remote.exampleCounter.multiply(4)').replace('>Increment</button>', '>Multiply</button>'))
    await expect(devPanel.getByRole('button', { name: 'Multiply', exact: true })).toBeVisible({ timeout: 20000 })
    await app.close(); app = undefined
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'dev-data')}`, resolve('apps/desktop')], env: devEnv })
    const restartedPage = await app.firstWindow()
    const restartedPanel = restartedPage.getByRole('region', { name: 'Example counter', exact: true })
    await expect(restartedPanel.getByLabel('Count', { exact: true })).toHaveText('2')
    expect(await inspectHost(clientInspector(restartedPage, model))).toContain('multiply(factor: number): number')
    await restartedPanel.getByRole('button', { name: 'Multiply', exact: true }).click()
    await expect(restartedPanel.getByLabel('Count', { exact: true })).toHaveText('8')
    await restartedPage.screenshot({ path: '.artifacts/rove-watched-host-api.png' })
    await writeFile(hostPath, host)
    await expect.poll(() => readFile(join(packageDir, 'lib/typert.remote-client.d.ts'), 'utf8'), { timeout: 20000 }).not.toContain('multiply: (factor: number)')
    // The changed Remote declaration must also invalidate its Client consumer.
    watchOutput = ''
    await writeFile(clientPath, client.replace('ctx.remote.exampleCounter.increment(1)', 'ctx.remote.exampleCounter.multiply(4)').replace('>Increment</button>', '>Multiply</button>') + '\n')
    await expect.poll(() => watchOutput, { timeout: 20000 }).toContain("Property 'multiply' does not exist")
    await writeFile(clientPath, client)
    await expect(restartedPanel.getByRole('button', { name: 'Increment', exact: true })).toBeVisible({ timeout: 20000 })
    await app.close(); app = undefined
    watcher.kill('SIGTERM')
    expect(await watcherExit, watchOutput).toBe(0)
    watcher = undefined
    await writeFile(hostPath, host)
    await writeFile(factorPath, factor)
    await writeFile(clientPath, client)
    await writeFile(cssPath, css)
    result = await build()
    expect(result.code, result.output).toBe(0)

    // Install the exported tarball instead of loading its source workspace link.
    const exports = join(workspace, 'export')
    await mkdir(exports)
    result = await run(['pack', '--pack-destination', exports], packageDir)
    expect(result.code, result.output).toBe(0)
    const manifestPath = join(workspace, 'package.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    manifest.dependencies['@rove-example/counter'] = 'file:export/rove-example-counter-0.1.0.tgz'
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    result = await run(['install', '--ignore-scripts'], workspace)
    expect(result.code, result.output).toBe(0)
    expect(await realpath(join(workspace, 'node_modules/@rove-example/counter'))).not.toBe(packageDir)

    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_PLUGIN_CONFIG: join(workspace, 'plugins.cordis.yml'), ROVE_MODEL: 'reflection-fixture', ROVE_BASE_URL: model.endpoint }
    delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    expect(await page.evaluate(async () => (await fetch('rove-plugin://app/plugins/events')).status)).toBe(404)
    const panel = page.getByRole('region', { name: 'Example counter', exact: true })
    await expect(panel).toBeVisible()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('0')
    await expect(panel).toHaveCSS('padding', '16px')
    await panel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    const invalid = await page.evaluate(async () => {
      const rpcId = crypto.randomUUID()
      return await window.rove.remote.request(rpcId, '/api/exampleCounter/increment', {
        type: 'client-request', rpcId, method: 'exampleCounter/increment', payload: { args: { amount: 'invalid' } },
      }) as { result: { ok: boolean; error?: { code: string } } }
    })
    expect(invalid.result.ok).toBe(false)
    expect(invalid.result.error?.code).toBe('gateway/input-invalid')
    await verifyClientComposition(page, model)
    await page.reload()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await expect(panel.getByRole('heading')).toHaveText('Example counter')
    expect(JSON.parse(await clientInspector(page, model).query('services')).data.services.filter((row: { key: string }) => row.key === 'exampleCounterView')).toHaveLength(1)
    await expect(page.locator('style[data-plugin="@rove-example/counter"]')).toHaveCount(1)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-plugin-authoring.png' })
  } finally {
    try { await app?.close() }
    finally {
      if (watcher) { watcher.kill('SIGTERM'); await watcherExit }
      await model.close()
      await rm(root, { recursive: true, force: true })
    }
  }
})
