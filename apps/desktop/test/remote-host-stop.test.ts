import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, readlink, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { ServerResponse } from 'node:http'
import { createAppHost } from '../electron/app-host.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { remotePackageFixture } from '../../../tests/remote-package-fixture.js'
import { planningFixture, planningTool } from '../../../tests/planning-fixture.js'

test('authenticated Host shutdown cancels the actual Agent request, drains background children and awaits plugin effects', { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-stop-agent-'))
  const model = await planningFixture(), plugin = await remotePackageFixture(root)
  const keys = ['ROVE_WORKSPACE', 'ROVE_DATA_HOME', 'ROVE_SETTINGS_PATH', 'ROVE_PLUGIN_CONFIG', 'ROVE_CONFIG_PATCH', 'ROVE_SESSION_ID', 'ROVE_PLUGIN_DEV', 'ROVE_PLUGIN_PROFILE'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  for (const key of keys) delete process.env[key]
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_DATA_HOME: join(root, 'data'), ROVE_SETTINGS_PATH: join(root, 'data/settings.json'), ROVE_PLUGIN_CONFIG: plugin.config })
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined, client: RemoteHostClient | undefined
  let held: ServerResponse | undefined, stopped: Promise<void> | undefined
  const until = async (condition: () => Promise<boolean> | boolean) => {
    const deadline = Date.now() + 10000
    while (!await condition()) { assert.ok(Date.now() < deadline, 'Expected remote Host cleanup to settle'); await delay(10) }
  }
  try {
    const source = join(plugin.packageDir, 'index.js'), marker = join(root, 'plugin-disposed')
    await writeFile(source, `import { writeFile } from 'node:fs/promises';\n` + (await readFile(source, 'utf8')).replace("super(ctx, 'remoteCounter')", `super(ctx, 'remoteCounter'); ctx.effect(() => async () => { await writeFile(${JSON.stringify(marker)}, 'disposed'); });`))
    host = await createAppHost({ remote: { port: 0, stop: () => stopped ??= host!.dispose() } })
    client = await RemoteHostClient.connect(host.remote!.loginUrl)
    await invokeHost(client, undefined, 'rove:host:activate')
    const page = { windowId: 'stopping-agent', pageId: 'first' }
    const invoke = (channel: string, ...args: unknown[]) => invokeHost(client!, page, channel, ...args)
    await invoke('rove:client:boot')
    await invoke('rove:model:configure', { provider: 'fixture', model: 'host-stop-agent', endpoint: model.endpoint })
    const session = await invoke('rove:sessions:current')
    model.respond((_body, response) => {
      if (model.requests.length === 1) planningTool(response, 'bash', {
        command: 'sleep 300 & echo $! > background-child.pid; wait', description: 'Keep remote work running', run_in_background: true,
      })
      else held = response
    })
    const agent = invoke('rove:agent', 'Start background work, then wait for more guidance.', session).catch(error => error)
    await until(() => held !== undefined)
    assert.match(String(model.requests[1]!.messages.filter(message => message.role === 'tool').at(-1)?.content), /^started background job /)
    await until(async () => readFile(join(root, 'background-child.pid'), 'utf8').then(text => /^\d+\s*$/.test(text), error => { if (error.code === 'ENOENT') return false; throw error }))
    const reported = Number(await readFile(join(root, 'background-child.pid'), 'utf8'))
    // The original confined provider can give Bash its own PID namespace.
    // Observe that exact process from the parent namespace before checking exit.
    let pid = reported
    if (process.platform === 'linux') {
      const matches: number[] = []
      for (const entry of await readdir('/proc')) {
        if (!/^\d+$/.test(entry)) continue
        try {
          if (await readlink(`/proc/${entry}/cwd`) !== root) continue
          const status = await readFile(`/proc/${entry}/status`, 'utf8')
          const namespaced = /^NSpid:\s+(.+)$/m.exec(status)?.[1]?.trim().split(/\s+/).at(-1)
          if (Number(namespaced) === reported) matches.push(Number(entry))
        } catch (error) {
          if (!['ENOENT', 'EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
        }
      }
      assert.equal(matches.length, 1, 'Find the original sandbox child in the host PID namespace')
      pid = matches[0]!
    }
    process.kill(pid, 0)
    assert.equal((await invoke('rove:activity') as { agentBusy: boolean }).agentBusy, true)
    await client.stop()
    await until(() => stopped !== undefined)
    await stopped
    await agent
    await until(() => held!.destroyed)
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    assert.equal(await readFile(marker, 'utf8'), 'disposed')
    assert.equal(model.requests.length, 2, 'Shutdown must not wake the Agent for job completion')
  } finally {
    held?.destroy(); client?.disconnect()
    try { await (stopped ?? host?.dispose()) }
    finally {
      await model.close()
      for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key] }
      await rm(root, { recursive: true, force: true })
    }
  }
})
