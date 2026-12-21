import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { respondCompletion } from './model-fixture.js'
import { registryFixture } from './registry-fixture.js'
import { waitForNativeStartup } from './native-startup.js'
import { normalTranscript } from './conversation.js'

const require = createRequire(resolve('apps/desktop/package.json'))
const sharp = createRequire(resolve('vendor/harness-attachment-local/package.json'))('sharp') as typeof import('../vendor/harness-attachment-local/node_modules/sharp/lib/index.js')
type ModelRequest = { messages: Array<{ role: string; content: unknown }> }
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
const input = (page: Page) => page.getByRole('textbox', { name: 'Message to agent', exact: true })
const captures = (page: Page) => page.getByLabel('Attached terminal context', { exact: true })
async function send(page: Page, text: string) {
  await input(page).fill(text)
  await page.getByRole('button', { name: 'Run task', exact: true }).click()
}
async function openChild(page: Page, label = 'Terminal review') {
  await page.locator('button[aria-haspopup="tree"]').click()
  await page.getByRole('tree', { name: 'Subagent sessions', exact: true }).getByRole('treeitem').filter({ hasText: label }).click()
  await expect(page.getByRole('complementary', { name: 'Subagent conversation', exact: true })).toBeVisible()
}

/** Native captures retain the original child address, admission and durable provenance. */
export function subagentTerminalScenarios(managed: boolean, executable?: string) {
  for (const vision of [true, false]) test(vision
    ? 'child terminal captures retain navigation ownership, mixed queue input and cold history'
    : 'child capture admission failure retains text, images and terminal evidence', async () => {
    test.setTimeout(managed ? 180000 : 120000)
    const root = await mkdtemp(join(tmpdir(), 'rove-child-terminal-'))
    const registry = managed && !executable ? await registryFixture(root) : undefined
    const image = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#467b71' } }).png().toBuffer()
    const requests: ModelRequest[] = []
    let spawned = false, forked = false, childTurns = 0, released = false
    let heldChild: ServerResponse | undefined
    const server = createServer(async (request, response) => {
      let text = ''; for await (const chunk of request) text += chunk
      const body = JSON.parse(text) as ModelRequest
      requests.push(body)
      const users = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content)).join('\n')
      if (users.includes('ONESHOT_TERMINAL_CHILD')) reply(response, 'Read-only child result.')
      else if (users.includes('CONTINUABLE_TERMINAL_CHILD')) {
        if (users.includes('HOLD_CHILD_FOR_CAPTURE') && !released) heldChild = response
        else reply(response, `Child terminal review ${++childTurns} complete.`)
      } else if ((!forked && users.includes('CREATE_TERMINAL_ONESHOT')) || !spawned) {
        const oneShot = spawned
        if (oneShot) forked = true; else spawned = true
        respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: oneShot ? 'fork' : 'spawn', type: 'function', function: {
          name: oneShot ? 'subagent_fork' : 'subagent', arguments: JSON.stringify({ description: oneShot ? 'Read-only review' : 'Terminal review', prompt: oneShot ? 'ONESHOT_TERMINAL_CHILD' : 'CONTINUABLE_TERMINAL_CHILD', ...(oneShot ? { run_in_background: false } : {}) }),
        } }] } }] })
      } else reply(response, 'Parent delegation complete.')
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'child-terminal-fixture', ROVE_BASE_URL: `http://127.0.0.1:${port}`, ROVE_API_KEY: '', ROVE_IMAGE_INPUT: vision ? '1' : '0' }
    for (const key of ['ELECTRON_RUN_AS_NODE', 'ROVE_SESSION_ID', 'ROVE_RUNTIME_DIR', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_PLUGIN_DEV', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH']) delete env[key]
    if (registry) env.ROVE_RUNTIME_DIR = registry.runtime
    let app: ElectronApplication | undefined
    let applicationPath = resolve('apps/desktop'), diagnostics = ''
    const errors: string[] = []
    const launch = async () => {
      app = await electron.launch({ executablePath: executable ?? require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'profile')}`, ...(executable ? [] : [applicationPath])], chromiumSandbox: executable ? true : undefined, cwd: managed ? root : undefined, env })
      app.process().stderr?.on('data', data => { diagnostics += data })
      const page = await app.firstWindow()
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await waitForNativeStartup(page, 60000)
      await expect(input(page)).toBeVisible()
      if (registry) applicationPath = join(root, 'profile/profiles/desktop/node_modules/@rove/desktop')
      return page
    }
    try {
      let page = await launch()
      await normalTranscript(page)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const terminalId = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      await page.evaluate(id => window.rove.terminal.write(id, "printf '\\033[2J\\033[HE_CHILD_TERMINAL\\n'\n"), terminalId)
      await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), terminalId)).text).toMatch(/^E_CHILD_TERMINAL/)
      await send(page, 'START_TERMINAL_CHILD')
      await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Parent delegation complete.')
      await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await expect(captures(page).locator('article')).toHaveCount(1)
      await input(page).fill('PARENT_DRAFT_KEPT')
      await openChild(page)
      await expect(captures(page)).toHaveCount(0)
      // Delay the real capture reply while navigating to the parent.
      await app!.evaluate(({ ipcMain }) => {
        const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
        const original = handlers.get('rove:terminal:capture')!
        ipcMain.removeHandler('rove:terminal:capture')
        ipcMain.handle('rove:terminal:capture', async (...args) => {
          ipcMain.removeHandler('rove:terminal:capture'); ipcMain.handle('rove:terminal:capture', original)
          const result = await original(...args)
          await new Promise<void>(resolve => { (globalThis as unknown as { releaseCapture: () => void }).releaseCapture = resolve })
          return result
        })
      })
      await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
      await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { releaseCapture?: () => void }).releaseCapture)).toBe('function')
      await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
      await app!.evaluate(() => (globalThis as unknown as { releaseCapture: () => void }).releaseCapture())
      await expect(captures(page).locator('article')).toHaveCount(1)
      await expect(input(page)).toHaveText('PARENT_DRAFT_KEPT')
      await openChild(page)
      await expect(captures(page).locator('article')).toHaveCount(1)
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles({ name: 'child-context.png', mimeType: 'image/png', buffer: image })
      if (!vision) {
        const before = requests.length
        await send(page, 'REFUSED_CHILD_CONTEXT')
        await expect(page.getByRole('alert').filter({ hasText: 'does not support image input' })).toBeVisible()
        await expect(input(page)).toHaveText('REFUSED_CHILD_CONTEXT')
        await expect(captures(page).locator('article')).toHaveCount(1)
        await expect(page.getByRole('group', { name: 'Pending attachments' }).getByRole('img', { name: 'child-context.png' })).toBeVisible()
        expect(requests).toHaveLength(before)
        await page.getByRole('button', { name: 'Remove image child-context.png', exact: true }).click()
        await send(page, 'RETRY_CHILD_CONTEXT')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child terminal review 2 complete.')
        await expect(captures(page)).toHaveCount(0)
      } else {
        await send(page, 'MIXED_CHILD_CONTEXT')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child terminal review 2 complete.')
        await expect(captures(page)).toHaveCount(0)
        await expect(input(page)).toBeEmpty()
        const mixed = requests.find(body => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('MIXED_CHILD_CONTEXT')))!
        expect(JSON.stringify(mixed)).toContain('E_CHILD_TERMINAL')
        expect(JSON.stringify(mixed)).toContain(`data:image/png;base64,${image.toString('base64')}`)
        expect(JSON.stringify(mixed)).not.toContain('PARENT_DRAFT_KEPT')
        // Select real cells; a capture-only message must not invent user text.
        const screen = (await page.locator('.xterm-screen').boundingBox())!
        const snapshot = await page.evaluate(id => window.rove.terminal.capture(id), terminalId)
        await page.mouse.move(screen.x + 1, screen.y + 7); await page.mouse.down()
        await page.mouse.move(screen.x + screen.width * 7 / snapshot.cols, screen.y + 7, { steps: 6 }); await page.mouse.up()
        await page.getByRole('button', { name: 'Attach selection', exact: true }).click()
        await expect(captures(page).locator('article')).toHaveCount(1)
        await send(page, '')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Child terminal review 3 complete.')
        await expect(captures(page)).toHaveCount(0)
        await send(page, 'HOLD_CHILD_FOR_CAPTURE')
        await expect.poll(() => Boolean(heldChild)).toBe(true)
        await page.locator('.terminal-commands summary').click()
        await page.getByRole('listitem').filter({ hasText: "printf '\\033" }).getByRole('button', { name: 'Attach command', exact: true }).first().click()
        await input(page).fill('QUEUED_CHILD_CONTEXT')
        await page.getByRole('button', { name: 'Queue message', exact: true }).click()
        await expect(captures(page)).toHaveCount(0)
        await expect(input(page)).toBeEmpty()
        await expect(page.locator('[data-queue-dock]')).toContainText('QUEUED_CHILD_CONTEXT')
        const dock = page.locator('[data-queue-dock]')
        await dock.getByRole('button', { name: 'Edit queued message', exact: true }).click()
        await dock.getByRole('textbox', { name: 'Edit queued message', exact: true }).fill('REVISED_QUEUED_CHILD_CONTEXT')
        await dock.getByRole('button', { name: 'Save queued message', exact: true }).click()
        await expect(dock).toContainText('REVISED_QUEUED_CHILD_CONTEXT')
        await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
        await input(page).fill('STEERED_CHILD_CONTEXT')
        await input(page).press('Control+Enter')
        await expect(captures(page)).toHaveCount(0)
        await expect(input(page)).toBeEmpty()
        released = true; reply(heldChild!, `Child terminal review ${++childTurns} complete.`)
        await expect.poll(() => requests.some(body => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('QUEUED_CHILD_CONTEXT')))).toBe(true)
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
        for (const marker of ['REVISED_QUEUED_CHILD_CONTEXT', 'STEERED_CHILD_CONTEXT']) {
          const request = requests.findLast(body => body.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes(marker)))!
          expect(JSON.stringify(request)).toContain('E_CHILD_TERMINAL')
        }
        await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
        await expect(input(page)).toHaveText('PARENT_DRAFT_KEPT')
        await expect(captures(page).locator('article')).toHaveCount(1)
        await captures(page).getByRole('button', { name: /Remove terminal context/ }).click()
        await send(page, 'CREATE_TERMINAL_ONESHOT')
        await expect.poll(async () => (await page.evaluate(() => window.rove.state())).agentBusy).toBe(false)
        await openChild(page, 'Read-only review')
        await expect(page.getByText('One-shot subagent record', { exact: true })).toBeVisible()
        await expect(input(page)).toHaveCount(0)
        await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
        await expect(page.getByRole('alert').filter({ hasText: 'One-shot subagent records cannot accept terminal context' })).toBeVisible()
        await page.getByRole('button', { name: 'Back to parent', exact: true }).click()
        await app!.close(); app = undefined
        page = await launch()
        const before = requests.length
        await openChild(page)
        await expect(page.getByLabel('Task history').getByRole('article', { name: /Terminal context from/ })).toHaveCount(4)
        expect(requests).toHaveLength(before)
        await page.getByRole('button', { name: 'Attach screen', exact: true }).click()
        const beforeTurns = childTurns
        await send(page, 'COLD_CHILD_CONTEXT')
        await expect(page.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText(`Child terminal review ${beforeTurns + 1} complete.`)
        await expect(captures(page)).toHaveCount(0)
        await mkdir('.artifacts/child-terminal', { recursive: true })
        await page.screenshot({ path: `.artifacts/child-terminal/history-${executable ? 'packaged' : managed ? 'installed' : 'source'}.png` })
      }
      expect(errors).toEqual([])
    } finally {
      if (test.info().status !== test.info().expectedStatus) console.error(diagnostics, errors)
      try { await app?.close() } finally {
        server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
        await registry?.close(); await rm(root, { recursive: true, force: true })
      }
    }
  })
}
