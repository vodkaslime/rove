import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import type {} from '@deepseek-ai/dsh-skill'
import { createRoveRuntime } from '../dist/index.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

test('original skill providers serve the bundled guide, invocation policy, live edits and durable Agent context', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-skills-'))
  const skillRoot = join(rootDir, '.agents', 'skills')
  await mkdir(skillRoot, { recursive: true })
  const fixture = (name: string, flags = '', body = `${name} instruction`) => `---\nname: ${name}\ndescription: ${name} description\n${flags}---\n${body}\n`
  await writeFile(join(skillRoot, 'user-only.md'), fixture('user-only', 'disable-model-invocation: true\n', 'USER_ONLY_INSTRUCTION'))
  await writeFile(join(skillRoot, 'model-only.md'), fixture('model-only', 'user-invocable: false\n', 'MODEL_ONLY_INSTRUCTION'))
  await writeFile(join(skillRoot, 'live-guide.md'), fixture('live-guide', '', 'FIRST_GUIDE_REVISION'))
  let call: string | undefined
  const requests: Array<{ messages: Array<{ role: string; content: string }>; tools: Array<{ function: { name: string } }> }> = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    requests.push(JSON.parse(body))
    const name = call; call = undefined
    respondCompletion(response, { choices: [{ message: name ? { tool_calls: [{ id: `skill-${crypto.randomUUID()}`, type: 'function', function: { name: 'skill', arguments: JSON.stringify({ name }) } }] } : { content: 'Instructions received.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); assert.ok(address && typeof address === 'object')
  const profile = { provider: 'fixture', model: 'skills', endpoint: `http://127.0.0.1:${address.port}` }
  let runtime = await createRoveRuntime({ rootDir, profile })
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const lookup = { cwd: rootDir, scope: runtime.ctx.agent.native() }
  const guide = await runtime.ctx.skills.get('cordis-plugin-development', lookup)
  assert.equal(guide?.source, 'bundled')
  assert.match(guide!.content, /Develop Dynamic Cordis Plugins/)
  assert.match(await readFile(guide!.path!, 'utf8'), /name: cordis-plugin-development/)
  call = 'cordis-plugin-development'
  await runtime.ctx.agent.run('Create a plugin; load its development instructions first.')
  assert.ok(requests[0]!.tools.some(tool => tool.function.name === 'skill'))
  const firstPrompt = JSON.stringify(requests[0]!.messages)
  assert.match(firstPrompt, /<available_skills>/)
  assert.match(firstPrompt, /model-only/)
  assert.doesNotMatch(firstPrompt, /user-only|MODEL_ONLY_INSTRUCTION|FIRST_GUIDE_REVISION/)
  assert.ok(requests.at(-1)!.messages.some(message => message.role === 'tool' && message.content.includes('Develop Dynamic Cordis Plugins')))

  call = 'user-only'
  await runtime.ctx.agent.run('Try loading user-only without a user invocation.')
  assert.ok(requests.at(-1)!.messages.some(message => message.role === 'tool' && message.content.includes('not available for model invocation')))
  assert.doesNotMatch(JSON.stringify(requests.at(-1)!.messages), /USER_ONLY_INSTRUCTION/)
  await runtime.ctx.agent.run('/user-only follow my explicit instructions')
  assert.match(JSON.stringify(requests.at(-1)!.messages), /USER_ONLY_INSTRUCTION/)
  const canonical = runtime.ctx.agent.native().session.snapshotEvents()
  assert.ok(canonical.some(event => event.type === 'user/message' && event.data.source.kind === 'skill-invocation'))

  await runtime.ctx.skills.list(lookup)
  await writeFile(join(skillRoot, 'new-guide.md'), fixture('new-guide', '', 'NEW_GUIDE_INSTRUCTION'))
  const deadline = Date.now() + 8000
  while (!(await runtime.ctx.skills.list(lookup)).some(skill => skill.name === 'new-guide')) {
    assert.ok(Date.now() < deadline, 'filesystem watcher should invalidate the catalog')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  await writeFile(join(skillRoot, 'live-guide.md'), fixture('live-guide', '', 'SECOND_GUIDE_REVISION'))
  assert.match((await runtime.ctx.skills.get('live-guide', lookup))!.content, /SECOND_GUIDE_REVISION/)
  call = 'new-guide'
  await runtime.ctx.agent.run('Load the newly added guide.')
  assert.match(JSON.stringify(requests.at(-1)!.messages), /NEW_GUIDE_INSTRUCTION/)
  const id = runtime.ctx.session.sessionId
  await runtime.dispose()
  runtime = await createRoveRuntime({ rootDir, profile, resumeSessionId: id })
  await runtime.ctx.agent.run('Continue with the instructions already loaded.')
  assert.match(JSON.stringify(requests.at(-1)!.messages), /USER_ONLY_INSTRUCTION|NEW_GUIDE_INSTRUCTION/)
})
