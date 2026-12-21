import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { RemoteHostClient } from '../apps/desktop/dist/electron/remote-host-client.js'
import { invokeHost } from '../apps/desktop/dist/electron/native-host-request.js'

const entry = fileURLToPath(new URL('../apps/desktop/dist/electron/remote-host-command.js', import.meta.url))
const present = path => access(path).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error })
const read = path => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
const quote = value => `'${value.replaceAll("'", "'\\''")}'`
async function until(condition, message, milliseconds = 15000) {
  const deadline = Date.now() + milliseconds
  while (!await condition()) { assert.ok(Date.now() < deadline, message); await delay(10) }
}
async function running(pid) {
  try {
    process.kill(pid, 0)
    // A detached child can await reaping by the container's init after exit.
    if (process.platform === 'linux') return !(await readFile(`/proc/${pid}/stat`, 'utf8')).match(/\) [ZX] /)
    return true
  } catch (error) { if (['ENOENT', 'ESRCH'].includes(error.code)) return false; throw error }
}
function command(action, options) {
  const child = spawn(process.execPath, [entry, action], { env: { ...process.env, SHELL: '/bin/bash' }, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = '', stderr = ''
  child.stdout.on('data', bytes => { stdout += bytes })
  child.stderr.on('data', bytes => { stderr += bytes })
  child.stdin.on('error', () => { /* Early command exit owns the reported failure. */ })
  child.stdin.end(JSON.stringify(options))
  const timer = setTimeout(() => child.kill('SIGKILL'), 30000)
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code, signal) => { clearTimeout(timer); resolve({ code, signal, stdout, stderr }) })
  })
  return { child, done }
}
async function successful(action, options) {
  const result = await command(action, options).done
  assert.equal(result.code, 0, `${action} failed: ${result.stderr}`)
  assert.equal(result.signal, null)
  return JSON.parse(result.stdout)
}
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'rove-managed-host-'))
  const options = { workspace: join(root, "project 雪's work"), home: join(root, 'host home') }
  await mkdir(options.workspace)
  return { root, options, state: join(options.home, 'host.json'), lock: join(options.home, 'host-process.lock'),
    async close() {
      try { await successful('stop', options) }
      finally { await rm(root, { recursive: true, force: true }) }
    } }
}

test('a remote Host outlives its launcher and disconnect, while authenticated stop drains its work and retains saved modules', { timeout: 90000 }, async () => {
  const f = await fixture()
  let client
  try {
    const started = await successful('start', f.options)
    assert.equal(started.running, true)
    assert.equal(started.info.workspace, f.options.workspace)
    assert.equal(started.info.stopSupported, true)
    const record = JSON.parse(await readFile(f.state, 'utf8'))
    assert.equal(await running(record.pid), true, 'The daemon survives the exited launcher')
    assert.equal((await stat(f.state)).mode & 0o777, 0o600)
    assert.equal((await stat(join(f.options.home, 'host.log'))).mode & 0o777, 0o600)
    assert.equal((await stat(f.options.home)).mode & 0o777, 0o700)
    assert.deepEqual(await successful('start', f.options), started, 'Repeated start reuses the running process')
    const status = await successful('status', f.options)
    assert.deepEqual(status, { running: true, info: started.info })
    assert.ok(!JSON.stringify(status).includes('token'))
    client = await RemoteHostClient.connect(started.loginUrl)
    const origin = client.origin
    const login = await fetch(started.loginUrl, { redirect: 'manual' })
    await login.body?.cancel()
    const cookie = login.headers.getSetCookie()[0].split(';')[0]
    const headers = { cookie, origin, 'x-rove-host-instance': started.info.instanceId }
    for (const [request, expected] of [
      [{ method: 'POST' }, 401],
      [{ method: 'POST', headers: { ...headers, origin: 'https://untrusted.example' } }, 403],
      [{ method: 'POST', headers: { ...headers, 'x-rove-host-instance': 'previous-process' } }, 409],
      [{ method: 'GET', headers }, 405],
      [{ method: 'POST', headers, body: 'unexpected' }, 400],
    ]) {
      const response = await fetch(`${origin}/api/rove/stop`, request)
      await response.body?.cancel()
      assert.equal(response.status, expected)
      assert.equal((await successful('status', f.options)).info.instanceId, started.info.instanceId)
    }
    const page = { windowId: 'managed-host-window', pageId: 'first' }
    const invoke = (channel, ...args) => invokeHost(client, page, channel, ...args)
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    const session = await invoke('rove:sessions:current')
    await invoke('rove:module:create', { name: 'retained-note', description: 'Survives remote Host stop', template: 'note' })
    const module = await invoke('rove:module:inspect', 'retained-note')
    await invoke('rove:module:load', 'retained-note', module.digest)
    await invoke('rove:terminal:create', 'managed-shell', 'Managed shell', { tabId: 'managed-shell', workspace: f.options.workspace, restore: false })
    await invoke('rove:terminal:connect', 'managed-shell', 'managed-shell', f.options.workspace)
    const proof = join(f.options.workspace, 'shell-proof')
    await invoke('rove:terminal:write', { id: 'managed-shell', value: `export ROVE_HOST_PROOF=retained; sleep 300 & printf '%s %s %s' "$$" "$!" "$ROVE_HOST_PROOF" > ${quote(proof)}\n` })
    await until(async () => (await read(proof)).endsWith('retained'), 'The real remote shell must run')
    const [shell, background] = (await read(proof)).split(' ').map(Number)
    assert.equal(await running(shell), true)
    assert.equal(await running(background), true)
    client.disconnect()
    assert.equal(await running(shell), true)
    client = await RemoteHostClient.connect((await successful('start', f.options)).loginUrl)
    await invoke('rove:terminal:write', { id: 'managed-shell', value: `printf '%s %s' "$$" "$ROVE_HOST_PROOF" > ${quote(proof)}\n` })
    await until(async () => await read(proof) === `${shell} retained`, 'Disconnect must preserve the actual shell environment')
    await client.stop()
    await until(async () => !await present(f.state) && !await present(f.lock) && !await running(record.pid), 'The Host must release its state, process lock and process')
    await until(async () => !await running(shell) && !await running(background), 'Original disposal must drain shells and their children')
    await assert.rejects(fetch(origin), /fetch failed/)
    client.disconnect()
    const restarted = await successful('start', f.options)
    assert.notEqual(restarted.info.instanceId, started.info.instanceId)
    await assert.rejects(RemoteHostClient.connect(`${new URL(restarted.loginUrl).origin}/?token=${new URL(started.loginUrl).searchParams.get('token')}`), { kind: 'authentication' })
    client = await RemoteHostClient.connect(restarted.loginUrl)
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    await invoke('rove:sessions:select', session)
    assert.equal((await invoke('rove:module:inspect', 'retained-note')).source, module.source)
    assert.deepEqual(await invoke('rove:terminal:list', f.options.workspace), [])
    assert.deepEqual(await successful('stop', f.options), { running: false })
    assert.deepEqual(await successful('status', f.options), { running: false })
    assert.ok(!(await read(join(f.options.home, 'host.log'))).includes(new URL(started.loginUrl).searchParams.get('token')))
  } finally { client?.disconnect(); await f.close() }
})

