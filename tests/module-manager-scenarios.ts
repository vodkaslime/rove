import { moduleAction, terminalAction } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { openModules, selectModule, returnToWorkspace } from './module-manager.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** The terminal remains the working surface while source management is explicitly opened. */
export function moduleManagerScenario(managed: boolean) {
  test('module management preserves terminal work, exposes review needs and leaves running views in the workspace', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-module-manager-'))
    const fixture = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    let proposed = false
    fixture.respond((_body, response) => {
      if (!proposed) {
        proposed = true
        planningTool(response, 'module_propose', { name: 'manager-draft', description: 'A saved Agent-authored view', summary: 'Add a reusable workspace status view.', capabilities: [], baseDigest: null,
          source: `return { inject: ['moduleViews'], apply(ctx) {
            ctx.moduleViews.publish({ module: 'manager-draft', title: 'Draft status', text: 'Reviewed source is running', values: { Status: 'ready' } });
          } }` })
      } else planningReply(response, 'The module is ready for review in Modules.')
    })
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((row): row is [string, string] => row[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'module-manager-fixture', ROVE_BASE_URL: fixture.endpoint }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-20000) })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      return page
    }
    try {
      let page = await launch()
      const toggle = () => page.getByRole('button', { name: 'Modules', exact: true })
      const manager = () => page.getByRole('region', { name: 'Workspace modules', exact: true })
      const terminal = () => page.locator('.terminal-session')
      const id = (await terminal().getAttribute('data-terminal-id'))!
      const initial = (await terminal().boundingBox())!
      expect(initial.height).toBeGreaterThan((await page.evaluate(() => innerHeight)) * 0.7)
      await expect(toggle()).toHaveAttribute('aria-expanded', 'false')
      await expect(manager()).toHaveCount(0)
      await page.evaluate(id => window.rove.terminal.write(id, "export ROVE_MANAGER_STATE=retained\n"), id)
      await toggle().focus(); await page.keyboard.press('Enter')
      await expect(page.getByRole('searchbox', { name: 'Search modules', exact: true })).toBeFocused()
      if (!managed) await page.getByRole('searchbox', { name: 'Search modules', exact: true }).fill('a different tool')
      await page.getByRole('button', { name: 'New module', exact: true }).click()
      await page.getByText('Start from a template', { exact: true }).click()
      await page.getByLabel('Module name', { exact: true }).fill('work-note')
      await page.getByLabel('Module template', { exact: true }).selectOption('note')
      await page.getByLabel('Module description', { exact: true }).fill('A note beside the shell')
      await page.getByLabel('Module name', { exact: true }).press('Escape')
      await expect(toggle()).toBeFocused()
      await expect(toggle()).toHaveAttribute('aria-expanded', 'false')
      await openModules(page)
      await expect(page.getByLabel('Module name', { exact: true })).toHaveValue('work-note')
      await page.getByRole('button', { name: 'Create module', exact: true }).click()
      if (!managed) {
        await expect(page.getByRole('searchbox', { name: 'Search modules', exact: true })).toHaveValue('')
        await expect(page.getByRole('navigation', { name: 'Choose a module', exact: true }).getByRole('button').filter({ hasText: 'work-note' })).toHaveAttribute('aria-current', 'true')
      }
      const note = () => page.getByRole('region', { name: 'work-note view', exact: true, includeHidden: true })
      await expect(note()).toContainText('A note beside the shell')
      const run = (await page.evaluate(() => window.rove.state())).modules.find(module => module.name === 'work-note')!.runId
      expect(run).toBeTruthy()
      await returnToWorkspace(page)
      await expect(note()).toBeVisible()
      await expect(terminal()).toHaveAttribute('data-terminal-id', id)
      await page.evaluate(id => window.rove.terminal.write(id, "printf '%s\\n' \"$ROVE_MANAGER_STATE\"\n"), id)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), id)).text).toContain('retained')
      expect((await page.evaluate(() => window.rove.state())).modules.find(module => module.name === 'work-note')!.runId).toBe(run)
      await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Create a reusable status module for review.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(toggle()).toContainText('1 to review')
      await expect(toggle()).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await openModules(page)
      await selectModule(page, 'manager-draft')
      await page.getByRole('button', { name: 'Review draft', exact: true }).click()
      const review = page.getByRole('dialog', { name: 'Review draft', exact: true })
      await expect(review.getByLabel('Proposed source', { exact: true })).toContainText('Reviewed source is running')
      await page.keyboard.press('Escape')
      await expect(review).toHaveCount(0)
      await expect(manager()).toBeVisible()
      await expect(page.getByRole('button', { name: 'Review draft', exact: true })).toBeFocused()
      await page.getByRole('button', { name: 'Review draft', exact: true }).click()
      await review.getByRole('button', { name: 'Install and run', exact: true }).click()
      await expect(review).toHaveCount(0)
      await expect(toggle()).not.toContainText('to review')
      const status = () => page.getByRole('region', { name: 'Draft status view', exact: true, includeHidden: true })
      await expect(status()).toContainText('Reviewed source is running')
      const search = page.getByRole('searchbox', { name: 'Search modules', exact: true })
      await search.fill('no such module')
      await expect(manager()).toContainText('No modules match your search.')
      await expect(status()).toContainText('Reviewed source is running')
      await search.fill('work-note')
      await selectModule(page, 'work-note')
      const project = () => page.getByRole('article', { name: /^(?:Saved|Project) module work-note$/, exact: true })
      await expect(project()).toBeVisible()
      await expect(page.getByRole('article', { name: /^(?:Saved|Project) module manager-draft$/, exact: true })).toHaveCount(0)
      await moduleAction(page, project(), 'Review source')
      const source = page.getByRole('dialog', { name: 'Review module', exact: true })
      await expect(source).toBeVisible()
      for (let index = 0; index < 6; index++) {
        await page.keyboard.press('Tab')
        expect(await source.evaluate(element => element.contains(document.activeElement))).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(source).toHaveCount(0)
      await expect(project().getByRole('button', { name: 'Actions for work-note', exact: true })).toBeFocused()
      await expect(manager()).toBeVisible()
      await search.fill('')
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`controls${managed ? '-managed' : ''}.png`) })
      await returnToWorkspace(page)
      await page.screenshot({ path: test.info().outputPath(`workspace${managed ? '-managed' : ''}.png`) })
      await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 760))
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1000)
      const bounds = (await page.locator('.work-area').boundingBox())!
      const button = (await toggle().boundingBox())!
      expect(button.x + button.width).toBeLessThanOrEqual(bounds.x + bounds.width)
      await openModules(page)
      await expect(toggle()).toBeInViewport()
      await returnToWorkspace(page)
      // Split panes can be narrower than the total window; footer actions must stay inside their pane.
      const terminalBounds = (await terminal().boundingBox())!
      const control = terminal().getByRole('button', { name: 'Terminal actions for Terminal 1', exact: true })
      await expect(control).toBeInViewport()
      const rect = (await control.boundingBox())!
      expect(rect.x).toBeGreaterThanOrEqual(terminalBounds.x)
      expect(rect.x + rect.width).toBeLessThanOrEqual(terminalBounds.x + terminalBounds.width)
      await control.click()
      for (const name of ['Find', 'Attach screen']) await expect(page.getByRole('menuitem', { name, exact: true })).toBeInViewport()
      await page.getByRole('menuitem', { name: 'Find', exact: true }).click()
      await expect(terminal().getByRole('textbox', { name: 'Find in terminal', exact: true })).toBeFocused()
      await page.keyboard.press('Escape')
      await page.screenshot({ path: test.info().outputPath(`narrow${managed ? '-managed' : ''}.png`) })
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Dark', exact: true }).click()
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      await openModules(page)
      await moduleAction(page, project(), 'Review source')
      await expect(source).toBeVisible()
      await expect(source).toHaveCSS('color', await page.locator('body').evaluate(element => getComputedStyle(element).color))
      await page.screenshot({ path: test.info().outputPath(`review-dark${managed ? '-managed' : ''}.png`) })
      await page.keyboard.press('Escape')
      await expect(project().getByRole('button', { name: 'Actions for work-note', exact: true })).toBeFocused()
      await returnToWorkspace(page)
      await page.getByRole('tab', { name: 'work-note', exact: true }).click()
      await note().getByRole('heading', { name: 'work-note', exact: true }).click()
      await page.getByRole('tab', { name: 'work-note', exact: true }).getByRole('button').click()
      await expect(note()).toHaveCount(0)
      expect((await page.evaluate(() => window.rove.state())).modules.find(module => module.name === 'work-note')!.runId).toBe(run)
      await page.getByRole('button', { name: 'Add to workspace', exact: true }).first().click()
      await page.getByRole('button', { name: 'Open work-note view', exact: true }).click()
      await expect(note()).toContainText('A note beside the shell')
      await openModules(page)
      await moduleAction(page, project(), 'Disable')
      await expect(note()).toContainText('work-note is not available')
      await returnToWorkspace(page)
      await note().getByRole('button', { name: 'Show module controls', exact: true }).click()
      await expect(manager()).toBeVisible()
      await project().getByRole('button', { name: 'Enable', exact: true }).click()
      await expect(note()).toContainText('A note beside the shell')
      await app!.close(); app = undefined
      page = await launch()
      await expect(toggle()).toHaveAttribute('aria-expanded', 'false')
      await expect(note()).toContainText('A note beside the shell')
      await openModules(page)
      await page.getByRole('button', { name: 'New module', exact: true }).click()
      await page.getByText('Start from a template', { exact: true }).click()
      await expect(page.getByLabel('Module name', { exact: true })).toHaveValue('')
      expect(errors).toEqual([])
    } catch (error) { console.error(diagnostics, errors); throw error }
    finally { try { await app?.close() } finally { await fixture.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
