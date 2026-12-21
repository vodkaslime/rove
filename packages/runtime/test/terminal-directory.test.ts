import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime, parseTerminalContexts } from '../dist/index.js'
import { observeTerminalDirectory } from '../dist/terminal-directory.js'

const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`
async function until(check: () => boolean | Promise<boolean>) {
  const end = Date.now() + 8000
  while (!await check()) { assert.ok(Date.now() < end, 'Directory observation timed out'); await delay(20) }
}

test('directory observation waits for the Harness bootstrap to exec the target shell', { skip: process.platform !== 'linux' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-directory-bootstrap-'))
  const bootstrap = join(root, 'bootstrap'), target = join(root, 'target')
  await mkdir(bootstrap); await mkdir(target)
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    delete process.env.DSH_SUBPROCESS_RUNNER;
    process.stdout.write('bootstrap\\n');
    process.stdin.once('data', () => {
      process.chdir(${JSON.stringify(target)});
      process.execve('/bin/sh', ['/bin/sh', '-c', 'printf "shell\\n"; exec sleep 30'], process.env);
    });
  `], { cwd: bootstrap, env: { ...process.env, DSH_SUBPROCESS_RUNNER: join(root, 'request.json') }, stdio: ['pipe', 'pipe', 'pipe'] })
  const exited = once(child, 'exit')
  let output = ''
  child.stdout.on('data', chunk => { output += chunk.toString() })
  const observed = observeTerminalDirectory(child.pid!)
  t.after(async () => {
    observed.dispose()
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    await exited
    await rm(root, { recursive: true, force: true })
  })
  await until(() => output.includes('bootstrap'))
  assert.equal(observed.read(), undefined, 'The bootstrap directory must never become saved shell state')
  child.stdin.write('start\n')
  await until(() => output.includes('shell'))
  assert.equal(observed.read()?.path, target)
  child.kill('SIGTERM')
  await exited
  assert.equal(observed.read(), undefined)
})

