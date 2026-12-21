import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

interface Request { messages: Array<{ role: string; content: unknown }> }

async function fixture(t: test.TestContext, options: { maxBytes?: number; disabled?: boolean; nestedCwd?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'rove-instructions-'))
  const workspace = join(root, 'workspace'), home = join(root, 'home'), nested = join(workspace, 'src')
  await mkdir(join(workspace, '.git'), { recursive: true })
  await mkdir(nested); await mkdir(home)
  await writeFile(join(home, 'AGENTS.md'), 'GLOBAL_INSTRUCTIONS: use clear names.')
  await writeFile(join(workspace, 'AGENTS.md'), 'ROOT_INSTRUCTIONS: keep changes focused.')
  await writeFile(join(workspace, 'CLAUDE.md'), 'ROOT_INSTRUCTIONS: keep changes focused.\n')
  await writeFile(join(workspace, 'AGENTS.local.md'), 'LOCAL_INSTRUCTIONS: explain verification.')
  await writeFile(join(nested, 'AGENTS.md'), 'NESTED_INSTRUCTIONS: keep the parser pure.')
  await writeFile(join(nested, 'input.txt'), 'Workspace input.')
  const patch = join(root, 'instructions.patch.yml')
  await writeFile(patch, JSON.stringify([{ id: 'agent-instructions', disabled: options.disabled ?? false,
    config: { dshHome: home, maxBytes: options.maxBytes ?? 65536 } }]))
  const requests: Request[] = []
  let tool: { name: string; arguments: object } | undefined
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    const next = tool; tool = undefined
    respondCompletion(response, { choices: [{ message: next
      ? { tool_calls: [{ id: crypto.randomUUID(), type: 'function', function: { name: next.name, arguments: JSON.stringify(next.arguments) } }] }
      : { content: 'The workspace instructions are available.' } }] })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const profile = { provider: 'fixture', model: 'instructions', endpoint: `http://127.0.0.1:${address.port}` }
  const start = (resumeSessionId?: string) => createRoveRuntime({ rootDir: options.nestedCwd ? nested : workspace,
    profile, resumeSessionId, composition: { patches: [patch] } })
  let runtime: Awaited<ReturnType<typeof createRoveRuntime>> | undefined
  t.after(async () => {
    server.closeAllConnections()
    await runtime?.dispose()
    await new Promise<void>(done => server.close(() => done()))
    await rm(root, { recursive: true, force: true })
  })
  runtime = await start()
  return {
    root, workspace, home, nested, requests,
    get ctx() { return runtime!.ctx },
    call(name: string, args: object) { tool = { name, arguments: args } },
    async restart() { const id = runtime!.ctx.agent.native().id; await runtime!.dispose(); runtime = await start(id) },
  }
}

test('shipped instruction composition loads global/project guidance once and records nested changes and removals through real tools', async t => {
  const f = await fixture(t)
  await f.ctx.agent.run('Inspect the workspace guidance.')
  const initial = JSON.stringify(f.requests.at(-1)!.messages)
  assert.match(initial, /GLOBAL_INSTRUCTIONS/)
  assert.match(initial, /ROOT_INSTRUCTIONS/)
  assert.match(initial, /LOCAL_INSTRUCTIONS/)
  assert.equal(initial.match(/ROOT_INSTRUCTIONS/g)?.length, 1, 'matching CLAUDE.md content is deduplicated')
  assert.doesNotMatch(initial, /NESTED_INSTRUCTIONS/)
  const events = () => f.ctx.agent.native().session.snapshotEvents()
    .filter(event => event.type === 'user/message' && event.data.source.kind === 'agent-instructions')
  assert.equal(events().length, 1)
  await f.ctx.agent.run('Continue without touching files.')
  assert.equal(events().length, 1, 'unchanged instructions are not injected on every turn')
  const read = async () => {
    f.call('read', { file_path: join(f.nested, 'input.txt') })
    await f.ctx.agent.run('Read src/input.txt and follow its directory guidance.')
  }
  await read()
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /NESTED_INSTRUCTIONS/)
  assert.match(JSON.stringify(events().at(-1)), /NESTED_INSTRUCTIONS/)
  await writeFile(join(f.nested, 'AGENTS.md'), 'REVISED_INSTRUCTIONS: report parser errors.')
  await read()
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /REVISED_INSTRUCTIONS/)
  assert.match(JSON.stringify(events().at(-1)), /REVISED_INSTRUCTIONS/)
  await rm(join(f.nested, 'AGENTS.md'))
  await read()
  assert.match(JSON.stringify(events().at(-1)), /"action":"remove"/)
  assert.match(JSON.stringify(events().at(-1)), /src\/AGENTS.md/)
})

test('instruction context reconciles changed files after canonical restart and reaches the original delegated Agent', async t => {
  const f = await fixture(t)
  await f.ctx.agent.run('Start a conversation with project instructions.')
  const id = f.ctx.agent.native().id
  await writeFile(join(f.workspace, 'AGENTS.md'), 'RESUMED_INSTRUCTIONS: record the new project convention.')
  await f.restart()
  assert.equal(f.ctx.agent.native().id, id)
  await f.ctx.agent.run('Continue the prior conversation.')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /RESUMED_INSTRUCTIONS/)
  const start = f.requests.length
  f.call('subagent', { description: 'Check project instructions', prompt: 'CHILD_INSTRUCTION_REQUEST: describe the project conventions.', run_in_background: false })
  await f.ctx.agent.run('Delegate a check of the project conventions.')
  const child = f.requests.slice(start).find(request => request.messages.some(message => message.role === 'user'
    && JSON.stringify(message.content).includes('CHILD_INSTRUCTION_REQUEST')))
  assert.ok(child, 'the original Subagent provider must call the model')
  assert.match(JSON.stringify(child.messages), /RESUMED_INSTRUCTIONS/)
  assert.match(JSON.stringify(child.messages), /GLOBAL_INSTRUCTIONS/)
})

test('original instruction budgets retain specific guidance and an explicit Host patch can disable loading', async t => {
  const f = await fixture(t, { maxBytes: 512, nestedCwd: true })
  await writeFile(join(f.workspace, 'AGENTS.md'), 'BROAD_GUIDANCE '.repeat(300))
  await writeFile(join(f.workspace, 'CLAUDE.md'), 'BROAD_GUIDANCE '.repeat(300))
  await f.ctx.agent.run('Read the available project instructions.')
  const event = f.ctx.agent.native().session.snapshotEvents().find(event => event.type === 'user/message'
    && event.data.source.kind === 'agent-instructions')
  assert.ok(event && event.type === 'user/message')
  const text = event.data.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('')
  assert.ok(Buffer.byteLength(text) <= 512)
  assert.match(text, /NESTED_INSTRUCTIONS/)
  assert.doesNotMatch(text, /BROAD_GUIDANCE/)
  const disabled = await fixture(t, { disabled: true })
  await disabled.ctx.agent.run('Describe the workspace.')
  assert.doesNotMatch(JSON.stringify(disabled.requests.at(-1)!.messages), /GLOBAL_INSTRUCTIONS|ROOT_INSTRUCTIONS/)
})
