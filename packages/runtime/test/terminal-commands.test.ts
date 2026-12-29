import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime, parseTerminalContexts } from '../dist/index.js'
import { TerminalDisplay } from '../dist/terminal-context.js'

async function until(check: () => Promise<boolean>) {
  const end = Date.now() + 8000
  while (!await check()) { assert.ok(Date.now() < end, 'Command observation did not settle'); await delay(20) }
}

test('Bash command reports retain directories, exit codes, bounded output and interrupted execution', { skip: process.platform === 'win32' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-command-history-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = runtime.ctx.terminal
  const chunks: string[] = []
  const shell = process.env.SHELL
  process.env.SHELL = '/bin/bash'
  try { await terminal.openSession({ id: 'commands', cols: 80, rows: 24, onData: data => chunks.push(data) }) }
  finally { if (shell === undefined) delete process.env.SHELL; else process.env.SHELL = shell }
  await until(async () => terminal.listSessions()[0]?.shellIntegration === 'bash')
  const run = async (command: string) => {
    const before = (await terminal.listCommands('commands')).length
    await terminal.writeSession('commands', command + '\n')
    try { await until(async () => { const rows = await terminal.listCommands('commands'); return rows.length > before && rows.at(-1)?.status === 'completed' }) }
    catch (error) { console.error(JSON.stringify(chunks), await terminal.listCommands('commands')); throw error }
    return (await terminal.listCommands('commands')).at(-1)!
  }
  const failure = await run('false')
  assert.equal(failure.command, 'false')
  assert.equal(failure.exitCode, 1)
  assert.equal(failure.cwd, rootDir)
  await run("mkdir -p 'nested dir'")
  await run("cd 'nested dir'")
  const success = await run("printf 'separate output\\n'")
  assert.equal(success.cwd, join(rootDir, 'nested dir'))
  assert.equal(success.exitCode, 0)
  const capture = await terminal.readCommand('commands', success.id)
  assert.equal(capture.text, "$ printf 'separate output\\n'\nseparate output")
  assert.deepEqual(parseTerminalContexts([capture]), [capture])
  await run("printf 'later output\\n'")
  assert.deepEqual((await terminal.readCommand('commands', success.id)).text, capture.text)
  await terminal.writeSession('commands', 'sleep 30\n')
  await until(async () => (await terminal.listCommands('commands')).at(-1)?.status === 'running')
  const running = (await terminal.listCommands('commands')).at(-1)!
  assert.equal((await terminal.readCommand('commands', running.id)).command?.exitCode, undefined)
  await terminal.writeSession('commands', '\x03')
  await until(async () => (await terminal.listCommands('commands')).at(-1)?.status === 'completed')
  assert.equal((await terminal.readCommand('commands', running.id)).command?.exitCode, 130)
  await terminal.closeSession('commands')
  await assert.rejects(terminal.readCommand('commands', success.id), /closed/)
  assert.equal(parseTerminalContexts([capture])[0]?.command?.cwd, join(rootDir, 'nested dir'))
})

test('xterm command projection rejects unrelated text, retains bounded history and never invents an exit code', async () => {
  const display = new TerminalDisplay('projection', 'Projection', '/workspace', 80, 24, () => {})
  const osc = (data: string) => `\x1b]633;${data}\x07`
  const finished: import('../src/terminal-commands.js').TerminalCommandOutput[] = []
  display.integrate('test-nonce', 2, 'bash', result => finished.push(result))
  try {
    display.write(osc('E;unrelated;wrong-nonce') + osc('C') + 'unrelated output\r\n' + osc('D;0'))
    assert.deepEqual(await display.listCommands(), [])
    display.write(osc('P;Cwd=/workspace/a\\x3bb') + osc('E;printf \\x3b;test-nonce') + osc('C') + 'first output\r\n' + osc('D;7'))
    const first = (await display.listCommands())[0]!
    assert.equal(first.command, 'printf ;')
    assert.equal(first.cwd, '/workspace/a;b')
    assert.equal(first.exitCode, 7)
    const saved = await display.readCommand(first.id)
    assert.match(saved.text, /first output$/)
    assert.equal(finished.length, 1)
    assert.equal(finished[0]!.command.exitCode, 7)
    assert.equal(finished[0]!.text, 'first output')
    assert.doesNotMatch(finished[0]!.text, /unrelated output/)
    display.write(osc('E;long output;test-nonce') + osc('C') + '😀'.repeat(12000) + '\r\n' + osc('D;0'))
    const long = await display.readCommand((await display.listCommands()).at(-1)!.id)
    assert.ok(long.truncated)
    assert.ok(finished[1]!.truncated)
    assert.ok(long.text.length <= 16000)
    assert.ok(!/^[\uDC00-\uDFFF]/.test(long.text.split('\n')[1]!))
    display.write(osc('E;unfinished;test-nonce').slice(0, 7))
    display.write(osc('E;unfinished;test-nonce').slice(7) + osc('C') + 'partial')
    const current = (await display.listCommands()).at(-1)!
    assert.equal(current.status, 'running')
    display.phase('exited')
    await until(async () => (await display.listCommands()).at(-1)?.status === 'interrupted')
    assert.equal((await display.listCommands()).at(-1)?.exitCode, undefined)
    assert.equal((await display.listCommands()).length, 2)
    await assert.rejects(display.readCommand(first.id), /no longer available/)
    assert.match(saved.text, /first output$/)
    assert.throws(() => parseTerminalContexts([{ ...saved, command: { ...saved.command, exitCode: -1 } }]), /Invalid terminal command/)
  } finally { display.dispose() }
})

