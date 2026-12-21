import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { respondCompletion } from './model-fixture.js'
import { normalTranscript, expandTool } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
test('agent edits files, presents original tool cards, and stops an owned background command from the task panel', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-foundation-desktop-'))
  const requests: Array<{ messages: Array<{ role: string; content: string }>; tools: Array<{ function: { name: string } }> }> = []
  const steps = [
    ['read', { file_path: 'example.ts' }],
    ['edit', { file_path: 'example.ts', old_string: 'before', new_string: 'after' }],
    ['grep', { pattern: 'after', include: '*.ts' }],
    ['glob', { pattern: '**/*.ts' }],
    ['bash', { command: 'printf command-result; exit 7', description: 'Show a failed build exit' }],
    ['bash', { command: 'printf retained-background-output; sleep 60', description: 'Keep a background command running', run_in_background: true }],
  ] as const
  const server = createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    const payload = JSON.parse(body)
    requests.push(payload)
    const step = steps[requests.length - 1]
    if (step) respondCompletion(res, { choices: [{ message: { content: null, tool_calls: [{ id: `foundation-${requests.length}`, type: 'function', function: { name: step[0], arguments: JSON.stringify(step[1]) } }] } }] })
    else if (requests.length === 8) respondCompletion(res, { choices: [{ message: { content: null, tool_calls: [{ id: 'output', type: 'function', function: { name: 'job_output', arguments: JSON.stringify({ job_id: 'bash-1', wait: true }) } }] } }] })
    else respondCompletion(res, { choices: [{ message: { content: requests.length === 7 ? 'Files updated. A background command remains active.' : 'The stopped command output was collected.' } }] })
  })
  let app: ElectronApplication | undefined
  let hostLog = ''
  try {
    await writeFile(join(root, 'example.ts'), 'export const label = "before"\n')
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Fixture did not start')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'foundation-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.FORCE_COLOR
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env, timeout: 15000 })
    app.process().stderr?.on('data', chunk => { hostLog += chunk.toString() })
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.getByRole('heading', { name: 'Workspace control' })).toBeVisible()
    await normalTranscript(page)
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    await input.fill('Update the example, find its references, check a command, and start a background task.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('Files updated.', { timeout: 15000 })
    expect(await readFile(join(root, 'example.ts'), 'utf8')).toContain('after')
    expect(requests[0]!.tools.map(tool => tool.function.name)).toEqual(expect.arrayContaining(['read', 'write', 'edit', 'glob', 'grep', 'bash', 'web_fetch', 'job_output']))
    const history = page.getByLabel('Task history')
    await expect(history.locator('[data-chat-call-id]')).toHaveCount(6)
    const read = history.locator('[data-tool="read"]')
    await expandTool(read)
    await expect(read).toContainText('export const label = "before"')
    const edit = history.locator('[data-tool="edit"]')
    await expandTool(edit)
    await expect(edit).toContainText('before')
    await expect(edit).toContainText('after')
    const grep = history.locator('[data-tool="grep"]')
    await expandTool(grep)
    await expect(grep).toContainText('1 matches · 1 files')
    await expect(grep).toContainText('export const label = "after"')
    const glob = history.locator('[data-tool="glob"]')
    await expandTool(glob)
    await expect(glob).toContainText('example.ts')
    const bash = history.locator('[data-chat-call-id="foundation-5"]')
    await expandTool(bash)
    await expect(bash).toContainText('command-result')
    await expect(bash.locator('[data-sample="bash"]')).toHaveAttribute('data-state', 'error')
    const job = page.locator('.job-row')
    await expect(job).toHaveCount(1)
    await expect(job.locator('.job-status')).toHaveText('running')
    // Polling state and viewing job rows must not consume output intended for the agent.
    for (let i = 0; i < 3; i++) await page.evaluate(() => window.rove.state())
    const owner = (await page.evaluate(() => window.rove.state())).sessionId
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(job).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Background tasks in/ })).toBeVisible()
    await page.getByRole('button', { name: 'Conversations', exact: true }).click()
    await page.locator(`[data-session-id="${owner}"] .session-select`).click()
    await expect(job.locator('.job-status')).toHaveText('running')
    await mkdir('.artifacts', { recursive: true })
    await page.screenshot({ path: '.artifacts/rove-development-tools.png' })
    await page.getByRole('button', { name: 'Stop bash-1', exact: true }).click()
    await expect(job.locator('.job-status')).toHaveText('killed')
    await expect(page.getByRole('button', { name: 'Stop bash-1' })).toHaveCount(0)
    await input.fill('Collect the stopped job output.')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').last()).toContainText('output was collected')
    expect(JSON.stringify(requests[7]!.messages)).toContain('The user requested that background job bash-1 stop')
    expect(JSON.stringify(requests.at(-1)!.messages)).toContain('retained-background-output')
    const output = history.locator('[data-tool="job_output"]')
    await expandTool(output)
    await expect(output).toContainText('retained-background-output')
    await expect(output).toContainText('killed')
    await page.screenshot({ path: '.artifacts/rove-background-tasks.png' })
    expect(errors).toEqual([])
  } finally {
    await writeFile('/tmp/rove-foundation-electron-host.log', hostLog)
    try { await app?.close() }
    finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(root, { recursive: true, force: true }) }
  }
})
