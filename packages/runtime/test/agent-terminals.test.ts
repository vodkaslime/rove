import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { TerminalSessionId } from '@deepseek-ai/dsh-terminal'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-presets'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-permission-presets'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture } from '../../../tests/planning-fixture.js'

const posix = { skip: process.platform === 'win32', timeout: 120000 }
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < deadline, 'Terminal observation timed out'); await delay(25) }
}
function gone(pid: number) {
  try { process.kill(pid, 0); return false }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return true; throw error }
}

async function fixture(t: test.TestContext, pwsh?: string) {
  const root = await mkdtemp(join(tmpdir(), 'rove-agent-terminals-'))
  const project = join(root, 'workspace')
  await mkdir(join(project, 'work'), { recursive: true })
  const model = await planningFixture()
  const profile = { provider: 'fixture', model: 'agent-terminals', endpoint: model.endpoint }
  const patch = join(root, 'backend.yml')
  if (pwsh) await writeFile(patch, JSON.stringify([
    { id: 'agent-terminal-bash', disabled: true },
    { id: 'agent-terminal-pwsh', disabled: false, config: { shellDialect: 'pwsh', shellPath: pwsh } },
  ]))
  const composition = pwsh ? { patches: [patch] } : undefined
  let runtime = await createRoveRuntime({ rootDir: project, profile, composition })
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(root, { recursive: true, force: true }) })
  return {
    root, project, model,
    get runtime() { return runtime },
    get ctx() { return runtime.ctx },
    async run(name: string, args: object) {
      model.call(name, args)
      await runtime.ctx.agent.run(`Perform ${name}.`)
      return String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')?.content)
    },
    async invoke(owner: Agent, name: string, args: Record<string, unknown>, signal = new AbortController().signal) {
      return runtime.ctx.tools.execute({ agent: owner, name, arguments: args, callId: ToolCallId(crypto.randomUUID()), signal })
    },
    async permission(owner: Agent, mode: string) {
      return runtime.ctx.commands.execute(owner, `/permission ${mode}`, [], new AbortController().signal)
    },
    async restart(id: string) {
      await runtime.dispose()
      runtime = await createRoveRuntime({ rootDir: project, profile, composition, resumeSessionId: id })
    },
  }
}

test('original terminal tools retain shell state across model turns, reject another owner and replay without rerunning', posix, async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  assert.deepEqual(f.ctx.terminals.listBackends(), ['shell'])
  assert.match(await f.run('terminal_open', { type: 'shell', name: 'main' }), /started terminal session/)
  const shell = f.ctx.terminals.list(owner)[0]!
  assert.ok(shell.pid)
  await f.run('terminal_send', { sessionId: shell.sessionId, text: 'export ROVE_AGENT_STATE=kept; cd work; printf "%s:%s:%s" "$ROVE_AGENT_STATE" "$PWD" "$$" > before' })
  const before = await readFile(join(f.project, 'work/before'), 'utf8')
  await f.run('terminal_send', { sessionId: shell.sessionId, text: 'printf "%s:%s:%s" "$ROVE_AGENT_STATE" "$PWD" "$$" > after' })
  assert.equal(await readFile(join(f.project, 'work/after'), 'utf8'), before)
  assert.match(before, /^kept:/)
  assert.match(await f.run('terminal_read', { sessionId: shell.sessionId }), /ROVE_AGENT_STATE/)
  const catalog = f.model.requests.at(-1)!.tools!.map(tool => tool.function.name)
  assert.equal(catalog.filter(name => name === 'terminal_read').length, 1)
  assert.equal(catalog.filter(name => name === 'terminal_screen').length, 1)
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /Agent-owned/)

  await f.ctx.terminal.openSession({ id: 'visible', name: 'User terminal' })
  await f.ctx.terminal.writeSession('visible', "printf visible-evidence\\n\r")
  await until(async () => (await f.ctx.terminal.readSession('visible')).text.includes('visible-evidence'))
  const screen = JSON.parse(await f.run('terminal_screen', { id: 'visible' }))
  assert.match(screen.text, /visible-evidence/)
  assert.match(await f.run('terminal_read', { sessionId: 'visible' }), /unknown|no.*session|not found/i)

  await f.ctx.agent.select()
  const other = f.ctx.agent.native()
  assert.match(await f.run('terminal_send', { sessionId: shell.sessionId, text: 'touch foreign' }), /another agent/)
  await assert.rejects(access(join(f.project, 'work/foreign')))
  assert.deepEqual(f.ctx.terminals.list(other), [])
  await f.run('terminal_open', { type: 'shell', name: 'main' })
  const independent = f.ctx.terminals.list(other)[0]!
  assert.notEqual(independent.sessionId, shell.sessionId)
  assert.notEqual(independent.pid, shell.pid)
  await f.ctx.agent.select(owner.id)
  const history = owner.session.snapshotEvents().filter(event => event.type === 'tool/result')
  const count = f.model.requests.length
  await f.restart(owner.id)
  assert.equal(f.model.requests.length, count)
  assert.deepEqual(f.ctx.terminals.list(f.ctx.agent.native()), [])
  assert.deepEqual(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'tool/result'), history)
  assert.ok(gone(shell.pid))
  assert.ok(gone(independent.pid!))
  assert.equal(await readFile(join(f.project, 'work/after'), 'utf8'), before)
})

