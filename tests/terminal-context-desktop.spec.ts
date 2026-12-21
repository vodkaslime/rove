import { terminalAction, paneAction } from './workbench-actions.js'
import { selectConversation } from './conversation.js'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { respondCompletion } from './model-fixture.js'
import { pluginAction } from './plugin-panel.js'
import { normalTranscript } from './conversation.js'
import { waitForNativeStartup } from './native-startup.js'

const require = createRequire(resolve('apps/desktop/package.json'))

test('delayed captures stay with the initiating conversation and unconfigured sessions retain bounded drafts', async () => {
  test.skip(process.platform === 'win32', 'The PTY fixture uses a POSIX shell')
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-drafts-'))
  let app: ElectronApplication | undefined
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/sh', ROVE_WORKSPACE: root, ROVE_MODEL: '' }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR
  try {
    app = await electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
    const page = await app.firstWindow()
    await waitForNativeStartup(page)
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await page.evaluate(id => window.rove.terminal.write(id, "PS1=''; printf '\\033[2J\\033[Hdraft-context\\n'\n"), id)
    await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), id)).text).toMatch(/^draft-context/)
    const sessionA = await page.evaluate(async () => (await window.rove.state()).sessionId)
    // Hold one real Host response while the user switches conversations.
    await app.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers
      const original = handlers.get('rove:terminal:capture')!
      ipcMain.removeHandler('rove:terminal:capture')
      ipcMain.handle('rove:terminal:capture', async (...args) => {
        ipcMain.removeHandler('rove:terminal:capture')
        ipcMain.handle('rove:terminal:capture', original)
        const result = await original(...args)
        await new Promise<void>(resolve => { (globalThis as unknown as { releaseCapture: () => void }).releaseCapture = resolve })
        return result
      })
    })
    await terminalAction(page, 'Attach screen')
    await expect.poll(() => app!.evaluate(() => typeof (globalThis as unknown as { releaseCapture?: () => void }).releaseCapture)).toBe('function')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).sessionId)).not.toBe(sessionA)
    await app.evaluate(() => (globalThis as unknown as { releaseCapture: () => void }).releaseCapture())
    await expect(page.getByRole('button', { name: /^Terminal actions for / }).first()).toBeEnabled()
    const attached = page.getByLabel('Attached terminal context')
    await expect(attached).toHaveCount(0)
    await selectConversation(page, sessionA)
    await expect(attached.locator('article')).toHaveCount(1)
    for (let count = 2; count <= 4; count++) {
      await terminalAction(page, 'Attach screen')
      await expect(attached.locator('article')).toHaveCount(count)
    }
    await terminalAction(page, 'Attach screen')
    await expect(page.getByRole('alert')).toContainText('maximum four')
    await expect(attached.locator('article')).toHaveCount(4)
    await expect(page.getByLabel('Message to agent')).toHaveAttribute('contenteditable', 'false')
    await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeDisabled()
    const refusal = await page.evaluate(async ({ id, sessionA }) => {
      try { await window.rove.agent.submit('Explain this terminal output', sessionA, 'queue', 'unconfigured-capture', [await window.rove.terminal.capture(id)]); return '' }
      catch (error) { return String(error) }
    }, { id, sessionA })
    expect(refusal).toContain('select a model for this session')
    await expect(attached.locator('article')).toHaveCount(4)
    await attached.getByRole('button', { name: /Remove terminal context/ }).first().click()
    await expect(attached.locator('article')).toHaveCount(3)
    expect((await page.evaluate(async () => (await window.rove.state()).events)).some(event => event.type === 'agent/context')).toBe(false)
  } finally {
    try { await app?.close() } finally { await rm(root, { recursive: true, force: true }) }
  }
})

