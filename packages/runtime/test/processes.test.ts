import { respondCompletion } from '../../../tests/model-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime, type CommandResult } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-processes-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null, terminal: { terminateGraceMs: 50, maxOutputBytes: 256, maxSpillBytes: 16384 } })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  return { ...runtime, rootDir }
}
async function until(check: () => Promise<boolean>, timeout = 5000) {
  const end = Date.now() + timeout
  while (!await check()) { assert.ok(Date.now() < end, 'Process condition timed out'); await delay(20) }
}
async function running(pid: number) {
  try {
    process.kill(pid, 0)
    if (process.platform === 'linux') return !/\) Z /.test(await readFile(`/proc/${pid}/stat`, 'utf8'))
    return true
  } catch (error) {
    if (['ESRCH', 'ENOENT'].includes((error as NodeJS.ErrnoException).code ?? '')) return false
    throw error
  }
}
const exists = (path: string) => access(path).then(() => true, () => false)

test('terminal startup reserves its identity and a cancelled allocation cannot remove its replacement', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t)
  const first = f.ctx.terminal.openSession({ id: 'reuse-terminal' })
  const rejected = assert.rejects(first, /Terminal closed during startup/)
  await assert.rejects(f.ctx.terminal.openSession({ id: 'reuse-terminal' }), /Terminal already exists/)
  f.ctx.terminal.closeSession('reuse-terminal')
  let output = ''
  const replacement = f.ctx.terminal.openSession({ id: 'reuse-terminal', onData: data => { output += data } })
  await rejected
  assert.equal((await replacement).pty, true)
  f.ctx.terminal.writeSession('reuse-terminal', 'printf "\\162\\145\\165\\163ed-%s\\n" "$$"\n')
  await until(async () => /reused-\d+/.test(output))
  const pid = Number(/reused-(\d+)/.exec(output)![1])
  assert.equal(await running(pid), true)
  await f.ctx.terminal.closeSession('reuse-terminal')
  assert.equal(await running(pid), false)
})

async function stubbornTerminal(f: Awaited<ReturnType<typeof fixture>>, id: string) {
  const shellFile = join(f.rootDir, `${id}-shell.pid`)
  const childFile = join(f.rootDir, `${id}-child.pid`)
  const child = `process.on('SIGTERM', () => {}); require('fs').writeFileSync(${JSON.stringify(childFile)}, String(process.pid)); setInterval(() => {}, 1000)`
  const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
  await f.ctx.terminal.openSession({ id })
  await f.ctx.terminal.writeSession(id, `trap '' HUP TERM; printf '%s' "$$" > ${quote(shellFile)}; ${quote(process.execPath)} -e ${quote(child)} &\n`)
  await until(() => exists(childFile))
  const pids = [Number(await readFile(shellFile, 'utf8')), Number(await readFile(childFile, 'utf8'))]
  for (const pid of pids) assert.equal(await running(pid), true)
  return pids
}

test('closing a display terminal joins a signal-resistant shell and its background child', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t)
  const pids = await stubbornTerminal(f, 'stubborn-close')
  await f.ctx.terminal.closeSession('stubborn-close')
  for (const pid of pids) assert.equal(await running(pid), false)
})

test('shutdown joins terminal cleanup already in flight after its UI identity is removed', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t)
  const pids = await stubbornTerminal(f, 'stubborn-dispose')
  const closing = f.ctx.terminal.closeSession('stubborn-dispose')
  await f.dispose()
  for (const pid of pids) assert.equal(await running(pid), false)
  await closing
})

test('closing during asynchronous terminal allocation joins the handle before rejecting startup', { skip: process.platform === 'win32', timeout: 30000 }, async t => {
  const f = await fixture(t)
  const original = f.ctx.subprocess.spawnTerminal.bind(f.ctx.subprocess)
  // Repeat the real pre-publication race: systemd may not have attached the
  // launcher yet. No artificial readiness delay may hide that window.
  for (let attempt = 0; attempt < 8; attempt++) {
    let acquired!: () => void, resume!: () => void
    const allocated = new Promise<void>(resolve => { acquired = resolve })
    const published = new Promise<void>(resolve => { resume = resolve })
    let pid = 0
    const mock = t.mock.method(f.ctx.subprocess, 'spawnTerminal', async spec => {
      const handle = await original(spec)
      pid = handle.pid
      acquired()
      await published
      return handle
    })
    try {
      const opening = f.ctx.terminal.openSession({ id: 'delayed-terminal' })
      const rejected = assert.rejects(opening, /Terminal closed during startup/)
      await allocated
      const closing = f.ctx.terminal.closeSession('delayed-terminal')
      resume()
      await Promise.all([closing, rejected])
      assert.equal(await running(pid), false)
    } finally { resume(); mock.mock.restore() }
  }
})

