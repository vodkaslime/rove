import { openWorkspacePicker } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { access, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createDesktopRuntime } from '../packages/runtime/test/desktop-runtime.js'
import { dataInventory, legacyFamilies } from '../apps/desktop/electron/application-data-files.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import type { ModuleRegistry } from '../packages/runtime/dist/modules.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const artifacts = process.env.ROVE_TEST_DATA_ARTIFACTS ?? '.artifacts/application-data'
const packagingArtifacts = process.env.ROVE_TEST_PACKAGING_ARTIFACTS ?? '.artifacts/desktop-packaging'

export function applicationDataScenario(managed: boolean, packagedExecutable?: () => string) {
  test('native startup migrates project histories, follows canonical selection and reopens the selected project without losing legacy data', async () => {
    test.setTimeout(managed ? 300000 : 180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-native-data-'))
    const a = join(root, 'a'), b = join(root, 'b'), userData = join(root, 'profile')
    const settingsPath = join(userData, 'settings.json'), home = join(userData, 'application-data')
    for (const path of [a, b, userData]) await mkdir(path)
    const ids: string[] = []
    for (const [index, project] of [a, b].entries()) {
      const runtime = await createDesktopRuntime({ rootDir: project, profile: null, composition: { settingsPath } })
      try {
        const id = runtime.ctx.agent.native().id
        ids.push(id)
        await runtime.ctx.agent.rename(id, `Legacy conversation ${index}`)
        // This test compiles Host and Client fixtures together; both original
        // contexts declare a different service named modules. This is the Host.
        const modules = runtime.ctx.get('modules') as unknown as ModuleRegistry
        await modules.createGenerated({ name: 'project-note', description: `Project ${index}`, template: 'note' })
      } finally { await runtime.dispose() }
    }
    await writeFile(settingsPath, JSON.stringify({ 'rove-workspaces': { last: a, recent: [a, b], sessions: { [a]: ids[0], [b]: ids[1] } } }))
    const before = await Promise.all([a, b].map(project => dataInventory(join(project, '.rove'), legacyFamilies)))
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_MODEL: '' }
    for (const name of ['ELECTRON_RUN_AS_NODE', 'ROVE_WORKSPACE', 'ROVE_SESSION_ID', 'ROVE_DATA_HOME', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH']) delete env[name]
    let app: ElectronApplication | undefined
    const registry = managed ? await registryFixture(root) : undefined
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let applicationPath = resolve('apps/desktop')
    const errors: string[] = []
    let stderr = ''
    const launch = async () => {
      app = await electron.launch({ executablePath: packagedExecutable?.() ?? require('electron'),
        args: ['--disable-gpu', `--user-data-dir=${userData}`, ...(packagedExecutable ? [] : [applicationPath])],
        cwd: registry || packagedExecutable ? root : undefined, chromiumSandbox: packagedExecutable ? true : undefined, env, timeout: 60_000 })
      if (packagedExecutable) expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
      app.process().stderr?.on('data', chunk => { stderr += String(chunk) })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page, registry || packagedExecutable ? 60000 : 30000)
      return page
    }
    try {
      if (registry) {
        // Obtain the application package in a separate installation, then exercise
        // first migration through its actual Electron entry outside this checkout.
        const bootstrap = join(root, 'bootstrap'), project = join(root, 'bootstrap-project')
        await mkdir(project)
        app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${bootstrap}`, applicationPath], env: { ...env, ROVE_WORKSPACE: project } })
        await expect((await app.firstWindow()).locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
        applicationPath = await realpath(join(bootstrap, 'profiles/desktop/node_modules/@rove/desktop'))
        await app.close(); app = undefined
      }
      let page = await launch()
      if (registry) expect(await app!.evaluate(({ app }) => app.getAppPath())).toBe(applicationPath)
      await expect(page.locator('.workspace-chip')).toHaveText(a)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const terminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      if (packagedExecutable) {
        await mkdir(packagingArtifacts, { recursive: true })
        await writeFile(join(packagingArtifacts, 'migration-startup.json'), JSON.stringify({ expected: ids,
          sessions: await page.evaluate(() => window.rove.sessions.list()),
          selected: await page.evaluate(() => window.rove.state()),
          settings: JSON.parse(await readFile(settingsPath, 'utf8')),
          inventory: await dataInventory(home, legacyFamilies),
        }, null, 2))
      }
      expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id).sort()).toEqual([...ids].sort())
      expect(JSON.parse(await readFile(join(home, 'rove-data-migration.json'), 'utf8')).sources).toHaveLength(2)
      await page.getByRole('button', { name: 'Conversations', exact: true }).click()
      await page.locator('.session-select').filter({ hasText: 'Legacy conversation 1' }).click()
      await expect(page.locator('.workspace-chip')).toHaveText(b)
      await expect.poll(() => page.evaluate(() => window.rove.workspaces.list())).toMatchObject({ current: b })
      await expect.poll(async () => JSON.parse(await readFile(settingsPath, 'utf8'))['rove-workspaces']).toMatchObject({ last: b, sessions: { [a]: ids[0], [b]: ids[1] } })
      await page.evaluate(id => window.rove.terminal.write(id, "printf 'kept-%s\\n' 'legacy-shell'\n"), terminal)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, terminal)).toContain('kept-legacy-shell')
      await app!.evaluate(({ shell }) => {
        shell.openPath = async path => { (globalThis as unknown as { openedPath: string }).openedPath = path; return '' }
      })
      await page.evaluate(() => window.rove.files.open('relative.txt'))
      expect(await app!.evaluate(() => (globalThis as unknown as { openedPath: string }).openedPath)).toBe(join(b, 'relative.txt'))
      expect(await page.evaluate(() => window.rove.sessions.remember('absent-session').then(() => '', error => String(error)))).toContain('Saved session not found')
      expect((await page.evaluate(() => window.rove.workspaces.list())).current).toBe(b)
      await app!.close(); app = undefined
      const alias = join(root, 'selected workspace link')
      await symlink(b, alias, 'dir')
      env.ROVE_WORKSPACE = alias
      page = await launch()
      await expect(page.locator('.workspace-chip')).toHaveText(b)
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(ids[1])
      expect((await page.evaluate(() => window.rove.sessions.list())).map(row => row.id).sort()).toEqual([...ids].sort())
      await mkdir(artifacts, { recursive: true })
      await page.screenshot({ path: join(artifacts, `${packagedExecutable ? 'packaged' : managed ? 'installed' : 'source'}-selected-project.png`) })
      await app!.close(); app = undefined
      delete env.ROVE_WORKSPACE
      expect(await Promise.all([a, b].map(project => dataInventory(join(project, '.rove'), legacyFamilies)))).toEqual(before)
      for (const project of [a, b]) await access(join(project, '.rove/modules/project-note/index.js'))
      const receipt = await readFile(join(home, 'rove-data-migration.json'))
      await writeFile(join(a, '.rove/storage/changed-by-old-app.json'), '{"retained":true}')
      page = await launch()
      await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
      await expect(page.getByRole('alert')).toContainText('Legacy data changed after migration')
      expect(await readFile(join(home, 'rove-data-migration.json'))).toEqual(receipt)
      expect(await readFile(join(a, '.rove/storage/changed-by-old-app.json'), 'utf8')).toBe('{"retained":true}')
      await page.getByRole('button', { name: 'Review legacy data…', exact: true }).click()
      let review = page.getByRole('dialog', { name: 'Legacy project data', exact: true })
      const changedRow = () => review.locator('[data-source-home]').filter({ hasText: join(a, '.rove') })
      await expect(changedRow()).toContainText('Source changed')
      await expect(review).toContainText(home)
      // Decisions cover the viewed bytes, including continuation without import.
      await writeFile(join(a, '.rove/storage/changed-by-old-app.json'), '{"retained":true,"later":1}')
      await review.getByRole('button', { name: 'Continue with existing data', exact: true }).click()
      await expect(review.getByRole('alert')).toContainText('changed after review')
      await review.getByRole('button', { name: 'Refresh data review', exact: true }).click()
      await expect(review.getByRole('button', { name: 'Continue with existing data', exact: true })).toBeEnabled()
      await review.getByRole('button', { name: 'Continue with existing data', exact: true }).click()
      await expect(page.locator('.workspace-chip')).toHaveText(b, { timeout: 20000 })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      expect(await readFile(join(home, 'rove-data-migration.json'))).toEqual(receipt)
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.locator('.workspace-chip')).toHaveText(b)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const deferredTerminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      await page.evaluate(id => window.rove.terminal.write(id, "export ROVE_REVIEW_MARKER=retained-through-cancel\n"), deferredTerminal)
      const openReview = async () => {
        await openWorkspacePicker(page)
        await page.getByRole('button', { name: 'Review legacy data…', exact: true }).click()
        review = page.getByRole('dialog', { name: 'Legacy project data', exact: true })
        await expect(review.getByRole('button', { name: 'Refresh data review', exact: true })).toBeEnabled()
      }
      await openReview()
      await expect(changedRow()).toContainText('Using existing shared data')
      await app!.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }) })
      await review.getByRole('button', { name: 'Import compatible changes', exact: true }).click()
      await expect(review.getByRole('button', { name: 'Import compatible changes', exact: true })).toBeEnabled()
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(deferredTerminal)
      await page.evaluate(id => window.rove.terminal.write(id, 'printf "%s\\n" "$ROVE_REVIEW_MARKER"\n'), deferredTerminal)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, deferredTerminal)).toContain('retained-through-cancel')
      // A later source Session is available after an explicitly refreshed import.
      const legacy = await createDesktopRuntime({ rootDir: a, profile: null, composition: { settingsPath: join(root, 'old-app-settings.json') } })
      let laterId: string
      try { laterId = legacy.ctx.agent.native().id; await legacy.ctx.agent.rename(laterId, 'Later legacy conversation') }
      finally { await legacy.dispose() }
      await review.getByRole('button', { name: 'Refresh data review', exact: true }).click()
      await expect(changedRow()).toContainText('Source changed')
      const retainedSource = await dataInventory(join(a, '.rove'), legacyFamilies)
      await app!.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
      await review.getByRole('button', { name: 'Import compatible changes', exact: true }).click()
      await expect(review).not.toBeVisible()
      await expect(page.locator('.workspace-chip')).toHaveText(b, { timeout: 20000 })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      expect((await page.evaluate(() => window.rove.sessions.list())).some(row => row.id === laterId)).toBe(true)
      expect(JSON.parse(await readFile(join(home, 'rove-data-migration.json'), 'utf8')).sources).toHaveLength(2)
      expect(await dataInventory(join(a, '.rove'), legacyFamilies)).toEqual(retainedSource)
      // Conflicting plugin bytes refuse activation, then recover the previously healthy Host.
      await writeFile(join(a, '.rove/storage/changed-by-old-app.json'), '{"conflicting":"old app"}')
      const importedReceipt = await readFile(join(home, 'rove-data-migration.json'))
      await openReview()
      await review.getByRole('button', { name: 'Import compatible changes', exact: true }).click()
      await expect(review).not.toBeVisible()
      await expect(page.locator('.workspace-chip')).toHaveText(b, { timeout: 20000 })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await expect(page.getByText(/Returned to the previous workspace/)).toContainText('Application data conflicts')
      expect(await readFile(join(home, 'rove-data-migration.json'))).toEqual(importedReceipt)
      expect(await readFile(join(home, 'storage/changed-by-old-app.json'), 'utf8')).toBe('{"retained":true,"later":1}')
      expect(await readFile(join(a, '.rove/storage/changed-by-old-app.json'), 'utf8')).toBe('{"conflicting":"old app"}')
      const recoveredTerminal = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      await openReview()
      await review.getByRole('button', { name: 'Continue with existing data', exact: true }).click()
      await expect(review.getByRole('status')).toContainText('Using existing shared data')
      expect(await page.locator('.terminal-session').getAttribute('data-terminal-id')).toBe(recoveredTerminal)
      await page.screenshot({ path: join(artifacts, `${packagedExecutable ? 'packaged' : managed ? 'installed' : 'source'}-legacy-review.png`) })
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.locator('.workspace-chip')).toHaveText(b)
      expect((await page.evaluate(() => window.rove.sessions.list())).some(row => row.id === laterId)).toBe(true)
      await app!.close(); app = undefined
      await writeFile(join(a, '.rove/storage/changed-by-old-app.json'), '{"conflicting":"another change"}')
      page = await launch()
      await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
      await page.getByRole('button', { name: 'Review legacy data…', exact: true }).click()
      review = page.getByRole('dialog', { name: 'Legacy project data', exact: true })
      await review.getByRole('button', { name: 'Import compatible changes', exact: true }).click()
      await expect(review.getByRole('alert')).toContainText('Application data conflicts')
      await expect(review.getByRole('button', { name: 'Continue with existing data', exact: true })).toBeEnabled()
      await review.getByRole('button', { name: 'Continue with existing data', exact: true }).click()
      await expect(page.locator('.workspace-chip')).toHaveText(b, { timeout: 20000 })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const c = join(root, 'first-visit-conflict')
      await mkdir(join(c, '.rove/storage'), { recursive: true })
      await writeFile(join(c, '.rove/storage/changed-by-old-app.json'), '{"conflicting":"first visit"}')
      expect((await page.evaluate(path => window.rove.workspaces.prepare(path), c)).status).toBe('import')
      await app!.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false }) })
      await page.evaluate(path => { void window.rove.workspaces.reopen(path, true).catch(() => undefined) }, c)
      await expect(page.getByText(/Returned to the previous workspace/)).toContainText(c, { timeout: 20000 })
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      await openReview()
      await expect(review.locator('[data-source-home]').filter({ hasText: join(c, '.rove') })).toContainText('Not imported')
      await review.getByRole('button', { name: 'Continue with existing data', exact: true }).click()
      await expect(review.getByRole('status')).toContainText('Using existing shared data')
      expect((await page.evaluate(path => window.rove.workspaces.prepare(path), c)).status).toBe('ready')
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.locator('.workspace-chip')).toHaveText(b)
      await openReview()
      await expect(review.locator('[data-source-home]').filter({ hasText: join(c, '.rove') })).toContainText('Using existing shared data')
      await app!.close(); app = undefined
      await writeFile(join(c, '.rove/storage/changed-by-old-app.json'), '{"conflicting":"first visit changed again"}')
      page = await launch()
      await expect(page.getByRole('heading', { name: 'Rove could not start' })).toBeVisible()
      await expect(page.getByRole('alert')).toContainText('changed after deferral')
      await page.getByRole('button', { name: 'Review legacy data…', exact: true }).click()
      review = page.getByRole('dialog', { name: 'Legacy project data', exact: true })
      await expect(review.locator('[data-source-home]').filter({ hasText: join(c, '.rove') })).toContainText('Source changed')
      await review.getByRole('button', { name: 'Continue with existing data', exact: true }).click()
      await expect(page.locator('.workspace-chip')).toHaveText(b, { timeout: 20000 })
      expect(errors).toEqual([])
    } finally { try { await app?.close() } finally {
      await mkdir(artifacts, { recursive: true })
      await writeFile(join(artifacts, `${packagedExecutable ? 'packaged' : managed ? 'installed' : 'source'}-recovery-stderr.log`), stderr)
      await registry?.close(); await rm(root, { recursive: true, force: true })
    } }
  })
}
