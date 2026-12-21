import { selectConversation } from './conversation.js'
import { terminalAction } from './workbench-actions.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('original queue supports editing, removal, steering, cancellation and retained conversation ownership', async () => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-queued-input-'))
  const requests: Array<{ messages: unknown[] }> = []
  let blockNext = true
  let failNext = false
  let held: ServerResponse | undefined
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    if (failNext) { failNext = false; response.writeHead(503, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: { message: 'Fixture model unavailable' } })); return }
    if (blockNext) { blockNext = false; held = response; return }
    respondCompletion(response, { choices: [{ message: { content: 'Finished the admitted task.' } }] })
  })
  let app: ElectronApplication | undefined
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture not listening')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'queue-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const input = page.getByRole('textbox', { name: 'Message to agent' })
    const dock = page.locator('[data-queue-dock]')
    const send = async (text: string, name: string) => {
      await input.fill(text)
      // The original composer exposes the other busy delivery through its accelerated gesture.
      if (name === 'Send now' && await page.getByRole('button', { name: 'Queue message', exact: true }).count()) await input.press('Control+Enter')
      else await page.getByRole('button', { name, exact: true }).click()
      await expect(input).toHaveJSProperty('textContent', '')
    }
    const release = () => {
      if (!held) throw new Error('Expected held model request')
      respondCompletion(held, { choices: [{ message: { tool_calls: [{ id: `glob-${requests.length}`, type: 'function', function: { name: 'glob', arguments: '{"pattern":"*"}' } }] } }] })
      held = undefined
    }
    await send('Keep this first task running', 'Run task')
    await expect.poll(() => requests.length).toBe(1)
    await expect(page.locator('.native-conversation-actions')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(1)
    const sessionA = await page.evaluate(async () => (await window.rove.state()).sessionId)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    await page.evaluate(async () => {
      const terminal = (await window.rove.terminal.list())[0]!
      await window.rove.terminal.write(terminal.id, "printf '\\033[2J\\033[HQUEUED_TERMINAL_CONTEXT\\n'\n")
    })
    await expect.poll(() => page.evaluate(async () => {
      const terminal = (await window.rove.terminal.list())[0]!
      return (await window.rove.terminal.capture(terminal.id)).text
    })).toContain('QUEUED_TERMINAL_CONTEXT')
    await terminalAction(page, 'Attach screen')
    await send('Queued original', 'Queue message')
    await expect(dock).toContainText('Queued original')
    await dock.getByRole('button', { name: 'Edit queued message', exact: true }).click()
    await dock.getByRole('textbox', { name: 'Edit queued message', exact: true }).fill('Queued revised')
    await dock.getByRole('button', { name: 'Save queued message', exact: true }).click()
    await expect(dock).toContainText('Queued revised')
    await send('REMOVE_THIS_QUEUED_MESSAGE', 'Queue message')
    await dock.getByRole('button', { name: '2 queued messages', exact: true }).click()
    await dock.locator('li').filter({ hasText: 'REMOVE_THIS_QUEUED_MESSAGE' }).getByRole('button', { name: 'Remove queued message', exact: true }).click()
    await expect(dock).not.toContainText('REMOVE_THIS_QUEUED_MESSAGE')
    await send('Guide the current task now', 'Send now')
    expect(requests).toHaveLength(1)
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(dock).toHaveCount(0)
    await selectConversation(page, sessionA)
    await expect(dock).toContainText('Queued revised')
    await page.screenshot({ path: test.info().outputPath('rove-message-queue.png') })
    release()
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    await expect.poll(() => requests.length).toBe(3)
    expect(JSON.stringify(requests[1])).toContain('Guide the current task now')
    expect(JSON.stringify(requests[1])).not.toContain('QUEUED_TERMINAL_CONTEXT')
    expect(JSON.stringify(requests[2])).toContain('Queued revised')
    expect(JSON.stringify(requests[2])).toContain('QUEUED_TERMINAL_CONTEXT')
    expect(JSON.stringify(requests)).not.toContain('REMOVE_THIS_QUEUED_MESSAGE')
    await expect(dock).toHaveCount(0)

    blockNext = true
    await send('Task to cancel', 'Run task')
    await expect.poll(() => requests.length).toBe(4)
    await send('Retain after cancel', 'Queue message')
    await expect(dock).toContainText('Retain after cancel')
    await input.fill('Unsent draft survives stopping')
    await expect(page.getByRole('button', { name: 'Queue message', exact: true })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(1)
    await page.screenshot({ path: test.info().outputPath('composer-stop-with-draft.png') })
    await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
    await expect(input).toHaveText('Unsent draft survives stopping')
    await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toHaveCount(0)
    await expect(page.getByText('Queued messages are retained. Send a message to resume.', { exact: true })).toBeVisible()
    await expect(dock).toContainText('Retain after cancel')
    await send('Resume the queue', 'Run task')
    await expect.poll(() => requests.length).toBe(6)
    await expect(dock).toHaveCount(0)
    expect(JSON.stringify(requests[4])).toContain('Retain after cancel')
    expect(JSON.stringify(requests[4])).not.toContain('Resume the queue')
    expect(JSON.stringify(requests[5])).toContain('Resume the queue')

    blockNext = true
    await send('Test queue steering', 'Run task')
    await expect.poll(() => requests.length).toBe(7)
    await send('Steer this row', 'Queue message')
    await dock.getByRole('button', { name: 'Steer queued message', exact: true }).click()
    await expect(dock).toHaveCount(0)
    await send('Steer whole queue one', 'Queue message')
    await send('Steer whole queue two', 'Queue message')
    await expect(input).toHaveAttribute('contenteditable', 'true')
    // The collapsed dock reports pending admission in its status text;
    // action-button titles only exist while its individual rows are visible.
    await expect(dock.getByRole('status').filter({ hasText: /^Sending…$/ })).toHaveCount(0)
    await input.press('Control+Enter')
    await expect(dock).toHaveCount(0)
    release()
    await expect.poll(() => requests.length).toBe(8)
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    for (const marker of ['Steer this row', 'Steer whole queue one', 'Steer whole queue two']) expect(JSON.stringify(requests[7])).toContain(marker)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await expect(settings).toContainText('Send behavior while busy')
    await settings.getByRole('button', { name: 'Queue', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Steer', exact: true }).click()
    await expect.poll(async () => JSON.stringify(JSON.parse(await readFile(join(root, 'profile/settings.json'), 'utf8').catch(error => { if (error.code === 'ENOENT') return '{}'; throw error })))).toContain('"busyEnter":"steer"')
    await settings.press('Escape')
    await page.reload()
    await expect(input).toBeVisible()
    blockNext = true
    await send('Check durable send preference', 'Run task')
    await expect.poll(() => requests.length).toBe(9)
    await input.fill('Accelerated gesture queues with Steer selected')
    await expect(page.getByRole('button', { name: 'Send now', exact: true })).toBeVisible()
    await expect(input).toHaveAttribute('contenteditable', 'true')
    await expect(dock.getByRole('status').filter({ hasText: /^Sending…$/ })).toHaveCount(0)
    await input.press('Control+Enter')
    await expect(dock).toContainText('Accelerated gesture queues with Steer selected')
    await page.getByRole('button', { name: 'Stop generating', exact: true }).click()
    await dock.getByRole('button', { name: 'Remove queued message', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    failNext = true
    await send('Show an admitted task failure', 'Run task')
    await expect(page.getByRole('alert')).toContainText('Fixture model unavailable')
    await expect(page.getByLabel('Task history')).toContainText('This turn failed')
    await expect(input).toHaveJSProperty('textContent', '')
    expect(errors).toEqual([])
  } finally {
    await app?.close()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
