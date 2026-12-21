import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

/** Real Agent turns keep the original approval audit within durable turn boundaries. */
test('original permission providers enforce writes, approve once, refuse, cancel and resume per session', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-permissions-'))
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  let call: { name: string; arguments: Record<string, unknown> } | undefined
  const results: string[] = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    const tool = payload.messages.findLast((row: { role: string }) => row.role === 'tool')
    if (tool) results.push(tool.content)
    const next = call; call = undefined
    respondCompletion(response, { choices: [{ message: next ? { tool_calls: [{ id: `call-${crypto.randomUUID()}`, type: 'function', function: { name: next.name, arguments: JSON.stringify(next.arguments) } }] } : { content: 'Operation recorded.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const address = server.address(); assert.ok(address && typeof address === 'object')
  await runtime.ctx.model.configure({ provider: 'fixture', model: 'permissions', endpoint: `http://127.0.0.1:${address.port}` })
  const owner = runtime.ctx.agent.native()
  const selected = await runtime.ctx.commands.execute(owner, '/permission read-only', [], new AbortController().signal)
  assert.equal(selected?.result.kind, 'success')
  assert.equal(runtime.ctx.permissionPresets.current(owner.session), 'read-only')
  assert.equal(runtime.ctx.tools.get('terminal_run', owner), undefined)
  const run = async (name: string, args: Record<string, unknown>) => {
    call = { name, arguments: args }
    return runtime.ctx.agent.run(`Perform ${name}.`)
  }
  await run('write', { file_path: 'blocked.txt', content: 'blocked' })
  assert.match(results.at(-1)!, /read-only/)
  await assert.rejects(access(join(rootDir, 'blocked.txt')))
  await run('bash', { command: 'printf forbidden > shell-blocked.txt', description: 'Verify the actual shell boundary' })
  assert.match(results.at(-1)!, /sandbox|[Pp]ermission denied|[Rr]ead-only/)
  await assert.rejects(access(join(rootDir, 'shell-blocked.txt')))

  let outcome: ApprovalOutcome = 'allowed-once'
  let observed = 0
  const off = runtime.ctx.on('approval/request', async req => {
    assert.equal(req.agent, owner)
    observed++
    return outcome
  })
  await run('write', { file_path: 'allowed.txt', content: 'allowed once', sandbox_permissions: 'workspace-write', justification: 'Create the requested file after the read-only denial.' })
  assert.equal(await readFile(join(rootDir, 'allowed.txt'), 'utf8'), 'allowed once')
  assert.equal(runtime.ctx.permissionPresets.current(owner.session), 'read-only')
  await run('write', { file_path: 'still-blocked.txt', content: 'must not inherit the grant' })
  await assert.rejects(access(join(rootDir, 'still-blocked.txt')))
  outcome = 'rejected'
  await run('write', { file_path: 'rejected.txt', content: 'rejected', sandbox_permissions: 'workspace-write', justification: 'Create this file.' })
  await assert.rejects(access(join(rootDir, 'rejected.txt')))
  assert.equal(observed, 2)
  off()
  await run('write', { file_path: 'unanswered.txt', content: 'unanswered', sandbox_permissions: 'workspace-write', justification: 'No answerer is available.' })
  await assert.rejects(access(join(rootDir, 'unanswered.txt')))

  let reached!: () => void
  const waiting = new Promise<void>(resolve => { reached = resolve })
  let lateAnswer!: (value: ApprovalOutcome) => void
  const offPending = runtime.ctx.on('approval/request', () => { reached(); return new Promise<ApprovalOutcome>(resolve => { lateAnswer = resolve }) })
  const pending = run('write', { file_path: 'cancelled.txt', content: 'cancelled', sandbox_permissions: 'workspace-write', justification: 'Create this file.' })
  await waiting
  await runtime.ctx.agent.cancel()
  await assert.rejects(pending, /cancelled/)
  lateAnswer('allowed-once')
  offPending()
  await assert.rejects(access(join(rootDir, 'cancelled.txt')))
  const decisions = owner.session.snapshotEvents().filter(event => event.type === 'approval/decided').map(event => event.data.outcome)
  assert.deepEqual(decisions, ['allowed-once', 'rejected', 'unavailable', 'cancelled'])

  const id = owner.id
  await runtime.ctx.agent.select()
  assert.equal(runtime.ctx.permissionPresets.current(runtime.ctx.agent.native().session), 'workspace-write')
  assert.equal(runtime.ctx.permissionPresets.current(owner.session), 'read-only')
  await runtime.dispose()
  runtime = await createRoveRuntime({ rootDir, profile: null, resumeSessionId: id })
  assert.equal(runtime.ctx.permissionPresets.current(runtime.ctx.agent.native().session), 'read-only')
  assert.deepEqual(runtime.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'approval/decided').map(event => event.data.outcome), decisions)
})


test('an unavailable confinement runner fails closed and an unconfined replacement cannot advertise presets', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-permission-provider-'))
  const patch = join(rootDir, 'patch.yml')
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  t.after(async () => { await runtime?.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  await writeFile(patch, JSON.stringify([{ id: 'sandbox', config: { runnerCommand: [join(rootDir, 'missing-runner')], runnerFailureSignatures: ['fixture runner failure'] } }]))
  runtime = await createRoveRuntime({ rootDir, profile: null, composition: { patches: [patch] } })
  await assert.rejects(runtime.ctx.shell.run(runtime.ctx.shell.resolve({ command: 'touch should-not-exist' })), /unavailable|ENOENT/i)
  await assert.rejects(access(join(rootDir, 'should-not-exist')))
  await runtime.dispose(); runtime = undefined
  await writeFile(patch, JSON.stringify([{ id: 'bash', disabled: true }, { insert: [{ id: 'unconfined-shell', name: '@deepseek-ai/dsh-bash-local' }] }]))
  await assert.rejects(createRoveRuntime({ rootDir, profile: null, composition: { patches: [patch] } }), /does not confine/)
})