test('an empty launch environment cannot admit the bootstrap directory before the shell starts', { skip: process.platform !== 'linux' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-directory-empty-environment-'))
  const bootstrap = join(root, 'bootstrap'), target = join(root, 'target')
  await mkdir(bootstrap); await mkdir(target)
  const runner = `
    delete process.env.DSH_SUBPROCESS_RUNNER;
    process.stdout.write('bootstrap\\n');
    process.stdin.once('data', () => {
      process.chdir(${JSON.stringify(target)});
      process.execve('/bin/sh', ['/bin/sh', '-c', 'printf "shell\\n"; exec sleep 30'], { PATH: '/usr/bin:/bin' });
    });
  `
  // Hold the empty /proc environment seen during exec, then enter the actual
  // bootstrap phase. Both phases must remain absent from saved shell state.
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    process.stdout.write('empty-environment\\n');
    process.stdin.once('data', () => process.execve(process.execPath,
      [process.execPath, '--input-type=module', '-e', ${JSON.stringify(runner)}],
      { DSH_SUBPROCESS_RUNNER: ${JSON.stringify(join(root, 'request.json'))} }));
  `], { cwd: bootstrap, env: {}, stdio: ['pipe', 'pipe', 'pipe'] })
  const exited = once(child, 'exit')
  let output = ''
  child.stdout.on('data', chunk => { output += chunk.toString() })
  const observed = observeTerminalDirectory(child.pid!)
  t.after(async () => {
    observed.dispose()
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    await exited
    await rm(root, { recursive: true, force: true })
  })
  await until(() => output.includes('empty-environment'))
  assert.equal(await readFile(`/proc/${child.pid}/environ`, 'utf8'), '')
  assert.equal(observed.read(), undefined, 'An empty environment does not prove that exec completed')
  child.stdin.write('bootstrap\n')
  await until(() => output.includes('bootstrap'))
  assert.equal(observed.read(), undefined, 'A later bootstrap marker must still defer observation')
  child.stdin.write('shell\n')
  await until(() => output.includes('shell'))
  assert.equal(observed.read()?.path, target)
})

test('local process directories follow cd and rename without trusting output or foreground children', { skip: process.platform !== 'linux' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-directory-'))
  const directory = join(rootDir, "space 中文 ' ; $(touch unexpected)"), child = join(rootDir, 'child')
  await mkdir(directory); await mkdir(child)
  const runtime = await createRoveRuntime({ rootDir, profile: null, terminal: { shellIntegration: false } })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = runtime.ctx.terminal
  const previousShell = process.env.SHELL
  process.env.SHELL = '/bin/sh'
  try { await terminal.openSession({ id: 'local' }) }
  finally { if (previousShell === undefined) delete process.env.SHELL; else process.env.SHELL = previousShell }
  await until(() => {
    const observed = terminal.snapshotDirectory('local')
    if (!observed) return false
    assert.equal(observed.path, rootDir, 'The original provider must not expose its bootstrap directory')
    return true
  })
  await terminal.writeSession('local', `cd ${quote(directory)}\n`)
  await until(() => terminal.snapshotDirectory('local')?.path === directory)
  await terminal.writeSession('local', "printf '\\033]7;file://remote.example/pretend\\007'\n")
  await until(async () => (await terminal.readSession('local')).terminal.reportedDirectory?.path === '/pretend')
  assert.equal((await terminal.readSession('local')).terminal.observedDirectory?.path, directory)
  await terminal.writeSession('local', `sh -c ${quote(`cd ${quote(child)}; pwd > child-started; sleep 30`)}\n`)
  await until(async () => { try { return (await readFile(join(child, 'child-started'), 'utf8')).trim() === child } catch { return false } })
  assert.equal(terminal.snapshotDirectory('local')?.path, directory)
  await terminal.writeSession('local', '\u0003')
  const moved = join(rootDir, 'renamed')
  await rename(directory, moved)
  await until(() => terminal.snapshotDirectory('local')?.path === moved)
  await rm(moved, { recursive: true })
  assert.equal(terminal.snapshotDirectory('local')?.path, moved)
  const capture = await terminal.readSession('local')
  assert.deepEqual(parseTerminalContexts([capture]), [capture])
  assert.throws(() => parseTerminalContexts([{ ...capture, terminal: { ...capture.terminal, observedDirectory: { path: directory, capturedAt: 'invalid' } } }]), /observed terminal directory/)
  await terminal.closeSession('local')
  await assert.rejects(readFile(join(rootDir, 'unexpected')), { code: 'ENOENT' })
  assert.throws(() => terminal.snapshotDirectory('local'), /closed/)
})

test('a saved directory starts a fresh shell there without replaying commands or environment', { skip: process.platform !== 'linux' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-directory-reopen-'))
  const directory = join(rootDir, 'working directory')
  await mkdir(directory)
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = runtime.ctx.terminal
  await terminal.openSession({ id: 'before' })
  await terminal.writeSession('before', `cd ${quote(directory)}; export ROVE_DIRECTORY_ENV=old; printf x >> executions\n`)
  await until(async () => {
    try { return await readFile(join(directory, 'executions'), 'utf8') === 'x' } catch { return false }
  })
  const saved = terminal.snapshotDirectory('before')!
  assert.equal(saved.path, directory)
  await terminal.writeSession('before', 'exit\n')
  await until(() => terminal.listSessions()[0]?.phase === 'exited')
  assert.equal(terminal.snapshotDirectory('before')?.path, directory)
  await terminal.closeSession('before')
  const reopened = await terminal.openSession({ id: 'after', restoreDirectory: saved.path })
  assert.equal(reopened.directoryWarning, undefined)
  await terminal.writeSession('after', 'printf "%s" "${ROVE_DIRECTORY_ENV-unset}" > fresh-environment\n')
  await until(async () => {
    try { return await readFile(join(directory, 'fresh-environment'), 'utf8') === 'unset' } catch { return false }
  })
  assert.equal(terminal.listSessions()[0]?.initialCwd, directory)
  assert.equal(await readFile(join(directory, 'executions'), 'utf8'), 'x')
})

test('missing, non-directory and inaccessible saved paths fall back before launching one usable shell', { skip: process.platform !== 'linux' }, async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-directory-fallback-'))
  const file = join(rootDir, 'file'), denied = join(rootDir, 'denied')
  await writeFile(file, 'not a directory'); await mkdir(denied); await chmod(denied, 0)
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await chmod(denied, 0o700); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = runtime.ctx.terminal
  const paths = [join(rootDir, 'missing'), file, ...(process.getuid?.() === 0 ? [] : [denied])]
  for (const [i, path] of paths.entries()) {
    const opened = await terminal.openSession({ id: `fallback-${i}`, restoreDirectory: path })
    assert.match(opened.directoryWarning!, /Could not restore working directory/)
    assert.ok(opened.directoryWarning!.includes(path))
    assert.equal(terminal.listSessions().find(row => row.id === opened.id)?.initialCwd, rootDir)
    await terminal.writeSession(opened.id, `printf ready > fallback-${i}\n`)
    await until(async () => {
      try { return await readFile(join(rootDir, `fallback-${i}`), 'utf8') === 'ready' } catch { return false }
    })
    await terminal.closeSession(opened.id)
  }
})
