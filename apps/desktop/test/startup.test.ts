import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createAppHost } from '../electron/app-host.js'
import { planningFixture, planningReply } from '../../../tests/planning-fixture.js'

test('native configuration precedes restored reminders and installer probes never wake a session', { timeout: 20000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-startup-'))
  const model = await planningFixture()
  const profile = { provider: 'fixture', model: 'startup', endpoint: model.endpoint }
  const previous = { ROVE_WORKSPACE: process.env.ROVE_WORKSPACE, ROVE_SETTINGS_PATH: process.env.ROVE_SETTINGS_PATH, ROVE_SESSION_ID: process.env.ROVE_SESSION_ID }
  Object.assign(process.env, { ROVE_WORKSPACE: root, ROVE_SETTINGS_PATH: join(root, 'settings.json') })
  delete process.env.ROVE_SESSION_ID
  let host: Awaited<ReturnType<typeof createAppHost>> | undefined
  const invoke = async (channel: string, ...args: unknown[]) => {
    const response = await host!.fetch(new Request('http://rove/invoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, args }) }))
    const body = await response.json() as { result: any; error?: string }
    if (!response.ok) throw new Error(body.error)
    return body.result
  }
  try {
    const oldPreset = join(root, 'agent-presets', 'previous', 'agent.cordis.yml')
    await mkdir(join(root, 'agent-presets', 'previous'), { recursive: true })
    const oldSource = "- name: '@rove/harness-tool-fs'\n"
    await writeFile(oldPreset, oldSource)
    host = await createAppHost()
    await assert.rejects(invoke('rove:model:configure', { ...profile, endpoint: 'invalid endpoint' }), /endpoint|URL/i)
    assert.equal(await stat(join(root, '.rove', 'sessions')).catch(() => undefined), undefined)
    assert.equal(await stat(join(root, 'agent-presets-v2')).catch(() => undefined), undefined, 'a cold installer probe must not migrate user presets')
    assert.equal(await readFile(oldPreset, 'utf8'), oldSource)
    await host.dispose(); host = undefined
    assert.equal(model.requests.length, 0)

    host = await createAppHost()
    await invoke('rove:model:configure', profile)
    assert.match(await readFile(join(root, 'agent-presets-v2', 'previous', 'agent.cordis.yml'), 'utf8'), /@deepseek-ai\/dsh-tool-fs/)
    assert.equal(await readFile(oldPreset, 'utf8'), oldSource)
    const id = (await invoke('rove:state')).sessionId as string
    model.call('schedule_create', { prompt: 'Review after the native profile is ready', after_seconds: 2 })
    await invoke('rove:agent', 'Create the requested reminder.')
    const reminder = JSON.parse(String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!.content))
    assert.ok(reminder.scheduledAt)
    await host.dispose(); host = undefined
    await delay(Math.max(0, Date.parse(reminder.scheduledAt) - Date.now()) + 50)
    const before = model.requests.length
    const displayPath = join(root, '.rove', 'sessions', `${id}.jsonl`)
    const display = await readFile(displayPath, 'utf8')
    process.env.ROVE_SESSION_ID = id

    // A real candidate Host boots its services and exits without a native
    // configuration request, exactly as the desktop installer health check.
    host = await createAppHost()
    await delay(100)
    await host.dispose(); host = undefined
    assert.equal(model.requests.length, before)
    assert.equal(await readFile(displayPath, 'utf8'), display)

    model.respond((_body, response) => planningReply(response, 'The saved reminder reached the configured model.'))
    host = await createAppHost()
    await invoke('rove:model:configure', profile)
    const deadline = Date.now() + 5000
    while (model.requests.length === before || (await invoke('rove:state')).agentBusy) {
      assert.ok(Date.now() < deadline, 'the overdue reminder must finish with the initial native model')
      await delay(10)
    }
    assert.equal(model.requests.length, before + 1)
    assert.match(JSON.stringify(model.requests.at(-1)!.messages), /\[SCHEDULE REMINDER\]/)
    const state = await invoke('rove:state')
    assert.equal(state.sessionId, id)
    assert.equal(state.agent.phase, 'completed')
    await invoke('rove:model:configure', profile)
    assert.equal((await invoke('rove:state')).sessionId, id, 'later model configuration must not open another initial session')
    model.call('schedule_list', {})
    await invoke('rove:agent', 'List remaining reminders.')
    assert.deepEqual(JSON.parse(String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')!.content)), [])
  } finally {
    try { await host?.dispose() } finally {
      for (const [name, value] of Object.entries(previous)) { if (value === undefined) delete process.env[name]; else process.env[name] = value }
      await model.close()
      await rm(root, { recursive: true, force: true })
    }
  }
})
