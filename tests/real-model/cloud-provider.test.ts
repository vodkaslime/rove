import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { createDesktopRuntime } from '../../packages/runtime/test/desktop-runtime.js'
import { startResponsesFixture } from '../../vendor/harness-subagent-codex/tests/responses-fixture.js'
import { cloudConfiguration, cloudSettings } from './cloud-configuration.mjs'

test('the original desktop composition sends Responses with xhigh, reads a real tool result and retains its route after restart', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'rove-cloud-provider-'))
  const settingsPath = join(root, 'settings.json'), file = join(root, 'proof.txt')
  const proof = randomUUID()
  await writeFile(file, proof)
  const fixture = await startResponsesFixture([
    { kind: 'functionCall', name: 'read', arguments: { file_path: file } },
    { kind: 'complete', text: 'The fixture consumed the tool result.' },
    { kind: 'complete', text: 'The same route survived restart.' },
  ])
  const key = 'ROVE_CLOUD_PROTOCOL_FIXTURE_KEY', secret = 'fixture-only-secret'
  const previous = process.env[key]
  process.env[key] = secret
  const configuration = cloudConfiguration({ provider: 'custom', baseUrl: 'https://cloud.example.test/v1', model: 'fixture-model',
    wireApi: 'responses', reasoningEffort: 'xhigh', apiKeyEnv: key, localInferenceAllowed: false,
    modelDownloadsAllowed: false, fallback: null }, process.env)
  // Only this deterministic protocol test uses a loopback HTTP fixture; it runs no model.
  const settings = cloudSettings({ ...configuration, endpoint: fixture.baseUrl })
  await writeFile(settingsPath, JSON.stringify(settings), { mode: 0o600 })
  let runtime: Awaited<ReturnType<typeof createDesktopRuntime>> | undefined
  t.after(async () => {
    try { await runtime?.dispose() } finally {
      await fixture.close()
      if (previous === undefined) delete process.env[key]; else process.env[key] = previous
      await rm(root, { recursive: true, force: true })
    }
  })
  const boot = (resumeSessionId?: string) => createDesktopRuntime({ rootDir: root, profile: null,
    deferSessionStart: true, resumeSessionId, composition: { settingsPath } })
  runtime = await boot()
  await runtime.ctx.model.configure(null)
  await runtime.startSession()
  assert.equal((await runtime.ctx.agent.run('Read the proof file.')).text, 'The fixture consumed the tool result.')
  assert.equal(fixture.requests.length, 2)
  assert.ok(JSON.stringify(fixture.requests[1]!.body.input).includes(proof))
  const session = runtime.ctx.agent.native().id
  const assertRoute = () => {
    const config = runtime!.ctx.agent.native().session.requestHeader()!.config
    assert.equal(config.provider, 'custom')
    assert.equal(config.model, 'fixture-model')
    assert.equal(config.reasoningEffort, 'xhigh')
  }
  assertRoute()
  await runtime.dispose(); runtime = undefined
  runtime = await boot(session)
  await runtime.ctx.model.configure(null)
  await runtime.startSession()
  assert.equal((await runtime.ctx.agent.run('Continue on the same configured model.')).text, 'The same route survived restart.')
  assertRoute()
  assert.equal(fixture.requests.length, 3)
  for (const request of fixture.requests) {
    assert.equal(new URL(request.path!, fixture.baseUrl).pathname, '/v1/responses')
    assert.equal(request.headers.authorization, `Bearer ${secret}`)
    assert.equal(request.body.model, 'fixture-model')
    assert.equal((request.body.reasoning as { effort?: string }).effort, 'xhigh')
    const tools = request.body.tools as Array<{ type: string; name: string; strict?: boolean; parameters: { required?: string[] } }>
    const inspect = tools.find(tool => tool.name === 'cordis_inspect_list')!
    assert.ok(inspect)
    assert.equal(inspect.strict, false, 'Responses must explicitly preserve the original optional Tool arguments')
    assert.ok(!inspect.parameters.required?.includes('offset'))
  }
  assert.doesNotMatch(await readFile(settingsPath, 'utf8'), /fixture-only-secret/)
  assert.doesNotMatch(JSON.stringify(runtime.ctx.agent.native().session.snapshotEvents()), /fixture-only-secret/)
})
