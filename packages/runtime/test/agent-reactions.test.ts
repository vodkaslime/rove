import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDesktopRuntime } from './desktop-runtime.js'

test('Active mode is controlled by the module lifecycle', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-agent-reactions-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })

  const module = runtime.ctx.modules.list().find(item => item.name === 'package:@rove/agent-reactions')
  assert.ok(module)
  assert.equal(module.status, 'available')
  assert.equal(module.startup, 'manual')
  const agent = runtime.ctx.agent.native()
  const followups: any[] = []
  const originalFollowup = agent.followup
  agent.followup = message => { followups.push(message) }
  runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.proactive.observe({
    type: 'terminal.command-failed', source: 'terminal', summary: 'Inactive mode stays quiet', dedupKey: 'inactive-mode',
  }))
  assert.equal(followups.length, 0)

  const enabled = await runtime.ctx.modules.mountManifest(module.name, undefined, undefined, 'prepare')
  const run = await runtime.ctx.dynamicCordisRunner.runHostHalf(agent, enabled.pluginId!, enabled.packageId!, 'run', null, false)
  assert.equal(run.ok, true)
  const settings = runtime.ctx.get('settings')
  const descriptor = settings.describe({ redactSecrets: true }).find(item => item.ns.includes('agent-reactions'))
  assert.ok(descriptor)
  assert.equal(descriptor.value.maxEventsPerMinute, 6)
  assert.equal('mode' in descriptor.value, false)

  runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.proactive.observe({
    type: 'terminal.command-failed', source: 'terminal', summary: 'Active mode follow-up', dedupKey: 'active-mode',
  }))
  assert.equal(followups.length, 1)
  assert.equal(followups[0]!.source.plugin, 'rove-proactive')
  assert.equal(followups[0]!.source.proactivePolicy, 'followup')

  await runtime.ctx.modules.stop(module.name)
  runtime.ctx.agents.withInitiator(agent, () => runtime.ctx.proactive.observe({
    type: 'terminal.command-failed', source: 'terminal', summary: 'Stopped module stays quiet', dedupKey: 'stopped-module',
  }))
  assert.equal(followups.length, 1)
  agent.followup = originalFollowup
})

test('visible shell failures are observations and do not wake the Agent by themselves', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-agent-reactions-terminal-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  const terminal = await runtime.ctx.terminal.openSession({ name: 'Proactive shell', connected: false })
  await new Promise(resolve => setTimeout(resolve, 250))
  const input = "sh -c 'echo specific failure evidence >&2; exit 1'"
  await runtime.ctx.terminal.writeSession(terminal.id, input + '\n')
  let command
  for (let attempt = 0; attempt < 60; attempt++) {
    command = (await runtime.ctx.terminal.listCommands(terminal.id)).find(item => item.command === input)
    if (command?.status === 'completed') break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.equal(command?.status, 'completed')
  assert.equal(command?.exitCode, 1)
  const events = runtime.ctx.proactive.list({ workspaceRoot: rootDir })
  const failure = events.find(event => event.type === 'terminal.visible-command-failed')
  assert.ok(failure)
  assert.equal(failure.detail, 'specific failure evidence')
  assert.equal(failure.context?.outputTruncated, false)
  assert.equal(runtime.ctx.agent.native().inbox.nextStep.length, 0)
})
