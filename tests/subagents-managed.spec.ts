import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { registryFixture } from './registry-fixture.js'
import { respondCompletion } from './model-fixture.js'
import { normalTranscript, expandTool } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('the prepared installed Host delegates through its original providers and exposes child history in the desktop', async () => {
  test.setTimeout(120000)
  const root = await mkdtemp(join(tmpdir(), 'rove-subagents-managed-'))
  const workspace = join(root, 'workspace')
  await mkdir(workspace)
  await writeFile(join(workspace, 'evidence.txt'), 'INSTALLED_CHILD_EVIDENCE')
  const registry = await registryFixture(root)
  let delegated = false, read = false
  let app: ElectronApplication | undefined
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as { messages: Array<{ role: string; content?: unknown }> }
    const child = body.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('MANAGED_CHILD_TASK'))
    let tool: { name: string; args: unknown } | undefined
    if (child && !read) { read = true; tool = { name: 'read', args: { file_path: 'evidence.txt' } } }
    else if (!child && !delegated) {
      delegated = true
      tool = { name: 'subagent', args: { description: 'Inspect installed workspace', prompt: 'MANAGED_CHILD_TASK read evidence.txt' } }
    }
    respondCompletion(response, { choices: [{ message: tool ? {
      tool_calls: [{ id: `managed-${tool.name}`, type: 'function', function: { name: tool.name, arguments: JSON.stringify(tool.args) } }],
    } : { content: child ? 'The installed child completed its inspection.' : 'The installed parent delegated its task.' } }] })
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    const env = { ...process.env, ROVE_WORKSPACE: workspace, ROVE_RUNTIME_DIR: registry.runtime, ROVE_MODEL: 'fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready', { timeout: 60000 })
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Delegate an installed workspace inspection')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)').first()).toContainText('installed parent delegated')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
    await page.locator('button[aria-haspopup="tree"]').click()
    await page.getByRole('treeitem').filter({ hasText: 'Inspect installed workspace' }).click()
    await expect(page.locator(':is([data-chat-flow-kind="assistant-step"], .preview-history .message.assistant)')).toContainText('installed child completed')
    await normalTranscript(page)
    await expandTool(page.locator('[data-tool="read"]'))
    await expect(page.getByLabel('Task history')).toContainText('INSTALLED_CHILD_EVIDENCE')
  } finally {
    await app?.close(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await registry.close(); await rm(root, { recursive: true, force: true })
  }
})
