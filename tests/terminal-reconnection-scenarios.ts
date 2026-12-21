import { test, expect, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentFixture } from './attachment-scenarios.js'
import { terminalAllocationFixture } from './terminal-allocation-fixture.js'

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
const read = (path: string) => readFile(path, 'utf8').catch(() => '')
const ready = (page: Page) => page.locator('.terminal-session[data-phase="ready"]')
const pane = (page: Page, id: string) => page.locator(`[data-terminal-id="${id}"]`)

/** Real PTYs and original desktop pipes exercise page-independent terminal ownership. */
export function terminalReconnectionScenarios(managed: boolean, executable?: string) {
  test('reload retains pending allocation and exited commands while explicit close cancels startup', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    test.skip(process.platform === 'win32', 'This workflow uses Bash shell integration')
    const f = await attachmentFixture(managed, (_, response) => response.writeHead(500).end(), executable)
    const gate = await terminalAllocationFixture(f.root)
    f.env.SHELL = '/bin/bash'; f.env.ROVE_PLUGIN_CONFIG = gate.config
    await writeFile(gate.allocation, 'hold')
    try {
      const page = await f.launch()
      await expect.poll(() => read(gate.allocation + '.entered')).toBe('entered')
      const pending = page.locator('.terminal-session[data-phase="starting"]')
      await expect(pending).toHaveCount(1)
      const id = (await pending.getAttribute('data-terminal-id'))!
      await page.reload()
      await expect(pending).toHaveAttribute('data-terminal-id', id)
      expect((await page.evaluate(directory => window.rove.terminal.list(directory), f.root)).map(row => row.id)).toEqual([id])
      await rm(gate.allocation)
      await expect(ready(page)).toHaveAttribute('data-terminal-id', id)

      await rm(gate.allocation + '.entered')
      await writeFile(gate.allocation, 'hold')
      await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect.poll(() => read(gate.allocation + '.entered')).toBe('entered')
      await expect(pending).toHaveCount(1)
      await pending.locator('.xterm-helper-textarea').focus()
      await page.getByRole('button', { name: 'Close terminal', exact: true }).click()
      await expect(page.locator('.terminal-session')).toHaveCount(1)
      await expect.poll(() => page.evaluate(directory => window.rove.terminal.list(directory), f.root)).toHaveLength(1)
      await rm(gate.allocation)

      await page.evaluate(id => window.rove.terminal.write(id, "printf '\\145xit-evidence\\n'\n"), id)
      await expect.poll(() => page.evaluate(id => window.rove.terminal.commands(id), id)).toEqual(expect.arrayContaining([expect.objectContaining({ status: 'completed' })]))
      const commands = await page.evaluate(id => window.rove.terminal.commands(id), id)
      await page.evaluate(id => window.rove.terminal.write(id, 'exit 7\n'), id)
      await expect(pane(page, id)).toHaveAttribute('data-phase', 'exited')
      await page.reload()
      await expect(pane(page, id)).toHaveAttribute('data-phase', 'exited')
      await expect(pane(page, id)).toContainText('Exited · code 7')
      await expect(pane(page, id).locator('.xterm-rows')).toContainText('exit-evidence')
      const restored = await page.evaluate(id => window.rove.terminal.commands(id), id)
      expect(restored).toEqual(expect.arrayContaining(commands))
      await pane(page, id).getByRole('button', { name: 'Restart shell', exact: true }).click()
      await expect(ready(page)).toHaveCount(1)
      expect(await ready(page).getAttribute('data-terminal-id')).not.toBe(id)
    } finally { await f.close() }
  })

  test('reload reconnects unsaved terminals with exact process state, gap output and retry', async () => {
    test.setTimeout(managed ? 240000 : 120000)
    test.skip(process.platform === 'win32', 'This workflow uses Bash process identity and environment')
    let requests = 0
    const f = await attachmentFixture(managed, (_, response) => { requests++; response.writeHead(500).end() }, executable)
    f.env.SHELL = '/bin/bash'
    try {
      let page = await f.launch()
      await expect(ready(page)).toHaveCount(1)
      const first = (await ready(page).getAttribute('data-terminal-id'))!
      const directory = join(f.root, 'working directory'); await mkdir(directory)
      const firstProof = join(f.root, 'first-proof'), secondProof = join(f.root, 'second-proof')
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id: first,
        command: `export ROVE_RECONNECT=retained; cd ${quote(directory)}; printf '%s|%s|%s' "$$" "$ROVE_RECONNECT" "$PWD" > ${quote(firstProof)}; printf '\\142efore-refresh\\n'\n` })
      await expect.poll(() => read(firstProof)).toContain(`|retained|${directory}`)
      const original = await read(firstProof)
      await page.getByRole('button', { name: 'Split right', exact: true }).click()
      await expect(ready(page)).toHaveCount(2)
      const second = (await ready(page).nth(1).getAttribute('data-terminal-id'))!
      await page.evaluate(({ id, path }) => window.rove.terminal.write(id, `export ROVE_SECOND=separate; printf '%s|%s' "$$" "$ROVE_SECOND" > '${path}'\n`), { id: second, path: secondProof })
      await expect.poll(() => read(secondProof)).toContain('|separate')
      const originalSecond = await read(secondProof)
      await expect.poll(() => page.evaluate(async directory => (await window.rove.layout.read(directory)).draft, f.root)).toContain('Terminal 2')
      expect((await page.evaluate(directory => window.rove.layout.read(directory), f.root)).layout).toBeNull()
      await installConnectionHook(f, first)
      await connectionMode(f, 'after')
      await page.reload()
      await expect.poll(() => hookHeld(f)).toBe(true)
      await page.evaluate(id => window.rove.terminal.write(id, "printf '\\144uring-reconnect-once\\n'\n"), first)
      await expect.poll(() => page.evaluate(async id => (await window.rove.terminal.capture(id)).text, first)).toContain('during-reconnect-once')
      await releaseConnection(f)
      await expect(ready(page)).toHaveCount(2)
      await expect(pane(page, first)).toBeVisible()
      await expect(pane(page, second)).toBeVisible()
      await expect(pane(page, first).locator('.xterm-rows')).toContainText('during-reconnect-once')
      expect((await pane(page, first).locator('.xterm-rows').innerText()).match(/during-reconnect-once/g)).toHaveLength(1)
      await page.evaluate(({ id, path }) => window.rove.terminal.write(id, `printf '%s|%s|%s' "$$" "$ROVE_RECONNECT" "$PWD" > '${path}'\n`), { id: first, path: `${firstProof}-after` })
      await expect.poll(() => read(`${firstProof}-after`)).toBe(original)
      await page.evaluate(({ id, path }) => window.rove.terminal.write(id, `printf '%s|%s' "$$" "$ROVE_SECOND" > '${path}'\n`), { id: second, path: `${secondProof}-after` })
      await expect.poll(() => read(`${secondProof}-after`)).toBe(originalSecond)

      await connectionMode(f, 'fail')
      await page.reload()
      await expect(pane(page, first)).toHaveAttribute('data-phase', 'failed')
      await expect(pane(page, first)).toContainText('Injected terminal connection failure')
      process.kill(Number(original.split('|')[0]), 0)
      await pane(page, first).getByRole('button', { name: 'Retry connection', exact: true }).click()
      await expect(ready(page)).toHaveCount(2)
      await expect(pane(page, first).locator('.xterm-rows')).toContainText('before-refresh')
      await mkdir('.artifacts/terminal-reconnection', { recursive: true })
      await page.screenshot({ path: `.artifacts/terminal-reconnection/${executable ? 'packaged' : managed ? 'installed' : 'source'}-restored.png` })
      await f.stop()
      page = await f.launch()
      await expect(ready(page)).toHaveCount(1)
      expect(await ready(page).getAttribute('data-terminal-id')).not.toBe(first)
      expect(requests).toBe(0)
    } finally { await f.close() }
  })

  test('foreground alternate-screen programs answer queries while detached and survive automatic renderer recovery', async () => {
    test.setTimeout(managed ? 180000 : 90000)
    test.skip(process.platform === 'win32', 'This workflow uses Bash and raw POSIX terminal input')
    const f = await attachmentFixture(managed, (_, response) => response.writeHead(500).end(), executable)
    f.env.SHELL = '/bin/bash'
    try {
      let page = await f.launch()
      await expect(ready(page)).toHaveCount(1)
      const id = (await ready(page).getAttribute('data-terminal-id'))!
      const program = join(f.root, 'foreground.cjs'), trigger = join(f.root, 'query-trigger'), reply = join(f.root, 'query-reply'), pid = join(f.root, 'foreground.pid')
      await writeFile(program, `const fs = require('node:fs'); fs.writeFileSync(${JSON.stringify(pid)}, String(process.pid));
        process.stdin.setRawMode(true); process.stdin.resume(); process.stdout.write('\\x1b[?1049h\\x1b[?2004hEDITOR-READY');
        let queried = false; setInterval(() => { if (!queried && fs.existsSync(${JSON.stringify(trigger)})) { queried = true; process.stdout.write('\\x1b[6n'); } }, 20);
        process.stdin.on('data', data => { const text = data.toString(); if (/^\\x1b\\[\\d+;\\d+R$/.test(text)) fs.writeFileSync(${JSON.stringify(reply)}, text); else process.stdout.write('\\r\\nKEY:' + text); });`)
      await page.evaluate(({ id, command }) => window.rove.terminal.write(id, command), { id, command: `${quote(process.execPath)} ${quote(program)}\n` })
      await expect.poll(() => read(pid)).not.toBe('')
      const processId = Number(await read(pid))
      await expect(pane(page, id).locator('.xterm-rows')).toContainText('EDITOR-READY')
      await installConnectionHook(f, id)
      await connectionMode(f, 'before')
      await page.reload()
      await expect.poll(() => hookHeld(f)).toBe(true)
      await writeFile(trigger, 'query')
      await expect.poll(() => read(reply)).toMatch(/^\x1b\[\d+;\d+R$/)
      await releaseConnection(f)
      await expect(ready(page)).toHaveCount(1)
      await expect(pane(page, id).locator('.xterm-rows')).toContainText('EDITOR-READY')
      expect((await page.evaluate(id => window.rove.terminal.capture(id), id)).buffer).toBe('alternate')
      await pane(page, id).locator('.xterm-helper-textarea').press('k')
      await expect(pane(page, id).locator('.xterm-rows')).toContainText('KEY:k')
      process.kill(processId, 0)
      const recoveredProcess = await f.app.evaluate(async ({ BrowserWindow }) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents
        const id = contents.id, pid = contents.getOSProcessId()
        const reloaded = new Promise<void>(resolve => contents.once('did-finish-load', () => resolve()))
        const gone = new Promise<{ reason: string; exitCode: number }>(resolve => {
          contents.once('render-process-gone', (_, details) => resolve(details))
        })
        // An abrupt exit exercises native page release without waiting for
        // the machine's crash reporter to finish a renderer core dump.
        process.kill(pid, 'SIGKILL')
        const crash = { id, pid, ...await gone }
        await reloaded
        return { crash, reloaded: { id: contents.id, pid: contents.getOSProcessId() } }
      })
      const { crash: crashed, reloaded } = recoveredProcess
      expect(crashed.reason).toBe('killed')
      expect(crashed.pid).toBeGreaterThan(0)
      expect(reloaded.id).toBe(crashed.id)
      expect(reloaded.pid).toBeGreaterThan(0)
      expect(reloaded.pid).not.toBe(crashed.pid)
      // Playwright keeps a crashed Page marked terminal. Observe the same
      // recovered native WebContents rather than creating another app window.
      const recovered = () => f.app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows()[0]!.webContents.executeJavaScript(
        `(() => { const pane = document.querySelector('[data-terminal-id="${id}"]'); return { phase: pane?.dataset.phase, text: pane?.querySelector('.xterm-rows')?.textContent } })()`,
      ), id)
      await expect.poll(recovered).toMatchObject({ phase: 'ready', text: expect.stringContaining('KEY:k') })
      await f.app.evaluate(async ({ BrowserWindow }) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents
        await contents.executeJavaScript("document.querySelector('.xterm-helper-textarea').focus()")
        contents.sendInputEvent({ type: 'keyDown', keyCode: 'J' })
        contents.sendInputEvent({ type: 'char', keyCode: 'j' })
        contents.sendInputEvent({ type: 'keyUp', keyCode: 'J' })
      })
      await expect.poll(recovered).toMatchObject({ phase: 'ready', text: expect.stringContaining('KEY:j') })
      process.kill(processId, 0)
    } finally { await f.close() }
  })
}