test('original backend confines writes and fences permission changes until the owned sessions close', posix, async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  await f.permission(owner, 'read-only')
  const shell = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  const denied = await f.invoke(owner, 'terminal_send', { sessionId: shell.sessionId, text: 'printf denied > denied.txt' })
  assert.equal(denied.isError, false)
  await assert.rejects(access(join(f.project, 'denied.txt')))
  await assert.rejects(f.permission(owner, 'workspace-write'), /cannot change sandbox mode/)
  assert.equal(f.ctx.permissionPresets.current(owner.session), 'read-only')
  await f.invoke(owner, 'terminal_close', { sessionId: shell.sessionId })
  assert.ok(gone(shell.pid!))
  assert.equal((await f.permission(owner, 'workspace-write'))?.result.kind, 'success')
  const writable = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  await f.invoke(owner, 'terminal_send', { sessionId: writable.sessionId, text: `printf inside > allowed.txt; printf outside > ${quote(join(f.root, 'outside.txt'))}` })
  assert.equal(await readFile(join(f.project, 'allowed.txt'), 'utf8'), 'inside')
  await assert.rejects(access(join(f.root, 'outside.txt')))
  await f.invoke(owner, 'terminal_close', { sessionId: writable.sessionId })
  assert.equal(f.ctx.terminals.hasOwnerActivity(owner), false)
})

test('interactive input, original background Jobs, signals and cancelled sends retain one owner', posix, async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  await f.permission(owner, 'danger-full-access')
  const shell = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  await f.invoke(owner, 'terminal_send', { sessionId: shell.sessionId, text: "read -r answer; printf '%s' \"$answer\" > answer.txt" })
  await f.invoke(owner, 'terminal_send', { sessionId: shell.sessionId, text: 'interactive answer' })
  assert.equal(await readFile(join(f.project, 'answer.txt'), 'utf8'), 'interactive answer')

  const command = `sleep 60 & child=$!; printf '%s' "$child" > child.pid; wait "$child"`
  const background = await f.invoke(owner, 'terminal_send', { sessionId: shell.sessionId, text: command, run_in_background: true })
  assert.equal(background.isError, false)
  assert.equal((background.value as { kind: string }).kind, 'background')
  await until(() => access(join(f.project, 'child.pid')).then(() => true, () => false))
  const child = Number(await readFile(join(f.project, 'child.pid'), 'utf8'))
  const signalled = await f.invoke(owner, 'terminal_signal', { sessionId: shell.sessionId, signal: 'SIGINT' })
  assert.equal(signalled.isError, false)
  const collected = await f.invoke(owner, 'job_output', { job_id: (background.value as { jobId: string }).jobId, wait: true })
  assert.equal(collected.isError, false)
  const controller = new AbortController()
  const pending = f.invoke(owner, 'terminal_send', { sessionId: shell.sessionId, text: 'printf started > cancellation.txt; sleep 60' }, controller.signal)
  await until(() => access(join(f.project, 'cancellation.txt')).then(() => true, () => false))
  controller.abort(new Error('cancel terminal send'))
  const cancelled = await pending
  assert.equal(cancelled.isError, true)
  await f.invoke(owner, 'terminal_close', { sessionId: shell.sessionId })
  await until(() => gone(child))
  assert.ok(gone(shell.pid!))
})

