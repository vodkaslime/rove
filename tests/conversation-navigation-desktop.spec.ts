import { selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRoveRuntime } from '../packages/runtime/dist/index.js'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original history paging and branching preserve the selected prefix and continue its model context', async () => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-conversation-navigation-'))
  const requests: Array<{ messages: Array<{ role: string; content: unknown }> }> = []
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text)
    requests.push(body)
    const users = JSON.stringify(body.messages.filter((row: { role: string }) => row.role === 'user'))
    const marker = [...users.matchAll(/HISTORY_MARKER_\d+/g)].at(-1)?.[0]
    respondCompletion(response, { choices: [{ message: { content: users.includes('Continue this branch') ? 'Continued the selected branch.' : `Recorded ${marker}.` } }] })
  })
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port
    const endpoint = `http://127.0.0.1:${port}`
    runtime = await createRoveRuntime({ rootDir: root, profile: { provider: 'fixture', model: 'fixture', endpoint } })
    const originalId = runtime.ctx.agent.native().id
    for (let i = 0; i < 31; i++) await runtime.ctx.agent.run(`HISTORY_MARKER_${String(i).padStart(2, '0')}`)
    await runtime.dispose(); runtime = undefined
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_SESSION_ID: originalId, ROVE_MODEL: 'fixture', ROVE_BASE_URL: endpoint, ROVE_API_KEY: '' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH']) delete env[key]
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    const history = page.getByLabel('Task history').locator('[data-conversation-scroll]')
    await expect(history.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('HISTORY_MARKER_30')
    await expect(history).not.toContainText('HISTORY_MARKER_00')
    await history.getByRole('button', { name: 'Load earlier', exact: true }).click()
    await expect(history.locator('[data-chat-flow-kind="assistant-step"]').first()).toContainText('HISTORY_MARKER_00')
    await expect(history.getByRole('button', { name: 'Load earlier', exact: true })).toHaveCount(0)
    await app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
      const original = handlers.get('rove:remote:request')!
      ipcMain.removeHandler('rove:remote:request')
      ipcMain.handle('rove:remote:request', (event, id, path, message) => {
        if (message.method === 'session/fork') {
          ipcMain.removeHandler('rove:remote:request'); ipcMain.handle('rove:remote:request', original)
          throw new Error('Fixture fork refused')
        }
        return original(event, id, path, message)
      })
    })
    const branch = history.locator('button[aria-label="Branch into a new conversation"]:not([aria-disabled="true"])').first()
    await branch.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Fixture fork refused' })).toBeVisible()
    expect((await page.evaluate(() => window.rove.state())).sessionId).toBe(originalId)
    await branch.click()
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).sessionId).not.toBe(originalId)
    const forkId = (await page.evaluate(() => window.rove.state())).sessionId
    await expect(history.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(1)
    await expect(history).toContainText('HISTORY_MARKER_00')
    await expect(history).not.toContainText('HISTORY_MARKER_01')
    await page.getByRole('textbox', { name: 'Message to agent' }).fill('Continue this branch')
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    await expect(history.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Continued the selected branch')
    expect(JSON.stringify(requests.at(-1)!.messages)).toContain('HISTORY_MARKER_00')
    expect(JSON.stringify(requests.at(-1)!.messages)).not.toContain('HISTORY_MARKER_01')
    await selectConversation(page, originalId)
    await expect(history.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('HISTORY_MARKER_30')
    await selectConversation(page, forkId)
    await expect(history.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Continued the selected branch')
    await app.close(); app = undefined
    env.ROVE_SESSION_ID = forkId
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const reopened = (await app.firstWindow()).getByLabel('Task history').locator('[data-conversation-scroll]')
    await expect(reopened.locator('[data-chat-flow-kind="assistant-step"]')).toHaveCount(2)
    await expect(reopened).toContainText('HISTORY_MARKER_00')
    await expect(reopened).not.toContainText('HISTORY_MARKER_01')
  } finally {
    await app?.close(); await runtime?.dispose(); server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
