import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture, planningReply, planningTool } from '../../../tests/planning-fixture.js'
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'

async function until(check: () => Promise<boolean>) {
  const end = Date.now() + 7000
  while (!await check()) { assert.ok(Date.now() < end, 'Terminal observation timed out'); await delay(20) }
}

async function fixture(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'rove-terminal-input-'))
  const model = await planningFixture()
  const runtime = await createRoveRuntime({ rootDir: root, profile: { provider: 'fixture', model: 'terminal-input', endpoint: model.endpoint } })
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(root, { recursive: true, force: true }) })
  const shell = process.env.SHELL
  process.env.SHELL = '/bin/bash'
  try { await runtime.ctx.terminal.openSession({ id: 'shared', name: 'Shared shell' }) }
  finally { if (shell === undefined) delete process.env.SHELL; else process.env.SHELL = shell }
  await until(async () => runtime.ctx.terminal.listSessions()[0]?.shellIntegration === 'bash')
  const run = async (args: object) => {
    let called = false
    let result: string | undefined
    model.respond((body, response) => {
      if (!called) { called = true; planningTool(response, 'terminal_input', { id: 'shared', submit: true, ...args }); return }
      result = String(body.messages.findLast(row => row.role === 'tool')?.content)
      planningReply(response)
    })
    await runtime.ctx.agent.run('Continue working in the visible terminal.')
    return result!
  }
  const owner = runtime.ctx.agent.native()
  const permission = (preset: string) => runtime.ctx.commands.execute(owner, `/permission ${preset}`, [], new AbortController().signal)
  return { root, runtime, run, owner, permission }
}

test('Agent input shares the real shell environment, directory, interactive stdin and interrupt without claiming completion', { skip: process.platform === 'win32' }, async t => {
  const { root, runtime, run, owner, permission } = await fixture(t)
  const terminal = runtime.ctx.terminal
  await mkdir(join(root, 'project'))
  await terminal.writeSession('shared', "rove_test_value='retained'; cd project; printf '%s' \"$$\" > shell.pid\r")
  await until(() => access(join(root, 'project/shell.pid')).then(() => true, () => false))
  const pid = await readFile(join(root, 'project/shell.pid'), 'utf8')
  assert.match(await run({ text: 'printf blocked > denied.txt' }), /unconfined/)
  await assert.rejects(access(join(root, 'project/denied.txt')))
  await permission('danger-full-access')
  const receipt = JSON.parse(await run({ text: 'printf "%s:%s" "$rove_test_value" "$$" > from-agent.txt' }))
  assert.equal(receipt.status, 'sent')
  assert.equal(receipt.terminalName, 'Shared shell')
  assert.match(receipt.message, /not a command-completion/)
  await until(() => readFile(join(root, 'project/from-agent.txt'), 'utf8').then(value => value === `retained:${pid}`, () => false))
  assert.equal(owner.session.snapshotEvents().filter(event => event.type === 'approval/asked').length, 0)

  await run({ text: 'read -r rove_answer; printf "%s" "$rove_answer" > answer.txt' })
  await run({ text: 'from the agent' })
  await until(() => readFile(join(root, 'project/answer.txt'), 'utf8').then(value => value === 'from the agent', () => false))
  await run({ text: 'sleep 60' })
  await until(async () => (await terminal.listCommands('shared')).at(-1)?.command === 'sleep 60')
  assert.equal((await terminal.listCommands('shared')).at(-1)?.status, 'running')
  await run({ text: '\u0003', submit: false })
  await until(async () => (await terminal.listCommands('shared')).at(-1)?.exitCode === 130)
  await run({ text: 'printf after-interrupt > recovered.txt' })
  await until(() => readFile(join(root, 'project/recovered.txt'), 'utf8').then(value => value === 'after-interrupt', () => false))
  assert.match(await run({ id: 'missing', text: 'true' }), /closed/)
  assert.match(await run({ text: '', submit: false }), /1–65536/)
  await runtime.ctx.agent.select()
  assert.equal(runtime.ctx.permissionPresets.current(runtime.ctx.agent.native().session), 'workspace-write')
  assert.equal(runtime.ctx.permissionPresets.current(owner.session), 'danger-full-access')
  assert.match(await run({ text: 'touch other-conversation.txt' }), /unconfined/)
  await assert.rejects(access(join(root, 'project/other-conversation.txt')))
})

