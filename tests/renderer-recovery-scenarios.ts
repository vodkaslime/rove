import { test, expect, type ElectronApplication } from '@playwright/test'
import type { ServerResponse } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { normalTranscript } from './conversation.js'
import { planningReply, planningTool, type PlanningRequest } from './planning-fixture.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const read = (path: string) => readFile(path, 'utf8').catch(() => '')
function gone(pid: number) {
  try { process.kill(pid, 0); return false }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error }
}

/** Playwright retains a crashed Page; inspect the recovered native WebContents. */
export function recoveredPage<T>(app: ElectronApplication, source: string): Promise<T> {
  return app.evaluate(({ BrowserWindow }, code) => {
    const contents = BrowserWindow.getAllWindows()[0]!.webContents
    if (contents.isCrashed() || contents.isLoadingMainFrame()) throw new Error('The native page is still recovering')
    return contents.executeJavaScript(code)
  }, source)
}

/** Kill the actual renderer without involving the machine's core-dump handler. */
export async function killRenderer(app: ElectronApplication, automatic = false) {
  const result = await app.evaluate(async ({ BrowserWindow }, reloads) => {
    const contents = BrowserWindow.getAllWindows()[0]!.webContents
    const id = contents.id, pid = contents.getOSProcessId()
    const reloaded = reloads ? new Promise<void>(resolve => contents.once('did-finish-load', () => resolve())) : undefined
    const gone = new Promise<{ reason: string; exitCode: number }>(resolve => contents.once('render-process-gone', (_, details) => resolve(details)))
    process.kill(pid, 'SIGKILL')
    const result = { id, pid, ...await gone }
    await reloaded
    return result
  }, automatic)
  expect(result.reason).toBe('killed')
  return result
}

async function snapshot(app: ElectronApplication) {
  return recoveredPage<{ sessionId: string; busy: boolean; draft: string | null; pending: string; captures: string; body: string; terminals: string[] }>(app, `(async () => {
    const state = await window.rove.state();
    return { sessionId: state.sessionId, busy: state.agentBusy,
      draft: document.querySelector('[role="textbox"][aria-label="Message to agent"]')?.textContent ?? null,
      pending: document.querySelector('[role="group"][aria-label="Pending attachments"]')?.textContent ?? '',
      captures: document.querySelector('[aria-label="Attached terminal context"]')?.textContent ?? '',
      body: document.body.innerText,
      terminals: [...document.querySelectorAll('.terminal-session[data-phase="ready"]')].map(row => row.dataset.terminalId) };
  })()`).catch(() => undefined)
}

async function screenshot(app: ElectronApplication, path: string) {
  const bytes = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.webContents.capturePage()).toPNG().toString('base64'))
  await mkdir('.artifacts/renderer-recovery', { recursive: true })
  await writeFile(path, Buffer.from(bytes, 'base64'))
}

