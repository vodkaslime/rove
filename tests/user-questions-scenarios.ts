import { presetSurface, selectConversation } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { projectQuestions, userQuestionsFixture, type Question } from './user-questions-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

/** Exercise original question UI and Remote routing in source and independently installed Hosts. */
export function userQuestionsScenario(managed: boolean) {
  test('structured questions retain per-session drafts, return exact answers, cancel and recover canonical history', async () => {
    test.setTimeout(managed ? 180000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-questions-desktop-'))
    const registry = managed ? await registryFixture(root) : undefined
    const model = await userQuestionsFixture()
    const env: NodeJS.ProcessEnv = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'questions', ROVE_BASE_URL: model.endpoint }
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
      await waitForNativeStartup(page)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
      return page
    }
    const ask = async (page: Page, questions = projectQuestions) => {
      model.ask(questions)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Ask me for the module configuration.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect(page.getByRole('heading', { name: questions[0]!.question, exact: true })).toBeVisible()
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).not.toBeVisible()
    }
    const toolResult = () => model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')?.content
    const settled = async (page: Page) => {
      await expect(page.locator('[data-question-key]')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      const sessionId = (await page.evaluate(() => window.rove.state())).sessionId
      await ask(page)
      await page.getByRole('radio', { name: 'Workspace', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Which signals should it display?' })).toBeVisible()
      await page.getByRole('checkbox', { name: 'CPU', exact: true }).click()
      await page.getByRole('checkbox', { name: 'Memory', exact: true }).click()
      await page.getByPlaceholder('Type your answer', { exact: true }).fill('Disk')
      await page.getByRole('button', { name: 'Collapse the question card', exact: true }).click()
      await page.getByRole('button', { name: 'Expand the question card', exact: true }).click()
      await expect(page.getByPlaceholder('Type your answer', { exact: true })).toHaveValue('Disk')
      expect(await page.getByRole('button', { name: 'Next', exact: true }).evaluate(button => {
        const bounds = button.getBoundingClientRect()
        const card = button.closest('section')!.getBoundingClientRect()
        return bounds.left >= card.left && bounds.right <= card.right && bounds.bottom <= card.bottom
      })).toBe(true)
      await page.getByRole('button', { name: 'New conversation', exact: true }).click()
      await expect(presetSurface(page).getByRole('button', { name: 'Workspace', exact: true })).toBeVisible()
      const otherSessionId = (await page.evaluate(() => window.rove.state())).sessionId
      await expect(page.locator('[data-question-key]')).toHaveCount(0)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Other conversation draft')
      await page.getByRole('button', { name: /^Input needed in/ }).click()
      await expect(page.getByRole('checkbox', { name: 'CPU', exact: true })).toBeChecked()
      await expect(page.getByRole('checkbox', { name: 'Memory', exact: true })).toBeChecked()
      await expect(page.getByPlaceholder('Type your answer', { exact: true })).toHaveValue('Disk')
      await mkdir(test.info().outputPath(''), { recursive: true })
      await page.screenshot({ path: test.info().outputPath(`rove-user-questions${managed ? '-managed' : ''}.png`) })
      await page.getByRole('button', { name: 'Next', exact: true }).click()
      await page.getByPlaceholder('Type your answer', { exact: true }).fill('Project pulse')
      await page.getByRole('button', { name: 'Next', exact: true }).click()
      await page.getByRole('button', { name: 'Skip this question', exact: true }).click()
      await settled(page)
      const expected = { answers: [
        { id: 'target', selected: ['Workspace (Recommended)'] },
        { id: 'signals', selected: ['CPU', 'Memory'], custom: 'Disk' },
        { id: 'name', selected: [], custom: 'Project pulse' },
        { id: 'optional', selected: [] },
      ] }
      expect(JSON.parse(String(toolResult()))).toEqual(expected)
      await expandTool(page.locator('[data-tool="ask_user_question"]').last())
      await expect(page.locator('[data-tool="ask_user_question"]').last()).toContainText('Project pulse')
      await selectConversation(page, otherSessionId)
      await expect(page.getByRole('textbox', { name: 'Message to agent' })).toHaveText('Other conversation draft')
      await selectConversation(page, sessionId)
      await expandTool(page.locator('[data-tool="ask_user_question"]').last())
      await expect(page.locator('[data-tool="ask_user_question"]').last()).toContainText('Project pulse')
      const one: Question[] = [{ id: 'custom', question: 'Choose a module title.', options: [{ label: 'Default' }] }]
      await ask(page, one)
      await page.getByRole('radio', { name: 'Default', exact: true }).click()
      await page.getByPlaceholder('Type your answer', { exact: true }).fill('Custom title')
      await page.getByPlaceholder('Type your answer', { exact: true }).press('Enter')
      await settled(page)
      expect(JSON.parse(String(toolResult()))).toEqual({ answers: [{ id: 'custom', selected: [], custom: 'Custom title' }] })

      await ask(page, one)
      await page.getByRole('button', { name: 'Dismiss all questions', exact: true }).click()
      await settled(page)
      expect(String(toolResult())).toContain('the user cancelled ask_user_question')
      await expect(page.locator('[data-tool="ask_user_question"]').last()).toContainText('cancelled')

      await ask(page, one)
      await page.getByRole('button', { name: 'Agent options', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Stop generating', exact: true }).click()
      await settled(page)
      await expect(page.getByRole('status').filter({ hasText: 'Cancelled' })).toBeVisible()

      // The original Gateway retains the Host request across Client generations;
      // only the departing page's unsent draft is lost.
      await ask(page, one)
      await page.getByPlaceholder('Type your answer', { exact: true }).fill('Unsubmitted answer')
      const beforeReload = model.requests.length
      await page.reload()
      await expect(page.getByRole('heading', { name: one[0]!.question, exact: true })).toBeVisible()
      await expect(page.getByPlaceholder('Type your answer', { exact: true })).toHaveValue('')
      await expect(page.getByRole('radio', { name: 'Default', exact: true })).not.toBeChecked()
      expect(model.requests.length).toBe(beforeReload)
      await page.getByRole('radio', { name: 'Default', exact: true }).click()
      await page.getByRole('button', { name: 'Submit', exact: true }).click()
      await settled(page)
      expect(JSON.stringify(model.requests.at(-1))).not.toContain('Unsubmitted answer')
      expect(model.requests.at(-1)!.messages.filter(row => row.role === 'tool' && row.tool_call_id === `question-call-${beforeReload}`)).toHaveLength(1)
      expect(JSON.parse(String(toolResult()))).toEqual({ answers: [{ id: 'custom', selected: ['Default'] }] })
      await ask(page, one)
      await page.getByRole('radio', { name: 'Default', exact: true }).click()
      await page.getByRole('button', { name: 'Submit', exact: true }).click()
      await settled(page)

      await app!.close(); app = undefined
      page = await launch()
      expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(sessionId)
      await expandTool(page.locator('[data-tool="ask_user_question"]').first())
      await expect(page.locator('[data-tool="ask_user_question"]').first()).toContainText('Project pulse')
      const beforeResume = model.requests.length
      const beforeTurns = await page.locator('[data-chat-flow-kind="assistant-step"]').count()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Use my previous answers.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => model.requests.slice(beforeResume).some(request =>
        request.tools?.length && request.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('Use my previous answers.'))
        && request.messages.some(row => row.role === 'tool' && String(row.content) === JSON.stringify(expected)))).toBe(true)
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(beforeTurns + 1)
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agent.phase).toBe('completed')
      await settled(page)
      await page.locator('[data-tool="ask_user_question"]').first().scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`rove-user-question-history${managed ? '-managed' : ''}.png`) })
      expect(errors).toEqual([])
    } catch (error) {
      const page = app?.windows()[0]
      if (page) { console.error(await page.locator('.chat-pane').innerText()); await page.screenshot({ path: test.info().outputPath('rove-user-questions-failure.png') }) }
      console.error(diagnostics, errors)
      throw error
    } finally {
      try { await app?.close() } finally { await model.close(); await registry?.close(); await rm(root, { recursive: true, force: true }) }
    }
  })
}
