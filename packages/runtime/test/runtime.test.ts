import { respondCompletion } from '../../../tests/model-fixture.js'
import { mkdtemp, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoveRuntime } from '../dist/index.js'

test('boots the Cordis host and records a local agent session', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-runtime-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })

  try {
    assert.equal(runtime.ctx.workspace.rootDir, rootDir)
    assert.equal(runtime.ctx.model.profile, null)
    assert.equal(runtime.ctx.modules.list()[0]?.name, 'workspace-inspector')

    const result = await runtime.ctx.agent.run('describe the current workspace')

    assert.equal(result.mode, 'local')
    assert.match(result.text, new RegExp(rootDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    assert.equal(runtime.ctx.session.events.filter(event => event.type === 'assistant/message').at(-1)?.data.text, result.text)
    assert.equal(runtime.ctx.agent.status().phase, 'completed')
  } finally {
    await runtime.dispose()
  }

  const sessionDir = join(rootDir, '.rove', 'sessions')
  const sessionFile = (await import('node:fs/promises')).readdir(sessionDir).then((files) => join(sessionDir, files[0]!))
  const content = await readFile(await sessionFile, 'utf8')
  assert.match(content, /session\/status/)
  assert.match(content, /assistant\/message/)
})

test('uses an OpenAI-compatible model profile when configured', async () => {
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    assert.equal(request.url, '/v1/chat/completions')
    assert.match(body, /test-model/)
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: { content: 'model response' } }] })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-model-'))
  const runtime = await createRoveRuntime({
    rootDir,
    profile: {
      provider: 'test',
      model: 'test-model',
      endpoint: `http://127.0.0.1:${address.port}/v1`,
      apiKey: 'test-key',
    },
  })

  try {
    const result = await runtime.ctx.agent.run('say hello')
    assert.equal(result.mode, 'model')
    assert.equal(result.text, 'model response')
  } finally {
    await runtime.dispose()
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})

test('mounts and disposes a user module through a Cordis Fiber', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })
  let disposed = false

  try {
    await runtime.ctx.modules.mount({
      name: 'test-module',
      version: '0.1.0',
      description: 'A test module.',
      source: 'local',
      plugin: (ctx) => {
        ctx.effect(() => () => { disposed = true })
      },
    })
    assert.equal(runtime.ctx.modules.list().some((module) => module.name === 'test-module'), true)
    assert.equal(disposed, false)
    assert.equal(await runtime.ctx.modules.unregister('test-module'), true)
    assert.equal(disposed, true)
  } finally {
    await runtime.dispose()
  }
})

test('lets local preview mode create a module from natural language', async () => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-preview-module-'))
  const runtime = await createRoveRuntime({ rootDir, profile: null })

  try {
    const result = await runtime.ctx.agent.run('create a module named test-watch to watch my test process')
    assert.match(result.text, /Mounted test-watch@0\.1\.0/)
    assert.equal(runtime.ctx.modules.list().some((module) => module.name === 'test-watch'), true)
    assert.equal(runtime.ctx.session.events.some((event) => event.type === 'module/mount'), true)
  } finally {
    await runtime.dispose()
  }
})

test('executes an OpenAI-compatible module tool call and continues the turn', async () => {
  let requestCount = 0
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const payload = JSON.parse(body) as { tools?: Array<{ function?: { name?: string } }>; messages?: Array<{ role?: string }> }
    response.setHeader('content-type', 'application/json')
    requestCount++
    if (requestCount === 1) {
      assert.equal(payload.tools?.some((tool) => tool.function?.name === 'module_create'), true)
      respondCompletion(response, { choices: [{ message: {
        content: null,
        tool_calls: [{ id: 'call-module', type: 'function', function: { name: 'module_create', arguments: JSON.stringify({ name: 'model-watch', description: 'Created by the model.' }) } }],
      } }] })
      return
    }
    assert.equal(payload.messages?.some((message) => message.role === 'tool'), true)
    respondCompletion(response, { choices: [{ message: { content: 'The module is mounted.' } }] })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-tool-call-'))
  const runtime = await createRoveRuntime({
    rootDir,
    profile: {
      provider: 'test',
      model: 'tool-model',
      endpoint: `http://127.0.0.1:${address.port}/v1`,
      apiKey: 'test-key',
    },
  })

  try {
    const result = await runtime.ctx.agent.run('create a module for watching tests')
    assert.equal(result.text, 'The module is mounted.')
    assert.equal(runtime.ctx.modules.list().some((module) => module.name === 'model-watch'), true)
    assert.equal(runtime.ctx.session.events.filter((event) => event.type === 'agent/action').length, 2)
  } finally {
    await runtime.dispose()
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})