// Foreground results retain the public Rove API while using Harness's provider.
test('commands collect stdout/stderr, report nonzero exits, and recover bounded output from the upstream spill', async t => {
  const f = await fixture(t)
  const result = await f.ctx.terminal.run(process.execPath, ['-e', 'console.log(process.cwd()); console.error("diagnostic"); process.exitCode = 7'])
  assert.equal(result.code, 7)
  assert.equal(result.stdout.trim(), f.rootDir)
  assert.equal(result.stderr.trim(), 'diagnostic')
  assert.equal(result.aborted, false)
  const large = await f.ctx.terminal.run(process.execPath, ['-e', 'process.stdout.write("x".repeat(8192))'])
  assert.equal(large.truncated, true)
  assert.ok(Buffer.byteLength(large.stdout) <= 256)
  assert.ok(large.stdoutSpillPath)
  assert.equal((await readFile(large.stdoutSpillPath, 'utf8')).length, 8192)
  await rm(large.stdoutSpillPath)
  await assert.rejects(f.ctx.terminal.run('rove-command-that-does-not-exist'), /ENOENT|not found/)
})

test('a real timeout settles the process and cancellation before spawn creates no files', async t => {
  const f = await fixture(t)
  const started = join(f.rootDir, 'timeout-process-started')
  // Exercise a running-command deadline, allowing the native bootstrap to
  // consume its request under the parallel integration suite's startup load.
  const result = await f.ctx.terminal.run(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(started)}, 'ready'); setInterval(() => {}, 1000)`], { timeoutMs: 1000 })
  assert.equal(await exists(started), true)
  assert.equal(result.timedOut, true)
  assert.equal(result.aborted, false)
  assert.notEqual(result.code, 0)
  const path = join(f.rootDir, 'must-not-exist')
  await assert.rejects(f.ctx.terminal.run(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(path)}, '')`], { signal: AbortSignal.abort(new Error('cancelled before dispatch')) }), /cancelled before dispatch/)
  assert.equal(await exists(path), false)
})

test('cancellation waits for a live parent and its TERM-resistant child to exit', { skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t)
  const path = join(f.rootDir, 'processes.json')
  const child = `process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)`
  const parent = `const fs = require('fs'); const child = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'ignore' }); process.on('SIGTERM', () => {}); setTimeout(() => fs.writeFileSync(${JSON.stringify(path)}, JSON.stringify([process.pid, child.pid])), 150); setInterval(() => {}, 1000)`
  const controller = new AbortController()
  const pending = f.ctx.terminal.run(process.execPath, ['-e', parent], { signal: controller.signal })
  try {
    await until(() => exists(path))
    const pids = JSON.parse(await readFile(path, 'utf8')) as number[]
    assert.equal(pids.length, 2)
    for (const pid of pids) assert.equal(await running(pid), true)
    controller.abort()
    assert.equal((await pending).aborted, true)
    for (const pid of pids) assert.equal(await running(pid), false)
  } finally { controller.abort(); await pending }
})

