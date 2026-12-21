import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import type { ServerResponse } from 'node:http'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture, planningReply, planningTool } from '../../../tests/planning-fixture.js'
import { hooksFixture, type HookDialect } from '../../../tests/hooks-fixture.js'

async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < deadline, 'hook operation did not settle'); await delay(10) }
}
async function stopped(pid: number) {
  await until(() => { try { process.kill(pid, 0); return false } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error } })
}
async function fixture(t: test.TestContext, dialect: HookDialect, options: Parameters<typeof hooksFixture>[2] = {}) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-hooks-'))
  const hook = await hooksFixture(rootDir, dialect, options)
  const model = await planningFixture()
  const profile = { provider: 'fixture', model: 'hooks', endpoint: model.endpoint }
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>>
  t.after(async () => { try { await runtime?.dispose() } finally { await model.close(); await rm(rootDir, { recursive: true, force: true }) } })
  runtime = await createRoveRuntime({ rootDir, profile, composition: { patches: [hook.patch] } })
  return { rootDir, hook, model, get ctx() { return runtime.ctx },
    async write(name: string) {
      model.call('write', { file_path: name, content: 'written through the original tool' })
      await runtime.ctx.agent.run(`Write ${name}.`)
      return String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')?.content)
    },
    stop: () => runtime.dispose(),
    async reopen(id: string, configured = true) {
      await runtime.dispose()
      runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId: id, composition: { patches: configured ? [hook.patch] : [] } })
    },
  }
}

