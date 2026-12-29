import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { ServerResponse } from 'node:http'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'
import { returnToWorkspace } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'

test('an automatic quiet review visibly completes while failures retain a distinct status', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-proactive-ui-'))
  const dataHome = join(root, 'data'), workspace = join(root, 'workspace'), profile = join(root, 'profile')
  await mkdir(workspace); await mkdir(dataHome); await mkdir(profile)
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ locale: { preference: 'en' }, 'rove-appearance': { palette: 'paper' } }))
  const model = await planningFixture()
  let held: ServerResponse | undefined
  const env = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_DATA_HOME: dataHome,
    ROVE_MODEL: 'proactive-fixture', ROVE_BASE_URL: model.endpoint, ROVE_API_KEY: '' }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_CONFIG_PATCH']) delete env[key as keyof typeof env]
  const require = createRequire(resolve('apps/desktop/package.json'))
  let app: ElectronApplication | undefined
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${profile}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await waitForNativeStartup(page, 60000)
    model.respond((_body, response) => planningReply(response, 'Ready.'))
    await page.getByRole('textbox', { name: 'Message to agent', exact: true }).fill('Reply Ready.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Ready.', { timeout: 30000 })
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(false)
    model.respond((_body, response) => { held = response })
    await page.getByRole('navigation', { name: 'Application', exact: true }).getByRole('button', { name: 'Modules', exact: true }).click()
    await page.getByRole('navigation', { name: 'Choose a module', exact: true }).getByRole('button').filter({ has: page.getByText('Active mode', { exact: true }) }).click()
    await page.getByRole('button', { name: 'Enable', exact: true }).click()
    await returnToWorkspace(page)
    const terminal = page.locator('.terminal-session').first()
    await expect(terminal).toHaveAttribute('data-phase', 'ready')
    const id = await terminal.getAttribute('data-terminal-id')
    await page.evaluate(id => window.rove.terminal.write(id!, 'false\n'), id)
    const card = page.locator('.rove-proactive-card').last()
    await expect(card).toHaveAttribute('data-check-status', 'checking', { timeout: 30000 })
    await expect(card).toContainText('Checking whether help is needed')
    await expect.poll(() => Boolean(held)).toBe(true)
    const prompt = JSON.stringify(model.requests.at(-1)!.messages)
    const eventId = prompt.match(/Event ID: ([a-f0-9-]+)/)?.[1]
    expect(eventId).toBeTruthy()
    const requestsBeforeCompletion = model.requests.length
    // A reasoning-bearing completion is the real-world case: it must not leave
    // a dangling Think row below an otherwise successful empty review.
    planningTool(held!, 'proactive_complete', { eventId }, 'Calling proactive completion tool')
    held = undefined
    try {
      await expect(card).toHaveAttribute('data-check-status', 'quiet', { timeout: 30000 })
    } catch (error) {
      await writeFile(test.info().outputPath('tool-results.json'), JSON.stringify(model.requests.at(-1)?.messages.filter(message => message.role === 'tool'), null, 2))
      await page.screenshot({ path: test.info().outputPath('unexpected-outcome.png') })
      throw error
    }
    await expect(card).toContainText('Check complete — no suggestion')
    await expect(card.locator('details')).toHaveCount(0)
    await expect(card).not.toContainText('[Rove proactive guidance]')
    expect(model.requests.length).toBe(requestsBeforeCompletion)
    const turn = await card.locator('xpath=ancestor::*[@data-chat-turn]').getAttribute('data-chat-turn')
    const turnRows = page.locator(`[data-chat-flow-kind][data-chat-turn="${turn}"]`)
    await expect(turnRows.filter({ visible: true })).toHaveCount(1)
    await expect(turnRows.locator('[data-streaming]')).toHaveCount(0)
    await expect(page.getByText('Calling proactive completion tool', { exact: false })).toHaveCount(0)
    // Empty slot anchors and tool wrappers must not silently add transcript gaps.
    const geometry = await turnRows.evaluateAll(rows => rows.map(row => ({
      kind: row.getAttribute('data-chat-flow-kind'), height: row.getBoundingClientRect().height,
      margin: getComputedStyle(row).marginTop, display: getComputedStyle(row).display,
    })))
    expect(geometry.filter(row => row.height > 0).map(row => row.kind)).toEqual(['context'])
    await writeFile(test.info().outputPath('quiet-layout.json'), JSON.stringify(geometry, null, 2))
    await page.screenshot({ path: test.info().outputPath('quiet-completion.png') })

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'English', exact: true }).click()
    await page.getByRole('menuitem', { name: '中文', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await page.keyboard.press('Escape')
    await expect(card).toContainText('检查完成，暂无建议')
    await page.screenshot({ path: test.info().outputPath('quiet-completion-zh.png') })
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '中文', exact: true }).click()
    await page.getByRole('menuitem', { name: 'English', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(card).toContainText('Check complete — no suggestion')

    // Rehydrated history must have the same completed presentation.
    await page.reload()
    await waitForNativeStartup(page, 60000)
    await expect(card).toHaveAttribute('data-check-status', 'quiet', { timeout: 30000 })
    await expect(turnRows.filter({ visible: true })).toHaveCount(1)
    expect(model.requests.length).toBe(requestsBeforeCompletion)

    // A meaningful observation after a quiet result must retain the real
    // question interaction and subsequent answer, not inherit the quiet state.
    const restoredTerminal = page.locator('.terminal-session').first()
    await expect(restoredTerminal).toHaveAttribute('data-phase', 'ready')
    const restoredId = await restoredTerminal.getAttribute('data-terminal-id')
    await page.evaluate(id => window.rove.terminal.write(id!, 'find the right file\n'), restoredId)
    await expect(card).toHaveAttribute('data-check-status', 'checking', { timeout: 30000 })
    await expect.poll(() => Boolean(held)).toBe(true)
    const observation = model.requests.at(-1)!.messages.findLast(message => JSON.stringify(message.content).includes('[Rove proactive event]'))
    expect(JSON.stringify(observation)).toContain('No such file or directory')
    model.respond((_body, response) => planningReply(response, "Find matching files with `find . -type f -iname '*report*'`."))
    planningTool(held!, 'ask_user_question', { questions: [{ id: 'filename', question: 'What filename should I look for?' }] })
    held = undefined
    await expect(card).toHaveAttribute('data-check-status', 'waiting', { timeout: 30000 })
    const question = page.getByPlaceholder('Type your answer', { exact: true })
    await expect(question).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('clarification.png') })
    await question.fill('report, in the current directory')
    await question.press('Enter')
    await expect(card).toHaveAttribute('data-check-status', 'reviewed', { timeout: 30000 })
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText("find . -type f -iname '*report*'")
    await expect(page.locator('.rove-proactive-card[data-check-status="quiet"]')).toHaveCount(1)
    await page.screenshot({ path: test.info().outputPath('help-after-quiet-review.png') })
    model.respond((_body, response) => { held = response })

    // A provider failure is not the same outcome as an intentional empty reply.
    await page.evaluate(id => window.rove.terminal.write(id!, 'false\n'), restoredId)
    await expect(page.locator('.rove-proactive-card[data-check-status="checking"]')).toBeVisible({ timeout: 30000 })
    await expect.poll(() => Boolean(held)).toBe(true)
    held!.writeHead(400, { 'content-type': 'application/json' })
    held!.end(JSON.stringify({ error: { message: 'Fixture request rejected', type: 'invalid_request_error' } }))
    held = undefined
    await expect(page.locator('.rove-proactive-card').last()).toHaveAttribute('data-check-status', 'failed', { timeout: 30000 })
    await expect(page.getByRole('alert').filter({ hasText: 'The service rejected this request.' })).toBeVisible()
    await expect(page.getByText('The mail service rejected the sign-in.', { exact: false })).toHaveCount(0)
    await expect(page.locator('.rove-proactive-card[data-check-status="quiet"]')).toHaveCount(1)
    await page.screenshot({ path: test.info().outputPath('failed-check.png') })
    expect(errors).toEqual([])
  } finally {
    await model.close()
    await app?.close()
    await rm(root, { recursive: true, force: true })
  }
})
