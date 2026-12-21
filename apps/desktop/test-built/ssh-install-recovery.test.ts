import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocess from '@deepseek-ai/dsh-subprocess-local'
import { openSshSession } from '../electron/ssh-tunnel.js'
import { provisionSshProject } from '../electron/ssh-provision.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { sshServerFixture } from '../../../tests/ssh-server-fixture.js'

const text = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
async function until(condition: () => Promise<boolean>, description: string, timeout = 60000) {
  const deadline = Date.now() + timeout
  while (!await condition()) { assert.ok(Date.now() < deadline, description); await delay(20) }
}
function alive(pid: number) {
  try { process.kill(pid, 0); return true }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error }
}

test('SSH loss during an admitted package installation completes the original transaction and reconnects to the installed Host', { timeout: 300000 }, async () => {
  const bundle = process.env.ROVE_REMOTE_HOST_PACKAGE
  assert.ok(bundle, 'Set ROVE_REMOTE_HOST_PACKAGE to a matching real remote Host package')
  const server = await sshServerFixture({ isolatedHome: true }), ctx = new Context()
  await ctx.plugin(LocalSubprocess)
  await server.trust()
  const workspace = join(server.remoteHome!, 'interrupted installation')
  await mkdir(workspace)
  const home = join(server.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const controlLock = join(home, 'host-control.lock'), packageLock = join(home, 'desktop/lock'), state = join(home, 'host.json')
  let ssh: Awaited<ReturnType<typeof openSshSession>> | undefined
  let preparation: Promise<unknown> | undefined
  let installer = 0, pnpm = 0
  const open = () => openSshSession(ctx.subprocess, { destination: server.destination, configFile: server.configFile }, AbortSignal.timeout(15000), async () => server.passphrase)
  try {
    ssh = await open()
    assert.equal((await ssh.execute(['sh', '-c', 'printf "%s" "$HOME"'], undefined, AbortSignal.timeout(10000))).stdout, server.remoteHome)
    const result = provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(240000), () => undefined)
    preparation = result
    // Observe the original installer handing its package lock to an actual pnpm child.
    const rejected = assert.rejects(result)
    await until(async () => {
      installer = Number((await text(controlLock)).trim()); pnpm = Number((await text(packageLock)).trim())
      return installer > 0 && pnpm > 0 && installer !== pnpm && alive(installer) && alive(pnpm)
    }, 'Expected a live admitted installer and its package-manager child')
    await ssh.close()
    await rejected
    await until(async () => !await text(controlLock) && !await text(packageLock) && Boolean(await text(state)), 'The admitted install must settle without its SSH output reader', 90000)
    const finished = JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string } }
    await until(async () => !alive(installer) && !alive(pnpm), 'The installer and package child must exit after releasing their locks', 10000)
    const staging = await readdir(join(home, 'desktop/staging'))
    for (const entry of staging) assert.deepEqual(await readdir(join(home, 'desktop/staging', entry)), [])
    assert.equal(await text(join(home, 'desktop/pending.json')), '')
    ssh = await open()
    const reopened = await provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(120000), () => undefined)
    assert.equal(reopened.info.instanceId, finished.info.instanceId)
    const client = await RemoteHostClient.connect(reopened.loginUrl)
    try { await client.stop() } finally { client.disconnect() }
    await until(async () => !await text(state), 'Expected explicit Host shutdown')
  } finally {
    await preparation?.catch(() => undefined)
    const observation = { installer: { pid: installer, alive: installer > 0 && alive(installer) }, pnpm: { pid: pnpm, alive: pnpm > 0 && alive(pnpm) },
      controlLock: await text(controlLock), packageLock: await text(packageLock), hostPublished: Boolean(await text(state)) }
    await mkdir('.artifacts/remote-host-install-recovery', { recursive: true })
    await writeFile(join('.artifacts/remote-host-install-recovery', `interruption-${Date.now()}.json`), JSON.stringify(observation, null, 2) + '\n')
    // Only this fixture's recorded installer/child may require forced cleanup after a failed regression.
    for (const pid of [installer, pnpm]) if (pid > 0 && alive(pid)) { process.kill(pid, 'SIGCONT'); process.kill(pid, 'SIGTERM') }
    try {
      if (await text(state)) {
        const saved = JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string }
        const client = await RemoteHostClient.connect(saved.loginUrl)
        try { await client.stop() } finally { client.disconnect() }
        await until(async () => !await text(state), 'Expected fixture Host cleanup')
      }
    } finally { await ssh?.close(); await ctx.fiber.dispose(); await server.close() }
  }
})

