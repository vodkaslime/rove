import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions'
import { createRoveRuntime } from '../dist/index.js'
import { projectQuestions, userQuestionsFixture } from '../../../tests/user-questions-fixture.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-questions-'))
  const model = await userQuestionsFixture()
  const profile = { provider: 'fixture', model: 'questions', endpoint: model.endpoint }
  let runtime = await createRoveRuntime({ rootDir, profile })
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(rootDir, { recursive: true, force: true }) })
  return { model, get ctx() { return runtime.ctx }, async restart() {
    const resumeSessionId = runtime.ctx.agent.native().id
    await runtime.dispose()
    runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId })
  } }
}

test('original questions preserve choice, multi-select, custom and skipped answers in model context and canonical history', async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  assert.equal(f.ctx.tools.schemas().some(tool => tool.name === 'ask_user_question'), false)
  assert.ok(f.ctx.tools.get('ask_user_question', owner))
  const answers = [
    { id: 'target', selected: ['Workspace (Recommended)'] },
    { id: 'signals', selected: ['CPU', 'Memory'], custom: 'Disk' },
    { id: 'name', selected: [], custom: 'Project pulse' },
    { id: 'optional', selected: [] },
  ]
  const off = f.ctx.on('user-questions/request', async request => {
    assert.equal(request.agent, owner)
    assert.equal(request.questions[1]!.multiSelect, true)
    assert.ok(request.signal)
    return { answers }
  })
  f.model.ask(projectQuestions)
  await f.ctx.agent.run('Ask me how to configure the module.')
  const tool = f.model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!
  assert.deepEqual(JSON.parse(String(tool.content)), { answers })
  const history = JSON.stringify(owner.session.snapshotEvents())
  assert.match(history, /ask_user_question/)
  assert.match(history, /Project pulse/)
  off()
  await f.restart()
  await f.ctx.agent.run('Continue from my recorded answers.')
  const replay = f.model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!
  assert.deepEqual(JSON.parse(String(replay.content)), { answers })
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
  assert.ok(f.ctx.tools.get('ask_user_question', f.ctx.agent.native()))
})

test('an absent answerer and a dismissed question produce original tool failures without hanging the Agent', async t => {
  const f = await fixture(t)
  f.model.ask(projectQuestions)
  await f.ctx.agent.run('Ask without an answerer.')
  assert.match(String(f.model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!.content), /no user-questions answerer/)
  await assert.rejects(f.ctx.userQuestions.ask({ questions: [{ id: 'test', question: 'No local answerer?' }] }), { code: 'NO_PROVIDER' })
  const off = f.ctx.on('user-questions/request', async () => { throw new UserQuestionError('the user cancelled ask_user_question', 'ASK_CANCELLED') })
  f.model.ask(projectQuestions)
  await f.ctx.agent.run('Dismiss this question.')
  assert.match(String(f.model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!.content), /user cancelled ask_user_question/)
  off()
})

test('task cancellation reaches the question request and records a terminal turn without a fabricated answer', async t => {
  const f = await fixture(t)
  let reached!: () => void
  const waiting = new Promise<void>(resolve => { reached = resolve })
  let cancelled = false
  const off = f.ctx.on('user-questions/request', request => new Promise((_resolve, reject) => {
    const cancel = () => { cancelled = true; reject(new UserQuestionError('ask_user_question was aborted before the user answered', 'ASK_ABORTED')) }
    request.signal!.addEventListener('abort', cancel, { once: true })
    reached()
  }))
  f.model.ask(projectQuestions)
  const run = f.ctx.agent.run('Wait for my answer.')
  const rejected = assert.rejects(run, /cancelled/)
  await waiting
  await f.ctx.agent.cancel()
  await rejected
  off()
  assert.equal(cancelled, true)
  assert.ok(f.ctx.agent.native().session.snapshotEvents().some(event => event.type === 'turn/end'))
  await f.restart()
  await f.ctx.agent.run('Continue after cancellation.')
  assert.doesNotMatch(JSON.stringify(f.model.requests.at(-1)), /Project pulse/)
})

test('a runtime-owned child uses the original delegated-caller refusal and cannot consume the parent answerer', async t => {
  const f = await fixture(t)
  let asked = 0
  const off = f.ctx.on('user-questions/request', async () => { asked++; return { answers: [] } })
  f.model.call('subagent', { description: 'Inspect missing information', prompt: 'Ask the user for configuration.', run_in_background: false })
  f.model.ask(projectQuestions)
  await f.ctx.agent.run('Delegate an inspection.')
  assert.equal(asked, 0)
  assert.ok(f.model.requests.some(request => request.messages.some(row => row.role === 'tool' && /owned by another live agent/.test(String(row.content)))))
  off()
})
