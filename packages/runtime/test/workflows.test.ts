import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import type {} from '@deepseek-ai/dsh-workflow'
import type {} from '@deepseek-ai/dsh-tool-workflow/types'

interface Request { model: string; messages: Array<{ role: string; content?: unknown }> }
function reply(response: ServerResponse, content: string) { respondCompletion(response, { choices: [{ message: { content } }] }) }
function call(response: ServerResponse, name: string, args: unknown) {
  respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: `call-${name}-${crypto.randomUUID()}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] })
}
const meta = { name: 'project-review', description: 'Inspect project files through delegated work', phases: [{ title: 'Inspect' }] }
async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 12000
  while (!await check()) { assert.ok(Date.now() < deadline, 'workflow state did not settle'); await new Promise(resolve => setTimeout(resolve, 10)) }
}
async function fixture(t: test.TestContext, respond: (body: Request, response: ServerResponse) => void) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-workflows-'))
  const requests: Request[] = []
  const server = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text) as Request
    requests.push(body); respond(body, response)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  let runtime = await createRoveRuntime({ rootDir, profile: { provider: 'fixture', model: 'workflow-model', endpoint: `http://127.0.0.1:${port}` } })
  t.after(async () => { server.closeAllConnections(); await runtime.dispose(); await new Promise<void>(resolve => server.close(() => resolve())); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, requests, get ctx() { return runtime.ctx }, stop: () => runtime.dispose(), async restart() {
    const resumeSessionId = runtime.ctx.agent.native().id
    await runtime.dispose()
    runtime = await createRoveRuntime({ rootDir, resumeSessionId, profile: { provider: 'fixture', model: 'workflow-model', endpoint: `http://127.0.0.1:${port}` } })
  } }
}
function userText(body: Request) { return body.messages.filter(row => row.role === 'user').map(row => JSON.stringify(row.content)).join('\n') }

test('original workflow fans out real children, collects file evidence and replays durable run members', async t => {
  let started = false
  const waiting = new Map<string, ServerResponse>()
  const f = await fixture(t, (body, response) => {
    const input = userText(body)
    const file = input.includes('WF_CHILD_ALPHA') ? 'alpha' : input.includes('WF_CHILD_BETA') ? 'beta' : undefined
    if (file) {
      if (body.messages.some(row => row.role === 'tool')) reply(response, `${file} inspected`)
      else {
        waiting.set(file, response)
        if (waiting.size === 2) for (const [name, replyTo] of waiting) call(replyTo, 'read', { file_path: `${name}.txt` })
      }
    } else if (!started) {
      started = true
      call(response, 'workflow', { meta, script: `phase('Inspect'); return await parallel([() => agent('WF_CHILD_ALPHA read alpha.txt', { label: 'Alpha' }), () => agent('WF_CHILD_BETA read beta.txt', { label: 'Beta' })]);` })
    } else reply(response, 'Workflow review is complete.')
  })
  await writeFile(join(f.rootDir, 'alpha.txt'), 'ALPHA_FILE_EVIDENCE')
  await writeFile(join(f.rootDir, 'beta.txt'), 'BETA_FILE_EVIDENCE')
  assert.equal((await f.ctx.agent.run('Please run a workflow to inspect both project files')).text, 'Workflow review is complete.')
  assert.equal(waiting.size, 2)
  assert.ok(f.requests.every(body => body.model === 'workflow-model'))
  for (const marker of ['ALPHA_FILE_EVIDENCE', 'BETA_FILE_EVIDENCE']) assert.ok(f.requests.some(body => JSON.stringify(body).includes(marker)))
  const events = f.ctx.agent.native().session.snapshotEvents()
  const start = events.find(event => event.type === 'tool-workflow/run-start')!
  assert.equal(start.data.name, meta.name)
  assert.equal(events.filter(event => event.type === 'tool-workflow/agent-start').length, 2)
  assert.equal(events.filter(event => event.type === 'tool-workflow/agent-end' && event.data.outcome === 'completed').length, 2)
  assert.equal(events.find(event => event.type === 'tool-workflow/run-end')?.data.stopReason, 'completed')
  assert.match(JSON.stringify(events.find(event => event.type === 'tool/result')), /alpha inspected.*beta inspected/)
  const saved = (await f.ctx.sessionPersistence.list()).filter(row => row.header.origin === 'subagent')
  assert.equal(saved.length, 2)
  assert.ok(saved.every(row => row.header.parentSession === f.ctx.agent.native().id))
  await f.restart()
  assert.deepEqual(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type.startsWith('tool-workflow/')), events.filter(event => event.type.startsWith('tool-workflow/')))
})