test('terminal selection and screen captures stay with their conversation, reach the model, drive a live plugin and replay after restart', async () => {
  test.skip(process.platform === 'win32', 'The PTY fixture uses a POSIX shell')
  test.setTimeout(90000)
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-context-desktop-'))
  let app: ElectronApplication | undefined
  let requests = 0, watchedId = ''
  let firstRequest = ''
  const fixtureErrors: string[] = []
  const server = createServer(async (request, response) => {
    try {
      let body = ''; for await (const chunk of request) body += chunk
      const payload = JSON.parse(body)
      requests++
      let call: { name: string; arguments: string } | undefined
      if (requests === 1) {
        firstRequest = body
        expect(body).toContain('E_WIDGET')
        call = { name: 'terminal_sessions', arguments: '{}' }
      }
      if (requests === 2) {
        const list = JSON.parse(payload.messages.findLast((message: { role: string }) => message.role === 'tool').content)
        watchedId = list.find((entry: { name: string }) => entry.name === 'Build terminal').id
        call = { name: 'terminal_screen', arguments: JSON.stringify({ id: watchedId }) }
      }
      if (requests === 3) {
        const capture = JSON.parse(payload.messages.findLast((message: { role: string }) => message.role === 'tool').content)
        expect(capture.text).toContain('E_WIDGET')
        expect(capture.terminal.id).toBe(watchedId)
        if (process.platform === 'linux') expect(capture.terminal.observedDirectory?.path).toBe(root)
        const host = `return { inject: ['terminal', 'moduleViews'], async apply(ctx) {
          let alive = true;
          ctx.effect(() => () => { alive = false; ctx.moduleViews.remove('build-watch'); });
          const update = async () => {
            let text = 'Terminal closed';
            if (ctx.terminal.listSessions().some(item => item.id === ${JSON.stringify(watchedId)})) {
              const screen = await ctx.terminal.readSession(${JSON.stringify(watchedId)});
              text = /^recovery-confirmed$/m.test(screen.text) ? 'Build recovered' : 'Build failed';
            }
            if (alive) ctx.moduleViews.publish({ module: 'build-watch', title: 'Build watch', text, values: {} });
          };
          ctx.on('terminal/change', async event => { if (event.id === ${JSON.stringify(watchedId)}) await update(); });
          await update();
        } }`
        call = { name: 'cordis_define', arguments: JSON.stringify({ plugin: { kind: 'new', idPrefix: 'watch' }, name: 'build-watch', purpose: 'Observe the user build terminal', code: { host } }) }
      }
      if (requests === 4) {
        const receipt = /^Defined ([a-z0-9-]+)\/([a-z0-9-]+)/.exec(payload.messages.findLast((message: { role: string }) => message.role === 'tool').content)
        if (!receipt) throw new Error('Expected a plugin definition receipt')
        call = { name: 'cordis_run', arguments: JSON.stringify({ pluginId: receipt[1], packageId: receipt[2], mode: 'run' }) }
      }
      respondCompletion(response, { choices: [{ message: call ? { tool_calls: [{ id: `context-${requests}`, type: 'function', function: call }] } : { content: 'Watching your build terminal.' } }] })
    } catch (error) {
      fixtureErrors.push(String(error))
      respondCompletion(response, { choices: [{ message: { content: 'Fixture failed.' } }] })
    }
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('Model fixture did not start')
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)), SHELL: '/bin/bash', ROVE_WORKSPACE: root, ROVE_MODEL: 'terminal-fixture', ROVE_BASE_URL: `http://127.0.0.1:${address.port}` }
  delete env.ELECTRON_RUN_AS_NODE; delete env.ROVE_SESSION_ID; delete env.ROVE_RUNTIME_DIR
  const launch = () => electron.launch({ executablePath: require('electron'), args: ['--disable-gpu', `--user-data-dir=${join(root, 'data')}`, resolve('apps/desktop')], env })
  try {
    app = await launch()
    let page = await app.firstWindow()
    await waitForNativeStartup(page)
    await normalTranscript(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
    const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
    await paneAction(page, 'Terminal 1', 'Rename')
    await page.getByLabel('Terminal name', { exact: true }).fill('Build terminal')
    await page.getByRole('button', { name: 'Save name', exact: true }).click()
    await page.evaluate(id => window.rove.terminal.write(id, "PS1=''; printf '\\033[2J\\033[Hbuild failed: E_WIDGET\\n'\n"), id)
    await expect.poll(async () => (await page.evaluate(id => window.rove.terminal.capture(id), id)).text).toMatch(/^build failed: E_WIDGET/)
    await expect.poll(async () => (await page.evaluate(() => window.rove.terminal.list()))[0]?.name).toBe('Build terminal')
    const sessionA = await page.evaluate(async () => (await window.rove.state()).sessionId)

    // Select real rendered cells rather than passing fabricated selection text.
    const screen = (await page.locator('.xterm-screen').boundingBox())!
    const capture = await page.evaluate(id => window.rove.terminal.capture(id), id)
    await page.mouse.move(screen.x + 1, screen.y + 7)
    await page.mouse.down()
    await page.mouse.move(screen.x + screen.width * 5 / capture.cols, screen.y + 7, { steps: 6 })
    await page.mouse.up()
    await expect(page.getByRole('button', { name: 'Attach selection', exact: true })).toBeEnabled()
    await page.getByRole('button', { name: 'Attach selection', exact: true }).click()
    const attached = page.locator('[aria-label="Attached terminal context"]')
    await expect(attached.locator('article')).toHaveCount(1)
    await attached.getByText('Preview captured text', { exact: true }).click()
    await expect(attached.locator('pre')).toHaveText('build')
    await terminalAction(page, 'Attach screen')
    await expect(attached.locator('article')).toHaveCount(2)
    await page.getByLabel('Message to agent').fill('Investigate this build and create a live status panel.')
    await page.getByRole('button', { name: 'New conversation', exact: true }).click()
    await expect(attached).toHaveCount(0)
    await expect(page.getByLabel('Message to agent')).toHaveJSProperty('textContent', '')
    const sessionB = await page.evaluate(async () => (await window.rove.state()).sessionId)
    expect(sessionB).not.toBe(sessionA)
    await terminalAction(page, 'Attach screen')
    await expect(attached.locator('article')).toHaveCount(1)
    await selectConversation(page, sessionA)
    await expect(attached.locator('article')).toHaveCount(2)
    await expect(page.getByLabel('Message to agent')).toHaveJSProperty('textContent', 'Investigate this build and create a live status panel.')
    await attached.getByRole('button', { name: 'Remove terminal context from Build terminal' }).first().click()
    expect(requests).toBe(0)
    await page.getByRole('button', { name: 'Run task', exact: true }).click()
    try { await expect(page.getByRole('button', { name: 'Run task', exact: true })).toBeVisible() }
    catch (error) {
      console.error({ requests, fixtureErrors, errors }, await page.evaluate(async () => {
        const state = await window.rove.state()
        return { agent: state.agent, actions: state.events.filter(event => event.type === 'agent/action').slice(-4), text: document.body.innerText.slice(-2500) }
      }))
      throw error
    }
    expect(fixtureErrors).toEqual([])
    await expect.poll(() => requests).toBe(5)
    expect(watchedId).toBe(id)
    expect(firstRequest).toContain('Build terminal')
    await expect(attached).toHaveCount(0)
    await expect(page.getByLabel('Message to agent')).toHaveJSProperty('textContent', '')
    const panel = page.getByRole('region', { name: 'Build watch view', exact: true })
    await expect(panel).toContainText('Build failed')
    await page.evaluate(id => window.rove.terminal.write(id, "printf '\\033[2J\\033[Hrecovery-confirmed\\n'\n"), id)
    await expect(panel).toContainText('Build recovered')
    const history = page.getByLabel('Task history')
    const historical = history.getByRole('article', { name: 'Terminal context from Build terminal' })
    await historical.getByText('Preview captured text', { exact: true }).click()
    await expect(historical.locator('pre')).toContainText('E_WIDGET')
    await expect(historical.locator('pre')).not.toContainText('recovery-confirmed')
    await mkdir('.artifacts/ui-redesign', { recursive: true })
    await page.screenshot({ path: '.artifacts/ui-redesign/rove-terminal-context.png' })
    await page.getByRole('button', { name: 'Close Build terminal', exact: true }).click()
    await expect(panel).toContainText('Terminal closed')
    await expect.poll(() => page.evaluate(() => window.rove.terminal.list())).toEqual([])
    await pluginAction(page, 'build-watch', 'Stop')
    await expect(panel).toContainText('Build watch is not available')
    await expect.poll(async () => (await page.evaluate(() => window.rove.state())).plugins.find(plugin => plugin.name === 'build-watch')?.latestRun?.status).toBe('stopped')
    await expect.poll(() => page.evaluate(async () => (await window.rove.state()).views.length)).toBe(0)
    await selectConversation(page, sessionB)
    await expect(attached.locator('article')).toHaveCount(1)
    await selectConversation(page, sessionA)
    await expect(attached).toHaveCount(0)
    await app.close(); app = undefined
    env.ROVE_SESSION_ID = sessionA
    app = await launch(); page = await app.firstWindow()
    await waitForNativeStartup(page)
    await expect(page.getByLabel('Task history').getByRole('article', { name: 'Terminal context from Build terminal' })).toBeVisible()
    const saved = await page.evaluate(async () => (await window.rove.state()).events.filter(event => event.type === 'agent/context' && (event.data.message as any)?.source?.plugin === 'rove-terminal-context'))
    expect(saved).toHaveLength(1)
    expect(String(saved[0]?.data.text)).toContain('E_WIDGET')
    await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.list()).some(terminal => terminal.id === id), id)).toBe(false)
    expect(errors).toEqual([])
    expect(fixtureErrors).toEqual([])
  } finally {
    try { await app?.close() } finally {
      server.closeAllConnections(); await new Promise<void>(done => server.close(() => done()))
      await rm(root, { recursive: true, force: true })
    }
  }
})
