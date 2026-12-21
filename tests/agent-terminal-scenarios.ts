import { test, expect, type Page } from '@playwright/test'
import type { ServerResponse } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { planningReply, planningTool, type PlanningRequest } from './planning-fixture.js'
import { normalTranscript, presetSurface, selectConversation } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const read = (path: string) => readFile(path, 'utf8').catch(() => '')
function gone(pid: number) {
  try { process.kill(pid, 0); return false }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error }
}

async function fixture(managed: boolean, executable?: string) {
  const requests: PlanningRequest[] = []
  let respond = (_body: PlanningRequest, response: ServerResponse) => planningReply(response)
  const app = await attachmentFixture(managed, (body, response) => {
    const request = body as PlanningRequest
    requests.push(request)
    respond(request, response)
  }, executable)
  app.env.SHELL = '/bin/bash'
  let step = 0
  return {
    ...app, requests,
    get app() { return app.app },
    async run(page: Page, name: string, args: object) {
      const label = `Terminal step ${++step} completed.`
      let called = false, result = ''
      respond = (body, response) => {
        if (!called) { called = true; planningTool(response, name, args); return }
        result = String(body.messages.findLast(row => row.role === 'tool')?.content)
        planningReply(response, label)
      }
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(`Perform ${name} for this workspace.`)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.getByText(label, { exact: true })).toBeVisible()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      return result
    },
  }
}

