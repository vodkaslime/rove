import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { TerminalDisplay, TERMINAL_OUTPUT_MAX_BYTES } from '../dist/terminal-context.js'
import { createRoveRuntime } from '../dist/index.js'

test('serialized output retains normal-buffer colors and Unicode while excluding alternate screens and shell reports', async () => {
  const first = new TerminalDisplay('first', 'First', '/workspace', 80, 24, () => {})
  const restored = new TerminalDisplay('restored', 'Restored', '/workspace', 120, 32, () => {})
  try {
    first.write('First retained row\r\n\x1b[31mRed 中文 😀\x1b[0m\r\nLast retained row\r\n' + '\x1b]7;file:///old-directory\x07' + '\x1b[?1049hAlternate editor')
    const snapshot = await first.snapshot()
    assert.match(snapshot.data, /Red 中文 😀/)
    assert.match(snapshot.data, /\x1b\[31m/)
    assert.doesNotMatch(snapshot.data, /Alternate editor|old-directory|1049h/)
    const normalized = await restored.restore({ ...snapshot, data: snapshot.data + '\x1b[6n\x1b]52;c;Zm9v\x07\x1b]633;E;touch marker;nonce\x07' })
    assert.doesNotMatch(normalized.data, /\[6n|\]52;|touch marker|633;/)
    assert.equal(restored.info().reportedDirectory, undefined)
    restored.integrate('nonce', 100)
    assert.deepEqual(await restored.listCommands(), [])
    const screen = await restored.read()
    assert.match(screen.text, /Red 中文 😀/)
    assert.match(screen.text, /First retained row/)
    assert.match(screen.text, /Last retained row/)
    assert.match(screen.text, /A new shell starts below/)
    assert.equal(screen.buffer, 'normal')
  } finally { first.dispose(); restored.dispose() }
})

test('saved output bounds complete serialized bytes without splitting escape sequences or Unicode', async () => {
  const first = new TerminalDisplay('bounded', 'Bounded', '/workspace', 120, 32, () => {})
  const restored = new TerminalDisplay('restored', 'Restored', '/workspace', 120, 32, () => {})
  try {
    first.write(('\x1b[32m' + '中'.repeat(55) + '\x1b[0m\r\n').repeat(10000) + 'LATEST-OUTPUT')
    const snapshot = await first.snapshot()
    assert.equal(snapshot.truncated, true)
    assert.ok(Buffer.byteLength(snapshot.data) <= TERMINAL_OUTPUT_MAX_BYTES)
    await restored.restore(snapshot)
    assert.match((await restored.read()).text, /LATEST-OUTPUT/)
    assert.doesNotMatch((await restored.read()).text, /�/)
  } finally { first.dispose(); restored.dispose() }
})

test('restored output belongs to a fresh real shell and never reexecutes historical input', { skip: process.platform === 'win32' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-output-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = runtime.ctx.terminal
  const until = async (id: string, text: string) => {
    const deadline = Date.now() + 8000
    while (!(await terminal.readSession(id)).text.includes(text)) { assert.ok(Date.now() < deadline); await delay(20) }
  }
  await terminal.openSession({ id: 'before' })
  await terminal.writeSession('before', 'export ROVE_RESTORE_PROOF=old; printf x >> execution-count; printf "saved-output\\n"\n')
  await until('before', 'saved-output')
  // Observe the file effect, not merely the echoed command.
  for (let i = 0; ; i++) {
    try { if (await readFile(join(rootDir, 'execution-count'), 'utf8') === 'x') break } catch { /* Wait for the submitted command. */ }
    assert.ok(i < 100); await delay(20)
  }
  const snapshot = await terminal.snapshotSession('before')
  await terminal.closeSession('before')
  let restored = ''
  await terminal.openSession({ id: 'after', restore: snapshot, onRestore: output => { restored = output.data } })
  assert.match(restored, /saved-output/)
  await terminal.writeSession('after', 'printf "fresh-%s-end\\n" "${ROVE_RESTORE_PROOF-unset}"\n')
  await until('after', 'fresh-unset-end')
  assert.equal(await readFile(join(rootDir, 'execution-count'), 'utf8'), 'x')
  assert.ok(!(await terminal.listCommands('after')).some(row => row.command.includes('execution-count')))
})
