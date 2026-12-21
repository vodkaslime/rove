import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'
import { pluginAction } from './plugin-panel.js'
import { fixtureExecutable, shellFixture, type FixtureShell } from './shell-fixture.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Real shell output becomes durable Agent input and a live generated command monitor. */
export function terminalCommandScenario(managed: boolean, shell: FixtureShell = 'bash') {
  test(`${shell} command history attaches parsed output, drives a generated monitor and survives in conversation history`, async () => {
    const executable = fixtureExecutable(shell)
    test.skip(!executable, `A real ${shell} executable is required`)
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), `rove-terminal-${shell} ' desktop-`))
    const settings = join(root, 'profile/settings.json')
    await mkdir(join(root, 'profile')); await writeFile(settings, JSON.stringify({ locale: { preference: 'en' } }))
    const fixture = await shellFixture(shell, root, executable)
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const env: NodeJS.ProcessEnv = { ...process.env, ...fixture.env, ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: settings, ROVE_MODEL: 'command-fixture', ROVE_BASE_URL: model.endpoint }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined, currentPage: Page | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')],
        env: Object.fromEntries(Object.entries(env).filter((row): row is [string, string] => row[1] !== undefined)) })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow(); currentPage = page
      page.on('pageerror', error => errors.push(error.message))
      await waitForNativeStartup(page)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      await expect.poll(async () => (await page.evaluate(() => window.rove.terminal.list()))[0]?.shellIntegration).toBe(shell)
      await page.evaluate(id => window.rove.terminal.write(id, "bash -c 'printf \"build failed\\n\"; exit 7'\n"), id)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.commands(id), id)).at(-1)?.exitCode).toBe(7)
      const failed = (await page.evaluate(id => window.rove.terminal.commands(id), id)).at(-1)!
      await page.locator('.terminal-commands summary').click()
      const row = page.locator(`[data-command-id="${failed.id}"]`)
      await expect(row).toContainText('Exit 7')
      await row.getByRole('button', { name: 'Attach command', exact: true }).click()
      const draft = page.locator('[aria-label="Attached terminal context"]')
      await draft.getByText('Preview captured text', { exact: true }).click()
      await expect(draft).toContainText('Exit 7')
      await expect(draft.locator('pre')).toContainText('build failed')
      let stage = 0
      let called = false
      model.respond((body, response) => {
        try {
          if (stage === 0) { stage++; expect(JSON.stringify(body)).toContain('build failed'); planningTool(response, 'terminal_commands', { id }); return }
          if (stage === 1) { stage++; expect(String(body.messages.findLast(row => row.role === 'tool')!.content)).toContain(failed.id); planningTool(response, 'terminal_command', { id, commandId: failed.id }); return }
          if (stage === 2) {
            stage++
            const captured = JSON.parse(String(body.messages.findLast(row => row.role === 'tool')!.content))
            expect(captured.command.exitCode).toBe(7)
            expect(captured.terminal.shellIntegration).toBe(shell)
            const host = `return { inject: ['terminal', 'moduleViews'], async apply(ctx) {
              let alive = true;
              ctx.effect(() => () => { alive = false; ctx.moduleViews.remove('command-watch'); });
              const refresh = async () => {
                const commands = await ctx.terminal.listCommands(${JSON.stringify(id)});
                const last = commands.at(-1);
                if (alive) ctx.moduleViews.publish({ module: 'command-watch', title: 'Command watch', text: last?.exitCode === undefined ? 'Command running' : 'Exit ' + last.exitCode, values: {} });
              };
              ctx.on('terminal/change', async event => { if (event.id === ${JSON.stringify(id)} && event.kind !== 'closed') await refresh(); });
              await refresh();
            } }`
            planningTool(response, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'watch' }, name: 'command-watch', purpose: 'Watch reported terminal command results', code: { host } }); return
          }
          if (stage === 3) {
            stage++
            const result = String(body.messages.findLast(row => row.role === 'tool')!.content)
            expect(result).toMatch(/^Defined [a-z0-9-]+\/[a-z0-9-]+/)
            const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(result)!
            planningTool(response, 'cordis_run', { pluginId: receipt[1], packageId: receipt[2], mode: 'run' }); return
          }
          called = true; planningReply(response, 'The command failed with exit 7. The monitor follows later commands.')
        } catch (error) { errors.push(String(error)); planningReply(response, 'Fixture failed.') }
      })
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Explain this failed command and create a live command monitor.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => called).toBe(true)
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      const panel = page.getByRole('region', { name: 'Command watch view', exact: true })
      await expect(panel).toContainText('Exit 7')
      await page.evaluate(id => window.rove.terminal.write(id, "printf 'recovered\\n'\n"), id)
      await expect(panel).toContainText('Exit 0')
      const retained = await page.evaluate(({ id, commandId }) => window.rove.terminal.captureCommand(id, commandId), { id, commandId: failed.id })
      expect(retained.text).toContain('build failed')
      expect(retained.text).not.toContain('recovered')
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-terminal-commands-${shell}${managed ? '-managed' : ''}.png` })
      await pluginAction(page, 'command-watch', 'Stop')
      await expect(panel).not.toContainText('Exit 0')
      await expect(panel).toContainText('Command watch is not available')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.name === 'command-watch')?.latestRun?.status).toBe('stopped')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).views.length).toBe(0)
      await app!.close(); app = undefined
      page = await launch()
      const history = page.locator('.chat-pane').getByRole('article', { name: 'Terminal context from Terminal 1', exact: true })
      await history.getByText('Preview captured text', { exact: true }).click()
      await expect(history).toContainText('Exit 7')
      await expect(history.locator('pre')).toContainText('build failed')
      await expect(page.locator('.terminal-commands')).toHaveCount(0)
      expect(errors).toEqual([])
    } catch (error) {
      if (currentPage && !currentPage.isClosed()) {
        await mkdir('.artifacts', { recursive: true })
        await currentPage.screenshot({ path: `.artifacts/terminal-command-${shell}-failure.png` })
        await writeFile(`.artifacts/terminal-command-${shell}-failure.html`, await currentPage.content())
      }
      console.error(diagnostics, errors); throw error
    }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
