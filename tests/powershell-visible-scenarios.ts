import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { agentTerminalFixture } from './agent-terminal-scenarios.js'
import { fixtureExecutable, shellFixture } from './shell-fixture.js'
import { normalTranscript } from './conversation.js'
import { pluginAction } from './plugin-panel.js'
import { waitForNativeStartup } from './native-startup.js'
import { terminalHistoryKey } from '../apps/desktop/electron/terminal-history-domain.js'

const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'"

/** Actual xterm paste, command capture, Agent-created monitoring and native directory persistence. */
export function powerShellVisibleScenario(managed: boolean, executable?: string) {
  test('visible PowerShell reports failure honestly, supports Agent monitoring and restores saved locations without replaying commands', async () => {
    const pwsh = fixtureExecutable('pwsh')
    test.skip(process.platform !== 'linux' || !pwsh, 'Set ROVE_TEST_PWSH to a real Linux PowerShell executable')
    test.setTimeout(managed ? 300000 : 180000)
    const f = await agentTerminalFixture(managed, executable)
    const shell = await shellFixture('pwsh', f.root, pwsh)
    Object.assign(f.env, shell.env)
    const directory = join(f.root, "work ' 目录")
    await mkdir(directory)
    const evidence = test.info().outputPath('evidence')
    await mkdir(evidence, { recursive: true })
    const observations: Record<string, unknown> = {}
    let page: Page | undefined
    let id = ''
    const pane = () => page!.locator(`.terminal-session[data-terminal-id="${id}"]`)
    const commands = () => page!.evaluate(id => window.rove.terminal.commands(id), id)
    const capture = (commandId: string) => page!.evaluate(({ id, commandId }) => window.rove.terminal.captureCommand(id, commandId), { id, commandId })
    const launch = async () => {
      page = await f.launch()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.list()).find(row => row.id === id)?.shellIntegration, id)).toBe('pwsh')
      await expect.poll(() => page!.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('fixture>')
      return page
    }
    const run = async (command: string) => {
      const previous = (await commands()).at(-1)?.id
      const input = pane().locator('.xterm-helper-textarea')
      await input.focus()
      // Exercise xterm's own newline normalization and bracketed-paste handling.
      await input.evaluate((element, text) => {
        const transfer = new DataTransfer()
        transfer.setData('text/plain', text)
        element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
      }, command)
      await input.press('Enter')
      await expect.poll(async () => {
        const current = (await commands()).at(-1)
        return current?.id !== previous && current?.status === 'completed'
      }).toBe(true)
      return (await commands()).at(-1)!
    }
    try {
      await launch()
      if (managed && !executable) { await f.stop(); await launch() }
      if (executable) expect(await f.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
      await normalTranscript(page!)
      const tab = (await pane().getAttribute('data-terminal-tab'))!
      const recordPath = join(f.root, 'profile/application-data/storage/rove_terminal_directory/terminals', terminalHistoryKey(f.root, tab) + '.json')
      const startup = await run('Write-Output $env:ROVE_SHELL_INIT')
      expect((await capture(startup.id)).text).toContain('\nloaded')
      const failure = await run("/bin/sh -c 'printf \"build failed\\n\"; exit 7'")
      expect(failure.succeeded).toBe(false)
      expect(failure.exitCode).toBeUndefined()
      await pane().locator('.terminal-commands summary').click()
      const row = pane().locator(`[data-command-id="${failure.id}"]`)
      await expect(row).toContainText('Failed')
      await expect(row).not.toContainText('Exit 1')
      await row.getByRole('button', { name: 'Attach command', exact: true }).click()
      const draft = page!.locator('[aria-label="Attached terminal context"]')
      await draft.getByText('Preview captured text', { exact: true }).click()
      await expect(draft).toContainText('Failed')
      await expect(draft.locator('pre')).toContainText('build failed')
      const queried = JSON.parse(await f.run(page!, 'terminal_command', { id, commandId: failure.id }))
      expect(queried.command.succeeded).toBe(false)
      expect(queried.command.exitCode).toBeUndefined()
      expect(JSON.stringify(f.requests[0])).toContain('build failed')
      observations.failedCapture = queried
      const host = `return { inject: ['terminal', 'moduleViews'], async apply(ctx) {
        let alive = true;
        ctx.effect(() => () => { alive = false; ctx.moduleViews.remove('powershell-watch'); });
        const refresh = async () => {
          const last = (await ctx.terminal.listCommands(${JSON.stringify(id)})).at(-1);
          if (alive) ctx.moduleViews.publish({ module: 'powershell-watch', title: 'PowerShell watch',
            text: last?.succeeded === true ? 'Succeeded' : last?.succeeded === false ? 'Failed' : 'No status reported', values: {} });
        };
        ctx.on('terminal/change', async event => { if (event.id === ${JSON.stringify(id)} && event.kind !== 'closed') await refresh(); });
        await refresh();
      } }`
      const defined = await f.run(page!, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'pwsh' }, name: 'powershell-watch', purpose: 'Watch PowerShell command success', code: { host } })
      observations.definition = defined
      const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(defined)
      expect(receipt, defined).not.toBeNull()
      await f.run(page!, 'cordis_run', { pluginId: receipt![1], packageId: receipt![2], mode: 'run' })
      const monitor = page!.getByRole('region', { name: 'PowerShell watch view', exact: true })
      await expect(monitor).toContainText('Failed')
      const multiline = "Write-Output 'line one\nline two; slash\\ 世界'"
      const pasted = await run(multiline)
      expect(pasted.command).toBe(multiline)
      expect((await capture(pasted.id)).text).toBe(`$ ${multiline}\nline one\nline two; slash\\ 世界`)
      await expect(monitor).toContainText('Succeeded')
      await run(`Set-Location -LiteralPath ${quote(directory)}; $env:ROVE_VISIBLE_STATE='retained'; 'executed' | Add-Content executions`)
      await page!.getByRole('button', { name: 'Save layout', exact: true }).click()
      await expect(page!.locator('.layout-save-status')).toHaveText('Layout saved')
      const saved = JSON.parse(await readFile(recordPath, 'utf8'))
      expect(saved.version).toBe(4)
      expect(saved.record.path).toBe(directory)
      expect(saved.record.source).toBe('powershell')
      const info = (await page!.evaluate(() => window.rove.terminal.list()))[0]!
      expect(info.observedDirectory?.path).toBe(f.root)
      observations.saved = saved
      await page!.screenshot({ path: join(evidence, 'monitor.png') })
      const originalId = id
      await page!.reload()
      await waitForNativeStartup(page!, 60000)
      await expect(pane()).toHaveAttribute('data-phase', 'ready')
      expect(await pane().getAttribute('data-terminal-id')).toBe(originalId)
      const retained = await run('Write-Output $env:ROVE_VISIBLE_STATE')
      expect((await capture(retained.id)).text).toContain('\nretained')
      await pluginAction(page!, 'powershell-watch', 'Stop')
      await expect(monitor).toContainText('PowerShell watch is not available')
      const requestCount = f.requests.length
      await f.stop()
      await launch()
      expect(f.requests.length).toBe(requestCount)
      const restored = (await page!.evaluate(() => window.rove.terminal.list()))[0]!
      expect(restored.initialCwd).toBe(directory)
      expect(await commands()).toEqual([])
      await run("[pscustomobject]@{directory=$PWD.Path;variable=[string]$env:ROVE_VISIBLE_STATE} | ConvertTo-Json -Compress | Set-Content fresh.json")
      expect(JSON.parse(await readFile(join(directory, 'fresh.json'), 'utf8'))).toEqual({ directory, variable: '' })
      expect((await readFile(join(directory, 'executions'), 'utf8')).trim()).toBe('executed')
      const historical = page!.locator('.chat-pane').getByRole('article', { name: 'Terminal context from Terminal 1', exact: true })
      await historical.getByText('Preview captured text', { exact: true }).click()
      await expect(historical).toContainText('Failed')
      await expect(historical.locator('pre')).toContainText('build failed')
      await page!.screenshot({ path: join(evidence, 'restored.png') })
      await f.stop()
      await rm(directory, { recursive: true })
      await launch()
      await expect(pane().getByRole('alert')).toContainText('Could not restore working directory')
      const fallback = (await page!.evaluate(() => window.rove.terminal.list()))[0]!
      expect(fallback.initialCwd).toBe(f.root)
      const recovered = await run("Write-Output 'fallback usable'")
      expect((await capture(recovered.id)).text).toContain('\nfallback usable')
      observations.fallback = fallback
      await page!.screenshot({ path: join(evidence, 'fallback.png') })
    } catch (error) {
      if (page && !page.isClosed()) {
        await page.screenshot({ path: join(evidence, 'failure.png') })
        observations.failureState = await page.evaluate(() => window.rove.terminal.list()).catch(String)
      }
      throw error
    } finally {
      observations.requests = f.requests
      try { await writeFile(join(evidence, 'report.json'), JSON.stringify(observations, null, 2) + '\n') }
      finally { await f.close() }
    }
  })
}