test('visible input uses original one-shot approval, refusal, never policy and cancellation without retaining grants', { skip: process.platform === 'win32' }, async t => {
  const { root, runtime, run, owner, permission } = await fixture(t)
  await permission('read-only')
  const args = { text: 'printf approved > approved.txt', sandbox_permissions: 'danger-full-access', justification: 'Use the current visible shell after the confined-input refusal.' }
  let outcome: ApprovalOutcome = 'allowed-once'
  const off = runtime.ctx.on('approval/request', async request => { assert.equal(request.toolName, 'terminal_input'); assert.equal(request.agent, owner); return outcome })
  assert.equal(JSON.parse(await run(args)).status, 'sent')
  await until(() => readFile(join(root, 'approved.txt'), 'utf8').then(value => value === 'approved', () => false))
  assert.equal(runtime.ctx.permissionPresets.current(owner.session), 'read-only')
  assert.match(await run({ text: 'touch no-grant.txt' }), /unconfined/)
  outcome = 'rejected'
  assert.match(await run({ ...args, text: 'touch rejected.txt' }), /rejected/)
  off()
  assert.match(await run({ ...args, text: 'touch unavailable.txt' }), /no approval channel/)
  runtime.ctx.approval.setPolicy(owner, 'never')
  assert.match(await run({ ...args, text: 'touch never.txt' }), /rejected/)
  runtime.ctx.approval.setPolicy(owner, 'ask')
  let reached!: () => void
  let answer!: (value: ApprovalOutcome) => void
  const pending = new Promise<void>(resolve => { reached = resolve })
  const offPending = runtime.ctx.on('approval/request', () => { reached(); return new Promise<ApprovalOutcome>(resolve => { answer = resolve }) })
  const running = run({ ...args, text: 'touch cancelled.txt' })
  await pending
  await runtime.ctx.agent.cancel()
  await assert.rejects(running, /cancelled/)
  answer('allowed-once'); offPending()
  for (const file of ['no-grant.txt', 'rejected.txt', 'unavailable.txt', 'never.txt', 'cancelled.txt']) await assert.rejects(access(join(root, file)))
  assert.deepEqual(owner.session.snapshotEvents().filter(event => event.type === 'approval/decided').map(event => event.data.outcome),
    ['allowed-once', 'rejected', 'unavailable', 'rejected', 'cancelled'])
})

test('an approved input cannot move to a replaced terminal or overwrite input received while approval was open', { skip: process.platform === 'win32' }, async t => {
  const { root, runtime, run } = await fixture(t)
  const terminal = runtime.ctx.terminal
  const off = runtime.ctx.on('approval/request', async () => {
    await terminal.writeSession('shared', "printf user-input > user.txt\r")
    return 'allowed-once'
  })
  assert.match(await run({ text: 'touch raced.txt', sandbox_permissions: 'danger-full-access', justification: 'Continue in this terminal.' }), /received other input/)
  off()
  const offReplace = runtime.ctx.on('approval/request', async () => {
    await terminal.closeSession('shared')
    await terminal.openSession({ id: 'shared', name: 'Replacement shell' })
    return 'allowed-once'
  })
  assert.match(await run({ text: 'touch replaced.txt', sandbox_permissions: 'danger-full-access', justification: 'Continue in this terminal.' }), /closed or restarted/)
  offReplace()
  await assert.rejects(access(join(root, 'raced.txt')))
  await assert.rejects(access(join(root, 'replaced.txt')))
})