test('the original workflow tool reports parse errors and lets the model correct its script', async t => {
  let stage = 0
  const f = await fixture(t, (_body, response) => {
    if (stage++ === 0) call(response, 'workflow', { meta, script: 'export const meta = {}' })
    else if (stage === 2) call(response, 'workflow', { meta, script: 'return { answer: args.value * 2 }', args: { value: 21 } })
    else reply(response, 'The corrected workflow returned 42.')
  })
  await f.ctx.agent.run('Please run and correct this workflow')
  const results = f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'tool/result')
  assert.equal(results[0]!.data.message.content[0].isError, true)
  assert.match(JSON.stringify(results[0]), /remove the.*export const meta/)
  assert.match(JSON.stringify(results[1]), /42/)
  assert.equal(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'tool-workflow/run-start').length, 1)
})

test('cancelling original workflow stops its pending child request and records the cancelled run', async t => {
  let started = false, childStarted = false, childClosed = false
  const f = await fixture(t, (body, response) => {
    if (userText(body).includes('WF_CANCEL_CHILD')) { childStarted = true; response.on('close', () => { childClosed = true }) }
    else if (!started) { started = true; call(response, 'workflow', { meta, script: `return await agent('WF_CANCEL_CHILD', { label: 'Waiting child' })` }) }
    else reply(response, 'Workflow stopped.')
  })
  const task = f.ctx.agent.run('Please run a cancellable workflow')
  const rejected = assert.rejects(task, /cancelled/i)
  await until(() => childStarted)
  assert.equal(f.ctx.agent.hasRunningTasks(), true)
  await f.ctx.agent.cancel()
  await rejected
  await until(() => childClosed)
  assert.equal(f.ctx.agents.list().length, 1)
  assert.equal(f.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'tool-workflow/run-end')?.data.stopReason, 'cancelled')
})

test('original worker cancellation terminates a post-await CPU loop without blocking the Host', async t => {
  let started = false, entered = false
  const f = await fixture(t, (_body, response) => {
    if (!started) { started = true; call(response, 'workflow', { meta, script: `log('CPU_LOOP_ENTERED'); await Promise.resolve(); while (true) {}` }) }
    else reply(response, 'Workflow stopped.')
  })
  f.ctx.on('workflow/log', () => { entered = true })
  const task = f.ctx.agent.run('Please run this workflow')
  const rejected = assert.rejects(task, /cancelled/i)
  await until(() => entered)
  await f.ctx.agent.cancel()
  await rejected
  assert.equal(f.ctx.agent.hasRunningTasks(), false)
})

test('original Ralph runs fresh structured rounds and carries only the previous bounded handoff', async t => {
  let started = false
  const children: Request[] = []
  const f = await fixture(t, (body, response) => {
    const input = userText(body)
    if (input.includes('Immutable objective:')) {
      children.push(body)
      const second = input.includes('Ralph round: 2 of 2.')
      call(response, 'structured_output', second
        ? { status: 'complete', summary: 'Verified the objective', evidence: ['Final check succeeded'], nextSteps: [], blocker: '' }
        : { status: 'continue', summary: 'FIRST_ROUND_HANDOFF', evidence: [], nextSteps: ['Run final check'], blocker: '' })
    } else if (!started) {
      started = true
      call(response, 'ralph', { objective: 'RALPH_OBJECTIVE_MARKER', maxRounds: 2 })
    } else reply(response, 'Ralph completed two rounds.')
  })
  await f.ctx.agent.run('Please run a Ralph loop. PARENT_PRIVATE_HISTORY')
  assert.equal(children.length, 2)
  assert.ok(children.every(body => !JSON.stringify(body).includes('PARENT_PRIVATE_HISTORY')))
  assert.ok(userText(children[1]!).includes('FIRST_ROUND_HANDOFF'))
  const result = f.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'tool/result')!
  assert.notEqual(result.data.message.content[0].isError, true)
  assert.match(JSON.stringify(result), /Final check succeeded/)
})
