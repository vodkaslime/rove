import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { expandTool, normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
function call(response: ServerResponse, name: string, args: unknown) {
  respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: `call-${name}-${crypto.randomUUID()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] })
}

export function workflowScenarios(managed: boolean) {
test('original Conversation renders workflow phases, child outcomes, trajectory and canonical restart', async () => {
  test.setTimeout(managed ? 180000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-workflow-ui-'))
  const registry = managed ? await registryFixture(root) : undefined
  let started = false
  let app: ElectronApplication | undefined
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as { messages: Array<{ role: string; content?: unknown }> }
    const users = body.messages.filter(row => row.role === 'user').map(row => JSON.stringify(row.content)).join('\n')
    if (users.includes('WORKFLOW_CHILD_READ')) {
      if (body.messages.some(row => row.role === 'tool')) reply(response, 'Child verified the evidence file.')
      else call(response, 'read', { file_path: 'evidence.txt' })
    } else if (users.includes('WORKFLOW_CHILD_SUMMARIZE')) reply(response, 'Independent review is complete.')
    else if (!started) {
      started = true
      call(response, 'workflow', {
        meta: { name: 'workspace-review', description: 'Inspect and cross-check workspace evidence', phases: [{ title: 'Inspect' }, { title: 'Cross-check' }] },
        script: `phase('Inspect'); const first = await agent('WORKFLOW_CHILD_READ read evidence.txt', { label: 'Read evidence' }); phase('Cross-check'); const second = await agent('WORKFLOW_CHILD_SUMMARIZE', { label: 'Independent review' }); return { first, second };`,
      })
    } else reply(response, '**Workflow finished.** Both checks returned results.')
  })
  let diagnostics = ''
  try {
    await writeFile(join(root, 'evidence.txt'), 'WORKFLOW_DESKTOP_EVIDENCE')
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    const launch = async () => {
      app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      app.process().stderr?.on('data', data => { diagnostics += data })
      const page = await app.firstWindow()
      page.on('pageerror', error => { diagnostics += String(error) })
      page.on('console', message => { if (message.type() === 'error') diagnostics += message.text() })
      return page
    }
    let page = await launch()
    await expect(page.getByRole('heading', { name: /^(Agent|Workspace control)$/ })).toBeVisible()
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Please run a workflow to review this workspace.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Workflow finished.')
    await expect(page.locator('[data-chat-flow-kind="assistant-step"] strong')).toHaveText('Workflow finished.')
    await page.locator('[data-turn-process]').last().click()
    const workflow = () => page.locator('[data-workflow-run]')
    await expect(workflow()).toContainText('workspace-review')
    await workflow().locator('[data-disclosure-row]').first().click()
    await expect(workflow()).toContainText('Inspect')
    await expect(workflow()).toContainText('Cross-check')
    await workflow().locator('[data-disclosure-row]').nth(1).click()
    await expect(workflow().locator('[data-member-status="completed"]')).toContainText('Read evidence')
    const tool = page.locator('[data-tool="workflow"]')
    await expandTool(tool)
    await tool.getByRole('button', { name: 'Inspect', exact: true }).click()
    await expect(page.getByRole('tab', { name: 'Trajectory', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('tr[data-selected="true"]')).toContainText('workflow')
    await page.getByRole('tab', { name: 'Chat', exact: true }).click()
    await expandTool(workflow())
    await workflow().locator('[data-disclosure-row]').nth(1).press('Enter')
    await expect(workflow().locator('[data-member-status="completed"]')).toContainText('Read evidence')
    await workflow().locator('[data-member-status="completed"]').scrollIntoViewIfNeeded()
    await mkdir(test.info().outputPath(''), { recursive: true })
    await page.screenshot({ path: test.info().outputPath(`rove-workflow-${managed ? 'managed' : 'conversation'}.png`) })
    await app!.close(); app = undefined
    page = await launch()
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Workflow finished.')
    await page.locator('[data-turn-process]').last().click()
    await expect(workflow()).toContainText('workspace-review')
    await workflow().locator('[data-disclosure-row]').first().click()
    await expect(workflow()).toContainText('Cross-check')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
  } catch (error) { console.error(diagnostics); throw error }
  finally {
    await app?.close(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await registry?.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('workflow cancellation stops the child, errors remain visible, and the next run succeeds', async () => {
  test.setTimeout(managed ? 180000 : 90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-workflow-errors-'))
  const registry = managed ? await registryFixture(root) : undefined
  let app: ElectronApplication | undefined
  let stage = 0, childStarted = false, childClosed = false
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as { messages: Array<{ role: string; content?: unknown }> }
    if (body.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('WF_PENDING_CHILD'))) {
      childStarted = true
      response.on('close', () => { childClosed = true })
      return
    }
    const meta = { name: 'recoverable-workflow', description: 'Exercise cancellation and repair', phases: [{ title: 'Inspect' }] }
    if (stage++ === 0) call(response, 'workflow', { meta, script: "phase('Inspect'); return await agent('WF_PENDING_CHILD', { label: 'Pending inspection' })" })
    else if (stage === 2) call(response, 'workflow', { meta, script: "phase('Inspect'); throw new Error('WORKFLOW_EXECUTION_FAILURE')" })
    else if (stage === 3) reply(response, 'The workflow error was recorded. I can try a corrected script.')
    else if (stage === 4) call(response, 'workflow', { meta, script: "phase('Inspect'); return { status: 'recovered' }" })
    else reply(response, 'The corrected workflow completed successfully.')
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: /^(Agent|Workspace control)$/ })).toBeVisible({ timeout: 60000 })
    await normalTranscript(page)
    const send = async (text: string) => {
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
    }
    await send('Run a workflow with a child inspection')
    await expect.poll(() => childStarted).toBe(true)
    await expect(page.locator('[data-workflow-run]')).toHaveAttribute('data-run-status', 'running')
    await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
    await expect.poll(() => childClosed).toBe(true)
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    await expect(page.locator('[data-workflow-run]')).toHaveAttribute('data-run-status', 'cancelled')
    await send('Run the failing workflow')
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('workflow error was recorded')
    await expect(page.locator('[data-workflow-run]').last()).toHaveAttribute('data-run-status', 'failed')
    await expandTool(page.locator('[data-tool="workflow"]').last())
    await expect(page.locator('[data-tool="workflow"]').last()).toContainText('WORKFLOW_EXECUTION_FAILURE')
    await send('Correct the workflow and run it again')
    await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('corrected workflow completed successfully')
    await expect(page.locator('[data-workflow-run]').last()).toHaveAttribute('data-run-status', 'completed')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
  } finally {
    await app?.close(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await registry?.close(); await rm(root, { recursive: true, force: true })
  }
})
}
