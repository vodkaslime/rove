import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import xterm from '@xterm/headless'
import { createRoveRuntime, parseTerminalContexts } from '../dist/index.js'
import { TerminalDisplay } from '../dist/terminal-context.js'
import { fixtureExecutable, shellFixture } from '../../../tests/shell-fixture.js'

const executable = fixtureExecutable('pwsh')
const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'"
async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 15000
  while (!await check()) { assert.ok(Date.now() < deadline, 'PowerShell terminal observation timed out'); await delay(20) }
}

test('PowerShell commands without a recognized completion status remain unknown after capture and shell exit', async () => {
  const display = new TerminalDisplay('pwsh', 'PowerShell', '/workspace', 80, 24, () => {})
  const osc = (data: string) => `\x1b]633;${data}\x07`
  display.integrate('pwsh-nonce', 10, 'pwsh')
  try {
    for (const ending of ['D', 'D;7']) {
      display.write(osc('E;Write-Output test;pwsh-nonce') + osc('C') + 'test\r\n' + osc(ending))
      const command = (await display.listCommands()).at(-1)!
      assert.equal(command.status, 'completed')
      assert.equal(command.succeeded, undefined)
      assert.equal(command.exitCode, undefined)
      assert.deepEqual(parseTerminalContexts([await display.readCommand(command.id)])[0]?.command, command)
    }
    display.write(osc('E;Start-Sleep 30;pwsh-nonce') + osc('C'))
    await display.listCommands()
    display.phase('exited')
    const interrupted = (await display.listCommands()).at(-1)!
    assert.equal(interrupted.status, 'interrupted')
    assert.equal(interrupted.succeeded, undefined)
    assert.equal(interrupted.exitCode, undefined)
  } finally { display.dispose() }
})

