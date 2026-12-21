import { saveWorkspaceLayout } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { seedSearchChildren } from './session-search-fixture.js'
import { planningFixture } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Real original search and child catalogs, with native reload/restart and retry. */
export function childConversationSearchScenario(managed: boolean, executable?: string) {
  test('cold nested child search retains original modes, parent navigation and drafts through reload and restart', async () => {
    test.setTimeout(managed ? 240000 : 150000)
    const root = await mkdtemp(join(tmpdir(), 'rove-child-search-'))
    const workspace = join(root, 'workspace')
    const model = await planningFixture()
    let app: ElectronApplication | undefined
    let registry: Awaited<ReturnType<typeof registryFixture>> | undefined
    let diagnostics = ''
    const evidence = test.info().outputPath('evidence')
    await mkdir(evidence, { recursive: true })
    try {
      const children = await seedSearchChildren(workspace, model)
      const requestCount = model.allRequests.length
      model.respond((_body, response) => { response.writeHead(500).end('Search and navigation must not call the model') })
      await rm(join(workspace, '.rove/sessions'), { recursive: true })
      const fail = join(root, 'fail-parent-catalog')
      await writeFile(join(root, 'catalog-probe.mjs'), `import { existsSync } from 'node:fs';
export const inject = ['subagents'];
export function apply(ctx) {
  const original = ctx.subagents.listChildren.bind(ctx.subagents);
  ctx.subagents.listChildren = (...args) => {
    if (args[0] === ${JSON.stringify(children.parentId)} && existsSync(${JSON.stringify(fail)})) throw new Error('Fixture parent catalog unavailable');
    return original(...args);
  };
  ctx.effect(() => () => { ctx.subagents.listChildren = original; });
}
`)
      const config = join(root, 'plugins.cordis.yml')
      await writeFile(config, '- id: child-search-catalog-probe\n  name: ./catalog-probe.mjs\n')
      registry = managed && !executable ? await registryFixture(root) : undefined
      const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), ROVE_WORKSPACE: workspace, ROVE_MODEL: '', ROVE_PLUGIN_CONFIG: config,
        ROVE_SESSION_ID: children.parentId, SHELL: '/bin/bash' }
      for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_CONFIG_PATCH',
        'ROVE_API_KEY', 'ROVE_BASE_URL', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'FORCE_COLOR']) delete env[key]
      if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
      let application = resolve(process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop')
      const launches: { application: string; version: string }[] = []
      const launch = async () => {
        app = await electron.launch({ executablePath: executable ?? require('electron'),
          args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [application])],
          chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
        app.process().stderr?.on('data', data => { diagnostics = (diagnostics + data).slice(-30000) })
        const page = await app.firstWindow()
        page.on('pageerror', error => { diagnostics += `\nPAGE: ${error.message}` })
        await waitForNativeStartup(page, 60000)
        const receipt = await app.evaluate(({ app }) => ({ application: app.getAppPath(), version: app.getVersion() }))
        if (!executable) expect(receipt.application).toBe(application)
        launches.push(receipt)
        if (registry) application = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
        return page
      }
      let page: Page = await launch()
      if (registry) {
        await app!.close(); app = undefined
        page = await launch()
      }
      const dialog = () => page.getByRole('dialog', { name: 'Conversations', exact: true })
      const input = () => page.getByRole('textbox', { name: 'Message to agent', exact: true })
      const childPane = () => page.getByRole('complementary', { name: 'Subagent conversation', exact: true })
      const row = (id: string) => dialog().locator(`[data-session-id="${id}"]`)
      const search = async (query: string) => {
        await page.getByRole('button', { name: 'Conversations', exact: true }).click()
        await expect(dialog()).toBeVisible()
        await dialog().getByRole('searchbox', { name: 'Search conversations' }).fill(query)
        await expect(dialog().getByText('Searching messages…', { exact: true })).toHaveCount(0)
      }
      const expectNativeParent = async () => {
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).toBe(children.parentId)
        expect((await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
        expect(model.allRequests.length).toBe(requestCount)
      }
      const expectLeaf = async () => {
        await expect(childPane()).toBeVisible()
        await expect(childPane().getByRole('button', { name: 'Conversations', exact: true })).toBeEnabled()
        await expect(page.getByText('One-shot subagent record', { exact: true })).toBeVisible()
        await expect(input()).toHaveCount(0)
        await expect(page.getByLabel('Task history')).toContainText('The quartz observatory contains the final findings.')
        await expectNativeParent()
      }
      await expect(page.getByRole('heading', { name: /^(Agent|Workspace control)$/, exact: true })).toBeVisible()
      // History remains usable without configuring the seeded model. Draft
      // editing is a separate workflow and requires that model route below.
      await search(children.childQuery)
      await expect(row(children.childId).locator('.session-snippet')).toContainText(children.childQuery)
      await row(children.childId).locator('.session-select').click()
      await expect(childPane()).toBeVisible()
      await expect(page.getByLabel('Task history')).toContainText('The copper meadow contains the delegated findings.')
      await expectNativeParent()
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expectNativeParent()
      await app!.close(); app = undefined
      env.ROVE_MODEL = 'child-search'
      env.ROVE_PROVIDER = 'fixture'
      env.ROVE_BASE_URL = model.endpoint
      page = await launch()
      await input().fill('Keep the parent draft')
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const terminal = (await page.evaluate(() => window.rove.terminal.list()))[0]!
      await page.evaluate(id => window.rove.terminal.write(id, "printf 'CHILD_SEARCH_TERMINAL\\n'; printf 'once\\n' >> search-executions\n"), terminal.id)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), terminal.id)).text).toContain('CHILD_SEARCH_TERMINAL')
      await saveWorkspaceLayout(page)
      await expect(page.locator('.layout-save-status')).toHaveText('Layout saved')
      const before = await page.evaluate(() => window.rove.state())
      await search(children.childQuery)
      await expect(row(children.childId).locator('.session-snippet')).toContainText(children.childQuery)
      await expect(row(children.childId)).toContainText('Subagent · Investigation notes')
      await expect(row(children.childId).getByRole('button', { name: /^Rename|^Delete/ })).toHaveCount(0)
      await expect(row(children.childId).getByRole('button', { name: /^Actions for / })).toHaveCount(0)
      expect((await page.evaluate(() => window.rove.state())).liveSessions.map(session => session.id)).toEqual(before.liveSessions.map(session => session.id))
      await writeFile(fail, 'hold parent catalog failure')
      await row(children.childId).locator('.session-select').click()
      await expect(dialog().getByRole('alert')).toContainText('subagent conversation is unavailable')
      await expect(dialog().getByRole('searchbox')).toHaveValue(children.childQuery)
      await expect(row(children.childId)).toBeVisible()
      await expectNativeParent()
      await rm(fail)
      await row(children.childId).locator('.session-select').click()
      await expect(dialog()).toHaveCount(0)
      await expect(childPane()).toBeVisible()
      await expect(input()).toBeVisible()
      await expect(page.getByLabel('Task history')).toContainText('The copper meadow contains the delegated findings.')
      await input().fill('Keep the child draft')
      await expectNativeParent()
      await page.screenshot({ path: join(evidence, 'child-controls.png') })
      await search(children.grandchildQuery)
      await expect(row(children.grandchildId).locator('.session-snippet')).toContainText(children.grandchildQuery)
      await page.screenshot({ path: join(evidence, 'nested-search.png') })
      await row(children.grandchildId).locator('.session-select').click()
      await expectLeaf()
      await childPane().getByRole('button', { name: 'Conversations', exact: true }).click()
      await expect(dialog()).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog()).toHaveCount(0)
      await expect(childPane().getByRole('button', { name: 'Conversations', exact: true })).toBeFocused()
      await expectLeaf()
      await page.reload()
      await waitForNativeStartup(page, 60000)
      await expectLeaf()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', terminal.id)
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(input()).toHaveText('Keep the child draft')
      await expectNativeParent()
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(input()).toHaveText('Keep the parent draft')
      await search(children.grandchildQuery)
      await row(children.grandchildId).locator('.session-select').click()
      await expectLeaf()
      await app!.close(); app = undefined
      page = await launch()
      await expectLeaf()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const restarted = (await page.evaluate(() => window.rove.terminal.list()))[0]!
      expect(restarted.id).not.toBe(terminal.id)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), restarted.id)).text).toContain('CHILD_SEARCH_TERMINAL')
      expect(await readFile(join(workspace, 'search-executions'), 'utf8')).toBe('once\n')
      await writeFile(fail, 'hold cold ancestor catalog failure')
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(childPane().getByRole('alert')).toContainText('subagent conversation is unavailable')
      await expectLeaf()
      await page.screenshot({ path: join(evidence, 'parent-retry.png') })
      await rm(fail)
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(input()).toHaveText('Keep the child draft')
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await expect(input()).toHaveText('Keep the parent draft')
      await expectNativeParent()
      await writeFile(join(evidence, 'observations.json'), JSON.stringify({ ...children, requestCount,
        finalRequests: model.allRequests.length, originalTerminal: terminal.id, restartedTerminal: restarted.id, launches }, null, 2) + '\n')
    } catch (error) {
      const failedPage = app?.windows()[0]
      if (failedPage && !failedPage.isClosed()) {
        await failedPage.screenshot({ path: join(evidence, 'failure.png') }).catch(() => undefined)
        await failedPage.locator('body').ariaSnapshot().then(snapshot => writeFile(join(evidence, 'failure-aria.txt'), snapshot)).catch(() => undefined)
      }
      console.error(diagnostics); throw error
    }
    finally {
      try { await app?.close() }
      finally { await registry?.close(); await model.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