test('owner and original terminal-provider disposal join their retained processes', posix, async t => {
  const f = await fixture(t)
  const owned = await f.ctx.agents.create({ sessionId: SessionId(crypto.randomUUID()), meta: { cwd: f.project } })
  const first = await f.ctx.terminals.spawn(owned.agent, { type: 'shell' })
  await owned.dispose()
  assert.ok(gone(first.pid!))
  const owner = f.ctx.agent.native()
  const second = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  const entry = f.ctx.loader.resolve('include:agent-terminals')
  await entry.update({ disabled: true })
  await f.ctx.loader.await()
  assert.ok(gone(second.pid!))
  assert.equal(f.ctx.get('terminals'), undefined)
  assert.equal(f.ctx.tools.schemas(owner).some(tool => tool.name === 'terminal_open'), false)
  await entry.update({ disabled: false })
  await f.ctx.loader.await()
  const third = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  assert.ok(third.pid)
  await f.runtime.dispose()
  assert.ok(gone(third.pid))
})

test('the selectable persistent shell preset uses original Bash state and keeps its tool schema distinct', posix, async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  await f.ctx.agentPresets.select(owner, 'persistent-shell')
  await f.permission(owner, 'danger-full-access')
  const first = await f.run('bash', { command: 'export ROVE_PERSISTENT=retained; cd work; printf "%s:%s" "$ROVE_PERSISTENT" "$$" > before' })
  assert.match(first, /exit code 0/)
  await f.run('bash', { command: 'printf "%s:%s" "$ROVE_PERSISTENT" "$$" > after' })
  assert.equal(await readFile(join(f.project, 'work/after'), 'utf8'), await readFile(join(f.project, 'work/before'), 'utf8'))
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /persistent shell agent/)
  assert.equal(f.ctx.tools.schemas(owner).filter(tool => tool.name === 'bash').length, 1)
  const pid = Number((await readFile(join(f.project, 'work/before'), 'utf8')).split(':')[1])
  assert.equal(f.ctx.terminals.list(owner).length, 1, 'The implicit shell uses the same original owner registry')
  const shell = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  await f.run('terminal_close', { sessionId: shell.sessionId })
  assert.equal(gone(pid), false, 'Closing an explicit interactive terminal leaves the implicit Bash shell running')
  await assert.rejects(f.permission(owner, 'read-only'), /cannot change sandbox mode/)
  assert.equal(f.ctx.permissionPresets.current(owner.session), 'danger-full-access')
  assert.match(await f.run('bash', { command: 'exit 7' }), /reset/)
  assert.ok(gone(pid))
  await f.run('bash', { command: 'printf "%s:%s" "${ROVE_PERSISTENT-unset}" "$PWD" > fresh' })
  assert.equal(await readFile(join(f.project, 'fresh'), 'utf8'), `unset:${f.project}`)
  const restarted = f.ctx.terminals.list(owner)[0]!
  await f.run('terminal_close', { sessionId: restarted.sessionId })
  assert.match(await f.run('bash', { command: 'printf retried > retry' }), /unknown|not found|no.*session/i)
  await assert.rejects(access(join(f.project, 'retry')))
  assert.match(await f.run('bash', { command: 'printf retried > retry' }), /exit code 0/)
  assert.equal(await readFile(join(f.project, 'retry'), 'utf8'), 'retried')
  await f.ctx.agentPresets.copy('persistent-shell', 'custom-persistent', 'Custom persistent')
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'custom-persistent')
  assert.ok(f.ctx.tools.schemas(f.ctx.agent.native()).some(tool => tool.name === 'terminal_screen'))
  assert.throws(() => f.ctx.terminals.read(f.ctx.agent.native(), TerminalSessionId(shell.sessionId)), /unknown|not found|no.*session/i)
})