type Fixture = Awaited<ReturnType<typeof attachmentFixture>>
async function installConnectionHook(f: Fixture, id: string) {
  await f.app.evaluate(({ app }, id) => {
    const installed = process.getBuiltinModule('module').createRequire(`${app.getAppPath()}/package.json`)
    const { DesktopHostProcess } = installed('@rove/harness-desktop')
    const original = DesktopHostProcess.prototype.fetch
    const state = { mode: '', held: false, release: undefined as (() => void) | undefined }
    ;(globalThis as unknown as { terminalConnection: typeof state }).terminalConnection = state
    DesktopHostProcess.prototype.fetch = async function (request: Request) {
      if (new URL(request.url).pathname === '/invoke') {
        const body = await request.clone().json()
        if (body.channel === 'rove:terminal:connect' && body.args[0] === id && state.mode) {
          const mode = state.mode; state.mode = ''
          if (mode === 'fail') throw new Error('Injected terminal connection failure')
          const response = mode === 'after' ? await original.call(this, request) : undefined
          state.held = true
          await new Promise<void>(resolve => { state.release = resolve })
          state.held = false
          return response ?? original.call(this, request)
        }
      }
      return original.call(this, request)
    }
  }, id)
}
async function connectionMode(f: Fixture, mode: 'before' | 'after' | 'fail') {
  await f.app.evaluate((_, mode) => { (globalThis as unknown as { terminalConnection: { mode: string } }).terminalConnection.mode = mode }, mode)
}
async function hookHeld(f: Fixture) {
  return f.app.evaluate(() => (globalThis as unknown as { terminalConnection: { held: boolean } }).terminalConnection.held)
}
async function releaseConnection(f: Fixture) {
  await f.app.evaluate(() => (globalThis as unknown as { terminalConnection: { release(): void } }).terminalConnection.release())
}
