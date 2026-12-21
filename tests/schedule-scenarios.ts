import { selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { ServerResponse } from 'node:http'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { clientInspector } from './client-reflection.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Exercise the original Schedule tools, projection, UI and restored live owner. */
export function scheduleScenario(managed: boolean) {
  test('session reminders are visible, scoped, delivered at idle and restored after a cold restart', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    const root = await mkdtemp(join(tmpdir(), 'rove-schedule-desktop-'))
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE', 'ROVE_CONFIG_PATCH', 'ROVE_MODEL', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY', 'ROVE_CONTEXT_WINDOW', 'ROVE_MAX_TOKENS', 'ROVE_IMAGE_INPUT']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-24000) })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
      await normalTranscript(page)
      return page
    }
    try {
      let page = await launch()
      await page.getByRole('button', { name: 'Saved profiles', exact: true }).click()
      const models = page.getByRole('dialog', { name: 'Saved model profiles', exact: true })
      await models.getByLabel('Profile name', { exact: true }).fill('Reminder model')
      await models.getByPlaceholder('Model', { exact: true }).fill('schedule')
      await models.getByPlaceholder('Endpoint', { exact: true }).fill(model.endpoint)
      await models.getByRole('button', { name: 'Save and use', exact: true }).click()
      await expect(models.getByLabel('Default model profile')).toContainText('schedule')
      await models.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
      const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
      const terminalId = (await page.evaluate(() => window.rove.terminal.list()))[0]!.id
      let inspect = clientInspector(page, model)
      const delayed = JSON.parse(await inspect.call('schedule_create', { prompt: 'Review the workspace build', after_seconds: 600 }))
      const recurring = JSON.parse(await inspect.call('schedule_create', { prompt: 'Repeat the workspace review', every_seconds: 300 }))
      const absolute = JSON.parse(await inspect.call('schedule_create', { prompt: 'Review at the chosen time', at: new Date(Date.now() + 3600000).toISOString() }))
      expect(absolute.kind).toBe('at')
      await page.getByRole('button', { name: '3 reminders', exact: true }).click()
      const catalog = page.getByRole('list', { name: 'Active reminders', exact: true })
      await expect(catalog).toContainText('Review the workspace build')
      await expect(catalog).toContainText('Every 5 minutes')
      await expect(catalog).toContainText('Scheduled')
      await page.keyboard.press('Escape')
      await expect(catalog).toHaveCount(0)
      await expect(page.getByRole('button', { name: '3 reminders', exact: true })).toBeFocused()
      expect(JSON.parse(await inspect.call('schedule_create', { prompt: 'Too frequent', every_seconds: 1 })).code).toBe('frequency_too_high')
      expect(JSON.parse(await inspect.call('schedule_delete', { id: delayed.id })).deleted).toBe(true)
      await expect(page.getByRole('button', { name: '2 reminders', exact: true })).toBeVisible()

      // Branching copies transcript history, but never the parent's active
      // reminders. The new root still has its own Schedule management tools.
      const branch = page.getByLabel('Task history').locator('button[aria-label="Branch into a new conversation"]:not([aria-disabled="true"])').last()
      await branch.click()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.sessionId))).not.toBe(sessionId)
      await expect(page.getByRole('button', { name: '2 reminders', exact: true })).toHaveCount(0)
      expect(JSON.parse(await inspect.call('schedule_list', {}))).toEqual([])
      await selectConversation(page, sessionId)
      await expect(page.getByRole('button', { name: '2 reminders', exact: true })).toBeVisible()

      // A live, off-selected root retains its reminder owner. Hold the actual
      // delivery turn to check the application's existing background-work link.
      let called = false
      let held: ServerResponse | undefined
      let receipt: { scheduledAt: string } | undefined
      model.respond((body, response) => {
        if (!called) { called = true; planningTool(response, 'schedule_create', { prompt: 'Inspect the terminal before switching branches', after_seconds: 2 }); return }
        if (JSON.stringify(body.messages).includes('[SCHEDULE REMINDER]')) { held = response; return }
        receipt = JSON.parse(String(body.messages.findLast(row => row.role === 'tool')!.content))
        planningReply(response, 'The terminal reminder is scheduled.')
      })
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Remind me to inspect the terminal shortly.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => receipt).not.toBeUndefined()
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect.poll(() => held, { timeout: 10000 }).not.toBeUndefined()
      const background = page.getByRole('button', { name: /^Running in .* · Open$/ })
      await expect(background).toBeVisible()
      await background.click()
      planningReply(held!, 'Reminder: inspect the terminal before switching branches.')
      await expect(page.getByLabel('Task history')).toContainText('Reminder: inspect the terminal before switching branches.')
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(sessionId)
      expect((await page.evaluate(() => window.rove.terminal.list()))[0]!.id).toBe(terminalId)

      // Close before the deadline, leave it overdue without a running Host,
      // then reopen the same canonical conversation and observe one delivery.
      const cold = JSON.parse(await inspect.call('schedule_create', { prompt: 'Review the reopened workspace', after_seconds: 5 }))
      await app.close(); app = undefined
      const requestsWhileClosed = model.requests.length
      await new Promise(done => setTimeout(done, Math.max(0, Date.parse(cold.scheduledAt) - Date.now()) + 100))
      expect(model.requests).toHaveLength(requestsWhileClosed)
      model.respond((_body, response) => planningReply(response, 'Reminder: review the reopened workspace.'))
      env.ROVE_SESSION_ID = sessionId
      page = await launch()
      await expect(page.locator('.model-status')).toHaveText('Models connected')
      inspect = clientInspector(page, model)
      await expect(page.getByLabel('Task history')).toContainText('Reminder: review the reopened workspace.')
      await expect.poll(() => page.evaluate(() => window.rove.state().then(state => state.agentBusy))).toBe(false)
      const remaining = JSON.parse(await inspect.call('schedule_list', {})) as Array<{ id: string }>
      expect(remaining.map(row => row.id).sort()).toEqual([recurring.id, absolute.id].sort())
      await page.getByRole('button', { name: '2 reminders', exact: true }).click()
      await expect(page.getByRole('list', { name: 'Active reminders', exact: true })).toContainText('Repeat the workspace review')
      await mkdir('.artifacts', { recursive: true })
      await page.screenshot({ path: `.artifacts/rove-schedule${managed ? '-managed' : ''}.png` })
      await page.keyboard.press('Escape')
      expect(JSON.parse(await inspect.call('schedule_delete', { id: recurring.id })).deleted).toBe(true)
      expect(JSON.parse(await inspect.call('schedule_delete', { id: absolute.id })).deleted).toBe(true)
      await expect(page.getByRole('button', { name: /\d+ reminders?$/ })).toHaveCount(0)
      expect(errors).toEqual([])
    } catch (error) { console.error(diagnostics); throw error }
    finally { try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) } }
  })
}