test('unloading a plugin cancels its foreground command and waits for owned cleanup', async t => {
  const f = await fixture(t)
  const path = join(f.rootDir, 'module.pid')
  let pending!: Promise<CommandResult>
  await f.ctx.modules.mount({
    name: 'command-owner', version: '0.1.0', description: 'Own a running command', source: 'local',
    plugin: { inject: ['terminal'], apply(ctx) {
      pending = ctx.terminal.run(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(path)}, String(process.pid)); setInterval(() => {}, 1000)`])
    } },
  })
  await until(() => exists(path))
  const pid = Number(await readFile(path, 'utf8'))
  assert.equal(await running(pid), true)
  await f.ctx.modules.unregister('command-owner')
  assert.equal((await pending).aborted, true)
  assert.equal(await running(pid), false)
})

test('runtime shutdown waits for outstanding command ranges to stop', async t => {
  const f = await fixture(t)
  const path = join(f.rootDir, 'shutdown.pid')
  const pending = f.ctx.terminal.run(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(path)}, String(process.pid)); setInterval(() => {}, 1000)`])
  await until(() => exists(path))
  const pid = Number(await readFile(path, 'utf8'))
  await f.dispose()
  await pending
  assert.equal(await running(pid), false)
})


test('the agent executes a real developer command and receives its result in the next model round', async t => {
  const f = await fixture(t)
  let requests = 0
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    response.setHeader('content-type', 'application/json')
    if (++requests === 1) {
      assert.ok(payload.tools.some((tool: { function: { name: string } }) => tool.function.name === 'bash'))
      respondCompletion(response, { choices: [{ message: { content: null, tool_calls: [{
        id: 'command-1', type: 'function', function: { name: 'bash', arguments: JSON.stringify({ command: 'printf \"real command result\\n\"', description: 'Run a real developer command' }) },
      }] } }] })
    } else {
      const result = payload.messages.find((message: { role: string }) => message.role === 'tool').content
      assert.match(result, /real command result/)
      assert.equal(result.trim(), 'real command result')
      respondCompletion(response, { choices: [{ message: { content: 'The command completed successfully.' } }] })
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())) })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  await f.ctx.model.configure({ provider: 'fixture', model: 'command-model', endpoint: `http://127.0.0.1:${address.port}/v1` })
  const result = await f.ctx.agent.run('Run a developer command and report the actual result.')
  assert.equal(result.text, 'The command completed successfully.')
  assert.equal(requests, 2)
  assert.ok(f.ctx.session.events.some(event => event.type === 'agent/action' && event.data.tool === 'bash' && event.data.phase === 'completed'))
})

test('Harness filesystem provider performs atomic edits and rejects a stale observed version', async t => {
  const f = await fixture(t)
  const target = await f.ctx.fs.resolve('code.txt')
  await f.ctx.fs.writeText(target, 'before\n', { kind: 'createIfAbsent' })
  const before = await f.ctx.fs.stat(target)
  assert.ok(before?.version)
  await f.ctx.fs.editText(target, { oldString: 'before', newString: 'after', replaceAll: false }, { version: before.version })
  assert.equal(await f.ctx.fs.readText(target), 'after\n')
  await assert.rejects(f.ctx.fs.writeText(target, 'stale replacement', { kind: 'replaceIfVersion', version: before.version }), /changed since it was read/)
  assert.equal(await readFile(join(f.rootDir, 'code.txt'), 'utf8'), 'after\n')
  const entries = await f.ctx.fs.listDir(await f.ctx.fs.resolve('.'))
  assert.ok(entries.some(entry => entry.name === 'code.txt'))
})

test('a dynamic Host plugin uses the actual Harness filesystem and shell services', async t => {
  const f = await fixture(t)
  const source = `return { inject: ['fs', 'shell', 'moduleViews'], async apply(ctx) {
    const file = await ctx.fs.resolve('plugin.txt');
    await ctx.fs.writeText(file, 'created by a Host plugin');
    const result = await ctx.shell.run(ctx.shell.resolve({ command: 'printf "shell service connected"' }));
    ctx.moduleViews.publish({ module: 'provider-client', title: 'Provider client', text: await ctx.fs.readText(file), values: { Shell: result.stdout.text } });
  } }`
  const draft = await f.ctx.modules.proposeSource({ name: 'provider-client', description: 'Use Harness providers', summary: 'Verify the real service composition', capabilities: ['file access', 'shell execution'], source, baseDigest: null })
  const review = await f.ctx.modules.inspectDraft(draft.id)
  await f.ctx.modules.applyDraft(draft.id, review.digest)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'created by a Host plugin')
  assert.equal(f.ctx.moduleViews.list()[0]?.values.Shell, 'shell service connected')
  await f.ctx.modules.stop('provider-client')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
})
