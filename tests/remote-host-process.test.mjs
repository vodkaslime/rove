import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RemoteHostClient } from '../apps/desktop/dist/electron/remote-host-client.js'

test('the source remote Host entry starts an authenticated listener and drains it on SIGTERM', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-remote-entry-'))
  const env = { ...process.env, ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'data/settings.json') }
  for (const key of ['ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_PLUGIN_PROFILE', 'ROVE_SESSION_ID', 'ROVE_MODEL', 'ROVE_PROVIDER', 'ROVE_BASE_URL', 'ROVE_API_KEY']) delete env[key]
  const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/remote-host.mjs', import.meta.url)), '--port', '0'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let diagnostics = ''
  child.stderr.on('data', data => { diagnostics += data })
  const exit = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal })) })
  let timer
  let client
  try {
    const ready = await new Promise((resolve, reject) => {
      let output = ''
      timer = setTimeout(() => reject(new Error(`Remote Host startup did not settle: ${diagnostics}`)), 15000)
      child.stdout.on('data', data => {
        output += data
        const origin = /Rove Host listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1]
        const loginUrl = /Sign in with the original Harness session: (http:\/\/[^\s]+)/.exec(output)?.[1]
        if (origin && loginUrl) { clearTimeout(timer); resolve({ origin, loginUrl }) }
      })
      exit.then(() => reject(new Error(`Remote Host exited before readiness: ${diagnostics}`)), reject)
    })
    client = await RemoteHostClient.connect(ready.loginUrl)
    assert.equal(client.info.workspace, root)
    assert.equal(client.origin, ready.origin)
    const activity = await client.fetch(new Request('http://rove/invoke', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel: 'rove:activity', args: [] }),
    }))
    assert.equal(activity.status, 200)
    assert.equal((await activity.json()).result.agentBusy, false)
    child.kill('SIGTERM')
    assert.deepEqual(await exit, { code: 0, signal: null })
    await assert.rejects(fetch(ready.origin), /fetch failed/)
  } finally {
    clearTimeout(timer)
    client?.disconnect()
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await exit
    await rm(root, { recursive: true, force: true })
  }
})