for (const dialect of ['codex', 'claude-code'] as const) {
  test(`${dialect} hooks gate real tools, append durable context and recover without replaying commands`, { timeout: 30000 }, async t => {
    const f = await fixture(t, dialect, { rules: {
      UserPromptSubmit: { context: 'HOOK_PROMPT_CONTEXT' },
      PreToolUse: { decision: 'deny', reason: 'The hook refuses this write.' },
    } })
    const owner = f.ctx.agent.native()
    assert.match(await f.write('refused.txt'), /The hook refuses this write/)
    await assert.rejects(readFile(join(f.rootDir, 'refused.txt')), { code: 'ENOENT' })
    assert.match(JSON.stringify(f.model.requests[0]!.messages), /HOOK_PROMPT_CONTEXT/)
    const call = (await f.hook.records()).find(row => row.point === 'PreToolUse' && row.phase === 'started')!
    assert.equal(call.cwd, f.rootDir)
    assert.equal(call.payload!.session_id, owner.id)
    assert.equal(call.payload!.tool_name, 'write')
    assert.equal(call.newline, dialect === 'claude-code')
    if (dialect === 'claude-code') {
      assert.equal(call.projectDir, f.rootDir)
      assert.equal(call.payload!.tool_input.file_path, 'refused.txt')
    } else {
      assert.equal(call.payload!.model, 'hook-fixture')
      assert.deepEqual(call.payload!.tool_input, { command: '' })
    }
    await f.hook.rules({ PostToolUse: { context: 'HOOK_RESULT_CONTEXT' } })
    await f.write('allowed.txt')
    assert.equal(await readFile(join(f.rootDir, 'allowed.txt'), 'utf8'), 'written through the original tool')
    assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /HOOK_RESULT_CONTEXT/)
    const events = owner.session.snapshotEvents()
    const invoked = events.filter(event => event.type === 'hook/invoked')
    const results = events.filter(event => event.type === 'hook/result')
    assert.ok(invoked.length > 0)
    assert.deepEqual(results.map(event => event.data.handlerId).sort(), invoked.map(event => event.data.handlerId).sort())
    assert.ok(results.some(event => event.data.decision === 'deny'))
    assert.ok(events.some(event => event.type === 'user/message' && event.data.source.kind === 'plugin' && event.data.source.plugin === `hooks-${dialect}`))
    await f.stop()
    const before = await f.hook.records()
    await f.reopen(owner.id, false)
    assert.deepEqual(await f.hook.records(), before, 'history recovery without the bridge must not rerun hook commands')
    assert.equal(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'hook/result').length, results.length)
    f.model.respond((_body, response) => planningReply(response, 'Recovered hook context.'))
    await f.ctx.agent.run('Continue the saved conversation.')
    assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /HOOK_RESULT_CONTEXT/)
  })

  test(`${dialect} prompt blocking, post-tool feedback and self-limited Stop continuation retain original decisions`, { timeout: 30000 }, async t => {
    const f = await fixture(t, dialect, { rules: { UserPromptSubmit: { decision: 'deny', reason: 'Blocked prompt.' } } })
    await f.ctx.agent.run('This prompt is refused.')
    assert.equal(f.model.requests.length, 0)
    assert.equal(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'turn/end').at(-1)?.data.reason.kind, 'blocked')
    await f.hook.rules({ PostToolUse: { decision: 'deny', reason: 'HOOK_POST_FEEDBACK', context: 'HOOK_POST_CONTEXT' } })
    assert.match(await f.write('post-tool.txt'), /HOOK_POST_FEEDBACK/)
    assert.equal(await readFile(join(f.rootDir, 'post-tool.txt'), 'utf8'), 'written through the original tool')
    assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /HOOK_POST_CONTEXT/)
    await f.hook.rules({ Stop: { decision: 'deny', reason: 'HOOK_CONTINUE_ONCE', once: true } })
    const before = f.model.requests.length
    f.model.respond((_body, response) => planningReply(response, 'The ordinary answer.'))
    await f.ctx.agent.run('Finish after the hook permits it.')
    assert.equal(f.model.requests.length, before + 2)
    assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /HOOK_CONTINUE_ONCE/)
  })

  test(`${dialect} cancellation, deadlines and shutdown drain original hook subprocesses`, { timeout: 30000 }, async t => {
    const f = await fixture(t, dialect, { nativePids: true, timeoutMs: 1000 })
    await f.hook.rules({ PreToolUse: { hold: true } })
    const pending = assert.rejects(f.write('cancelled.txt'), /cancelled/i)
    await until(async () => (await f.hook.records()).some(row => row.phase === 'child'))
    const held = (await f.hook.records()).find(row => row.phase === 'holding')!
    await f.ctx.agent.cancel()
    await pending
    await stopped(held.pid); await stopped(held.childPid!)
    await assert.rejects(readFile(join(f.rootDir, 'cancelled.txt')), { code: 'ENOENT' })
    const before = (await f.hook.records()).length
    await f.write('after-timeout.txt')
    const timed = (await f.hook.records()).slice(before).find(row => row.phase === 'holding')!
    await stopped(timed.pid); await stopped(timed.childPid!)
    // Upstream treats an abnormal command exit as a non-blocking hook failure.
    assert.equal(await readFile(join(f.rootDir, 'after-timeout.txt'), 'utf8'), 'written through the original tool')
    assert.ok(f.ctx.agent.native().session.snapshotEvents().some(event => event.type === 'hook/result' && event.data.point === 'PreToolUse' && event.data.decision === 'pass' && event.data.exitCode === undefined))
    await f.hook.rules({ SessionStart: { hold: true } })
    const id = f.ctx.agent.native().id
    await f.reopen(id)
    await until(async () => (await f.hook.records()).some(row => row.phase === 'holding' && row.point === 'SessionStart'))
    const detached = (await f.hook.records()).findLast(row => row.phase === 'holding' && row.point === 'SessionStart')!
    await f.stop()
    await stopped(detached.pid); await stopped(detached.childPid!)
  })
}

