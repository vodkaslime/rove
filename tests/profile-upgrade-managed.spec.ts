import { presetSurface } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { registryFixture } from './registry-fixture.js'
import { planningFixture } from './planning-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const legacySource = process.env.ROVE_LEGACY_SOURCE

test('a previous installed app upgrades its plugins, presets and local profile files and preserves a failed candidate', async () => {
  test.skip(!legacySource, 'Set ROVE_LEGACY_SOURCE to a built pre-canonical checkout with its prepared runtime.')
  test.setTimeout(420_000)
  const root = await mkdtemp(join(tmpdir(), 'rove-profile-upgrade-'))
  const legacy = resolve(legacySource!)
  const oldRuntime = join(legacy, '.desktop-build/runtime')
  const registry = await registryFixture(root, oldRuntime)
  const model = await planningFixture()
  const userData = join(root, 'data'), workspace = join(root, 'workspace')
  const installed = join(userData, 'profiles/desktop')
  const oldPresets = join(userData, 'agent-presets')
  const newPresets = join(userData, 'agent-presets-v2')
  await mkdir(workspace)
  await writeFile(join(workspace, 'upgrade.txt'), 'The upgraded preset can still read this workspace.\n')
  const env = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: registry.runtime, ROVE_MODEL: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_DEV', 'ROVE_SETTINGS_PATH', 'FORCE_COLOR']) delete env[key]
  let app: ElectronApplication | undefined
  let page: Page | undefined
  let diagnostics = ''
  const close = async () => { await app?.close(); app = undefined }
  const launch = async (source: string) => {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${userData}`, join(source, 'apps/desktop')], env, timeout: 60_000 })
    app.process().stderr?.on('data', chunk => { diagnostics += chunk })
    page = await app.firstWindow()
    return page
  }
  const ready = async () => expect(page!.getByRole('textbox', { name: 'Message to agent' })).toBeVisible({ timeout: 60_000 })
  const manager = async () => {
    const opened = app!.waitForEvent('window')
    await app!.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
    const window = await opened
    await expect(window.getByRole('heading', { name: 'Desktop Plugins', exact: true })).toBeVisible()
    return window
  }
  try {
    // One dependency-free Host bundle uses the same original service contract
    // in both releases; its archive is never rewritten during the upgrade.
    const pkg = join(root, 'compatible/package')
    await mkdir(pkg, { recursive: true })
    await writeFile(join(pkg, 'package.json'), JSON.stringify({ name: '@rove-example/upgrade', version: '1.0.0', type: 'module', main: './index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    await writeFile(join(pkg, 'cordis.patch.yml'), '- insert:\n    - name: "@rove-example/upgrade"\n')
    const contribution = (marker: string) => `export const inject = ['systemPrompt']; export function apply(ctx) { ctx.systemPrompt.section({ name: '${marker}', order: 0, text: '${marker}' }); }\n`
    await writeFile(join(pkg, 'index.js'), contribution('COMPATIBLE_PACKAGE_RETAINED'))
    const archive = join(root, 'compatible.tgz')
    const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar')
    await tar.c({ gzip: true, file: archive, cwd: join(root, 'compatible') }, ['package'])
    await registry.publishArchive(archive)

    await launch(legacy); await ready()
    await page!.evaluate(async endpoint => {
      const state = await window.rove.model.profiles()
      const saved = await window.rove.model.save({ revision: state.revision, name: 'Upgrade model', provider: 'fixture', model: 'upgrade', endpoint, key: { action: 'remove' } })
      await window.rove.model.select(saved.id, saved.snapshot.revision)
    }, model.endpoint)
    await page!.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page!.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('button', { name: 'Agent presets', exact: true }).click()
    await settings.getByRole('button', { name: 'Duplicate: Workspace', exact: true }).click()
    const copy = page!.getByRole('dialog', { name: /^Duplicate preset/ })
    await copy.getByLabel('Identifier', { exact: true }).fill('team')
    await copy.getByLabel('Name', { exact: true }).fill('Team upgrade')
    await copy.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(copy).toHaveCount(0)
    await settings.getByRole('button', { name: 'Set as default: Team upgrade', exact: true }).click()
    await settings.getByRole('button', { name: 'Close', exact: true }).last().click()
    await presetSurface(page!).getByRole('button', { name: 'Workspace', exact: true }).click()
    await page!.getByRole('menuitem', { name: /^Team upgrade/ }).click()
    const session = await page!.evaluate(async () => (await window.rove.state()).sessionId)
    const oldPreset = await readFile(join(oldPresets, 'team/agent.cordis.yml'), 'utf8')
    expect(oldPreset).toContain('@rove/harness-tool-cordis')
    await page!.evaluate(() => window.rove.modules.create({ name: 'upgrade-note', description: 'Keep this module across an upgrade.', template: 'note' }))
    const savedModule = await page!.evaluate(() => window.rove.modules.inspect('upgrade-note'))
    await page!.evaluate(() => window.rove.agent.run('Remember the previous installation.'))
    const oldManager = await manager()
    await oldManager.getByRole('textbox', { name: 'npm package', exact: true }).fill('@rove-example/upgrade@1.0.0')
    await oldManager.getByRole('button', { name: 'Install', exact: true }).click()
    await expect(oldManager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 120_000 })
    await close()

    const patch = '- id: bash\n  name: "@rove/harness-bash-sandbox"\n  config:\n    maxOutputBytes: 12345\n- insert:\n    - id: upgrade-local\n      name: "./local-banner.mjs"\n'
    await writeFile(join(installed, 'cordis.patch.yml'), patch)
    const local = contribution('LOCAL_PROFILE_FILE_RETAINED')
    // This author source works in the old release but needs repair against the
    // new package identities. The actual candidate boot must reject it.
    await writeFile(join(installed, 'local-banner.mjs'), "import '@rove/harness-tools';\n" + local)
    await mkdir(join(installed, 'assets'))
    await writeFile(join(installed, 'assets/note.txt'), 'Local profile asset')
    await launch(legacy); await ready()
    await page!.evaluate(() => window.rove.agent.run('Confirm the original local contribution.'))
    expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('LOCAL_PROFILE_FILE_RETAINED')
    await close()
    const originalManifest = await readFile(join(installed, 'package.json'), 'utf8')
    const originalRelease = await readFile(join(installed, 'desktop-release.json'), 'utf8')

    await registry.useRuntime(resolve('.desktop-build/runtime'))
    await launch(resolve('.'))
    await expect(page!.locator('body')).toContainText('@rove/harness-tools', { timeout: 90_000 })
    expect(await readFile(join(installed, 'package.json'), 'utf8')).toBe(originalManifest)
    expect(await readFile(join(installed, 'desktop-release.json'), 'utf8')).toBe(originalRelease)
    expect(await readFile(join(installed, 'cordis.patch.yml'), 'utf8')).toBe(patch)
    expect(await stat(newPresets).catch(() => undefined)).toBeUndefined()
    await close()
    await registry.useRuntime(oldRuntime)
    await launch(legacy); await ready()
    expect(await page!.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    await close()

    await writeFile(join(installed, 'local-banner.mjs'), local)
    await registry.useRuntime(resolve('.desktop-build/runtime'))
    await launch(resolve('.')); await ready()
    expect(await page!.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    expect((await page!.evaluate(() => window.rove.model.profiles())).active.source).toBe('saved')
    await expect(presetSurface(page!)).toContainText('Team upgrade')
    expect(await page!.evaluate(() => window.rove.modules.inspect('upgrade-note'))).toEqual(savedModule)
    expect(await readFile(join(oldPresets, 'team/agent.cordis.yml'), 'utf8')).toBe(oldPreset)
    const presetPath = join(newPresets, 'team/agent.cordis.yml')
    const migrated = await readFile(presetPath, 'utf8')
    expect(migrated).toContain('@deepseek-ai/dsh-tool-cordis')
    expect(migrated).toContain('registerInspectProviders: false')
    expect(migrated).not.toContain('@rove/harness-')
    const presetReport = JSON.parse(await readFile(join(newPresets, 'rove-migration.json'), 'utf8'))
    expect(presetReport.warnings.some((row: { file: string }) => row.file === 'team/README.md')).toBe(true)
    expect(JSON.stringify(await page!.evaluate(() => window.rove.diagnostics.read()))).toContain('Legacy package references require review')
    expect(await readFile(join(installed, 'cordis.patch.yml'), 'utf8')).toContain('@deepseek-ai/dsh-bash-sandbox')
    expect(await readFile(join(installed, 'local-banner.mjs'), 'utf8')).toBe(local)
    expect(await readFile(join(installed, 'assets/note.txt'), 'utf8')).toBe('Local profile asset')
    const outputCap = await page!.evaluate(async () => {
      const id = crypto.randomUUID(), method = 'settings/describe'
      const response = await window.rove.remote.request(id, `/api/${method}`, { type: 'client-request', rpcId: id, method, payload: { args: {} } }) as { result: { ok: boolean; value: { namespaces: Array<{ ns: string; value: { maxOutputBytes?: number } }> } } }
      if (!response.result.ok) throw new Error(JSON.stringify(response))
      return response.result.value.namespaces.find(row => row.ns === 'shell')!.value.maxOutputBytes
    })
    expect(outputCap).toBe(12345)
    const report = JSON.parse(await readFile(join(installed, 'rove-profile-migration.json'), 'utf8'))
    expect(report.legacyProfile).toBe(true)
    expect(report.previousRelease).toBe('0.1.0-alpha.1')
    expect(report.release).toBe(JSON.parse(await readFile('package.json', 'utf8')).version)
    expect(await readFile(join(installed, report.backup, 'package.json'), 'utf8')).toBe(originalManifest)
    expect(await readFile(join(installed, report.backup, 'cordis.patch.yml'), 'utf8')).toBe(patch)
    // Earlier histories recorded only the shared route, without an endpoint
    // identity. The original model menu requires an explicit selection.
    await expect(page!.getByText('This model is unavailable — select one to continue', { exact: true })).toBeVisible()
    await expect(page!.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
    await page!.getByRole('button', { name: /^Select model/ }).click()
    await page!.getByRole('menuitem', { name: /^Model/ }).click()
    await page!.getByRole('group', { name: 'Upgrade model', exact: true }).getByRole('menuitemradio', { name: 'upgrade', exact: true }).click()
    await expect(page!.getByRole('textbox', { name: 'Message to agent' })).toHaveAttribute('contenteditable', 'true')
    model.call('read', { file_path: join(workspace, 'upgrade.txt') })
    await page!.evaluate(() => window.rove.agent.run('Read upgrade.txt with the migrated preset.'))
    expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('The upgraded preset can still read this workspace.')
    expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('COMPATIBLE_PACKAGE_RETAINED')
    expect(JSON.stringify(model.requests.at(-1)!.messages)).toContain('LOCAL_PROFILE_FILE_RETAINED')
    await expect.poll(() => page!.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    await mkdir('.artifacts', { recursive: true })
    await page!.screenshot({ path: '.artifacts/rove-profile-upgrade-managed.png' })

    // Later registry transactions must carry migrated sources and backups,
    // and startup must not recopy the original preset over a user's revision.
    await writeFile(presetPath, '# Edited after upgrade\n' + migrated)
    const newManager = await manager()
    await expect(newManager.locator('body')).toContainText('@rove-example/upgrade')
    await newManager.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(newManager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: 90_000 })
    expect(await readFile(join(installed, 'assets/note.txt'), 'utf8')).toBe('Local profile asset')
    expect(await readFile(join(installed, report.backup, 'cordis.patch.yml'), 'utf8')).toBe(patch)
    await close()
    await launch(resolve('.')); await ready()
    expect(await readFile(presetPath, 'utf8')).toBe('# Edited after upgrade\n' + migrated)
    expect(await page!.evaluate(async () => (await window.rove.state()).sessionId)).toBe(session)
    await expect(presetSurface(page!)).toContainText('Team upgrade')
  } catch (error) {
    await mkdir('.artifacts', { recursive: true })
    await writeFile('.artifacts/profile-upgrade-failure.txt', diagnostics + '\nFixture: ' + root)
    if (page && !page.isClosed()) await page.screenshot({ path: '.artifacts/rove-profile-upgrade-failure.png' }).catch(() => undefined)
    throw error
  } finally {
    await close()
    await model.close(); await registry.close()
    if (!process.env.ROVE_KEEP_UPGRADE_FIXTURE) await rm(root, { recursive: true, force: true })
  }
})
