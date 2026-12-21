import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocess from '@deepseek-ai/dsh-subprocess-local'
import { openSshSession } from '../electron/ssh-tunnel.js'
import { executeHostInstaller } from '../electron/ssh-host-installer.js'
import { RemoteHostClient } from '../electron/remote-host-client.js'
import { invokeHost } from '../electron/native-host-request.js'
import { createSshPluginManagement } from '../electron/ssh-plugin-management.js'
import type { reviewDesktopConversationDeletion } from '../electron/conversation-deletion-review.js'
import { sshServerFixture } from '../../../tests/ssh-server-fixture.js'
import { seedDeletionFamily } from '../test/fixtures/conversation-deletion-seed.js'

const text = (path: string) => readFile(path, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })

test('the SSH deletion controller refuses stale review or Host identity, deletes the confirmed family and restarts with retained work', { timeout: 180000 }, async t => {
  assert.ok(process.env.ROVE_REMOTE_HOST_PACKAGE, 'Supply the prepared Host with the conversation deletion entry')
  const payload = resolve(process.env.ROVE_REMOTE_HOST_PACKAGE, 'payload')
  const ssh = await sshServerFixture({ isolatedHome: true }), ctx = new Context()
  const workspace = join(ssh.remoteHome!, "delete project ' 雪"), home = join(ssh.remoteHome!, 'managed')
  const data = join(home, 'application-data'), parent = 'remote-delete-parent', child = 'remote-delete-child'
  const branch = 'remote-retained-branch', other = 'remote-other-conversation'
  const command = [join(payload, 'runtime/node/node'), join(payload, 'install.mjs')]
  const project = { workspace, home, runtime: payload }
  const record = async () => JSON.parse(await readFile(join(home, 'host.json'), 'utf8')) as { loginUrl: string; info: { instanceId: string } }
  let client: RemoteHostClient | undefined, session: Awaited<ReturnType<typeof openSshSession>> | undefined
  t.after(async () => {
    client?.disconnect()
    try {
      if (await text(join(home, 'host.json'))) {
        const active = await RemoteHostClient.connect((await record()).loginUrl)
        try { await active.stop() } finally { active.disconnect() }
        const until = Date.now() + 15000
        while (await text(join(home, 'host.json'))) { assert.ok(Date.now() < until, 'The isolated Host must stop'); await delay(25) }
      }
    } finally {
      try { await session?.close() }
      finally { try { await ctx.fiber.dispose() } finally { await ssh.close() } }
    }
  })
  await mkdir(workspace)
  await seedDeletionFamily(data, workspace, parent, child, branch, other)
  await writeFile(join(workspace, 'retained-file'), 'Keep project files.\n')
  await ctx.plugin(LocalSubprocess); await ssh.trust()
  session = await openSshSession(ctx.subprocess, { destination: ssh.destination, configFile: ssh.configFile }, AbortSignal.timeout(15000), async () => ssh.passphrase)
  const installed = JSON.parse((await executeHostInstaller(session, command, JSON.stringify(project), AbortSignal.timeout(120000))).stdout) as { loginUrl: string }
  const forward = await session.forward(Number(new URL(installed.loginUrl).port), undefined, AbortSignal.timeout(10000))
  const manager = createSshPluginManagement(session, project, { ...forward.options, project: workspace }, forward)
  const initial = await manager.list(AbortSignal.timeout(60000))
  assert.equal(initial.running, true)
  client = await RemoteHostClient.connect(initial.loginUrl!)
  const before = await record()
  await invokeHost(client, undefined, 'rove:host:activate')
  await invokeHost(client, undefined, 'rove:module:create', { name: 'deletion-kept-note', description: 'Keep this module after deletion', template: 'note' })
  const reviewed = await invokeHost(client, undefined, 'rove:sessions:deletion-review', parent) as Awaited<ReturnType<typeof reviewDesktopConversationDeletion>>
  assert.deepEqual(reviewed.review.entries.map(row => row.id).sort(), [child, parent].sort())
  assert.deepEqual(reviewed.review.retainedBranches, [branch])
  const request = { ...project, action: 'conversation-delete', expectedInstanceId: before.info.instanceId,
    review: { sessionId: parent, revision: reviewed.review.revision } }
  const execute = (value: unknown) => executeHostInstaller(session!, command, JSON.stringify(value), AbortSignal.timeout(90000))
  await assert.rejects(execute({ ...request, expectedInstanceId: 'previous-host' }), /Host process changed/)
  await assert.rejects(execute({ ...request, review: { ...request.review, revision: '0'.repeat(64) } }), /history changed after review/)
  assert.equal((await record()).info.instanceId, before.info.instanceId)
  assert.ok((await invokeHost(client, undefined, 'rove:sessions:list') as Array<{ id: string }>).some(row => row.id === parent))

  await invokeHost(client, undefined, 'rove:sessions:rename', parent, 'Changed after the original review')
  await assert.rejects(manager.deleteConversation(request.review, before.info.instanceId, AbortSignal.timeout(60000)), /history changed after review/)
  assert.equal((await record()).info.instanceId, before.info.instanceId)
  const refreshed = await invokeHost(client, undefined, 'rove:sessions:deletion-review', parent) as typeof reviewed
  assert.notEqual(refreshed.review.revision, reviewed.review.revision)
  const result = await manager.deleteConversation(refreshed.review, before.info.instanceId, AbortSignal.timeout(90000))
  assert.equal(result.deleted, true)
  assert.equal(result.warning, undefined)
  assert.equal(result.host.running, true)
  assert.notEqual(result.host.info!.instanceId, before.info.instanceId)
  assert.ok(result.host.loginUrl)
  assert.equal(result.host.origin, forward.origin)
  assert.ok(!JSON.stringify(await manager.progress()).includes(new URL(result.host.loginUrl).search))
  client.disconnect(); client = await RemoteHostClient.connect(result.host.loginUrl)
  await invokeHost(client, undefined, 'rove:host:activate')
  const remaining = (await invokeHost(client, undefined, 'rove:sessions:list') as Array<{ id: string }>).map(row => row.id)
  assert.ok(!remaining.includes(parent)); assert.ok(!remaining.includes(child))
  assert.ok(remaining.includes(branch)); assert.ok(remaining.includes(other))
  assert.deepEqual((await invokeHost(client, undefined, 'rove:sessions:deleted') as string[]).sort(), [child, parent].sort())
  assert.equal(await text(join(workspace, 'retained-file')), 'Keep project files.\n')
  const note = await invokeHost(client, undefined, 'rove:module:inspect', 'deletion-kept-note') as { source: string }
  assert.match(note.source, /Keep this module after deletion/)
  await assert.rejects(execute(request), /Host process changed/)
  assert.equal((await record()).info.instanceId, result.host.info!.instanceId)
})