async function fullAccess(page: Page) {
  await page.getByRole('button', { name: /^Access mode, current:/ }).click()
  await page.getByRole('menuitem', { name: 'Full access', exact: true }).click()
  const confirmation = page.getByRole('dialog')
  await confirmation.getByRole('checkbox').check()
  await confirmation.getByRole('button', { name: 'Enable Full access', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Access mode, current: Full access', exact: true })).toBeVisible()
}

export { fixture as agentTerminalFixture, fullAccess as enableFullAccess }

/** Original Agent tools execute in real PTYs beside Rove's visible terminal. */
export function agentTerminalScenarios(managed: boolean, executable?: string) {
  test('Agent terminal state survives page reload and conversation navigation while close and Host exit end its processes', async () => {
    test.skip(process.platform === 'win32', 'This qualification uses Bash and POSIX process observations')
    test.setTimeout(managed ? 300000 : 150000)
    const f = await fixture(managed, executable)
    try {
      let page = await f.launch()
      await normalTranscript(page)
      await fullAccess(page)
      const conversation = (await page.evaluate(() => window.rove.state())).sessionId
      const visible = (await page.locator('.terminal-session[data-phase="ready"]').getAttribute('data-terminal-id'))!
      const opened = await f.run(page, 'terminal_open', { type: 'shell', name: 'Agent shell' })
      const sessionId = opened.match(/started terminal session (\S+)/)![1]!
      await mkdir(join(f.root, 'work'))
      await f.run(page, 'terminal_send', { sessionId, text: `export ROVE_AGENT_STATE=retained; cd ${quote(join(f.root, 'work'))}; printf '%s:%s:%s' "$ROVE_AGENT_STATE" "$PWD" "$$" > before` })
      const before = await read(join(f.root, 'work/before'))
      expect(before).toContain(`retained:${join(f.root, 'work')}:`)
      const pid = Number(before.split(':').at(-1))
      expect(pid).toBeGreaterThan(1)
      process.kill(pid, 0)
      const requestCount = f.requests.length
      await page.reload()
      await waitForNativeStartup(page, 60000)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      expect(f.requests.length).toBe(requestCount)
      await f.run(page, 'terminal_send', { sessionId, text: `printf '%s:%s:%s' "$ROVE_AGENT_STATE" "$PWD" "$$" > after` })
      expect(await read(join(f.root, 'work/after'))).toBe(before)
      expect(await f.run(page, 'terminal_read', { sessionId })).toContain('ROVE_AGENT_STATE')
      const screen = JSON.parse(await f.run(page, 'terminal_screen', { id: visible }))
      expect(screen.terminal.id).toBe(visible)
      const tools = f.requests.at(-1)!.tools!.map(tool => tool.function.name)
      expect(tools.filter(name => name === 'terminal_read')).toHaveLength(1)
      expect(tools.filter(name => name === 'terminal_screen')).toHaveLength(1)

      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(conversation)
      expect(await f.run(page, 'terminal_read', { sessionId })).toContain('another agent')
      expect(await f.run(page, 'terminal_list', {})).toBe('(no terminal sessions)')
      await selectConversation(page, conversation)
      expect(await f.run(page, 'terminal_list', {})).toContain(sessionId)
      await mkdir('.artifacts/ui-redesign/agent-terminals', { recursive: true })
      await page.screenshot({ path: `.artifacts/ui-redesign/agent-terminals/${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      await f.run(page, 'terminal_close', { sessionId })
      await expect.poll(() => gone(pid)).toBe(true)

      const pending = (await f.run(page, 'terminal_open', { type: 'shell', name: 'Quit cleanup' })).match(/started terminal session (\S+)/)![1]!
      await f.run(page, 'terminal_send', { sessionId: pending, text: `printf '%s' "$$" > ${quote(join(f.root, 'quit.pid'))}` })
      const retained = Number(await read(join(f.root, 'quit.pid')))
      await f.stop()
      expect(gone(retained)).toBe(true)
      const count = f.requests.length
      page = await f.launch()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).toBe(conversation)
      expect(f.requests.length).toBe(count)
      expect(await f.run(page, 'terminal_list', {})).toBe('(no terminal sessions)')
      expect(await read(join(f.root, 'work/after'))).toBe(before)
    } finally { await f.close() }
  })

  test('Persistent shell selection preserves Bash state and permission controls refuse changes until all sessions close', async () => {
    test.skip(process.platform === 'win32', 'This qualification uses the original persistent Bash consumer')
    test.setTimeout(managed ? 240000 : 120000)
    const f = await fixture(managed, executable)
    try {
      const page = await f.launch()
      await normalTranscript(page)
      const preset = presetSurface(page)
      await preset.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: /^Persistent shell/ }).click()
      await expect(preset.getByRole('button', { name: 'Persistent shell', exact: true })).toBeVisible()
      await fullAccess(page)
      expect(await f.run(page, 'bash', { command: 'export ROVE_PERSISTENT=kept; printf "%s:%s" "$ROVE_PERSISTENT" "$$" > before' })).toContain('exit code 0')
      expect(await f.run(page, 'bash', { command: 'printf "%s:%s" "$ROVE_PERSISTENT" "$$" > after' })).toContain('exit code 0')
      const before = await read(join(f.root, 'before'))
      expect(await read(join(f.root, 'after'))).toBe(before)
      const pid = Number(before.split(':')[1])
      const explicit = (await f.run(page, 'terminal_open', { type: 'shell' })).match(/started terminal session (\S+)/)![1]!
      await f.run(page, 'terminal_close', { sessionId: explicit })
      await page.getByRole('button', { name: /^Access mode, current:/ }).click()
      await page.getByRole('menuitem', { name: 'Read Only', exact: true }).click()
      await expect(page.getByText(/cannot change sandbox mode/)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Access mode, current: Full access', exact: true })).toBeVisible()
      process.kill(pid, 0)
      expect(await f.run(page, 'bash', { command: 'exit 7' })).toContain('reset')
      await expect.poll(() => gone(pid)).toBe(true)
      await page.getByRole('button', { name: /^Access mode, current:/ }).click()
      await page.getByRole('menuitem', { name: 'Read Only', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Access mode, current: Read Only', exact: true })).toBeVisible()
      await f.run(page, 'bash', { command: 'printf denied > denied.txt' })
      expect(await read(join(f.root, 'denied.txt'))).toBe('')
      await mkdir('.artifacts/ui-redesign/agent-terminals', { recursive: true })
      await page.screenshot({ path: `.artifacts/ui-redesign/agent-terminals/${executable ? 'packaged' : managed ? 'installed' : 'source'}-persistent.png` })
    } finally { await f.close() }
  })
}
