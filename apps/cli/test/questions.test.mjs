import test from 'node:test'
import assert from 'node:assert/strict'
import { cliInteractions, questions, plan, lastTool, planning } from '../../../tests/cli-interactions.mjs'

test('interactive CLI answers choices, multiple selections, custom text and skips through original model history and restart', { timeout: 40000 }, async t => {
  const f = await cliInteractions(t)
  f.ask()
  f.send('Configure the module with my answers.')
  await f.until('/question question:1 choose')
  assert.match(f.output, /Workspace \(Recommended\)/)
  assert.match(f.output, /Keep the module in the project/)
  let mark = f.send('/question question:1 submit')
  await f.until('Question 1 needs an answer or an explicit skip.', mark)
  mark = f.send('/question question:1 choose 1 0')
  await f.until('Choose each offered option', mark)
  mark = f.send('/question question:1 choose 1 1,2')
  await f.until('This question accepts one choice.', mark)
  f.send('/question question:1 choose 1 1')
  f.send('/question question:1 choose 2 1,2')
  f.send('/question question:1 answer 2 Disk')
  f.send('/question question:1 answer 3 Project pulse')
  f.send('/question question:1 skip 4')
  mark = f.send('/questions question:1')
  await f.until('Draft: CPU, Memory · Disk', mark)
  assert.equal(f.requests.length, 1, 'Draft controls never become new model prompts')
  mark = f.send('/question question:1 submit')
  await f.until('INTERACTION_DONE', mark)
  const expected = { answers: [
    { id: 'target', selected: ['Workspace (Recommended)'] },
    { id: 'signals', selected: ['CPU', 'Memory'], custom: 'Disk' },
    { id: 'name', selected: [], custom: 'Project pulse' },
    { id: 'optional', selected: [] },
  ] }
  assert.deepEqual(JSON.parse(lastTool(f).content), expected)
  mark = f.send('/question question:1 submit')
  await f.until('This question is no longer pending.', mark)
  assert.equal(f.requests.length, 2)
  await f.exit()
  const cold = await cliInteractions(t, { root: f.root, sessionId: f.sessionId })
  mark = cold.send('/questions'); await cold.until('No questions are pending.', mark)
  mark = cold.send('Recall my recorded answers.'); await cold.until('INTERACTION_DONE', mark)
  assert.deepEqual(JSON.parse(lastTool(cold).content), expected)
  await cold.exit()
})

test('CLI single-choice custom text replaces selections and stale controls cannot answer a later request', { timeout: 30000 }, async t => {
  const f = await cliInteractions(t)
  f.ask(questions.slice(0, 1))
  f.ask(questions.slice(0, 1))
  f.send('Ask twice before continuing.')
  await f.until('/question question:1 choose')
  f.send('/question question:1 choose 1 1')
  f.send('/question question:1 answer 1 Another environment')
  f.send('/question question:1 submit')
  await f.until('/question question:2 choose')
  assert.deepEqual(JSON.parse(lastTool(f).content), { answers: [{ id: 'target', selected: [], custom: 'Another environment' }] })
  let mark = f.send('/question question:1 choose 1 2')
  await f.until('This question is no longer pending.', mark)
  mark = f.send('/question question:2 submit')
  await f.until('Question 1 needs an answer or an explicit skip.', mark)
  mark = f.send('/question question:2 dismiss')
  await f.until('INTERACTION_DONE', mark)
  assert.match(lastTool(f).content, /user cancelled ask_user_question/)
  await f.exit()
})

test('CLI Plan review preserves planning on refusal, discussion and cancellation, and leaves only on explicit approval', { timeout: 45000 }, async t => {
  const f = await cliInteractions(t)
  f.send('/plan')
  for (const [index, action] of ['refuse Reduce the scope', 'discuss', 'approve'].entries()) {
    f.call('exit_plan_mode', { plan })
    f.send('Present the plan for my review.')
    const key = `question:${index + 1}`
    await f.until(`/question ${key} approve`)
    assert.match(f.output, /# CLI workspace monitor/)
    if (action === 'approve') {
      const invalid = f.send(`/question ${key} approve perhaps`)
      await f.until('approve does not accept additional arguments', invalid)
    }
    const mark = f.send(`/question ${key} ${action}`)
    await f.until('INTERACTION_DONE', mark)
    if (action.startsWith('refuse')) assert.match(lastTool(f).content, /keep planning; their feedback: Reduce the scope/)
    else if (action === 'discuss') assert.match(lastTool(f).content, /dismissed the plan review/)
    else assert.match(lastTool(f).content, /Plan approved/)
    assert.equal(planning(f), action !== 'approve')
  }
  f.send('/plan')
  f.call('exit_plan_mode', { plan })
  f.send('Present another plan and wait.')
  await f.until('/question question:4 approve')
  let mark = f.send('/cancel')
  await f.until('cancelled', mark)
  mark = f.send('/questions'); await f.until('No questions are pending.', mark)
  await f.exit()
  const cold = await cliInteractions(t, { root: f.root, sessionId: f.sessionId })
  mark = cold.send('Continue planning after the cancelled review.'); await cold.until('INTERACTION_DONE', mark)
  assert.equal(planning(cold), true)
  await cold.exit()
})

test('CLI quit and stdin closure release pending questions without submitting drafts or hanging shutdown', { timeout: 45000 }, async t => {
  for (const action of ['quit', 'eof']) await t.test(action, async t => {
    const f = await cliInteractions(t)
    f.ask(questions.slice(0, 1)); f.send('Wait for my answer.')
    await f.until('/question question:1 choose')
    const mark = f.send('/question question:1 answer 1 PRIVATE_UNSUBMITTED_DRAFT')
    await f.until('question 1 updated', mark)
    if (action === 'quit') await f.exit()
    else { f.endInput(); assert.deepEqual(await f.ended, { code: 0, signal: null }, f.output) }
    const cold = await cliInteractions(t, { root: f.root, sessionId: f.sessionId })
    const after = cold.send('Continue after closing the unanswered request.')
    await cold.until('INTERACTION_DONE', after)
    assert.doesNotMatch(JSON.stringify(cold.requests), /PRIVATE_UNSUBMITTED_DRAFT/)
    await cold.exit()
  })
})

test('real terminal input can cancel a question with Ctrl+C, answer another and quit during plan review', { timeout: 30000 }, async t => {
  const f = await cliInteractions(t, { pty: true })
  f.ask(questions.slice(0, 1)); f.send('Ask before creating the module.')
  await f.until('/question question:1 choose')
  let mark = f.output.length
  f.interrupt()
  await f.until('Agent error: Agent turn cancelled.', mark)
  mark = f.send('/questions'); await f.until('No questions are pending.', mark)
  f.ask(questions.slice(0, 1)); f.send('Ask again after cancellation.')
  await f.until('/question question:2 choose')
  f.send('/question question:2 choose 1 2')
  mark = f.send('/question question:2 submit'); await f.until('INTERACTION_DONE', mark)
  assert.deepEqual(JSON.parse(lastTool(f).content), { answers: [{ id: 'target', selected: ['Temporary'] }] })
  f.send('/plan'); f.call('exit_plan_mode', { plan }); f.send('Present the plan.')
  await f.until('/question question:3 approve')
  await f.exit()
  const cold = await cliInteractions(t, { root: f.root, sessionId: f.sessionId })
  mark = cold.send('Continue planning after terminal exit.'); await cold.until('INTERACTION_DONE', mark)
  assert.equal(planning(cold), true)
  await cold.exit()
})