test('a versioned remote candidate rejects an incompatible plugin, restores the previous Host and upgrades after repair', { timeout: 360000 }, async t => {
  const bundle = process.env.ROVE_REMOTE_HOST_PACKAGE, predecessor = process.env.ROVE_PREVIOUS_REMOTE_HOST_PACKAGE
  assert.ok(bundle && predecessor, 'Supply current and retained previous remote Host packages')
  const previousPayload = join(predecessor, 'payload')
  const previousVersion = JSON.parse(await readFile(join(previousPayload, 'package.json'), 'utf8')).version as string
  const targetVersion = JSON.parse(await readFile(join(bundle, 'remote-host.json'), 'utf8')).applicationVersion as string
  assert.notEqual(targetVersion, previousVersion, 'Exercise an actual release upgrade')
  const server = await sshServerFixture({ isolatedHome: true }), ctx = new Context()
  await ctx.plugin(LocalSubprocess)
  await server.trust()
  const workspace = join(server.remoteHome!, 'versioned remote project')
  await mkdir(workspace)
  const home = join(server.remoteHome!, '.local/share/rove/remote/projects', createHash('sha256').update(workspace).digest('hex'))
  const profile = join(home, 'profiles/desktop'), state = join(home, 'host.json')
  let ssh: Awaited<ReturnType<typeof openSshSession>> | undefined, client: RemoteHostClient | undefined
  const hostRecord = async () => JSON.parse(await readFile(state, 'utf8')) as { loginUrl: string; info: { instanceId: string; applicationVersion: string } }
  const page = { windowId: 'upgrade-check', pageId: 'first' }
  const invoke = (channel: string, ...args: unknown[]) => invokeHost(client!, page, channel, ...args)
  try {
    ssh = await openSshSession(ctx.subprocess, { destination: server.destination, configFile: server.configFile }, AbortSignal.timeout(15000), async () => server.passphrase)
    assert.equal((await ssh.execute(['sh', '-c', 'printf "%s" "$HOME"'], undefined, AbortSignal.timeout(10000))).stdout, server.remoteHome)
    // The retained release installs itself with its own bundled Node and original installer.
    const previous = await ssh.execute([join(previousPayload, 'runtime/node/node'), join(previousPayload, 'install.mjs')], JSON.stringify({ workspace, home }), AbortSignal.timeout(180000))
    const first = JSON.parse(previous.stdout.trim()) as { loginUrl: string }
    t.diagnostic(`Installed retained predecessor ${previousVersion}`)
    client = await RemoteHostClient.connect(first.loginUrl, { applicationVersion: previousVersion })
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    await invoke('rove:module:create', { name: 'retained-upgrade-note', description: 'Retained through remote upgrade', template: 'note' })
    const saved = await invoke('rove:module:inspect', 'retained-upgrade-note')
    await invoke('rove:terminal:create', 'upgrade-shell', 'Before upgrade', { tabId: 'upgrade-shell', workspace, restore: false })
    await invoke('rove:terminal:connect', 'upgrade-shell', 'upgrade-shell', workspace)
    await invoke('rove:terminal:write', { id: 'upgrade-shell', value: 'printf "%s" "$$" > old-shell.pid\n' })
    await until(async () => /^\d+$/.test(await text(join(workspace, 'old-shell.pid'))), 'Expected a real previous-version shell')
    const shellPid = Number(await text(join(workspace, 'old-shell.pid')))
    const originalInstance = (await hostRecord()).info.instanceId
    const local = "export const inject = ['systemPrompt']; export function apply(ctx) { ctx.systemPrompt.section({ name: 'remote-upgrade-fixture', order: 0, text: 'Retained remote author source' }); }\n"
    const incompatible = `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); if (require('@rove/runtime/package.json').version !== ${JSON.stringify(previousVersion)}) throw new Error('Remote upgrade fixture requires author repair');\n` + local
    await writeFile(join(profile, 'upgrade-local.mjs'), incompatible)
    await writeFile(join(profile, 'cordis.patch.yml'), '- insert:\n    - id: remote-upgrade-local\n      name: "./upgrade-local.mjs"\n')
    await mkdir(join(profile, 'assets'))
    await writeFile(join(profile, 'assets/retained.txt'), 'Retain this remote profile asset.\n')
    const retained = ['package.json', 'desktop-release.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'cordis.patch.yml', 'upgrade-local.mjs', 'assets/retained.txt']
    const hashes = () => Promise.all(retained.map(async name => createHash('sha256').update(await readFile(join(profile, name))).digest('hex')))
    const before = await hashes()
    client.disconnect()
    await assert.rejects(provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(180000), () => undefined), /Remote upgrade fixture requires author repair/)
    t.diagnostic('Candidate health failure returned; checking the predecessor')
    assert.deepEqual(await hashes(), before, 'A rejected candidate must retain the actual predecessor profile')
    const restored = await hostRecord()
    assert.equal(restored.info.applicationVersion, previousVersion)
    assert.notEqual(restored.info.instanceId, originalInstance)
    await until(async () => !alive(shellPid), 'Candidate checking must drain the previous shell')
    client = await RemoteHostClient.connect(restored.loginUrl, { applicationVersion: previousVersion })
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    assert.deepEqual(await invoke('rove:module:inspect', 'retained-upgrade-note'), saved)
    client.disconnect()
    const activationFailure = `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); if (require('@rove/runtime/package.json').version === ${JSON.stringify(targetVersion)} && process.argv[1]?.endsWith('/remote-host-daemon.js')) throw new Error('Remote activation fixture requires author repair');\n` + local
    await writeFile(join(profile, 'upgrade-local.mjs'), activationFailure)
    const beforeActivation = await hashes()
    await assert.rejects(provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(180000), () => undefined), /Remote activation fixture requires author repair/)
    t.diagnostic('Candidate activation failure returned; checking original rollback')
    assert.deepEqual(await hashes(), beforeActivation, 'Failed activation must roll back the actual installed profile')
    const rolledBack = await hostRecord()
    assert.equal(rolledBack.info.applicationVersion, previousVersion)
    client = await RemoteHostClient.connect(rolledBack.loginUrl, { applicationVersion: previousVersion })
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    assert.deepEqual(await invoke('rove:module:inspect', 'retained-upgrade-note'), saved)
    assert.equal(await text(join(home, 'desktop/pending.json')), '')
    client.disconnect()
    await writeFile(join(profile, 'upgrade-local.mjs'), local)
    const phases: string[] = []
    const upgraded = await provisionSshProject(ssh, workspace, bundle, AbortSignal.timeout(180000), value => phases.push(value.phase))
    t.diagnostic(`Repaired upgrade activated ${upgraded.info.applicationVersion}`)
    assert.equal(upgraded.info.applicationVersion, targetVersion)
    assert.ok(!phases.includes('transferring'), 'Retry must reuse the verified candidate archive')
    assert.equal(JSON.parse(await readFile(join(profile, 'desktop-release.json'), 'utf8')).version, targetVersion)
    assert.equal(JSON.parse(await readFile(join(home, 'desktop/rollback/profile/desktop-release.json'), 'utf8')).version, previousVersion)
    assert.equal(await readFile(join(profile, 'upgrade-local.mjs'), 'utf8'), local)
    assert.equal(await readFile(join(profile, 'assets/retained.txt'), 'utf8'), 'Retain this remote profile asset.\n')
    client = await RemoteHostClient.connect(upgraded.loginUrl)
    await invokeHost(client, undefined, 'rove:host:activate')
    await invoke('rove:client:boot')
    assert.deepEqual(await invoke('rove:module:inspect', 'retained-upgrade-note'), saved)
    assert.equal(await text(join(home, 'desktop/pending.json')), '')
    assert.equal(await text(join(home, 'desktop/lock')), '')
    const artifacts = process.env.ROVE_TEST_REMOTE_UPGRADE_ARTIFACTS ?? '.artifacts/remote-host-install-recovery'
    await mkdir(artifacts, { recursive: true })
    await writeFile(join(artifacts, 'versioned-upgrade.json'), JSON.stringify({ previousVersion, targetVersion, retained, originalHashes: before, activationHashes: beforeActivation, status: 'passed' }, null, 2) + '\n')
    await client.stop()
    await until(async () => !await text(state), 'Expected upgraded Host shutdown')
  } finally {
    client?.disconnect()
    try {
      if (await text(state)) {
        const saved = await hostRecord(), cleanup = await RemoteHostClient.connect(saved.loginUrl, { applicationVersion: saved.info.applicationVersion })
        try { await cleanup.stop() } finally { cleanup.disconnect() }
        await until(async () => !await text(state), 'Expected upgrade fixture cleanup')
      }
    } finally { await ssh?.close(); await ctx.fiber.dispose(); await server.close() }
  }
})
