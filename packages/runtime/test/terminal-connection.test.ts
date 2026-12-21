import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { TerminalDisplay } from '../dist/terminal-context.js'
import { createRoveRuntime } from '../dist/index.js'

test('live snapshots retain alternate screens and modes at the parsed output position', async () => {
  const first = new TerminalDisplay('first', 'First', '/workspace', 80, 24, () => {})
  const reconnected = new TerminalDisplay('second', 'Second', '/workspace', 80, 24, () => {})
  try {
    const writes = ['normal-buffer\r\n', '\x1b[?1049h\x1b[?2004h\x1b[31malternate-中文', '\r\nlast-row']
      .map(data => ({ data, sequence: first.write(data) }))
    const snapshot = await first.connectionSnapshot()
    assert.equal(snapshot.sequence, writes.at(-1)!.sequence)
    assert.match(snapshot.data, /1049h/)
    assert.match(snapshot.data, /2004h/)
    reconnected.write(snapshot.data)
    const after = { data: '\r\nnew-output-once', sequence: first.write('\r\nnew-output-once') }
    for (const event of [...writes, after]) if (event.sequence > snapshot.sequence) reconnected.write(event.data)
    const screen = await reconnected.read()
    assert.equal(screen.buffer, 'alternate')
    assert.match(screen.text, /alternate-中文/)
    assert.equal(screen.text.match(/new-output-once/g)?.length, 1)
    assert.doesNotMatch((await first.snapshot()).data, /1049h|2004h|alternate-中文/)
    reconnected.write('\x1b[?1049l')
    assert.match((await reconnected.read()).text, /normal-buffer/)
  } finally { first.dispose(); reconnected.dispose() }
})

test('a disconnected real terminal answers protocol queries without a browser and keeps its process', { skip: process.platform === 'win32', timeout: 20000 }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-live-terminal-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const program = join(rootDir, 'query.cjs')
  const output = join(rootDir, 'reply.json')
  await writeFile(program, `const fs = require('node:fs'); process.stdin.setRawMode(true); process.stdin.resume();
    process.stdin.on('data', data => { fs.writeFileSync(${JSON.stringify(output)}, JSON.stringify({ pid: process.pid, data: data.toString() })); });
    process.stdout.write('\\x1b[?1049hquery-ready\\x1b[6n');`)
  const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
  await runtime.ctx.terminal.openSession({ id: 'live', connected: false })
  await runtime.ctx.terminal.writeSession('live', `${quote(process.execPath)} ${quote(program)}\n`)
  let reply: { pid: number; data: string } | undefined
  for (let index = 0; index < 200 && !reply; index++) {
    reply = await readFile(output, 'utf8').then(value => JSON.parse(value), () => undefined)
    if (!reply) await delay(20)
  }
  assert.ok(reply, 'the foreground program must receive the Host terminal response')
  assert.match(reply.data, /^\x1b\[\d+;\d+R$/)
  const connected = await runtime.ctx.terminal.connectSession('live')
  assert.match(connected.data, /query-ready/)
  assert.equal((await runtime.ctx.terminal.readSession('live')).buffer, 'alternate')
  process.kill(reply.pid, 0)
  await runtime.ctx.terminal.writeSession('live', 'continue')
  for (let index = 0; index < 200; index++) {
    const next = JSON.parse(await readFile(output, 'utf8'))
    if (next.data === 'continue') { assert.equal(next.pid, reply.pid); break }
    assert.ok(index < 199); await delay(20)
  }
})