test('remote launch refuses a different project, active control owner and broken profile without replacing the running Host', { timeout: 60000 }, async () => {
  const f = await fixture()
  try {
    const started = await successful('start', f.options)
    const other = join(f.root, 'other')
    await mkdir(other)
    const refused = await command('start', { ...f.options, workspace: other }).done
    assert.equal(refused.code, 1)
    assert.match(refused.stderr, /different workspace/)
    assert.deepEqual(await successful('status', f.options), { running: true, info: started.info })
    const control = join(f.options.home, 'host-control.lock')
    await writeFile(control, String(process.pid))
    const concurrent = await command('start', f.options).done
    assert.equal(concurrent.code, 1)
    assert.match(concurrent.stderr, /another package transaction is active/)
    await rm(control)
    assert.deepEqual(await successful('start', f.options), started)
    await successful('stop', f.options)
    // A stopped process can leave a rendezvous file after abrupt process death.
    const departed = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' })
    await new Promise(resolve => departed.once('exit', resolve))
    await writeFile(f.state, JSON.stringify({ ...f.options, schemaVersion: 1, pid: departed.pid, info: started.info, loginUrl: started.loginUrl }))
    assert.deepEqual(await successful('status', f.options), { running: false })
    const recovered = await successful('start', f.options)
    assert.notEqual(recovered.info.instanceId, started.info.instanceId)
    await successful('stop', f.options)
    const broken = { ...f.options, profileDir: other }
    const failed = await command('start', broken).done
    assert.equal(failed.code, 1)
    assert.ok(failed.stderr)
    assert.equal(await present(f.state), false)
    assert.equal(await present(f.lock), false)
    assert.equal(await present(control), false)
    assert.equal((await successful('start', f.options)).running, true)
  } finally { await f.close() }
})

test('cancelling remote startup drains the known child and permits a later start', { timeout: 60000 }, async () => {
  const f = await fixture()
  try {
    const launch = command('start', f.options)
    await until(() => present(f.lock), 'The daemon must acquire its original process lock')
    const pid = Number(await read(f.lock))
    launch.child.kill('SIGTERM')
    const result = await launch.done
    assert.equal(result.code, 1)
    assert.equal(result.stdout, '')
    await until(async () => !await running(pid) && !await present(f.lock), 'Cancelled startup must drain its child')
    assert.equal(await present(f.state), false)
    assert.equal((await successful('start', f.options)).running, true)
  } finally { await f.close() }
})
