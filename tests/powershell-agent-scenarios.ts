import { test, expect } from '@playwright/test'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { agentTerminalFixture, enableFullAccess } from './agent-terminal-scenarios.js'
import { normalTranscript, presetSurface } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'

interface ShellState { value: string; pid: number; directory: string; version: string }
const readState = async (file: string) => JSON.parse(await readFile(file, 'utf8')) as ShellState
const stateCommand = "[pscustomobject]@{value=[string]$env:ROVE_POWERSHELL_STATE;pid=$PID;directory=$PWD.Path;version=$PSVersionTable.PSVersion.ToString()} | ConvertTo-Json -Compress"
function gone(pid: number) {
  try { process.kill(pid, 0); return false }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error }
}

/** Select the unchanged PowerShell backend and consumer through ordinary composition and preset controls. */
export function powerShellAgentScenario(managed: boolean, executable?: string) {
  test('PowerShell preserves shell state through Agent turns and page reload, enforces the shared mode fence and cleans up on exit', async () => {
    test.skip(process.platform !== 'linux', 'This journey qualifies an explicit Linux PowerShell composition')
    const pwsh = process.env.ROVE_TEST_PWSH
    test.skip(!pwsh, 'Set ROVE_TEST_PWSH to an installed PowerShell executable')
    test.setTimeout(managed ? 300000 : 180000)
    const f = await agentTerminalFixture(managed, executable)
    const observations: Record<string, unknown> = { application: executable ?? process.env.ROVE_TEST_SOURCE_APPLICATION ?? 'apps/desktop', pwsh }
    const evidence = test.info().outputPath('evidence')
    await mkdir(evidence, { recursive: true })
    try {
      const patch = join(f.root, 'powershell.patch.yml')
      await writeFile(patch, JSON.stringify([
        { id: 'agent-terminal-bash', disabled: true },
        { id: 'agent-terminal-pwsh', disabled: false, config: { shellDialect: 'pwsh', shellPath: resolve(pwsh!) } },
      ]))
      f.env.ROVE_CONFIG_PATCH = patch
      await mkdir(join(f.root, 'work space'))
      let page = await f.launch()
      if (managed && !executable) {
        await f.stop()
        page = await f.launch()
        expect(await realpath(await f.app.evaluate(({ app }) => app.getAppPath())))
          .toBe(await realpath(join(f.root, 'profile/profiles/desktop/node_modules/@rove/desktop')))
      }
      if (executable) expect(await f.app.evaluate(({ app }) => app.isPackaged)).toBe(true)
      await normalTranscript(page)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Agent presets', exact: true }).click()
      await settings.getByRole('button', { name: 'Duplicate: Persistent shell', exact: true }).click()
      const copy = page.getByRole('dialog', { name: 'Duplicate preset · Copied from Persistent shell', exact: true })
      await copy.getByLabel('Identifier', { exact: true }).fill('powershell-qualification')
      await copy.getByLabel('Name', { exact: true }).fill('PowerShell qualification')
      await copy.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(copy).toHaveCount(0)
      const composition = join(f.root, 'profile/agent-presets-v2/powershell-qualification/agent.cordis.yml')
      const original = await readFile(composition, 'utf8')
      expect(original).toContain('@deepseek-ai/dsh-tool-pwsh-persistent')
      const edited = original
        .replace("disabled: !!js process.platform === 'win32'", 'disabled: true')
        .replace("disabled: !!js process.platform !== 'win32'", 'disabled: false')
      await writeFile(composition, edited)
      await writeFile(join(evidence, 'agent.cordis.yml'), edited)
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      const preset = presetSurface(page)
      await preset.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^PowerShell qualification/ }).click()
      await expect(preset.getByRole('button', { name: 'PowerShell qualification', exact: true })).toBeVisible()
      await enableFullAccess(page)
      const conversation = (await page.evaluate(() => window.rove.state())).sessionId

      expect(await f.run(page, 'pwsh', { command: `$env:ROVE_POWERSHELL_STATE='retained'; Set-Location -LiteralPath 'work space'; 'executed' | Add-Content executions; ${stateCommand} | Set-Content before.json` })).toBe('(no output)')
      const before = await readState(join(f.root, 'work space/before.json'))
      expect(before.value).toBe('retained')
      expect(before.directory).toBe(join(f.root, 'work space'))
      expect(before.pid).toBeGreaterThan(1)
      expect(before.version).toMatch(/^7\./)
      observations.before = before
      const tools = f.requests.at(-1)!.tools!.map(tool => tool.function.name)
      expect(tools.filter(name => name === 'pwsh')).toHaveLength(1)
      expect(tools).not.toContain('bash')
      await f.run(page, 'pwsh', { command: `${stateCommand} | Set-Content after.json` })
      expect(await readState(join(f.root, 'work space/after.json'))).toEqual(before)
      const count = f.requests.length
      await page.reload()
      await waitForNativeStartup(page, 60000)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      expect(f.requests.length).toBe(count)
      await f.run(page, 'pwsh', { command: `${stateCommand} | Set-Content reloaded.json` })
      expect(await readState(join(f.root, 'work space/reloaded.json'))).toEqual(before)

      const opened = await f.run(page, 'terminal_open', { type: 'shell', name: 'Interactive PowerShell' })
      const sessionId = opened.match(/started terminal session (\S+)/)![1]!
      await f.run(page, 'terminal_send', { sessionId, text: `${stateCommand} | Set-Content interactive.json` })
      const interactive = await readState(join(f.root, 'interactive.json'))
      expect(interactive.version).toBe(before.version)
      expect(interactive.pid).not.toBe(before.pid)
      expect(interactive.value).toBe('')
      observations.interactive = interactive
      await f.run(page, 'terminal_close', { sessionId })
      await expect.poll(() => gone(interactive.pid)).toBe(true)
      await page.getByRole('button', { name: /^Access mode, current:/ }).click()
      await page.getByRole('menuitem', { name: 'Read Only', exact: true }).click()
      await expect(page.getByText(/cannot change sandbox mode/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Access mode, current: Full access', exact: true })).toBeVisible()
      expect(gone(before.pid)).toBe(false)

      expect(await f.run(page, 'pwsh', { command: 'exit 7' })).toContain('reset')
      await expect.poll(() => gone(before.pid)).toBe(true)
      await f.run(page, 'pwsh', { command: `${stateCommand} | Set-Content fresh.json` })
      const fresh = await readState(join(f.root, 'fresh.json'))
      expect(fresh.value).toBe('')
      expect(fresh.directory).toBe(f.root)
      expect(fresh.pid).not.toBe(before.pid)
      observations.fresh = fresh
      await page.screenshot({ path: join(evidence, 'powershell.png') })
      const requestsBeforeRestart = f.requests.length
      await f.stop()
      await expect.poll(() => gone(fresh.pid)).toBe(true)
      page = await f.launch()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).toBe(conversation)
      expect(f.requests.length).toBe(requestsBeforeRestart)
      expect((await readFile(join(f.root, 'work space/executions'), 'utf8')).trim()).toBe('executed')
      expect(await f.run(page, 'terminal_list', {})).toBe('(no terminal sessions)')
      await expect(presetSurface(page)).toContainText('PowerShell qualification')
      await page.screenshot({ path: join(evidence, 'powershell-restarted.png') })
      observations.status = 'passed'
    } catch (error) {
      observations.status = 'failed'
      observations.error = String(error)
      const page = f.app?.windows()[0]
      if (page) {
        try { await page.screenshot({ path: join(evidence, 'failure.png') }) }
        catch (captureError) { observations.captureError = String(captureError) }
      }
      throw error
    } finally {
      try {
        await writeFile(join(evidence, 'observations.json'), JSON.stringify(observations, null, 2) + '\n')
        await writeFile(join(evidence, 'model-requests.json'), JSON.stringify(f.requests, null, 2) + '\n')
      } finally { await f.close() }
    }
  })
}