test('visible PowerShell preserves profiles, captures success and multiline commands, and restores its filesystem location independently of process cwd', {
  skip: process.platform !== 'linux' || !executable, timeout: 90000,
}, async t => {
  const root = await mkdtemp(join(tmpdir(), "rove-visible-pwsh ' 目录-"))
  const nested = join(root, "nested ' 目录")
  await mkdir(nested)
  const fixture = await shellFixture('pwsh', root, executable)
  const runtime = await createRoveRuntime({ rootDir: root, profile: null })
  const terminal = runtime.ctx.terminal
  const browser = new xterm.Terminal({ cols: 100, rows: 30, allowProposedApi: true })
  const chunks: string[] = [], errors: unknown[] = []
  browser.onData(data => { void terminal.writeSession('shell', data).catch(error => errors.push(error)) })
  t.after(async () => { await runtime.dispose(); browser.dispose(); await rm(root, { recursive: true, force: true }) })
  const open = async (restoreDirectory?: string) => {
    const previous = Object.fromEntries(Object.keys(fixture.env).map(key => [key, process.env[key]]))
    Object.assign(process.env, fixture.env)
    let result
    try { result = await terminal.openSession({ id: 'shell', restoreDirectory, onData: data => { chunks.push(data); browser.write(data) } }) }
    finally { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value } }
    await until(async () => terminal.sessionInfo('shell').shellIntegration === 'pwsh' && (await terminal.readSession('shell')).text.includes('fixture>'))
    return result
  }
  const run = async (command: string) => {
    const before = (await terminal.listCommands('shell')).length
    let input = command.replace(/\r?\n/g, '\r')
    if (browser.modes.bracketedPasteMode) input = '\x1b[200~' + input + '\x1b[201~'
    await terminal.writeSession('shell', input + '\r')
    await until(async () => { const list = await terminal.listCommands('shell'); return list.length > before && list.at(-1)?.status === 'completed' })
    return (await terminal.listCommands('shell')).at(-1)!
  }
  try {
    await open()
    assert.deepEqual(await terminal.listCommands('shell'), [])
    const startup = await run('Write-Output $env:ROVE_SHELL_INIT')
    assert.equal((await terminal.readCommand('shell', startup.id)).text, '$ Write-Output $env:ROVE_SHELL_INIT\nloaded')
    assert.equal(startup.succeeded, true)
    assert.equal(startup.exitCode, undefined)
    const failure = await run("/bin/sh -c 'exit 7'")
    assert.equal(failure.succeeded, false)
    assert.equal(failure.exitCode, undefined)
    const capture = await terminal.readCommand('shell', failure.id)
    assert.deepEqual(parseTerminalContexts([capture]), [capture])
    assert.throws(() => parseTerminalContexts([{ ...capture, command: { ...capture.command, exitCode: 1 } }]), /Invalid terminal command capture/)
    assert.throws(() => parseTerminalContexts([{ ...capture, command: { ...capture.command, succeeded: 1 } }]), /Invalid terminal command capture/)
    const escaped = "Write-Output 'semicolon; slash\\ 世界'"
    const output = await run(escaped)
    assert.equal(output.command, escaped)
    assert.equal((await terminal.readCommand('shell', output.id)).text, `$ ${escaped}\nsemicolon; slash\\ 世界`)
    const multiline = "Write-Output 'line one\nline two'"
    const multi = await run(multiline)
    assert.equal(multi.command, multiline)
    assert.equal((await terminal.readCommand('shell', multi.id)).text, `$ ${multiline}\nline one\nline two`)

    await run(`Set-Location -LiteralPath ${quote(nested)}`)
    await until(() => terminal.snapshotDirectory('shell')?.path === nested)
    const saved = terminal.snapshotDirectory('shell')!
    assert.equal(saved.source, 'powershell')
    assert.equal(terminal.sessionInfo('shell').observedDirectory?.path, root)
    const inDirectory = await run("$env:ROVE_PWSH_USER='old'; 'executed' | Add-Content executions")
    assert.equal(inDirectory.cwd, nested)
    await terminal.writeSession('shell', "Write-Host ([char]27 + ']7;file://remote.example/other' + [char]7); Start-Sleep -Seconds 30\r")
    await until(() => terminal.sessionInfo('shell').reportedDirectory?.host === 'remote.example')
    assert.equal(terminal.snapshotDirectory('shell')?.path, nested)
    assert.equal(terminal.snapshotDirectory('shell')?.source, 'powershell')
    await terminal.writeSession('shell', '\x03')
    await until(async () => (await terminal.listCommands('shell')).at(-1)?.status === 'completed')
    const interrupted = (await terminal.listCommands('shell')).at(-1)!
    assert.equal(interrupted.succeeded, false)
    assert.equal(interrupted.exitCode, undefined)
    await terminal.writeSession('shell', 'exit\r')
    await until(() => terminal.sessionInfo('shell').phase === 'exited')
    assert.equal(terminal.snapshotDirectory('shell')?.path, nested)
    await terminal.closeSession('shell')
    browser.reset()

    assert.equal((await open(saved.path)).directoryWarning, undefined)
    assert.equal(terminal.sessionInfo('shell').initialCwd, nested)
    await run("[pscustomobject]@{directory=$PWD.Path;variable=[string]$env:ROVE_PWSH_USER} | ConvertTo-Json -Compress | Set-Content fresh.json")
    assert.deepEqual(JSON.parse(await readFile(join(nested, 'fresh.json'), 'utf8')), { directory: nested, variable: '' })
    assert.equal((await readFile(join(nested, 'executions'), 'utf8')).trim(), 'executed')
    assert.equal((await readFile(fixture.trace, 'utf8')).trim(), 'profile\nprofile')
    await terminal.closeSession('shell')
    browser.reset()
    await rm(nested, { recursive: true })
    assert.match((await open(saved.path)).directoryWarning!, /no longer exists/)
    assert.equal(terminal.sessionInfo('shell').initialCwd, root)
    await until(() => terminal.snapshotDirectory('shell')?.path === root)
    await terminal.closeSession('shell')
    assert.deepEqual(errors, [])
  } catch (error) { console.error(JSON.stringify(chunks), terminal.listSessions()); throw error }
})
