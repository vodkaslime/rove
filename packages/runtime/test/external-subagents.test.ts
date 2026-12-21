import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SubprocessHandle } from '@deepseek-ai/dsh-subprocess'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'
import { externalFixture, externalProviders, externalTool, type ExternalProvider } from '../../../tests/external-subagents-fixture.js'

async function until(check: () => Promise<boolean>) {
  const deadline = Date.now() + 30000
  while (!await check()) { assert.ok(Date.now() < deadline, 'external child did not reach its model request'); await new Promise(done => setTimeout(done, 25)) }
}

async function fixture(t: test.TestContext, provider: ExternalProvider, behavior: 'complete' | 'hold' | 'fail') {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-external-'))
  const child = await externalFixture(rootDir, provider, behavior)
  let planned = true
  const requests: Array<{ messages: unknown[]; tools?: Array<{ function: { name: string } }> }> = []
  const tool = externalTool(provider)
  const model = createServer(async (request, response) => {
    let text = ''; for await (const part of request) text += part
    const body = JSON.parse(text); requests.push(body)
    const delegate = planned && body.tools?.some((row: { function: { name: string } }) => row.function.name === tool.config.toolName)
    if (delegate) planned = false
    respondCompletion(response, { choices: [{ message: delegate
      ? { tool_calls: [{ id: 'external-child', type: 'function', function: { name: tool.config.toolName,
        arguments: JSON.stringify({ description: `Inspect with ${provider}`, prompt: 'CHILD_TASK_ONLY', run_in_background: false }) } }] }
      : { content: 'Delegation completed.' } }] })
  })
  await new Promise<void>(done => model.listen(0, '127.0.0.1', done))
  const options = { rootDir, profile: { provider: 'fixture', model: 'parent', apiKey: 'parent-model-only',
    endpoint: `http://127.0.0.1:${(model.address() as { port: number }).port}` }, composition: { patches: [child.patch] } }
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  t.after(async () => { try { await runtime?.dispose() } finally { await child.close(); model.closeAllConnections(); await new Promise<void>(done => model.close(() => done())); await rm(rootDir, { recursive: true, force: true }) } })
  runtime = await createRoveRuntime(options)
  const handles: SubprocessHandle[] = []
  const spawn = runtime.ctx.subprocess.spawn.bind(runtime.ctx.subprocess)
  runtime.ctx.subprocess.spawn = spec => { const handle = spawn(spec); handles.push(handle); return handle }
  assert.ok(runtime.ctx.subagents.list().includes(provider))
  assert.ok(!runtime.ctx.appTools.list().some(row => row.name === tool.config.toolName), 'Host provider does not grant a session tool')
  await runtime.ctx.agentPresets.copy('rove', 'external')
  const preset = await runtime.ctx.agentPresets.resolve('external')
  await writeFile(preset.path, (await readFile(preset.path, 'utf8')) + `\n- ${JSON.stringify(tool)}\n`)
  await runtime.ctx.agentPresets.select(runtime.ctx.agent.native(), 'external')
  return { child, handles, requests, get ctx() { return runtime!.ctx }, async restart() {
    const resumeSessionId = runtime!.ctx.agent.native().id
    await runtime!.dispose(); runtime = await createRoveRuntime({ ...options, resumeSessionId })
  } }
}

for (const provider of externalProviders) {
  test(`${provider} original external provider executes through the composed Agent and retains canonical results`, { timeout: 90000 }, async t => {
    const f = await fixture(t, provider, 'complete')
    await f.ctx.agent.run('PARENT_PRIVATE_CONTEXT: delegate only the explicit child task.')
    const events = f.ctx.agent.native().session.snapshotEvents()
    const result = events.find(event => event.type === 'tool/result')
    assert.ok(result, JSON.stringify(events))
    assert.match(JSON.stringify(result), new RegExp(f.child.answer))
    assert.doesNotMatch(JSON.stringify(result), /"isError":true/)
    assert.match(JSON.stringify(f.requests.at(-1)!.messages), new RegExp(f.child.answer))
    assert.doesNotMatch(JSON.stringify(events), new RegExp(f.child.key))
    for (const handle of f.handles) assert.equal(await handle.waitForExit(AbortSignal.timeout(5000)), true)
    if (provider !== 'dsh-sdk') assert.ok(f.handles.length > 0, 'the original subprocess provider owns the child')
    assert.equal(await f.child.stopped(), true)
    if (provider !== 'acp') {
      assert.ok(f.child.requests.length > 0)
      assert.match(JSON.stringify(f.child.requests), /CHILD_TASK_ONLY/)
      assert.doesNotMatch(JSON.stringify(f.child.requests), /PARENT_PRIVATE_CONTEXT|parent-model-only/)
    }
    await f.restart()
    await f.ctx.agent.run('Continue from the external result.')
    assert.match(JSON.stringify(f.requests.at(-1)!.messages), new RegExp(f.child.answer))
    await f.ctx.agent.select()
    await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
    assert.ok(!f.ctx.appTools.list().some(row => row.name === externalTool(provider).config.toolName))
  })

  test(`${provider} cancellation settles the parent and releases the external operation`, { timeout: 90000 }, async t => {
    const f = await fixture(t, provider, 'hold')
    const run = assert.rejects(f.ctx.agent.run('Start an external child and wait.'), /cancelled/)
    await until(f.child.ready)
    await f.ctx.agent.cancel()
    await run
    for (const handle of f.handles) assert.equal(await handle.waitForExit(AbortSignal.timeout(5000)), true)
    assert.equal(await f.child.stopped(), true)
    assert.equal(f.ctx.agent.hasRunningTasks(), false)
    const end = f.ctx.agent.native().session.snapshotEvents().findLast(event => event.type === 'turn/end')
    assert.deepEqual(end?.data.reason, { kind: 'aborted', reason: { kind: 'user' } })
    await f.restart()
    await f.ctx.agent.run('Continue after cancellation.')
    assert.equal(f.ctx.agent.hasRunningTasks(), false)
  })

  test(`${provider} external failure remains a failed tool result and permits another turn`, { timeout: 90000 }, async t => {
    const f = await fixture(t, provider, 'fail')
    await f.ctx.agent.run('Delegate and inspect the failure.')
    const result = f.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'tool/result')
    assert.match(JSON.stringify(result), /"isError":true/)
    assert.doesNotMatch(JSON.stringify(result), new RegExp(f.child.key))
    for (const handle of f.handles) assert.equal(await handle.waitForExit(AbortSignal.timeout(5000)), true)
    assert.equal(await f.child.stopped(), true)
    await f.ctx.agent.run('Continue after the failed delegation.')
    assert.equal(f.ctx.agent.hasRunningTasks(), false)
  })
}
