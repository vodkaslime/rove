import { moduleAction } from './workbench-actions.js'
import { openModules } from './module-manager.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { crashClient, crashHost, crashModuleInstall, moduleCrashFixture } from './module-crash-fixture.js'
import { registryFixture } from './registry-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

export function moduleRecoveryScenario(managed: boolean) {
  test('interrupted module installation shows retained source, persistent recovery and explicit Client activation', async () => {
    test.setTimeout(180000)
    const root = await mkdtemp(join(tmpdir(), 'rove-module-recovery-desktop-'))
    const workspace = join(root, 'workspace')
    const registry = managed ? await registryFixture(root) : undefined
    let app: ElectronApplication | undefined
    let diagnostics = ''
    try {
      const { draftId } = await moduleCrashFixture(workspace)
      await crashModuleInstall(workspace, 'after-activate', draftId)
      const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: workspace }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH', 'ROVE_MODEL', 'ROVE_API_KEY', 'ROVE_BASE_URL']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      const launch = async () => {
        const launched = await electron.launch({ executablePath: require('electron'),
          args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
        launched.process().stderr?.on('data', data => { diagnostics = (diagnostics + data).slice(-20000) })
        return launched
      }
      app = await launch()
      let page = await app.firstWindow()
      await openModules(page)
      const project = () => page.getByRole('article', { name: /^(?:Saved|Project) module crash-module$/, exact: true })
      const counter = () => page.getByRole('region', { name: 'Recovered counter' })
      await expect(project().locator('.module-status')).toHaveText('disabled', { timeout: 60000 })
      await expect(project().getByRole('status')).toContainText('Recovered saved files')
      await expect(counter()).toHaveCount(0)
      await moduleAction(page, project(), 'Review source')
      const review = page.getByRole('dialog', { name: 'Review module' })
      await expect(review).toContainText(crashHost('new'))
      await expect(review).toContainText(crashClient('new'))
      await review.getByRole('button', { name: 'Close', exact: true }).click()
      await page.getByText('Draft history (1)', { exact: true }).click()
      await expect(page.getByRole('region', { name: 'Module drafts' })).toContainText('applied')
      const draft = await page.evaluate(id => window.rove.drafts.inspect(id), draftId)
      expect(await readFile(join(draft.backupPath!, 'index.js'), 'utf8')).toBe(crashHost('old'))
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-module-recovery${managed ? '-managed' : ''}.png`) })
      await app.close(); app = await launch(); page = await app.firstWindow()
      await openModules(page)
      await expect(project().getByRole('status')).toContainText('Recovered saved files')
      await expect(counter()).toHaveCount(0)
      await project().getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(counter()).toContainText('new')
      await counter().getByRole('button', { name: 'Increment recovered counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('new:1')
      await expect(project().getByRole('status')).toHaveCount(0)
      await moduleAction(page, project(), 'Disable')
      await app.close(); app = undefined

      // This is a separate crash point. Do not rewrite the already-migrated
      // legacy source: the application correctly requires a new data review.
      const retryWorkspace = join(root, 'retry-workspace')
      const retry = await moduleCrashFixture(retryWorkspace)
      await crashModuleInstall(retryWorkspace, 'after-backup', retry.draftId)
      env.ROVE_WORKSPACE = retryWorkspace
      app = await launch(); page = await app.firstWindow()
      await openModules(page)
      const drafts = page.getByRole('region', { name: 'Module drafts' })
      await expect(drafts).toContainText('did not replace your files')
      await expect(counter()).toHaveCount(0)
      await drafts.getByRole('button', { name: 'Review draft', exact: true }).click()
      const retryReview = page.getByRole('dialog', { name: 'Review draft' })
      await expect(retryReview.getByLabel('Current source', { exact: true })).toHaveText(crashHost('old'))
      await expect(retryReview.getByLabel('Proposed Client source', { exact: true })).toHaveText(crashClient('new'))
      await retryReview.getByRole('button', { name: 'Install and run', exact: true }).click()
      await expect(retryReview).toHaveCount(0)
      await expect(counter()).toContainText('new')
      await counter().getByRole('button', { name: 'Increment recovered counter', exact: true }).click()
      await expect(counter().locator('output')).toHaveText('new:1')
    } catch (error) { console.error(diagnostics); throw error }
    finally {
      try { await app?.close() }
      finally { await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
