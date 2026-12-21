import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { planningFixture } from './planning-fixture.js'
import { clientInspector, verifyClientComposition } from './client-reflection.js'

const require = createRequire(resolve('apps/desktop/package.json'))

async function run(args: string[], cwd: string) {
  return new Promise<void>((done, reject) => {
    const child = spawn('pnpm', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const append = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-20000) }
    child.stdout.on('data', append); child.stderr.on('data', append)
    child.once('error', reject)
    child.once('close', code => code === 0 ? done() : reject(new Error(output)))
  })
}

test('an independently built Client API installs, composes, survives page reload and withdraws on package removal', async () => {
  test.setTimeout(300000)
  const root = await mkdtemp(join(tmpdir(), 'rove-client-reflection-managed-'))
  const author = join(root, 'author')
  const archives = join(root, 'archives')
  const workspace = join(root, 'workspace')
  await mkdir(archives); await mkdir(workspace)
  const registry = await registryFixture(root)
  const model = await planningFixture()
  let app: ElectronApplication | undefined
  let diagnostics = ''
  try {
    const sdk = join(root, 'sdk release')
    const initializer = join(root, 'initializer')
    const { version } = JSON.parse(await readFile(resolve('package.json'), 'utf8'))
    await run(['sdk:pack', sdk], resolve('.'))
    await mkdir(initializer)
    await writeFile(join(initializer, 'package.json'), JSON.stringify({ name: 'independent-author', private: true }))
    await run(['add', '--ignore-scripts', join(sdk, `rove-create-plugin-${version}.tgz`)], initializer)
    const legacy = join(root, 'legacy author')
    const migrated = join(root, 'migrated author')
    await cp(resolve('tests/fixtures/legacy-sdk'), legacy, { recursive: true })
    await run(['exec', 'rove-create-plugin', 'migrate', legacy, migrated], initializer)
    await run(['exec', 'rove-create-plugin', 'upgrade', migrated, author], initializer)
    await rm(initializer, { recursive: true, force: true })
    await rm(sdk, { recursive: true, force: true })
    expect(JSON.parse(await readFile(join(author, '.rove-sdk/migration.json'), 'utf8')).phase).toBe('built')
    expect(JSON.parse(await readFile(join(author, '.rove-sdk/upgrade.json'), 'utf8')).phase).toBe('built')
    expect(await readFile(join(author, 'packages/example/counter/src/index.ts'), 'utf8'))
      .toBe(await readFile(join(migrated, 'packages/example/counter/src/index.ts'), 'utf8'))
    await rm(migrated, { recursive: true, force: true })
    await run(['pack', '--pack-destination', archives], join(author, 'packages/example/counter'))
    await registry.publishArchive(join(archives, 'rove-example-counter-0.1.0.tgz'))
    await rm(author, { recursive: true, force: true })
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: registry.runtime,
      ROVE_MODEL: 'reflection-fixture', ROVE_BASE_URL: model.endpoint }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')],
      env: Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined)) })
    app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-20000) })
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    const manager = async () => {
      const opened = app!.waitForEvent('window')
      await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(item => item.label === 'Rove')!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
      return opened
    }
    let plugins = await manager()
    await plugins.getByRole('textbox', { name: 'npm package', exact: true }).fill('@rove-example/counter@0.1.0')
    await plugins.getByRole('button', { name: 'Install', exact: true }).click()
    await expect(plugins.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
    await plugins.close()
    const panel = page.getByRole('region', { name: 'Example counter', exact: true })
    await expect(panel).toBeVisible()
    await verifyClientComposition(page, model)
    await panel.getByRole('button', { name: 'Increment', exact: true }).click()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await page.reload()
    await expect(panel.getByLabel('Count', { exact: true })).toHaveText('1')
    await expect(panel.getByRole('heading')).toHaveText('Example counter')
    const inspect = clientInspector(page, model)
    expect(JSON.parse(await inspect.query('events', { event: 'example/counter-view' })).data.events).toHaveLength(1)
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-client-reflection-managed.png' })
    plugins = await manager()
    await plugins.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(plugins.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90000 })
    await plugins.close()
    await expect(panel).toHaveCount(0)
    expect(await inspect.query('services')).not.toContain('exampleCounterView')
    expect(JSON.parse(await inspect.query('services', { service: 'exampleCounterView' })).data.available).toBe(false)
    expect(JSON.parse(await inspect.query('events', { event: 'example/counter-view' })).data.events).toEqual([])
  } catch (error) { console.error(diagnostics); throw error }
  finally { try { await app?.close() } finally { await model.close(); await registry.close(); await rm(root, { recursive: true, force: true }) } }
})
