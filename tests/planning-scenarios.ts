import { presetSurface, selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import type { ServerResponse } from 'node:http'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { planningFixture, planningReply, planningTool, reviewPlan } from './planning-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Human controls exercise original Plan/Goal services through the real desktop. */
export function planningScenario(managed: boolean) {
  test('Plan reviews and Goal controls preserve original scope, cancellation and restart semantics', async () => {
    test.setTimeout(managed ? 180000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-planning-desktop-'))
    const model = await planningFixture()
    const registry = managed ? await registryFixture(root) : undefined
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'planning', ROVE_BASE_URL: model.endpoint }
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
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    const send = async (page: Page, text: string) => {
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
    }
    const done = async (page: Page) => {
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).toBe('completed')
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    }
    const planned = () => JSON.stringify(model.requests.at(-1)!.messages.filter(row => row.role === 'system')).includes('You are in plan mode.')
    try {
      let page = await launch()
      await normalTranscript(page)
      const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
      await send(page, '/plan Design the workspace monitor.')
      await expect.poll(() => model.requests.length).toBe(1)
      await done(page)
      const chip = () => page.getByRole('button', { name: 'Plan mode on, press to turn off', exact: true })
      await expect(chip()).toBeVisible()
      expect(planned()).toBe(true)
      await expect(page.getByRole('button', { name: 'Access mode, current: Workspace Write', exact: true })).toBeVisible()
      const askReview = async () => {
        model.call('exit_plan_mode', { plan: reviewPlan })
        await send(page, 'Present the plan for review.')
        await expect(page.getByRole('region', { name: 'Approve this plan and leave plan mode?', exact: true })).toBeVisible()
        await expect(page.getByRole('textbox', { name: 'Message to agent' })).not.toBeVisible()
      }
      await askReview()
      await page.getByRole('button', { name: 'Refuse', exact: true }).click()
      await done(page)
      await expect(chip()).toBeVisible()
      expect(planned()).toBe(true)
      await askReview()
      await page.getByRole('button', { name: 'Chat about it', exact: true }).click()
      await done(page)
      await expect(chip()).toBeVisible()
      await askReview()
      await page.getByRole('button', { name: 'Agent options', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Stop generating', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await expect(chip()).toBeVisible()
      await askReview()
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(presetSurface(page).getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      await expect(chip()).toHaveCount(0)
      await page.getByRole('button', { name: /^Input needed in/ }).click()
      await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
      expect(await page.getByRole('button', { name: 'Approve', exact: true }).evaluate(button => {
        const bounds = button.getBoundingClientRect(), card = button.closest('section')!.getBoundingClientRect()
        return bounds.left >= card.left && bounds.right <= card.right && bounds.bottom <= card.bottom
      })).toBe(true)
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-plan-review${managed ? '-managed' : ''}.png`) })
      await page.getByRole('button', { name: 'Approve', exact: true }).click()
      await done(page)
      await expect(chip()).toHaveCount(0)
      expect(planned()).toBe(false)

      await send(page, '/plan Continue planning after restart.')
      await expect(chip()).toBeVisible()
      await expect.poll(planned).toBe(true)
      await done(page)
      await app!.close(); app = undefined
      page = await launch()
      await expect(chip()).toBeVisible()
      await chip().click()
      await expect(chip()).toHaveCount(0)

      let held: ServerResponse | undefined
      model.respond((_body, response) => { held = response })
      await send(page, '/goal Keep verifying the workspace monitor.')
      await expect(page.locator('[data-goal-bar]')).toContainText('Keep verifying the workspace monitor.')
      await expect(page.getByRole('button', { name: 'Pause goal', exact: true })).toBeVisible()
      await expect.poll(() => Boolean(held)).toBe(true)
      await page.getByRole('button', { name: 'Pause goal', exact: true }).click()
      await expect(page.locator('[data-goal-bar]')).toContainText('Paused Goal')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).not.toBe('running')
      await expect.poll(() => held!.destroyed).toBe(true)
      await page.getByRole('button', { name: 'Edit goal', exact: true }).click()
      await page.getByRole('textbox', { name: 'Goal objective', exact: true }).fill('Verify the revised monitor.')
      await page.getByRole('button', { name: 'Save goal', exact: true }).click()
      await expect(page.locator('[data-goal-bar]')).toContainText('Verify the revised monitor.')
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(presetSurface(page).getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      await expect(page.locator('[data-goal-bar]')).toHaveCount(0)
      await selectConversation(page, sessionId)
      await expect(page.locator('[data-goal-bar]')).toContainText('Paused Goal')
      await page.screenshot({ path: test.info().outputPath(`rove-goal-controls${managed ? '-managed' : ''}.png`) })
      await app!.close(); app = undefined
      held = undefined
      const before = model.requests.length
      page = await launch()
      await expect(page.locator('[data-goal-bar]')).toContainText('Paused Goal')
      expect(model.requests.length).toBe(before)
      await page.getByRole('button', { name: 'Resume goal', exact: true }).click()
      await expect.poll(() => Boolean(held)).toBe(true)
      await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
      await expect(page.locator('[data-goal-bar]')).toContainText('Paused Goal')
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await expect.poll(() => held!.destroyed).toBe(true)

      let stage = 0
      model.respond((body, response) => {
        if (stage === 0) { stage++; planningTool(response, 'get_goal', {}); return }
        if (stage === 1) {
          const value = JSON.parse(String(body.messages.findLast(row => row.role === 'tool')!.content))
          stage++; planningTool(response, 'update_goal', { goal_id: value.goal.id, revision: value.goal.revision, action: 'complete' }); return
        }
        planningReply(response, 'The monitor objective is verified.')
      })
      await page.getByRole('button', { name: 'Resume goal', exact: true }).click()
      await expect(page.locator('[data-goal-bar]')).toHaveCount(0)
      await expect.poll(() => stage).toBe(2)
      await done(page)
      const events = (await page.evaluate(() => window.rove.state())).events
      expect(JSON.stringify(events)).toContain('goal/change')
      expect(JSON.stringify(events)).toContain('The monitor objective is verified.')
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.locator('[data-goal-bar]')).toHaveCount(0)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('The monitor objective is verified.')

      held = undefined
      model.respond((_body, response) => { held = response })
      await send(page, '/goal Inspect a second objective.')
      await expect.poll(() => Boolean(held)).toBe(true)
      await page.getByRole('button', { name: 'Pause goal', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Clear goal', exact: true }).click()
      await expect(page.locator('[data-goal-bar]')).toHaveCount(0)
      const clearedAt = model.requests.length
      await app!.close(); app = undefined
      page = await launch()
      await expect(page.locator('[data-goal-bar]')).toHaveCount(0)
      expect(model.requests.length).toBe(clearedAt)
      expect(errors).toEqual([])
    } catch (error) {
      const page = app?.windows()[0]
      if (page) { console.error(await page.locator('.chat-pane').innerText()); await page.screenshot({ path: test.info().outputPath('rove-planning-failure.png') }) }
      console.error(diagnostics, errors)
      throw error
    } finally {
      try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