test('Claude Code ask decisions use original approval, and refusing them prevents the tool effect', { timeout: 20000 }, async t => {
  const f = await fixture(t, 'claude-code', { rules: { PreToolUse: { decision: 'ask', reason: 'Review this hook-requested write.' } } })
  let requests = 0
  const off = f.ctx.on('approval/request', async request => { requests++; assert.match(request.reason ?? '', /hook-requested/); return 'allowed-once' })
  await f.write('approved.txt')
  off()
  assert.equal(await readFile(join(f.rootDir, 'approved.txt'), 'utf8'), 'written through the original tool')
  const reject = f.ctx.on('approval/request', async () => { requests++; return 'rejected' })
  await f.write('rejected.txt')
  reject()
  assert.equal(requests, 2)
  await assert.rejects(readFile(join(f.rootDir, 'rejected.txt')), { code: 'ENOENT' })
})

test('hook files require an explicit Host composition and parse failures retain upstream no-hook behavior', { timeout: 20000 }, async t => {
  const f = await fixture(t, 'codex')
  const original = await readFile(f.hook.config, 'utf8')
  const id = f.ctx.agent.native().id
  await f.stop()
  await writeFile(f.hook.config, '{ invalid JSON')
  await f.reopen(id)
  const before = await f.hook.records()
  await f.write('without-hooks.txt')
  assert.equal(await readFile(join(f.rootDir, 'without-hooks.txt'), 'utf8'), 'written through the original tool')
  assert.deepEqual(await f.hook.records(), before)
  await writeFile(f.hook.config, original)
  await f.hook.rules({ PreToolUse: { decision: 'deny', reason: 'Configured hook.' } })
  await f.reopen(id, false)
  await f.write('not-auto-discovered.txt')
  assert.equal(await readFile(join(f.rootDir, 'not-auto-discovered.txt'), 'utf8'), 'written through the original tool')
  assert.deepEqual(await f.hook.records(), before)
  await f.reopen(id)
  assert.match(await f.write('explicitly-configured.txt'), /Configured hook/)
  await assert.rejects(readFile(join(f.rootDir, 'explicitly-configured.txt')), { code: 'ENOENT' })
})

test('Claude Code subagent hooks observe real child ownership and inject context into a live child', { timeout: 20000 }, async t => {
  const f = await fixture(t, 'claude-code', { rules: { SubagentStart: { context: 'HOOK_CHILD_CONTEXT' } } })
  let delegated = false
  let child: ServerResponse | undefined
  let releaseChild = false
  f.model.respond((body, response) => {
    if (JSON.stringify(body.messages.filter(row => row.role === 'user')).includes('CHILD_HOOK_TASK')) {
      if (releaseChild || JSON.stringify(body.messages).includes('HOOK_CHILD_CONTEXT')) planningReply(response, 'Child received hook context.')
      else child = response
    } else if (!delegated) {
      delegated = true
      planningTool(response, 'subagent', { description: 'Inspect hook context', prompt: 'CHILD_HOOK_TASK', run_in_background: false })
    } else planningReply(response, 'The delegated hook check finished.')
  })
  const pending = f.ctx.agent.run('Delegate a hook context check.')
  await until(async () => (await f.hook.records()).some(row => row.point === 'SubagentStart' && row.phase === 'finished'))
  releaseChild = true
  if (child) planningReply(child, 'The child completed its first step.')
  await pending
  await until(async () => (await f.hook.records()).some(row => row.point === 'SubagentStop' && row.phase === 'finished'))
  const start = (await f.hook.records()).find(row => row.point === 'SubagentStart' && row.phase === 'started')!
  const stop = (await f.hook.records()).find(row => row.point === 'SubagentStop' && row.phase === 'started')!
  assert.notEqual(start.payload!.session_id, f.ctx.agent.native().id)
  assert.equal(stop.payload!.session_id, start.payload!.session_id)
  assert.equal(start.payload!.agent_type, 'general-purpose')
  assert.ok(f.model.requests.some(request => JSON.stringify(request.messages).includes('HOOK_CHILD_CONTEXT')))
})
