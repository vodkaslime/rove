import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import type {} from '@deepseek-ai/dsh-plan-mode'
import type {} from '@deepseek-ai/dsh-goal'
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture, planningReply, planningTool, reviewPlan } from '../../../tests/planning-fixture.js'

async function until(check: () => boolean | Promise<boolean>) {
  const end = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < end, 'planning state did not settle'); await new Promise(done => setTimeout(done, 10)) }
}

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-planning-'))
  const model = await planningFixture()
  const options = { rootDir, profile: { provider: 'fixture', model: 'planning', endpoint: model.endpoint } }
  let runtime = await createRoveRuntime(options)
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(rootDir, { recursive: true, force: true }) })
  return { model, get ctx() { return runtime.ctx }, async command(line: string) {
    return runtime.ctx.commands.execute(runtime.ctx.agent.native(), line, [], new AbortController().signal)
  }, async restart() {
    const resumeSessionId = runtime.ctx.agent.native().id
    await runtime.dispose()
    runtime = await createRoveRuntime({ ...options, resumeSessionId })
  } }
}

test('original plan guidance and tools are preset-scoped, logged at accepted steps and retained across restart', async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  const catalog = f.ctx.tools.schemas(owner).map(tool => tool.name)
  assert.ok(catalog.includes('exit_plan_mode'))
  assert.ok(!f.ctx.tools.schemas().some(tool => tool.name === 'exit_plan_mode'))
  await f.ctx.agent.run('Normal work.')
  assert.doesNotMatch(JSON.stringify(f.model.requests.at(-1)!.messages), /You are in plan mode\./)
  assert.equal((await f.command('/plan'))?.result.kind, 'success')
  await f.ctx.agent.run('Plan the workspace monitor.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /You are in plan mode\./)
  assert.deepEqual(f.ctx.tools.schemas(owner).map(tool => tool.name), catalog)
  assert.ok(owner.session.snapshotEvents().some(event => event.type === 'plan/mode' && event.data.active))
  assert.equal(f.ctx.permissionPresets.current(owner.session), 'workspace-write')
  await f.restart()
  await f.ctx.agent.run('Continue planning.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /You are in plan mode\./)
  const parentId = f.ctx.agent.native().id
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
  await f.ctx.agent.run('Independent Shell session.')
  assert.doesNotMatch(JSON.stringify(f.model.requests.at(-1)!.messages), /You are in plan mode\./)
  await f.ctx.agent.select(parentId)
  await f.command('/plan off')
  await f.ctx.agent.run('Execute the selected task.')
  assert.doesNotMatch(JSON.stringify(f.model.requests.at(-1)!.messages), /You are in plan mode\./)
})

test('original plan review keeps planning on refusal, dismissal or missing answerer and exits only after approval', async t => {
  const f = await fixture(t)
  await f.command('/plan')
  let outcome: 'refuse' | 'dismiss' | 'approve' = 'refuse'
  const off = f.ctx.on('user-questions/request', async request => {
    assert.deepEqual(request.questions[0]!.intent, { kind: 'plan-review', approve: 'Approve' })
    assert.equal(request.questions[0]!.detail, reviewPlan)
    if (outcome === 'dismiss') throw new UserQuestionError('the user cancelled ask_user_question', 'ASK_CANCELLED')
    return { answers: [{ id: 'plan-review', selected: [outcome === 'approve' ? 'Approve' : 'Keep planning'] }] }
  })
  for (const result of ['refuse', 'dismiss', 'approve'] as const) {
    outcome = result
    f.model.call('exit_plan_mode', { plan: reviewPlan })
    await f.ctx.agent.run('Present the plan.')
    const request = f.model.requests.at(-1)!
    const tool = String(request.messages.findLast(row => row.role === 'tool')!.content)
    if (result === 'refuse') assert.match(tool, /keep planning/)
    if (result === 'dismiss') assert.match(tool, /dismissed the plan review/)
    const system = request.messages.filter(row => row.role === 'system')
    if (result === 'approve') { assert.match(tool, /Plan approved/); assert.doesNotMatch(JSON.stringify(system), /You are in plan mode\./) }
    else assert.match(JSON.stringify(system), /You are in plan mode\./)
  }
  off()
  await f.command('/plan')
  f.model.call('exit_plan_mode', { plan: reviewPlan })
  await f.ctx.agent.run('Review without a connected UI.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages.filter(row => row.role === 'system')), /You are in plan mode\./)
})

test('original Goal driver continues in the same session and the model completes the exact admitted goal revision', async t => {
  const f = await fixture(t)
  let stage = 0
  f.model.respond((body, response) => {
    if (stage === 0) { stage++; planningTool(response, 'create_goal', { objective: 'Finish the verified workspace monitor.', max_goal_rounds: 3 }); return }
    if (stage === 1) {
      if (!JSON.stringify(body.messages).includes('<goal_round>')) { planningReply(response, 'First increment complete.'); return }
      stage++; planningTool(response, 'get_goal', {}); return
    }
    if (stage === 2) {
      const value = JSON.parse(String(body.messages.findLast(row => row.role === 'tool')!.content))
      stage++; planningTool(response, 'update_goal', { goal_id: value.goal.id, revision: value.goal.revision, action: 'complete' }); return
    }
    planningReply(response, 'The whole objective has been verified.')
  })
  const owner = f.ctx.agent.native()
  await f.ctx.agent.run('Keep working until the workspace monitor is verified.')
  await until(() => f.ctx.goals.get(owner)?.phase === 'complete' && owner.status === 'idle')
  const goal = f.ctx.goals.get(owner)!
  assert.equal(goal.roundsStarted, 1)
  assert.equal(goal.activation, 'disarmed')
  const events = owner.session.snapshotEvents()
  assert.ok(events.some(event => event.type === 'user/message' && event.data.source.kind === 'goal'))
  assert.ok(f.model.requests.some(request => JSON.stringify(request).includes('<goal_round>')))
  assert.equal(f.ctx.agents.roots().length, 1)
  await f.restart()
  assert.equal(f.ctx.goals.get(f.ctx.agent.native())?.phase, 'complete')
})

test('Goal pause, edit, stale-ref refusal, cancellation and cold resume keep original activation ownership', async t => {
  const f = await fixture(t)
  let held: ServerResponse | undefined
  f.model.respond((_body, response) => { held = response })
  await f.command('/goal Keep checking the workspace.')
  await until(() => Boolean(held))
  const owner = f.ctx.agent.native()
  const ref = f.ctx.goals.get(owner)!
  await f.ctx.agent.run('/goal pause')
  assert.equal(f.ctx.goals.get(owner)?.phase, 'paused')
  await until(() => owner.status === 'idle')
  await until(() => held!.destroyed)
  held = undefined
  await f.command('/goal edit Check the revised workspace objective.')
  assert.throws(() => f.ctx.goals.pause(owner, ref), /revision|stale/i)
  await f.restart()
  const restored = f.ctx.agent.native()
  assert.equal(f.ctx.goals.get(restored)?.phase, 'paused')
  assert.equal(f.ctx.goals.get(restored)?.activation, 'disarmed')
  const before = f.model.requests.length
  await f.command('/goal resume')
  await until(() => f.model.requests.length > before && Boolean(held))
  await f.ctx.agent.cancel()
  await until(() => restored.status === 'idle')
  assert.equal(f.ctx.goals.get(restored)?.phase, 'paused')
  assert.equal(f.ctx.goals.get(restored)?.activation, 'disarmed')
  await f.restart()
  assert.equal(f.ctx.goals.get(f.ctx.agent.native())?.activation, 'disarmed')
  await f.command('/goal clear')
  assert.equal(f.ctx.goals.get(f.ctx.agent.native()), undefined)
  const native = f.ctx.agent.native()
  f.ctx.goals.create(native, { objective: 'Retain an active goal without automatic restart.' })
  f.ctx.goals.disarm(native)
  const count = f.model.requests.length
  await f.restart()
  assert.equal(f.ctx.goals.get(f.ctx.agent.native())?.phase, 'active')
  assert.equal(f.ctx.goals.get(f.ctx.agent.native())?.activation, 'disarmed')
  assert.equal(f.model.requests.length, count)
})

test('Goal round budget blocks automatic continuation at the original limit', async t => {
  const f = await fixture(t)
  let started = false
  f.model.respond((_body, response) => {
    if (!started) { started = true; planningTool(response, 'create_goal', { objective: 'Inspect a bounded task.', max_goal_rounds: 2 }) }
    else planningReply(response, 'More work remains.')
  })
  await f.ctx.agent.run('Continue this bounded task.')
  await until(() => f.ctx.goals.get(f.ctx.agent.native())?.phase === 'blocked')
  const goal = f.ctx.goals.get(f.ctx.agent.native())!
  assert.equal(goal.roundsStarted, 2)
  assert.equal(goal.activation, 'disarmed')
  assert.match(goal.blockedReason!.code, /limit|budget|round/)
  await assert.rejects(Promise.resolve().then(() => f.ctx.goals.resume(f.ctx.agent.native(), goal)), /limit|budget|round/i)
})

test('a model-initiated Goal pause lets its current turn finish', async t => {
  const f = await fixture(t)
  let step = 0
  f.model.respond((body, response) => {
    if (step === 0) { step++; planningTool(response, 'create_goal', { objective: 'Inspect the workspace and pause for feedback.' }); return }
    if (step === 1) {
      step++
      const value = JSON.parse(String(body.messages.findLast(row => row.role === 'tool')!.content))
      planningTool(response, 'update_goal', { goal_id: value.goal.id, revision: value.goal.revision, action: 'pause' })
      return
    }
    step++
    planningReply(response, 'The goal is paused; this turn can still explain its result.')
  })
  const result = await f.ctx.agent.run('Inspect the workspace, then pause the goal and explain the result.')
  assert.equal(step, 3)
  assert.equal(result.text, 'The goal is paused; this turn can still explain its result.')
  assert.equal(f.ctx.goals.get(f.ctx.agent.native())?.phase, 'paused')
  assert.equal(f.ctx.goals.get(f.ctx.agent.native())?.activation, 'disarmed')
  assert.equal(f.ctx.agent.status().phase, 'completed')
})

test('Goal tools preserve child authority and refuse model resumption of a human-paused goal', async t => {
  const f = await fixture(t)
  let step = 0
  f.model.respond((_body, response) => {
    if (step === 0) { step++; planningTool(response, 'subagent', { description: 'Inspect a child task', prompt: 'Try creating a goal.', run_in_background: false }); return }
    if (step === 1) { step++; planningTool(response, 'create_goal', { objective: 'Child must not own autonomous parent work.' }); return }
    planningReply(response)
  })
  await f.ctx.agent.run('Delegate inspection.')
  assert.ok(f.model.requests.some(request => request.messages.some(row => row.role === 'tool' && /direct human turn on a top-level agent/.test(String(row.content)))))
  const owner = f.ctx.agent.native()
  assert.equal(f.ctx.goals.get(owner), undefined)
  const created = f.ctx.goals.create(owner, { objective: 'Work only when I resume the goal.' })
  const paused = f.ctx.goals.pause(owner, created)
  f.model.call('update_goal', { goal_id: paused.id, revision: paused.revision, action: 'resume' })
  await f.ctx.agent.run('Inspect the current goal.')
  assert.match(String(f.model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!.content), /model cannot resume a paused goal/)
  assert.equal(f.ctx.goals.get(owner)?.phase, 'paused')
})

test('automatic Goal rounds retain the original three-round blocker threshold', async t => {
  const f = await fixture(t)
  let step = 0
  f.model.respond((body, response) => {
    if (step === 0) { step++; planningTool(response, 'create_goal', { objective: 'Wait for the missing external resource.', max_goal_rounds: 5 }); return }
    if (step === 1) { step++; planningReply(response, 'The resource is unavailable.'); return }
    if (step === 2) { step++; planningTool(response, 'get_goal', {}); return }
    if (step === 3) {
      step++
      const value = JSON.parse(String(body.messages.findLast(row => row.role === 'tool')!.content))
      planningTool(response, 'update_goal', { goal_id: value.goal.id, revision: value.goal.revision, action: 'blocked', blocked_reason: 'The same required external resource remains unavailable.' })
      return
    }
    step = 2
    planningReply(response, 'The resource is still unavailable.')
  })
  await f.ctx.agent.run('Keep checking for the resource until it is available.')
  const owner = f.ctx.agent.native()
  await until(() => f.ctx.goals.get(owner)?.phase === 'blocked' && owner.status === 'idle')
  assert.equal(f.ctx.goals.get(owner)?.roundsStarted, 3)
  assert.equal(f.ctx.goals.get(owner)?.blockedReason?.code, 'model-reported')
  assert.ok(f.model.requests.some(request => request.messages.some(row => row.role === 'tool' && /current round is 1/.test(String(row.content)))))
  assert.ok(f.model.requests.some(request => request.messages.some(row => row.role === 'tool' && /current round is 2/.test(String(row.content)))))
})
