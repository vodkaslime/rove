import { agentAction, revealProfileSection } from './workbench-actions.js'
import { selectConversation } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { respondCompletion } from './model-fixture.js'

const require = createRequire(import.meta.url)
test('original context meter, manual compaction, cancellation and checkpoint replay work in the desktop', async () => {
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-compact-desktop-'))
  let app: ElectronApplication | undefined
  let hostLog = ''
  let hold = false, held: ServerResponse | undefined
  const requests: Array<{ messages: unknown[] }> = []
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text); requests.push(body)
    const compact = JSON.stringify(body.messages.at(-1)).includes('acting as a compaction engine')
    if (compact && hold) { held = response; return }
    respondCompletion(response, { choices: [{ message: { content: compact ? 'Preserve DESKTOP_CHECKPOINT and continue the project.' : 'The recent task is complete.' } }],
      usage: { prompt_tokens: 12000, completion_tokens: 30, total_tokens: 12030 } })
  })
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address(); if (!address || typeof address === 'string') throw new Error('Fixture not listening')
    const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_MODEL: 'compaction-desktop', ROVE_CONTEXT_WINDOW: '65536', ROVE_BASE_URL: `http://127.0.0.1:${address.port}`, ROVE_API_KEY: '' }
    delete env.ELECTRON_RUN_AS_NODE
    const launch = async () => {
      const application = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, resolve('apps/desktop')], env })
      application.process().stderr?.on('data', chunk => { hostLog += chunk.toString() })
      await waitForNativeStartup(await application.firstWindow())
      return application
    }
    app = await launch()
    let page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const send = async (text: string) => {
      await page.getByRole('textbox', { name: 'Message to agent' }).fill(text)
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
    }
    await send('ORIGINAL_DESKTOP_HISTORY ' + 'Design considerations and implementation details. '.repeat(400))
    await expect(page.getByText('The recent task is complete.', { exact: true })).toBeVisible()
    const meter = page.getByRole('button', { name: /of context used/ })
    await expect(meter).toBeVisible()
    await meter.click()
    await expect(page.getByRole('dialog', { name: 'of context used', exact: true })).toContainText('65.5K')
    await page.keyboard.press('Escape')
    await agentAction(page, 'Saved profiles')
    await revealProfileSection(page.locator('.model-dialog'), 'options')
    await expect(page.getByRole('spinbutton', { name: 'Context window (tokens)', exact: true })).toHaveValue('65536')
    await page.getByRole('button', { name: 'Close saved profiles', exact: true }).click()

    hold = true
    await send('/compact')
    await expect.poll(() => !!held).toBe(true)
    await page.getByRole('button', { name: 'Agent options', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: 'Stop generating', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).agentBusy)).toBe(true)
    await agentAction(page, 'Saved profiles')
    await revealProfileSection(page.locator('.model-dialog'), 'actions')
    await expect(page.getByRole('button', { name: 'Use for this session', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Close saved profiles', exact: true }).click()
    await agentAction(page, 'Stop generating')
    await expect(page.locator(':is([data-chat-flow-kind="compaction"], [data-chat-flow-kind="manual-compaction"])')).toContainText('Compaction cancelled.')
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible()
    hold = false
    await send('/compact')
    const completed = page.locator(':is([data-chat-flow-kind="compaction"], [data-chat-flow-kind="manual-compaction"])').filter({ hasText: 'history items' })
    await expect(completed).toHaveCount(1)
    await completed.getByRole('button').click()
    await expect(completed).toContainText('DESKTOP_CHECKPOINT')
    await completed.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('rove-compaction.png') })
    expect(errors).toEqual([])
    const id = await page.evaluate(async () => (await window.rove.state()).sessionId)
    await app.close(); app = undefined
    app = await launch(); page = await app.firstWindow()
    await expect(page.getByRole('textbox', { name: 'Message to agent' })).toBeVisible()
    await selectConversation(page, id)
    await expect(page.locator(':is([data-chat-flow-kind="compaction"], [data-chat-flow-kind="manual-compaction"])').filter({ hasText: 'history items' })).toHaveCount(1)
    await send('Continue from the saved checkpoint')
    await expect.poll(() => JSON.stringify(requests.at(-1))).toContain('Continue from the saved checkpoint')
    expect(JSON.stringify(requests.at(-1))).toContain('DESKTOP_CHECKPOINT')
    expect(JSON.stringify(requests.at(-1))).not.toContain('ORIGINAL_DESKTOP_HISTORY')
  } catch (error) { console.error(hostLog); throw error } finally {
    server.closeAllConnections()
    await app?.close()
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