test('a generated Host plugin discovers original terminal APIs and closes its owned sessions through Cordis disposal', posix, async t => {
  const f = await fixture(t)
  const owner = f.ctx.agent.native()
  const metadata = await f.run('cordis_inspect_query', { platform: 'host', provider: 'RoveRuntime', method: 'services', input: { service: 'terminals' } })
  assert.match(metadata, /spawn\(owner: Agent/)
  const source = `return { inject: ['terminals', 'tools'], apply(ctx) {
    const sessions = new Map();
    ctx.effect(() => async () => {
      for (const [id, owner] of sessions) if (ctx.terminals.list(owner).some(row => row.sessionId === id)) await ctx.terminals.kill(owner, id);
    });
    harness.registerTool(ctx, harness.defineTool({ name: 'plugin_terminal_probe', description: 'Run a terminal probe owned by this plugin', parameters: {},
      output: { schema: { type: 'object', additionalProperties: false, properties: { sessionId: { type: 'string', required: true }, pid: { type: 'number', required: true } } }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
      async execute(_args, exec) {
        const shell = await ctx.terminals.spawn(exec.agent, { type: 'shell', name: 'module-session' }, exec.signal);
        sessions.set(shell.sessionId, exec.agent);
        await ctx.terminals.startSend(exec.agent, shell.sessionId, { text: 'printf module-terminal-evidence > module-proof', submit: true, signal: exec.signal }).done;
        return { sessionId: shell.sessionId, pid: shell.pid };
      }
    }));
  } }`
  const definition = await f.invoke(owner, 'cordis_define', { plugin: { kind: 'new', idPrefix: 'probe' }, name: 'Terminal probe', purpose: 'Check original Agent terminal integration', code: { host: source } })
  assert.equal(definition.isError, false, definition.isError ? definition.error.message : undefined)
  const identity = definition.value as { pluginId: string; packageId: string }
  const started = await f.invoke(owner, 'cordis_run', { ...identity, mode: 'run' })
  assert.equal(started.isError, false, started.isError ? started.error.message : undefined)
  const outcome = await f.invoke(owner, 'plugin_terminal_probe', {})
  assert.equal(outcome.isError, false, outcome.isError ? outcome.error.message : undefined)
  const shell = outcome.value as { sessionId: string; pid: number }
  assert.equal(await readFile(join(f.project, 'module-proof'), 'utf8'), 'module-terminal-evidence')
  assert.equal(f.ctx.terminals.list(owner)[0]!.sessionId, shell.sessionId)
  await f.invoke(owner, 'cordis_stop', { pluginId: identity.pluginId })
  assert.ok(gone(shell.pid))
  assert.deepEqual(f.ctx.terminals.list(owner), [])
  assert.equal(f.ctx.tools.schemas(owner).some(tool => tool.name === 'plugin_terminal_probe'), false)
})

test('an explicitly selected original PowerShell backend and persistent consumer retain state and share permission fencing', {
  skip: !process.env.ROVE_TEST_PWSH ? 'Set ROVE_TEST_PWSH to an installed PowerShell executable' : false,
  timeout: 120000,
}, async t => {
  const f = await fixture(t, process.env.ROVE_TEST_PWSH)
  await f.ctx.agentPresets.copy('persistent-shell', 'powershell-test', 'PowerShell qualification')
  const preset = await f.ctx.agentPresets.resolve('powershell-test')
  const config = (await readFile(preset.path, 'utf8'))
    .replace("disabled: !!js process.platform === 'win32'", 'disabled: true')
    .replace("disabled: !!js process.platform !== 'win32'", 'disabled: false')
  await writeFile(preset.path, config)
  const owner = f.ctx.agent.native()
  await f.ctx.agentPresets.select(owner, 'powershell-test')
  await f.permission(owner, 'danger-full-access')
  assert.equal(f.ctx.tools.schemas(owner).some(tool => tool.name === 'bash'), false)
  const first = await f.run('pwsh', { command: "$env:ROVE_PERSISTENT='kept'; Set-Location work; ($env:ROVE_PERSISTENT + ':' + $PID + ':' + $PWD.Path) | Set-Content -NoNewline before" })
  assert.equal(first, '(no output)')
  await f.run('pwsh', { command: "($env:ROVE_PERSISTENT + ':' + $PID + ':' + $PWD.Path) | Set-Content -NoNewline after" })
  const before = await readFile(join(f.project, 'work/before'), 'utf8')
  assert.equal(await readFile(join(f.project, 'work/after'), 'utf8'), before)
  assert.match(before, /^kept:/)
  const pid = Number(before.split(':')[1])
  const explicit = await f.ctx.terminals.spawn(owner, { type: 'shell' })
  const input = await f.invoke(owner, 'terminal_send', { sessionId: explicit.sessionId, text: "'interactive-powershell' | Set-Content -NoNewline interactive.txt" })
  assert.equal(input.isError, false)
  assert.equal(await readFile(join(f.project, 'interactive.txt'), 'utf8'), 'interactive-powershell')
  await f.invoke(owner, 'terminal_close', { sessionId: explicit.sessionId })
  assert.equal(gone(pid), false)
  await assert.rejects(f.permission(owner, 'read-only'), /cannot change sandbox mode/)
  assert.match(await f.run('pwsh', { command: 'exit 7' }), /reset/)
  assert.ok(gone(pid))
  await f.run('pwsh', { command: "($PWD.Path + ':' + [string]$env:ROVE_PERSISTENT) | Set-Content -NoNewline fresh" })
  assert.equal(await readFile(join(f.project, 'fresh'), 'utf8'), `${f.project}:`)
  const live = f.ctx.terminals.list(owner)[0]!
  await f.runtime.dispose()
  assert.ok(gone(live.pid!))
})
