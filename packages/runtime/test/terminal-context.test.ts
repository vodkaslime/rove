import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime, parseTerminalContexts } from '../dist/index.js'
import { TerminalDisplay } from '../dist/terminal-context.js'

async function until(check: () => Promise<boolean>) {
  const end = Date.now() + 5000
  while (!await check()) { assert.ok(Date.now() < end, 'Terminal observation timed out'); await delay(20) }
}

test('real terminal captures preserve identity, parse screen changes, retain exit output and withdraw on close', { skip: process.platform === 'win32' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-terminal-context-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = runtime.ctx.terminal
  const events: Array<{ id: string; kind: string }> = []
  runtime.ctx.on('terminal/change', event => { events.push(event) })
  const previousShell = process.env.SHELL
  process.env.SHELL = '/bin/sh'
  try { await terminal.openSession({ id: 'build', name: 'Build output', cols: 80, rows: 24 }) }
  finally { if (previousShell === undefined) delete process.env.SHELL; else process.env.SHELL = previousShell }
  await terminal.writeSession('build', "PROMPT_COMMAND=; PS1=''; printf '\\033[2J\\033[H\\033[31mRED\\033[0m\\nprogress 1\\rprogress 2\\033[K\\n'\n")
  await until(async () => /RED\nprogress 2/.test((await terminal.readSession('build')).text))
  const snapshot = await terminal.readSession('build')
  assert.match(snapshot.text, /RED\nprogress 2/)
  assert.ok(!snapshot.text.includes('\x1b'))
  assert.ok(!snapshot.text.includes('progress 1'))
  assert.equal(snapshot.terminal.initialCwd, rootDir)
  assert.equal(snapshot.terminal.name, 'Build output')
  assert.equal(snapshot.terminal.phase, 'ready')
  await terminal.writeSession('build', "printf '\\033]7;file://remote.example/home/dev\\007'\n")
  await until(async () => (await terminal.readSession('build')).terminal.reportedDirectory?.path === '/home/dev')
  assert.deepEqual(terminal.listSessions()[0]?.reportedDirectory, { host: 'remote.example', path: '/home/dev' })
  terminal.renameSession('build', 'Renamed build')
  const selection = await terminal.captureSelection('build', 'RED')
  assert.equal(selection.kind, 'selection')
  assert.equal(selection.terminal.name, 'Renamed build')
  assert.deepEqual(parseTerminalContexts([selection]), [selection])
  const copied = parseTerminalContexts([selection]); copied[0]!.terminal.name = 'Changed copy'
  assert.equal(selection.terminal.name, 'Renamed build')
  await assert.rejects(terminal.readSession('build', 201), /1 and 200/)
  assert.throws(() => parseTerminalContexts([{ ...selection, text: 'x'.repeat(16001) }]), /Invalid terminal capture/)
  assert.throws(() => parseTerminalContexts(Array(5).fill(selection)), /at most four/)
  await assert.rejects(runtime.ctx.agent.run('Explain this output', [selection]), /Connect a model/)
  await terminal.writeSession('build', 'exit 7\n')
  await until(async () => terminal.listSessions()[0]?.phase === 'exited')
  assert.match((await terminal.readSession('build')).text, /progress 2/)
  await terminal.closeSession('build')
  assert.deepEqual(terminal.listSessions(), [])
  await assert.rejects(terminal.readSession('build'), /closed/)
  assert.equal(events.at(-1)?.kind, 'closed')
  const afterClose = events.length
  await delay(150)
  assert.equal(events.length, afterClose)
  // A copied capture is historical input and remains usable after its tab closes.
  assert.equal(parseTerminalContexts([selection])[0]?.text, 'RED')
  assert.throws(() => runtime.ctx.moduleViews.publish({ module: 'invalid-card', title: 'Invalid', text: 'Must not reach the renderer' } as never), /record of strings/)
  assert.deepEqual(runtime.ctx.moduleViews.list(), [])
})

test('screen projection handles cursor repaint, alternate buffers and bounded Unicode selections', async () => {
  const display = new TerminalDisplay('projection', 'Projection', '/workspace', 80, 24, () => {})
  try {
    display.write('first\r\nsecond\x1b[H')
    assert.match((await display.read()).text, /first\nsecond/)
    display.write('\x1b[?1049h\x1b[HAPP SCREEN')
    const alternate = await display.read()
    assert.equal(alternate.buffer, 'alternate')
    assert.match(alternate.text, /^APP SCREEN/)
    display.write('\x1b[?1049l')
    assert.match((await display.read()).text, /first\nsecond/)
    display.write('\x1b[2J\x1b[H' + Array.from({ length: 250 }, (_, i) => `line-${i}`).join('\r\n'))
    const bounded = await display.read(undefined, 10)
    assert.ok(bounded.truncated)
    assert.equal(bounded.text.split('\n').length, 10)
    assert.ok(bounded.text.endsWith('line-249'))
    const selection = await display.read('x'.repeat(15999) + '😀more')
    assert.equal(selection.text, 'x'.repeat(15999))
    assert.equal(selection.truncated, true)
    const pending = display.read()
    display.dispose()
    await assert.rejects(pending, /closed/)
  } finally { display.dispose() }
})

test('reducing scrollback trims the existing screen and does not resurrect output when increased', async () => {
  const display = new TerminalDisplay('scrollback', 'Scrollback', '/workspace', 80, 5, () => {})
  try {
    display.write(Array.from({ length: 30 }, (_, i) => `line-${i}`).join('\r\n'))
    assert.match((await display.read()).text, /line-0\n/)
    display.setScrollback(3)
    const trimmed = await display.read()
    assert.equal(trimmed.text.split('\n').length, 8)
    assert.match(trimmed.text, /^line-22\n/)
    display.setScrollback(100)
    assert.equal((await display.read()).text, trimmed.text)
    display.setScrollback(0)
    assert.equal((await display.read()).text.split('\n').length, 5)
  } finally { display.dispose() }
})
