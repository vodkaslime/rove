import test from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { ServerResponse } from 'node:http'
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocess from '@deepseek-ai/dsh-subprocess-local'
import { openSshSession } from '../electron/ssh-tunnel.js'
import { createSshPluginManagement } from '../electron/ssh-plugin-management.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { sshServerFixture } from '../../../tests/ssh-server-fixture.js'
import { registryFixture } from '../../../tests/registry-fixture.js'
import { planningFixture, planningReply } from '../../../tests/planning-fixture.js'
import { coreProfileSourceLimit } from '../electron/core-profile.js'

const text = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
async function until(condition: () => boolean | Promise<boolean>, description: string, timeout = 60000) {
  const deadline = Date.now() + timeout
  while (!await condition()) { assert.ok(Date.now() < deadline, description); await delay(20) }
}

async function fixture(t: test.TestContext) {
  const bundle = process.env.ROVE_REMOTE_HOST_PACKAGE
  assert.ok(bundle, 'Supply the matching real remote Host package')
  const payload = resolve(bundle, 'payload'), server = await sshServerFixture({ isolatedHome: true }), ctx = new Context()
  const root = join(server.root, 'controller'), workspace = join(server.remoteHome!, "plugin project ' 雪 $() `literal`"), home = join(server.remoteHome!, 'managed')
  await mkdir(workspace); await ctx.plugin(LocalSubprocess); await server.trust()
  const registry = await registryFixture(root, join(payload, 'runtime'))
  // Only the existing fixture registry executable differs from the real bundled runtime.
  await cp(join(payload, 'runtime/pnpm/package.json'), join(registry.runtime, 'pnpm/package.json'))
  for (const file of ['install.mjs', 'package-identities.json', 'package.json']) await cp(join(payload, file), join(root, file))
  const project = { workspace, home, runtime: root }
  const command = [join(root, 'runtime/node/node'), join(root, 'install.mjs')]
  const open = () => openSshSession(ctx.subprocess, { destination: server.destination, configFile: server.configFile }, AbortSignal.timeout(15000), async () => server.passphrase)
  const session = await open()
  assert.equal((await session.execute(['sh', '-c', 'printf "%s" "$HOME"'], undefined, AbortSignal.timeout(10000))).stdout, server.remoteHome)
  const installed = JSON.parse((await session.execute(command, JSON.stringify(project), AbortSignal.timeout(180000))).stdout) as { loginUrl: string }
  const forward = await session.forward(Number(new URL(installed.loginUrl).port), undefined, AbortSignal.timeout(10000))
  const manager = createSshPluginManagement(session, project, { ...forward.options, project: workspace }, forward)
  const record = async () => JSON.parse(await readFile(join(home, 'host.json'), 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  t.after(async () => {
    try {
      const saved = await text(join(home, 'host.json'))
      if (saved) {
        const client = await RemoteHostClient.connect((JSON.parse(saved) as { loginUrl: string }).loginUrl)
        try { await client.stop() } finally { client.disconnect() }
        await until(async () => !await text(join(home, 'host.json')), 'Fixture Host must stop')
      }
    } finally {
      await session.close(); await ctx.fiber.dispose(); await registry.close(); await server.close()
    }
  })
  const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../../../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
  async function archive(version: string, broken = false) {
    const directory = join(root, 'archives', version), name = '@rove-example/remote-view'
    await mkdir(join(directory, 'package'), { recursive: true })
    await writeFile(join(directory, 'package/package.json'), JSON.stringify({ name, version, type: 'module', exports: { '.': './index.js' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
    await writeFile(join(directory, 'package/cordis.patch.yml'), JSON.stringify([{ insert: [{ id: 'remote-view', name }] }]))
    await writeFile(join(directory, 'package/index.js'), broken ? "export function apply() { console.log('Candidate startup diagnostics\\n'.repeat(256)); throw new Error('Remote view fixture needs repair') }\n"
      : `export const inject = ['moduleViews']; export function apply(ctx) { ctx.moduleViews.publish({ module: 'remote-package-view', title: 'Installed remote view', text: ${JSON.stringify(version)}, values: {} }); }\n`)
    const path = join(directory, 'package 雪.tgz')
    await tar.c({ gzip: true, file: path, cwd: directory }, ['package'])
    return path
  }
  return { root, home, workspace, project, command, session, manager, registry, open, record, archive }
}

test('concurrent inventory refreshes settle before a native package mutation checks its Host identity', { timeout: 240000 }, async t => {
  const f = await fixture(t), signal = () => AbortSignal.timeout(60000)
  const reads = await Promise.allSettled([f.manager.list(signal()), f.manager.list(signal()), f.manager.list(signal())])
  assert.deepEqual(reads.map(read => read.status), ['fulfilled', 'fulfilled', 'fulfilled'], JSON.stringify(reads.map(read => read.status === 'rejected' ? String(read.reason) : read.value.info!.instanceId)))
  const pending = f.manager.list(signal())
  const rejected = assert.rejects(f.manager.addArchive(await f.archive('1.0.0'), undefined, 'old-instance', signal()), /Host process changed/)
  await pending; await rejected
  assert.deepEqual((await f.manager.list(signal())).plugins, [])
})

test('remote core configuration uses the original transaction, retains exact large sources, refuses conflicts and repairs a stopped Host', { timeout: 360000 }, async t => {
  const f = await fixture(t), signal = () => AbortSignal.timeout(180000)
  const [initial, profile, duplicate] = await Promise.all([f.manager.list(signal()), f.manager.readProfile(signal()), f.manager.readProfile(signal())])
  assert.deepEqual(profile, duplicate)
  assert.equal(profile.source, '[]\n')
  assert.equal(profile.path, join(f.home, 'profiles/desktop/cordis.patch.yml'))
  const directory = join(f.home, 'profiles/desktop'), asset = join(directory, 'retained-source.js')
  await writeFile(asset, 'export const retained = true\n')
  let current = initial
  const apply = async (revision: string, source: string) => {
    const result = await f.manager.mutate({ type: 'profile-refresh', revision, source }, current.info?.instanceId, signal())
    current = result
    return result.profile!
  }
  await assert.rejects(apply(profile.revision, '- id: ['), /failed to parse/)
  assert.equal((await f.record()).info.instanceId, initial.info!.instanceId)
  await assert.rejects(apply(profile.revision, '- id: terminal\n  config:\n    maxOutputBytes: -1\n'), /maxOutputBytes must be a positive integer/)
  assert.equal((await f.manager.readProfile(signal())).revision, profile.revision)
  // The original remote health check stops the active Host before probing and
  // starts it again after rejection. A caller must observe that new instance.
  await assert.rejects(apply(profile.revision, '[]\n'), /Host process changed/)
  current = await f.manager.list(signal())

  // Escaped tabs exceed the generic SSH output budget, including near the 1 MiB source limit.
  const large = '#' + '\t'.repeat(coreProfileSourceLimit - 5) + '\n[]\n'
  assert.equal(Buffer.byteLength(large), coreProfileSourceLimit)
  await assert.rejects(apply(profile.revision, large + '#'), /at most 1 MiB/)
  const applied = await apply(profile.revision, large)
  assert.equal(applied.source, large)
  assert.equal(await text(profile.path), large)
  assert.notEqual(current.info!.instanceId, initial.info!.instanceId)
  const [listed, loaded] = await Promise.all([f.manager.list(signal()), f.manager.readProfile(signal())])
  assert.equal(listed.info!.instanceId, current.info!.instanceId)
  assert.deepEqual(loaded, applied)

  await writeFile(profile.path, '# External edit\n[]\n')
  await assert.rejects(apply(applied.revision, '[]\n'), /installed packages changed.*draft is retained/)
  const external = await f.manager.readProfile(signal())
  const packageFile = join(directory, 'package.json')
  await writeFile(packageFile, (await text(packageFile)) + '\n')
  await assert.rejects(apply(external.revision, '[]\n'), /installed packages changed/)
  const fresh = await f.manager.readProfile(signal())
  const repaired = await apply(fresh.revision, '# Applied through SSH\n[]\n')
  assert.equal((await f.manager.progress())!.operation, 'Apply core configuration')

  const host = await RemoteHostClient.connect(current.loginUrl!)
  try { await host.stop() } finally { host.disconnect() }
  await until(async () => !await text(join(f.home, 'host.json')), 'Profile repair starts without an HTTP Host')
  await writeFile(profile.path, '- id: terminal\n  config:\n    maxOutputBytes: -1\n')
  const stopped = await f.manager.list(signal())
  assert.equal(stopped.running, false)
  current = stopped
  const broken = await f.manager.readProfile(signal())
  assert.notEqual(broken.revision, repaired.revision)
  await apply(broken.revision, '[]\n')
  assert.equal(current.running, true)
  assert.equal(await text(profile.path), '[]\n')
  assert.equal(await text(asset), 'export const retained = true\n')
  assert.equal(await text(join(f.home, 'desktop/pending.json')), '')
})

test('remote packages retain original busy checks, install/update/rollback/remove and reconnect on the same SSH master', { timeout: 600000 }, async t => {
  const f = await fixture(t), model = await planningFixture()
  let client: RemoteHostClient | undefined, held: ServerResponse | undefined
  t.after(async () => { held?.destroy(); client?.disconnect(); await model.close() })
  const signal = () => AbortSignal.timeout(180000)
  const page = { windowId: 'remote-packages', pageId: 'remote-packages-page' }
  const invoke = (channel: string, ...args: unknown[]) => invokeHost(client!, page, channel, ...args)
  async function reconnect() {
    client?.disconnect()
    const listed = await f.manager.list(signal())
    assert.equal(listed.running, true)
    client = await RemoteHostClient.connect(listed.loginUrl!)
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    return listed
  }
  const original = await reconnect(), originalId = original.info!.instanceId
  assert.deepEqual(original.plugins, [])
  assert.equal((await f.manager.list(signal())).info!.instanceId, originalId, 'Reading inventory must not restart the Host')
  await invoke('rove:module:create', { name: 'retained-note', description: 'Retain during package operations', template: 'note' })
  const saved = await invoke('rove:module:inspect', 'retained-note')
  const profile = join(f.home, 'profiles/desktop')
  await mkdir(join(profile, 'assets')); await writeFile(join(profile, 'assets/retained.txt'), 'Remote user asset\n')
  await writeFile(join(profile, 'cordis.patch.yml'), '[]\n')
  const firstArchive = await f.archive('1.0.0')
  await assert.rejects(f.manager.addArchive(firstArchive, undefined, 'old-instance', signal()), /Host process changed/)
  assert.equal((await f.record()).info.instanceId, originalId)
  await invoke('rove:model:configure', { provider: 'fixture', model: 'plugin-work', endpoint: model.endpoint })
  const sessionId = await invoke('rove:sessions:current')
  model.respond((_body, response) => { held = response })
  const agent = invoke('rove:agent', 'Keep this conversation while packages change.', sessionId)
  await until(() => held !== undefined, 'Expected a real busy Agent')
  await assert.rejects(f.manager.addArchive(firstArchive, undefined, originalId, signal()), /Finish or cancel all remote agent tasks/)
  const busyProfile = await f.manager.readProfile(signal())
  await assert.rejects(f.manager.mutate({ type: 'profile-refresh', revision: busyProfile.revision, source: '# Must wait for the Agent\n[]\n' }, originalId, signal()), /Finish or cancel all remote agent tasks/)
  assert.equal(await text(busyProfile.path), busyProfile.source)
  assert.equal((await f.record()).info.instanceId, originalId)
  planningReply(held!, 'Saved conversation before package changes.'); held = undefined
  await agent
  client!.disconnect()
  const added = await f.manager.addArchive(firstArchive, undefined, originalId, signal())
  assert.notEqual(added.info!.instanceId, originalId)
  assert.equal(added.origin, original.origin, 'The same local address must survive remote port replacement')
  assert.equal(added.plugins[0]!.version, '1.0.0')
  assert.ok(added.plugins[0]!.archive)
  await reconnect()
  assert.ok((await invoke('rove:state') as { views: { module: string; text: string }[] }).views.some(view => view.module === 'remote-package-view' && view.text === '1.0.0'))
  assert.deepEqual(await invoke('rove:module:inspect', 'retained-note'), saved)
  const files = ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml', 'assets/retained.txt']
  const hashes = () => Promise.all(files.map(async file => createHash('sha256').update(await readFile(join(profile, file))).digest('hex')))
  const before = await hashes()
  const bad = await f.archive('2.0.0', true)
  await assert.rejects(f.manager.addArchive(bad, '@rove-example/remote-view', client!.info.instanceId, signal()), (error: Error) => {
    assert.match(error.message, /Remote view fixture needs repair/)
    assert.doesNotMatch(error.message, /Candidate startup diagnostics|Progress:|Checking the candidate/)
    return true
  })
  const failed = await f.manager.progress()
  assert.match(failed!.error!, /Remote view fixture needs repair/)
  assert.doesNotMatch(failed!.error!, /Candidate startup diagnostics|Progress:|Checking the candidate/)
  assert.match(failed!.output, /Candidate startup diagnostics/)
  assert.match(failed!.output, /Remote view fixture needs repair/)
  assert.deepEqual(await hashes(), before, 'Original health checking retains the actual preceding profile')
  const restored = await reconnect()
  assert.equal(restored.plugins[0]!.version, '1.0.0')
  const repaired = await f.archive('2.0.0')
  await f.manager.addArchive(repaired, '@rove-example/remote-view', restored.info!.instanceId, signal())
  await reconnect()
  assert.ok((await invoke('rove:state') as { views: { module: string; text: string }[] }).views.some(view => view.module === 'remote-package-view' && view.text === '2.0.0'))
  await f.manager.mutate({ type: 'plugin-add', spec: '@rove-example/focus-timer@0.1.0' }, client!.info.instanceId, signal())
  let current = await reconnect()
  await f.manager.mutate({ type: 'plugin-update', name: '@rove-example/focus-timer', version: '0.2.0' }, current.info!.instanceId, signal())
  current = await reconnect()
  assert.equal(current.plugins.find(plugin => plugin.name === '@rove-example/focus-timer')!.version, '0.2.0')
  await assert.rejects(f.manager.mutate({ type: 'plugin-update', name: '@rove-example/focus-timer', version: '0.3.0' }, current.info!.instanceId, signal()), /Fixture incompatible Host plugin/)
  current = await reconnect()
  assert.equal(current.plugins.find(plugin => plugin.name === '@rove-example/focus-timer')!.version, '0.2.0')
  await f.manager.mutate({ type: 'plugin-remove', name: '@rove-example/focus-timer' }, current.info!.instanceId, signal())
  current = await reconnect()
  await f.manager.mutate({ type: 'plugin-remove', name: '@rove-example/remote-view' }, current.info!.instanceId, signal())
  current = await reconnect()
  assert.deepEqual(current.plugins, [])
  assert.ok(!(await invoke('rove:state') as { views: { module: string }[] }).views.some(view => view.module === 'remote-package-view'))
  assert.deepEqual(await invoke('rove:module:inspect', 'retained-note'), saved)
  assert.equal(await text(join(profile, 'assets/retained.txt')), 'Remote user asset\n')
  await invoke('rove:sessions:restore-selection', sessionId, f.workspace)
  const state = await invoke('rove:state') as { events: { type: string; data: { text?: string } }[] }
  assert.equal(state.events.filter(event => event.type === 'user/message' && event.data.text === 'Keep this conversation while packages change.').length, 1)
  assert.equal(model.requests.length, 1)
  assert.equal(await text(join(f.home, 'desktop/pending.json')), '')
  assert.ok(!(await readdir(f.home)).some(name => name.startsWith('.plugin-upload.')))
  assert.equal((await f.session.execute(['printf', 'same SSH master'], undefined, signal())).stdout, 'same SSH master')
})

for (const source of ['registry', 'archive', 'profile'] as const) test(`SSH loss during an admitted remote ${source} mutation completes once and inventory recovers without replay`, { timeout: 300000 }, async t => {
  const f = await fixture(t), signal = () => AbortSignal.timeout(180000)
  const initial = await f.manager.list(signal()), profile = await f.manager.readProfile(signal())
  const resume = await f.registry.pauseNextMutation({ command: source === 'profile' ? 'install' : 'add' })
  t.after(resume)
  const operation = source === 'registry'
    ? f.manager.mutate({ type: 'plugin-add', spec: '@rove-example/focus-timer@0.1.0' }, initial.info!.instanceId, signal())
    : source === 'archive' ? f.manager.addArchive(await f.archive('1.0.0'), undefined, initial.info!.instanceId, signal())
    : f.manager.mutate({ type: 'profile-refresh', revision: profile.revision, source: '# Survives SSH loss\n[]\n' }, initial.info!.instanceId, signal())
  const rejected = assert.rejects(operation)
  await until(async () => Boolean((await f.manager.progress())?.output.includes('resolving fixture package')), 'Expected streamed original-installer progress')
  assert.ok(!JSON.stringify(await f.manager.progress()).includes('package-fixture-secret'))
  await f.session.close(); await rejected; await resume()
  await until(async () => !await text(join(f.home, 'host-control.lock')) && !await text(join(f.home, 'desktop/lock')), 'Admitted package transaction must finish after SSH loss', 120000)
  const session = await f.open()
  try {
    const result = JSON.parse((await session.execute(f.command, JSON.stringify({ ...f.project, action: 'plugins-list' }), signal())).stdout) as { loginUrl: string; info: { instanceId: string }; plugins: { name: string }[] }
    assert.deepEqual(result.plugins.map(plugin => plugin.name), source === 'profile' ? [] : [source === 'registry' ? '@rove-example/focus-timer' : '@rove-example/remote-view'])
    if (source === 'profile') assert.equal(await text(profile.path), '# Survives SSH loss\n[]\n')
    assert.notEqual(result.info.instanceId, initial.info!.instanceId)
    assert.equal(await text(join(f.home, 'desktop/pending.json')), '')
    await until(async () => !(await readdir(f.home)).some(name => name.startsWith('.plugin-upload.')), 'Interrupted archive transfer must release its temporary source after transaction completion')
    assert.equal((await text(join(f.root, 'pnpm.log'))).split('Progress: resolving fixture package').length - 1, 1)
    const client = await RemoteHostClient.connect(result.loginUrl)
    try { await invokeHost(client, undefined, 'rove:host:activate') } finally { client.disconnect() }
  } finally { await session.close() }
})