test('disabling Bash integration keeps the original visible shell and screen reads', { skip: process.platform === 'win32' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-command-optout-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null, terminal: { shellIntegration: false } })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const shell = process.env.SHELL
  process.env.SHELL = '/bin/bash'
  try { await runtime.ctx.terminal.openSession({ id: 'plain' }) }
  finally { if (shell === undefined) delete process.env.SHELL; else process.env.SHELL = shell }
  await runtime.ctx.terminal.writeSession('plain', "printf 'plain-shell-output\\n'\n")
  await until(async () => (await runtime.ctx.terminal.readSession('plain')).text.includes('plain-shell-output\n'))
  assert.equal(runtime.ctx.terminal.listSessions()[0]?.shellIntegration, undefined)
  assert.deepEqual(await runtime.ctx.terminal.listCommands('plain'), [])
  await assert.rejects(runtime.ctx.terminal.readCommand('plain', 'absent'), /unavailable/)
})

test('Bash prompt arrays retain every hook without recording hooks as user commands', { skip: process.platform === 'win32' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-command-prompts-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  const display = new TerminalDisplay('prompts', 'Prompts', rootDir, 80, 24, () => {})
  const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'"
  const script = fileURLToPath(new URL('../config/shell-integration/bash.sh', import.meta.url))
  const trace = join(rootDir, 'prompt-hooks')
  const init = join(rootDir, 'init.bash')
  await writeFile(init, `
unset VSCODE_INJECTION VSCODE_SHELL_INTEGRATION VSCODE_SHELL_ENV_REPORTING bash_preexec_imported
PS1='fixture> '
__rove_prompt_first() { builtin printf 'first:%s\\n' "$?" >> ${quote(trace)}; return 9; }
__rove_prompt_second() { builtin printf 'second\\n' >> ${quote(trace)}; }
PROMPT_COMMAND=(__rove_prompt_first __rove_prompt_second)
source ${quote(script)}
`)
  display.integrate('prompt-array-nonce', 10)
  t.after(async () => { await runtime.dispose(); display.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = await runtime.ctx.subprocess.spawnTerminal({
    argv: ['/bin/bash', '--noprofile', '--init-file', init, '-i'], cwd: rootDir, rows: 24, cols: 80,
    term: 'xterm-256color', graceMs: 100,
    env: { VSCODE_NONCE: 'prompt-array-nonce', VSCODE_STABLE: '1' },
  })
  terminal.output.on('data', chunk => display.write(chunk.toString()))
  await until(async () => (await display.read()).text.includes('fixture>'))
  assert.deepEqual(await display.listCommands(), [])
  await terminal.write('false\n')
  await until(async () => (await display.listCommands()).at(-1)?.status === 'completed')
  let commands = await display.listCommands()
  assert.deepEqual(commands.map(command => [command.command, command.exitCode]), [['false', 1]])
  assert.match(await readFile(trace, 'utf8'), /first:1\nsecond\n/)
  await terminal.write("printf 'after hooks\\n'\n")
  await until(async () => { commands = await display.listCommands(); return commands.length === 2 && commands[1]?.status === 'completed' })
  assert.deepEqual(commands.map(command => [command.command, command.exitCode]), [['false', 1], ["printf 'after hooks\\n'", 0]])
  assert.equal((await display.readCommand(commands[1]!.id)).text, "$ printf 'after hooks\\n'\nafter hooks")
  assert.equal((await readFile(trace, 'utf8')).split('second\n').length - 1, 3)
  await terminal.terminate()
})
