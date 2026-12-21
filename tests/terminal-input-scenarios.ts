import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, access, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** The actual Agent and native approval UI continue work in a user-created shell. */
export function terminalInputScenario(managed: boolean) {
  test('the Agent uses the visible shell through original permissions, interactive input, interruption and durable history', async () => {
    test.skip(process.platform === 'win32', 'This scenario uses real Bash shell state')
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-terminal-input-desktop-'))
    await mkdir(join(root, 'project'))
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'terminal-input', ROVE_BASE_URL: model.endpoint }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics += chunk })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      return page
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
      await expect.poll(async () => (await page.evaluate(() => window.rove.terminal.list()))[0]?.shellIntegration).toBe('bash')
      await page.locator('.terminal-session .xterm-helper-textarea').focus()
      await page.keyboard.insertText('rove_shared_value=kept; cd project; printf "%s" "$$" > shell.pid')
      await page.keyboard.press('Enter')
      await expect.poll(() => readFile(join(root, 'project/shell.pid'), 'utf8').catch(() => '')).not.toBe('')
      const pid = await readFile(join(root, 'project/shell.pid'), 'utf8')
      const idle = () => expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      const submit = async (args: object) => {
        await idle()
        model.call('terminal_input', { id, submit: true, ...args })
        await page.getByRole('textbox', { name: 'Message to agent' }).fill('Continue in my current terminal.')
        await page.getByRole('button', { name: 'Run task', exact: true }).click()
      }
      const settled = async () => {
        await expect(page.getByText('Planning step finished.', { exact: true }).last()).toBeVisible()
        await idle()
      }
      // Observe the new model turn's terminal receipt, rather than an older idle projection.
      const resultCount = () => new Set(model.requests.flatMap(request => request.messages
        .filter(message => message.role === 'tool').map(message => message.tool_call_id))).size
      const run = async (args: object) => {
        const count = resultCount()
        await submit(args)
        await expect.poll(resultCount).toBeGreaterThan(count)
        await settled()
      }
      await run({ text: 'touch denied.txt' })
      await expect(access(join(root, 'project/denied.txt'))).rejects.toThrow()
      const ask = (text: string) => submit({ text, sandbox_permissions: 'danger-full-access', justification: 'Use the existing shell variables and working directory after the confined-input refusal.' })
      await ask('printf "%s:%s" "$rove_shared_value" "$$" > approved.txt')
      await expect(page.getByRole('group', { name: 'Approval details' })).toContainText('approved.txt')
      await page.getByRole('button', { name: 'Allow once', exact: true }).click()
      await expect.poll(() => readFile(join(root, 'project/approved.txt'), 'utf8').catch(() => '')).toBe(`kept:${pid}`)
      await settled()
      await expect(page.getByRole('button', { name: 'Access mode, current: Workspace Write', exact: true })).toBeVisible()
      await ask('touch rejected.txt')
      await page.getByRole('button', { name: 'Reject', exact: true }).click()
      await settled()
      await expect(access(join(root, 'project/rejected.txt'))).rejects.toThrow()
      await ask('touch cancelled.txt')
      await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
      await idle()
      await expect(access(join(root, 'project/cancelled.txt'))).rejects.toThrow()

      await page.getByRole('button', { name: /^Access mode, current:/ }).click()
      await page.getByRole('menuitem', { name: 'Full access', exact: true }).click()
      const confirmation = page.getByRole('dialog')
      await confirmation.getByRole('checkbox').check()
      await confirmation.getByRole('button', { name: 'Enable Full access', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Access mode, current: Full access', exact: true })).toBeVisible()
      await run({ text: 'read -r rove_answer; printf "%s" "$rove_answer" > answer.txt' })
      await run({ text: 'interactive answer' })
      await expect.poll(() => readFile(join(root, 'project/answer.txt'), 'utf8').catch(() => '')).toBe('interactive answer')
      await run({ text: 'sleep 60' })
      await expect(page.locator('.terminal-process-status')).toContainText('Command running')
      await page.getByRole('button', { name: 'Interrupt', exact: true }).click()
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.commands(id), id)).at(-1)?.exitCode).toBe(130)
      await run({ text: 'printf "Shared shell: %s\\n" "$rove_shared_value"' })
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, id)).toContain('Shared shell: kept')
      let stage = 0
      let polls = 0
      let observed = false
      const command = 'printf "Observed variable: %s\\n" "$rove_shared_value"; false'
      const fixtureErrors: string[] = []
      model.respond((body, response) => {
        try {
          const result = String(body.messages.findLast(row => row.role === 'tool')?.content)
          if (stage === 0) { stage++; planningTool(response, 'terminal_sessions', {}); return }
          if (stage === 1) { stage++; expect(JSON.parse(result).some((terminal: { id: string }) => terminal.id === id)).toBe(true); planningTool(response, 'terminal_screen', { id }); return }
          if (stage === 2) { stage++; expect(JSON.parse(result).text).toContain('Shared shell: kept'); planningTool(response, 'terminal_input', { id, text: command, submit: true }); return }
          if (stage === 3) { stage++; expect(JSON.parse(result).status).toBe('sent'); planningTool(response, 'terminal_commands', { id }); return }
          if (stage === 4) {
            // With Bash history verification disabled, the original integration
            // reports BASH_COMMAND (the first simple command), while the exit
            // report covers the submitted compound line.
            const latest = JSON.parse(result).findLast((row: { command: string }) => row.command.startsWith('printf "Observed variable:'))
            if (latest?.status === 'completed') {
              expect(latest.exitCode).toBe(1); stage++
              planningTool(response, 'terminal_command', { id, commandId: latest.id }); return
            }
            expect(++polls).toBeLessThan(20)
            planningTool(response, 'terminal_commands', { id }); return
          }
          const capture = JSON.parse(result)
          expect(capture.text).toContain('Observed variable: kept')
          expect(capture.command.exitCode).toBe(1)
          observed = true
          planningReply(response, 'The visible command reported exit 1; its shell variable was kept.')
        } catch (error) { fixtureErrors.push(String(error)); planningReply(response, 'Terminal observation fixture failed.') }
      })
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Check my current shell environment and report the actual command result.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => observed || fixtureErrors.length > 0).toBe(true)
      expect(fixtureErrors).toEqual([])
      await idle()
      await expect(page.getByText('The visible command reported exit 1; its shell variable was kept.', { exact: true })).toBeVisible()
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-terminal-id', id)
      await expect(page.getByRole('button', { name: 'Allow once', exact: true })).toHaveCount(0)
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-terminal-input${managed ? '-managed' : ''}.png` })
      await app!.close(); app = undefined
      env.ROVE_SESSION_ID = sessionId
      page = await launch()
      await expect(page.getByText('Send input to visible terminal', { exact: true }).first()).toBeVisible()
      await expect(page.locator('.terminal-session')).not.toHaveAttribute('data-terminal-id', id)
      expect(await readFile(join(root, 'project/shell.pid'), 'utf8')).toBe(pid)
      const events = (await page.evaluate(() => window.rove.state())).events
      expect(JSON.stringify(events)).toContain('Input sent to the current foreground application')
      expect(errors).toEqual([])
    } catch (error) { console.error(diagnostics); throw error }
    finally { await app?.close(); await registry?.close(); await model.close(); await rm(root, { recursive: true, force: true }) }
  })
}
