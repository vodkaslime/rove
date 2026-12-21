import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import type { ServerResponse } from 'node:http'
import { nativeWorkspaceLauncher } from './native-workspace-launcher.js'
import { planningFixture, planningReply } from './planning-fixture.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

/** Package the ordinary example as self-contained received archives for the real installer. */
async function timerArchives(root: string) {
  const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
  const archives = new Map<string, string>()
  for (const version of ['0.1.0', '0.2.0', '0.3.0']) {
    const directory = join(root, 'received', version), source = join(directory, 'package')
    await cp('examples/plugin-packages/focus-timer', source, { recursive: true })
    const manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
    manifest.version = version
    manifest.dsh.client.external = []
    manifest.dsh.bundle = { patch: './cordis.patch.yml' }
    await writeFile(join(source, 'package.json'), JSON.stringify(manifest))
    await writeFile(join(source, 'cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'focus-timer', name: manifest.name }] }]))
    // The managed journey covers the separate registry dependency. A received
    // archive in this journey carries the formatter in its ordinary Client bundle.
    let client = (await readFile(join(source, 'client.js'), 'utf8')).replace(
      "const { formatDuration } = require('@rove-example/format-duration')",
      "const formatDuration = seconds => Math.floor(seconds / 60).toString().padStart(2, '0') + ':' + (seconds % 60).toString().padStart(2, '0')")
    if (version === '0.2.0') client = client.replaceAll('Focus timer', 'Focus timer v2')
    await writeFile(join(source, 'client.js'), client)
    if (version === '0.3.0') await writeFile(join(source, 'index.js'), "export function apply() { throw new Error('Fixture incompatible Host plugin') }\n")
    const archive = join(directory, 'timer.tgz')
    await tar.c({ gzip: true, file: archive, cwd: directory }, ['package'])
    archives.set(version, archive)
  }
  return archives
}

/** Retain both projects through original package and core composition transactions. */
export function nativeWorkspaceWindowPackageScenarios(executable?: string) {
const delivery = executable ? 'packaged' : 'managed'
test(`${delivery} package and core transactions restore both native projects after failures and terminal-only restart`, async () => {
  test.skip(process.platform !== 'linux', 'Qualifies real installed Linux shells and package transactions')
  test.setTimeout(executable ? 2700000 : 360000)
  const packageTimeout = executable ? 600000 : 120000
  const root = await mkdtemp(join(tmpdir(), 'rove-window-packages-'))
  const artifacts = process.env.ROVE_TEST_WORKSPACE_WINDOWS_ARTIFACTS ?? '.artifacts/workspace-windows/restoration'
  const a = join(root, 'a'), b = join(root, 'b')
  await mkdir(a); await mkdir(b)
  const desktop = await nativeWorkspaceLauncher(root, true, { executable }), model = await planningFixture()
  const archives = executable ? await timerArchives(root) : undefined
  const operations: Array<{ operation: string; elapsedMs: number; status: string; output: string }> = []
  let app: ElectronApplication | undefined, held: ServerResponse | undefined
  try {
    app = await desktop.launch(a, { ROVE_MODEL: 'window-packages', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    const first = await app.firstWindow()
    const opened = app.waitForEvent('window')
    await first.evaluate(path => window.rove.workspaces.openWindow(path), b)
    const second = await opened
    await expect(second.locator('.workspace-chip')).toHaveText(b)
    const owners: Array<{ page: Page; project: string; session: string; terminal: string; pid: number; draft: string }> = []
    for (const [page, project] of [[first, a], [second, b]] as const) {
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const session = (await page.evaluate(() => window.rove.state())).sessionId
      const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const file = join(project, 'shell.pid'), draft = `Unsent work in ${project}`
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), {
        id: terminal, command: `printf '%s' "$$" > ${quote(file)}\n`,
      })
      await expect.poll(() => readFile(file, 'utf8').catch(() => '')).not.toBe('')
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(draft)
      await page.evaluate(description => window.rove.modules.create({ name: 'project-note', description, template: 'note' }), project)
      await expect(page.getByRole('region', { name: 'project-note view', exact: true })).toContainText(project)
      await page.getByRole('button', { name: 'Save layout', exact: true }).click()
      try { await expect(page.locator('.layout-save-status')).toHaveText('Layout saved') }
      catch (error) {
        console.log('Window layout save evidence', { project, saved: await page.evaluate(() => window.rove.layout.read()), text: await page.locator('body').innerText() })
        throw error
      }
      owners.push({ page, project, session, terminal, pid: Number(await readFile(file, 'utf8')), draft })
    }
    const managerOpened = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
    const manager = await managerOpened
    await expect(manager.getByRole('heading', { name: 'Desktop Plugins', exact: true })).toBeVisible()
    const installedRow = manager.locator('#plugins li').filter({ hasText: '@rove-example/focus-timer' })
    const mutate = async (version: string, replacement = false) => {
      if (archives) {
        await app!.evaluate(({ dialog }, file) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
        }, archives.get(version)!)
        await (replacement ? installedRow : manager).getByRole('button', { name: replacement ? 'Replace from file…' : 'Install from file…', exact: true }).click()
      } else if (replacement) {
        await manager.getByRole('textbox', { name: 'Enter the target version for @rove-example/focus-timer', exact: true }).fill(version)
        await installedRow.getByRole('button', { name: 'Update', exact: true }).click()
      } else {
        await manager.getByRole('textbox', { name: 'npm package', exact: true }).fill(`@rove-example/focus-timer@${version}`)
        await manager.getByRole('button', { name: 'Install', exact: true }).click()
      }
    }
    const record = async (operation: string, started: number) => {
      operations.push({ operation, elapsedMs: Date.now() - started,
        status: await manager.getByRole('status').innerText(), output: await manager.locator('#progress-output').innerText() })
      await mkdir(artifacts, { recursive: true })
      await writeFile(join(artifacts, `${delivery}-package-operations.json`), JSON.stringify(operations, null, 2) + '\n')
      console.log(`${delivery} ${operation}: ${Date.now() - started}ms`)
    }

    // Work in the second project must prevent a shared Host restart.
    model.respond((_body, response) => { held = response })
    await second.getByRole('textbox', { name: 'Message to agent' }).fill('Keep the second workspace running')
    await second.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect.poll(() => Boolean(held)).toBe(true)
    await mutate('0.1.0')
    await expect(manager.getByRole('status')).toContainText('Finish or cancel all agent tasks')
    for (const owner of owners) await expect(owner.page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', owner.terminal)
    model.respond((_body, response) => planningReply(response)); planningReply(held!); held = undefined
    await expect(second.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await second.getByRole('textbox', { name: 'Message to agent' }).fill(owners[1]!.draft)

    const restored = async (title?: string) => {
      for (const owner of owners) {
        await expect(owner.page.locator('.workspace-chip')).toHaveText(owner.project)
        await expect(owner.page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
        await expect(owner.page.getByRole('textbox', { name: 'Message to agent' })).toHaveText(owner.draft)
        expect((await owner.page.evaluate(() => window.rove.state())).sessionId).toBe(owner.session)
        expect((await owner.page.evaluate(() => window.rove.modules.inspect('project-note'))).manifest.description).toBe(owner.project)
        await owner.page.getByRole('tab', { name: 'project-note', exact: true }).click()
        await expect(owner.page.getByRole('region', { name: 'project-note view', exact: true })).toContainText(owner.project)
        if (title) {
          await owner.page.getByRole('tab', { name: title, exact: true }).click()
          await expect(owner.page.getByRole('region', { name: title, exact: true })).toBeVisible()
        }
      }
    }
    const complete = () => expect(manager.getByRole('status')).toHaveText('Done. The Desktop backend has restarted.', { timeout: packageTimeout })
    const interact = async (title: string) => {
      const firstView = owners[0]!.page.getByRole('region', { name: title, exact: true })
      const secondView = owners[1]!.page.getByRole('region', { name: title, exact: true })
      await firstView.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(firstView.getByLabel('Elapsed time')).not.toHaveText('00:00')
      await expect(secondView.getByLabel('Elapsed time')).toHaveText('00:00')
      await firstView.getByRole('button', { name: 'Pause', exact: true }).click()
      await firstView.getByRole('button', { name: 'Reset', exact: true }).click()
      await expect(firstView.getByLabel('Elapsed time')).toHaveText('00:00')
    }
    let started = Date.now()
    await mutate('0.1.0')
    await complete(); await record('install', started); await restored('Focus timer'); await interact('Focus timer')
    for (const owner of owners) {
      expect(await owner.page.locator('.terminal-session').getAttribute('data-terminal-id')).not.toBe(owner.terminal)
      await expect.poll(async () => {
        try { return !/\) Z /.test(await readFile(`/proc/${owner.pid}/stat`, 'utf8')) }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error }
      }).toBe(false)
    }
    started = Date.now()
    await mutate('0.2.0', true)
    await complete(); await record('replace', started); await restored('Focus timer v2'); await interact('Focus timer v2')
    started = Date.now()
    await mutate('0.3.0', true)
    await expect(manager.getByRole('status')).toContainText('Fixture incompatible Host plugin', { timeout: packageTimeout })
    await record('reject incompatible replacement', started)
    await restored('Focus timer v2'); await interact('Focus timer v2')
    const profile = JSON.parse(await readFile(join(root, 'profile/profiles/desktop/package.json'), 'utf8'))
    if (archives) {
      expect(profile.dependencies['@rove-example/focus-timer']).toMatch(/^file:/)
      await expect(installedRow).toContainText('0.2.0')
    } else expect(profile.dependencies['@rove-example/focus-timer']).toBe('0.2.0')

    const core = manager.getByRole('textbox', { name: 'Core configuration YAML', exact: true })
    const invalidCore = JSON.stringify([{ insert: [{ id: 'missing-window-provider', name: '@rove-fixture/missing-window-provider' }] }])
    const retainedTerminals = await Promise.all(owners.map(owner => owner.page.locator('.terminal-session').getAttribute('data-terminal-id')))
    await core.fill(invalidCore)
    await manager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
    // The editor predates the still-installed package, so its revision is
    // definitely outdated. Removing a local archive can restore the exact
    // original profile bytes and must not be assumed to create a conflict.
    await expect(manager.locator('#profile-error')).toContainText('installed packages changed')
    await expect(core).toHaveValue(invalidCore)
    for (let index = 0; index < owners.length; index++) await expect(owners[index]!.page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', retainedTerminals[index]!)
    await manager.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await manager.getByRole('button', { name: 'Discard edits and reload', exact: true }).click()
    await expect(core).not.toHaveValue(invalidCore)
    started = Date.now()
    await installedRow.getByRole('button', { name: 'Remove', exact: true }).click()
    await complete(); await record('remove', started); await restored()
    for (const owner of owners) await expect(owner.page.getByRole('region', { name: 'Focus timer v2', exact: true })).toHaveCount(0)
    // Removal changes the installed composition again; explicitly adopt it.
    await manager.getByRole('button', { name: 'Reload saved configuration', exact: true }).click()
    await expect(manager.locator('#profile-state')).toHaveText('Matches the loaded configuration.')
    const originalCore = await core.inputValue()
    await core.fill(invalidCore)
    await manager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
    await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'failed', { timeout: 120000 })
    await expect(manager.locator('#profile-error')).toContainText('missing-window-provider')
    await restored()
    const requests = model.requests.length
    await core.fill(await readFile('apps/desktop/config/terminal.cordis.patch.yml', 'utf8'))
    await manager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
    await expect(core).toBeEnabled({ timeout: 120000 })
    await expect(manager.locator('#profile-state')).toHaveText('Matches the loaded configuration.')
    await expect(manager.getByRole('button', { name: 'Apply and restart', exact: true })).toBeDisabled()
    await expect(manager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed', { timeout: 120000 })
    for (const owner of owners) {
      await expect(owner.page.locator('.app-shell')).toHaveClass('app-shell terminal-only')
      await expect(owner.page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    }
    expect(model.requests.length).toBe(requests)
    await mkdir(artifacts, { recursive: true })
    await second.screenshot({ path: join(artifacts, `${delivery}-terminal-only.png`) })
    await manager.close()
    await app.close(); app = undefined
    app = await desktop.launch(undefined, { ROVE_MODEL: 'window-packages', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' })
    await expect.poll(() => app!.windows().length).toBe(2)
    for (const owner of owners) {
      owner.page = await Promise.all(app.windows().map(async page => ({ page, project: (await page.evaluate(() => window.rove.workspaces.list())).current })))
        .then(windows => windows.find(window => window.project === owner.project)!.page)
      await expect(owner.page.locator('.app-shell')).toHaveClass('app-shell terminal-only')
      await expect(owner.page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    }
    expect(model.requests.length).toBe(requests)
    const nextManager = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items[0]!.submenu!.items.find(item => item.label === 'Desktop Plugins…')!.click())
    const reopenedManager = await nextManager
    await reopenedManager.getByRole('textbox', { name: 'Core configuration YAML', exact: true }).fill(originalCore)
    await reopenedManager.getByRole('button', { name: 'Apply and restart', exact: true }).click()
    await expect(reopenedManager.getByRole('textbox', { name: 'Core configuration YAML', exact: true })).toBeEnabled({ timeout: 120000 })
    await expect(reopenedManager.locator('#profile-state')).toHaveText('Matches the loaded configuration.')
    await expect(reopenedManager.getByRole('button', { name: 'Apply and restart', exact: true })).toBeDisabled()
    await expect(reopenedManager.getByRole('region', { name: 'Package operation', exact: true })).toHaveAttribute('data-phase', 'completed', { timeout: 120000 })
    await restored()
    expect(model.requests.length).toBe(requests)
    await owners[1]!.page.screenshot({ path: join(artifacts, `${delivery}-package-recovery.png`) })
  } catch (error) {
    await mkdir(artifacts, { recursive: true })
    for (const [index, page] of (app?.windows() ?? []).entries()) {
      const snapshot = await page.locator('body').innerText({ timeout: 1000 }).catch(error => String(error))
      console.log('Package window at failure', snapshot)
      await writeFile(join(artifacts, `${delivery}-failure-${index}.txt`), snapshot)
      await page.screenshot({ path: join(artifacts, `${delivery}-failure-${index}.png`) }).catch(() => {})
    }
    throw error
  } finally { held?.end(); await app?.close(); await desktop.close(); await model.close(); console.log(`Window package evidence: ${root}`) }
})
}
