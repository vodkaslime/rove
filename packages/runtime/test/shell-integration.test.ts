import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import xterm from '@xterm/headless'
import { createRoveRuntime, parseTerminalContexts } from '../dist/index.js'
import { shellIntegrationLaunch } from '../dist/shell-integration.js'
import { fixtureExecutable, shellFixture } from '../../../tests/shell-fixture.js'

async function until(check: () => Promise<boolean>) {
  const end = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < end, 'Shell observation did not settle'); await delay(20) }
}

for (const shell of ['zsh', 'fish'] as const) {
  const executable = fixtureExecutable(shell)
  test(`${shell} user startup, command context, interruption and restart use the original terminal owner`, { skip: !executable }, async t => {
    const rootDir = await mkdtemp(join(tmpdir(), `rove-${shell} ' shell-`))
    const fixture = await shellFixture(shell, rootDir, executable)
    const runtime = await createRoveRuntime({ rootDir, profile: null })
    const terminal = runtime.ctx.terminal
    const browser = new xterm.Terminal({ cols: 100, rows: 30, allowProposedApi: true })
    const chunks: string[] = [], errors: unknown[] = []
    browser.onData(data => { void terminal.writeSession('shell', data).catch(error => errors.push(error)) })
    t.after(async () => { await runtime.dispose(); browser.dispose(); await rm(rootDir, { recursive: true, force: true }) })
    const open = async () => {
      const previous = Object.fromEntries(Object.keys(fixture.env).map(key => [key, process.env[key]]))
      Object.assign(process.env, fixture.env)
      try { await terminal.openSession({ id: 'shell', onData: data => { chunks.push(data); browser.write(data) } }) }
      finally { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value } }
      await until(async () => terminal.listSessions()[0]?.shellIntegration === shell && (await terminal.readSession('shell')).text.includes('fixture>'))
    }
    const run = async (command: string) => {
      const before = (await terminal.listCommands('shell')).length
      await terminal.writeSession('shell', command + '\n')
      await until(async () => { const rows = await terminal.listCommands('shell'); return rows.length > before && rows.at(-1)?.status === 'completed' })
      return (await terminal.listCommands('shell')).at(-1)!
    }
    try {
      await open()
      assert.deepEqual(await terminal.listCommands('shell'), [])
      const failure = await run('false')
      assert.equal(failure.command, 'false'); assert.equal(failure.exitCode, 1); assert.equal(failure.cwd, rootDir)
      const startup = await run('printf "%s\\n" "$ROVE_SHELL_INIT"')
      assert.match((await terminal.readCommand('shell', startup.id)).text, /\nloaded$/)
      await mkdir(join(rootDir, 'nested;目录'))
      await run("cd 'nested;目录'")
      const command = "printf '%s\\n' 'semicolon; slash\\ unicode世界'"
      const success = await run(command)
      assert.equal(success.command, command); assert.equal(success.exitCode, 0)
      assert.equal(success.cwd, join(rootDir, 'nested;目录'))
      const capture = await terminal.readCommand('shell', success.id)
      assert.equal(capture.text, `$ ${command}\nsemicolon; slash\\ unicode世界`)
      assert.equal(capture.terminal.shellIntegration, shell)
      assert.deepEqual(parseTerminalContexts([capture]), [capture])
      const multiline = "printf '%s\\n' 'line one\nline two'"
      if (shell === 'zsh') {
        const multi = await run(multiline)
        assert.equal(multi.command, multiline)
        assert.equal((await terminal.readCommand('shell', multi.id)).text, `$ ${multiline}\nline one\nline two`)
      } else {
        // The pinned fish script splits multiline command substitutions into
        // extra OSC fields. Preserve the parser's refusal instead of inventing
        // a command or weakening its nonce/field validation.
        const before = await terminal.listCommands('shell')
        await terminal.writeSession('shell', multiline + '\n')
        await until(async () => (await terminal.readSession('shell')).text.includes('line one\nline two\n'))
        assert.deepEqual(await terminal.listCommands('shell'), before)
      }
      assert.equal((await terminal.readCommand('shell', success.id)).text, capture.text)
      await terminal.writeSession('shell', 'sleep 30\n')
      await until(async () => (await terminal.listCommands('shell')).at(-1)?.status === 'running')
      const running = (await terminal.listCommands('shell')).at(-1)!
      assert.equal((await terminal.readCommand('shell', running.id)).command?.exitCode, undefined)
      await terminal.writeSession('shell', '\x03')
      await until(async () => (await terminal.listCommands('shell')).at(-1)?.status === 'completed')
      assert.equal((await terminal.readCommand('shell', running.id)).command?.exitCode, 130)
      const trace = await readFile(fixture.trace, 'utf8')
      assert.match(trace, shell === 'zsh' ? /env\n/ : /config\n/)
      assert.match(trace, shell === 'zsh' ? /prompt:1\n/ : /post:1\n/)
      if (shell === 'zsh') {
        const paths = await run('printf "%s\\n" "$ZDOTDIR" "$HISTFILE"')
        assert.match((await terminal.readCommand('shell', paths.id)).text, /redirected ' startup\/custom-history$/)
        assert.match(await readFile(join(fixture.userDirectory!, 'custom-history'), 'utf8'), /false/)
      }
      await terminal.closeSession('shell')
      await assert.rejects(terminal.readCommand('shell', success.id), /closed/)
      assert.equal(parseTerminalContexts([capture])[0]?.terminal.shellIntegration, shell)
      browser.reset()
      await open()
      assert.deepEqual(await terminal.listCommands('shell'), [])
      assert.equal((await run('true')).cwd, rootDir)
      await terminal.closeSession('shell')
      assert.deepEqual(errors, [])
    } catch (error) { console.error(shell, JSON.stringify(chunks), terminal.listSessions()); throw error }
  })
}

test('shell integration preserves opt-out and unknown shells, and uses fresh report identities', () => {
  const environment = { VSCODE_NONCE: 'inherited', VSCODE_SHELL_INTEGRATION: '1', TERM_PROGRAM: 'parent', ZDOTDIR: '/user config' }
  assert.deepEqual(shellIntegrationLaunch('/bin/zsh', environment, false), { argv: ['/bin/zsh'], env: environment })
  assert.deepEqual(shellIntegrationLaunch('/bin/sh', environment, true), { argv: ['/bin/sh'], env: environment })
  if (process.platform === 'win32') return
  const launch = shellIntegrationLaunch('/bin/zsh', environment, true)
  assert.equal(launch.env.USER_ZDOTDIR, '/user config')
  assert.equal(launch.env.VSCODE_SHELL_INTEGRATION, undefined)
  assert.notEqual(launch.nonce, environment.VSCODE_NONCE)
  assert.notEqual(launch.nonce, shellIntegrationLaunch('/bin/zsh', environment, true).nonce)
  assert.equal(environment.VSCODE_SHELL_INTEGRATION, '1')
})