/** Crash recovery uses the same original Host, live processes and canonical input. */
export function rendererRecoveryScenarios(managed: boolean, executable?: string) {
  const mode = executable ? 'packaged' : managed ? 'installed' : 'source'
  test('automatic renderer recovery retains an active Agent, owned shells, unsaved layout and exact attachment drafts without resubmission', async () => {
    test.setTimeout(managed ? 300000 : 150000)
    test.skip(process.platform === 'win32', 'This process/state qualification uses Bash')
    const requests: PlanningRequest[] = []
    let held: ServerResponse | undefined, sessionId = '', directory = ''
    const f = await attachmentFixture(managed, (body, response) => {
      requests.push(body as PlanningRequest)
      if (requests.length === 1) planningTool(response, 'terminal_open', { type: 'shell' })
      else if (requests.length === 2) {
        sessionId = String(body.messages.findLast(row => row.role === 'tool')!.content).match(/started terminal session (\S+)/)![1]!
        planningTool(response, 'terminal_send', { sessionId, text: `export ROVE_RECOVERY=retained; cd ${quote(directory)}; printf '%s|%s|%s' "$$" "$ROVE_RECOVERY" "$PWD" > agent-before` })
      } else if (requests.length === 3) held = response
      else if (requests.length === 4) planningTool(response, 'terminal_send', { sessionId, text: `printf '%s|%s|%s' "$$" "$ROVE_RECOVERY" "$PWD" > agent-after` })
      else planningReply(response, 'Restored input received once.')
    }, executable)
    f.env.SHELL = '/bin/bash'; f.env.ROVE_IMAGE_INPUT = '1'
    directory = join(f.root, 'work'); await mkdir(directory)
    const hostPidFile = join(f.root, 'host.pid'), hostPlugin = join(f.root, 'host-pid.mjs')
    await writeFile(hostPlugin, `import { writeFileSync } from 'node:fs'; export function apply() { writeFileSync(${JSON.stringify(hostPidFile)}, String(process.pid)) }`)
    f.env.ROVE_PLUGIN_CONFIG = join(f.root, 'plugins.yml')
    await writeFile(f.env.ROVE_PLUGIN_CONFIG, JSON.stringify([{ id: 'recovery-host', name: hostPlugin }]))
    const binary = Buffer.from([0, 255, 42, 13, 10, 128])
    try {
      let page = await f.launch()
      if (managed && !executable) {
        await f.stop(); page = await f.launch()
        expect(await f.app.evaluate(({ app }) => app.getAppPath())).toContain(join(f.root, 'profile/profiles/desktop'))
      }
      await normalTranscript(page)
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const visible = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: visible,
        command: `export ROVE_VISIBLE=kept; cd ${quote(directory)}; printf '%s|%s|%s' "$$" "$ROVE_VISIBLE" "$PWD" > visible-before; printf '\\122ECOVERY_CAPTURE\\n'\n` })
      await expect.poll(() => read(join(directory, 'visible-before'))).toContain('|kept|')
      const before = await read(join(directory, 'visible-before'))
      await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(page.locator('.terminal-session[data-phase="ready"]')).toHaveCount(2)
      const terminals = await page.locator('.terminal-session').evaluateAll(rows => rows.map(row => row.getAttribute('data-terminal-id')!))
      await page.getByRole('button', { name: /^Access mode, current:/ }).click()
      await page.getByRole('menuitem', { name: 'Full access', exact: true }).click()
      await page.getByRole('dialog').getByRole('checkbox').check()
      await page.getByRole('button', { name: 'Enable Full access', exact: true }).click()
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Open a terminal and retain its state.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => Boolean(held)).toBe(true)
      const agentBefore = await read(join(directory, 'agent-before'))
      expect(agentBefore).toContain(`|retained|${directory}`)
      const owner = (await page.evaluate(() => window.rove.state())).sessionId
      const hostPid = Number(await read(hostPidFile))
      await page.locator(`[data-terminal-id="${visible}"]`).getByRole('button', { name: 'Attach screen', exact: true }).click()
      await page.getByLabel('Choose images or files', { exact: true }).setInputFiles([
        { name: 'recovery.png', mimeType: 'image/png', buffer: f.image },
        { name: 'recovery.bin', mimeType: 'application/octet-stream', buffer: binary },
      ])
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Keep this unsent recovery draft.')
      await expect(page.getByRole('status').filter({ hasText: 'Attachments saved on this device' })).toBeVisible()
      const crashed = await killRenderer(f.app, true)
      await expect.poll(() => snapshot(f.app)).toMatchObject({ sessionId: owner, busy: true,
        draft: 'Keep this unsent recovery draft.', pending: expect.stringContaining('recovery.bin'),
        captures: expect.stringContaining('RECOVERY_CAPTURE'), terminals })
      const recovered = await f.app.evaluate(({ BrowserWindow }) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents
        return { id: contents.id, pid: contents.getOSProcessId() }
      })
      expect(recovered.id).toBe(crashed.id); expect(recovered.pid).not.toBe(crashed.pid)
      expect(await read(hostPidFile)).toBe(String(hostPid)); expect(gone(hostPid)).toBe(false)
      expect(requests).toHaveLength(3)
      await recoveredPage(f.app, `window.rove.terminal.write(${JSON.stringify(visible)}, ${JSON.stringify(`printf '%s|%s|%s' "$$" "$ROVE_VISIBLE" "$PWD" > visible-after\n`)})`)
      await expect.poll(() => read(join(directory, 'visible-after'))).toBe(before)
      planningReply(held!, 'The original Agent request completed after recovery.')
      await expect.poll(() => snapshot(f.app)).toMatchObject({ busy: false, body: expect.stringContaining('The original Agent request completed after recovery.') })
      expect(requests).toHaveLength(3)
      await recoveredPage(f.app, `document.querySelector('button[aria-label="Run task"]').click()`)
      await expect.poll(() => snapshot(f.app)).toMatchObject({ busy: false, pending: '', body: expect.stringContaining('Restored input received once.') })
      expect(requests).toHaveLength(5)
      expect(await read(join(directory, 'agent-after'))).toBe(agentBefore)
      const submitted = JSON.stringify(requests[3])
      expect(submitted).toContain('Keep this unsent recovery draft.')
      expect(submitted).toContain('data:image/png;base64,')
      expect(submitted).toContain('RECOVERY_CAPTURE')
      const users = requests[3]!.messages.filter(row => row.role === 'user').map(row => typeof row.content === 'string' ? row.content : (row.content as Array<{ text?: string }>).map(part => part.text ?? '').join('\n')).join('\n')
      const paths = [...users.matchAll(/saved at ("(?:[^"\\]|\\.)*")/g)].map(match => JSON.parse(match[1]!) as string)
      expect((await Promise.all(paths.map(path => readFile(path)))).some(bytes => bytes.equals(binary))).toBe(true)
      await screenshot(f.app, `.artifacts/renderer-recovery/${mode}-restored.png`)
      await f.stop()
      expect(gone(Number(before.split('|')[0]))).toBe(true)
      expect(gone(Number(agentBefore.split('|')[0]))).toBe(true)
      expect(gone(hostPid)).toBe(true)
      const reopened = await f.launch()
      await expect(reopened.locator('[data-chat-flow-kind="assistant-step"]').last()).toContainText('Restored input received once.')
      expect((await reopened.evaluate(() => window.rove.state())).sessionId).toBe(owner)
      expect(requests).toHaveLength(5)
    } finally { if (held && !held.writableEnded) held.end(); await f.close() }
  })

  test('repeated renderer failures require a native choice and preserve processes through explicit reload until quit', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    test.skip(process.platform === 'win32', 'This qualification observes POSIX process ownership')
    const f = await attachmentFixture(managed, (_, response) => response.writeHead(500).end(), executable)
    f.env.SHELL = '/bin/bash'
    try {
      let page = await f.launch()
      if (managed && !executable) {
        await f.stop(); page = await f.launch()
        expect(await f.app.evaluate(({ app }) => app.getAppPath())).toContain(join(f.root, 'profile/profiles/desktop'))
      }
      await expect(page.locator('.terminal-session')).toHaveAttribute('data-phase', 'ready')
      const id = (await page.locator('.terminal-session').getAttribute('data-terminal-id'))!
      const proof = join(f.root, 'retained.pid')
      await page.evaluate(({ id, path }) => window.rove.terminal.write(id, `printf '%s' "$$" > '${path}'\n`), { id, path: proof })
      await expect.poll(() => read(proof)).toMatch(/^\d+$/)
      const pid = Number(await read(proof))
      await f.app.evaluate(({ dialog }) => {
        const state = globalThis as typeof globalThis & { recoveryDialogs: unknown[]; answerRecovery?: (value: { response: number; checkboxChecked: boolean }) => void }
        state.recoveryDialogs = []
        Object.defineProperty(dialog, 'showMessageBox', { value: (...args: unknown[]) => new Promise(resolve => {
          state.recoveryDialogs.push(args.at(-1)); state.answerRecovery = resolve
        }) })
      })
      const dialogCount = () => f.app.evaluate(() => (globalThis as typeof globalThis & { recoveryDialogs: unknown[] }).recoveryDialogs.length)
      const answer = (response: number) => f.app.evaluate((_, value) => (globalThis as typeof globalThis & { answerRecovery: (value: { response: number; checkboxChecked: boolean }) => void }).answerRecovery({ response: value, checkboxChecked: false }), response)
      await killRenderer(f.app, true)
      await expect.poll(() => snapshot(f.app)).toMatchObject({ terminals: [id] })
      expect(await dialogCount()).toBe(0)
      await killRenderer(f.app)
      await expect.poll(dialogCount).toBe(1)
      expect(await f.app.evaluate(() => (globalThis as typeof globalThis & { recoveryDialogs: unknown[] }).recoveryDialogs[0])).toMatchObject({
        title: 'Rove interface stopped', buttons: ['Reload interface', 'Keep window open', 'Quit Rove'], detail: expect.stringContaining('Existing terminals and tasks are kept open'),
      })
      expect(gone(pid)).toBe(false)
      await answer(1)
      expect(await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.isCrashed())).toBe(true)
      await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.reload())
      await expect.poll(() => snapshot(f.app)).toMatchObject({ terminals: [id] })
      await killRenderer(f.app)
      await expect.poll(dialogCount).toBe(2)
      await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.reload())
      await expect.poll(() => snapshot(f.app)).toMatchObject({ terminals: [id] })
      const manuallyReloaded = await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getOSProcessId())
      await answer(0)
      expect(await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getOSProcessId())).toBe(manuallyReloaded)
      await killRenderer(f.app)
      await expect.poll(dialogCount).toBe(3)
      await answer(0)
      await expect.poll(() => snapshot(f.app)).toMatchObject({ terminals: [id] })
      expect(gone(pid)).toBe(false)
      await killRenderer(f.app)
      await expect.poll(dialogCount).toBe(4)
      const closed = f.app.waitForEvent('close')
      await answer(2)
      await closed
      await expect.poll(() => gone(pid)).toBe(true)
    } finally { await f.close() }
  })

  test('an Agent can finish while the renderer is absent and its result reconnects without another model request', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    let response: ServerResponse | undefined, requests = 0
    const f = await attachmentFixture(managed, (_, reply) => { requests++; response = reply }, executable)
    const completed = join(f.root, 'completed'), hostPidFile = join(f.root, 'host.pid'), plugin = join(f.root, 'completion.mjs')
    await writeFile(plugin, `import { writeFileSync } from 'node:fs'; export function apply(ctx) {
      writeFileSync(${JSON.stringify(hostPidFile)}, String(process.pid));
      ctx.on('session/event', (_session, event) => { if (event.type === 'turn/end') writeFileSync(${JSON.stringify(completed)}, 'completed') });
    }`)
    f.env.ROVE_PLUGIN_CONFIG = join(f.root, 'plugins.yml')
    await writeFile(f.env.ROVE_PLUGIN_CONFIG, JSON.stringify([{ id: 'recovery-completion', name: plugin }]))
    try {
      let page = await f.launch()
      if (managed && !executable) {
        await f.stop(); page = await f.launch()
        expect(await f.app.evaluate(({ app }) => app.getAppPath())).toContain(join(f.root, 'profile/profiles/desktop'))
      }
      await normalTranscript(page)
      await page.getByRole('textbox', { name: 'Message to agent' }).fill('Finish while the interface is unavailable.')
      await page.getByRole('button', { name: 'Run task', exact: true }).click()
      await expect.poll(() => requests).toBe(1)
      const hostPid = Number(await read(hostPidFile))
      await f.app.evaluate(({ BrowserWindow }) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents
        const reload = contents.reload.bind(contents)
        Object.defineProperty(contents, 'reload', { value: () => {
          Object.assign(globalThis, { resumeRecovery: reload })
        } })
      })
      await killRenderer(f.app)
      await expect.poll(() => f.app.evaluate(() => typeof (globalThis as typeof globalThis & { resumeRecovery?: () => void }).resumeRecovery)).toBe('function')
      planningReply(response!, 'Completed while the interface was unavailable.')
      await expect.poll(() => read(completed)).toBe('completed')
      expect(gone(hostPid)).toBe(false)
      expect(await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.isCrashed())).toBe(true)
      await f.app.evaluate(() => (globalThis as typeof globalThis & { resumeRecovery: () => void }).resumeRecovery())
      await expect.poll(() => snapshot(f.app)).toMatchObject({ busy: false, body: expect.stringContaining('Completed while the interface was unavailable.') })
      expect(requests).toBe(1)
    } finally { if (response && !response.writableEnded) response.end(); await f.close() }
  })
}
