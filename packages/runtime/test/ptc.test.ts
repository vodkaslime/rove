import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'
import type {} from '@deepseek-ai/dsh-code-runtime-worker-thread'
import type {} from '@deepseek-ai/dsh-agent-presets'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-permission-presets'
import { createRoveRuntime } from '../dist/index.js'
import { planningFixture } from '../../../tests/planning-fixture.js'

async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 10000
  while (!await check()) { assert.ok(Date.now() < deadline, 'PTC observation timed out'); await delay(20) }
}

async function fixture(t: test.TestContext, patches: object[] = []) {
  const root = await mkdtemp(join(tmpdir(), 'rove-ptc-'))
  const model = await planningFixture()
  const profile = { provider: 'fixture', model: 'ptc', endpoint: model.endpoint }
  const patch = join(root, 'runtime.patch.yml')
  await writeFile(patch, JSON.stringify(patches))
  const options = { rootDir: root, profile, composition: { patches: [patch] } }
  let runtime = await createRoveRuntime(options)
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(root, { recursive: true, force: true }) })
  return {
    root, model,
    get ctx() { return runtime.ctx },
    async select() { await runtime.ctx.agentPresets.select(runtime.ctx.agent.native(), 'ptc') },
    async run(code: string) {
      model.call('run_code', { code, description: 'Inspect and update the test workspace' })
      await runtime.ctx.agent.run('Complete this workspace task with the selected tools.')
      return String(model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')?.content)
    },
    async permission(mode: string) {
      await runtime.ctx.commands.execute(runtime.ctx.agent.native(), `/permission ${mode}`, [], new AbortController().signal)
    },
    async restart(id: string) { await runtime.dispose(); runtime = await createRoveRuntime({ ...options, resumeSessionId: id }) },
  }
}

test('original PTC preset composes real tools, coexists with native sessions and restores without replay', { timeout: 60000 }, async t => {
  const f = await fixture(t)
  const native = f.ctx.agent.native()
  await f.ctx.agent.run('Inspect the ordinary tool catalog.')
  assert.ok(f.model.requests.at(-1)!.tools!.some(tool => tool.function.name === 'cordis_define'))
  assert.equal(f.model.requests.at(-1)!.tools!.some(tool => tool.function.name === 'run_code'), false)
  await f.ctx.agent.select()
  await f.select()
  const owner = f.ctx.agent.native()
  const output = await f.run(`
    const paths: string[] = ['one.txt', 'two.txt'];
    for (const file_path of paths) await tools.write({file_path, content: 'PTC ' + file_path});
    const rows = await Promise.all(paths.map(file_path => tools.read({file_path})));
    return rows;
  `)
  assert.match(output, /PTC one.txt/)
  assert.match(output, /PTC two.txt/)
  assert.equal(await readFile(join(f.root, 'one.txt'), 'utf8'), 'PTC one.txt')
  const request = f.model.requests.at(-1)!
  assert.deepEqual(request.tools!.map(tool => tool.function.name), ['run_code'])
  assert.match(JSON.stringify(request.messages), /cordis_define|module_save_plugin/)
  assert.equal(f.ctx.tools.schemas(owner).some(tool => tool.name === 'workflow'), false)
  assert.ok(f.ctx.tools.schemas(native).some(tool => tool.name === 'workflow'))
  assert.ok(f.ctx.tools.schemas(owner).some(tool => tool.name === 'ralph'))
  const denied = await f.ctx.tools.execute({ agent: owner, name: 'write', arguments: { file_path: 'bypass.txt', content: 'no' }, callId: ToolCallId('ptc-native-bypass'), signal: new AbortController().signal })
  assert.equal(denied.isError, true)
  await assert.rejects(access(join(f.root, 'bypass.txt')))
  const dispatches = owner.session.snapshotEvents().filter(event => event.type === 'tool/ptc-dispatch')
  assert.deepEqual(dispatches.map(event => event.data.name), ['write', 'write', 'read', 'read'])
  assert.ok(dispatches.every(event => !event.data.isError))
  const count = f.model.requests.length
  await f.restart(owner.id)
  assert.equal(f.model.requests.length, count)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'ptc')
  assert.deepEqual(f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'tool/ptc-dispatch'), dispatches)
  await f.run('return await tools.read({file_path: "one.txt"});')
  assert.deepEqual(f.model.requests.at(-1)!.tools!.map(tool => tool.function.name), ['run_code'])
})

test('PTC inner tools preserve original one-shot approval, denial and cancellation', { timeout: 60000 }, async t => {
  const f = await fixture(t)
  await f.select()
  await f.permission('read-only')
  assert.match(await f.run('return await tools.write({file_path:"blocked", content:"no"});'), /read-only/)
  await assert.rejects(access(join(f.root, 'blocked')))
  let outcome: ApprovalOutcome = 'allowed-once'
  const owner = f.ctx.agent.native()
  const off = f.ctx.on('approval/request', async request => { assert.equal(request.agent, owner); return outcome })
  const write = (path: string) => `return await tools.write(${JSON.stringify({ file_path: path, content: 'approved', sandbox_permissions: 'workspace-write', justification: 'Create the requested file after the read-only denial.' })});`
  await f.run(write('allowed'))
  assert.equal(await readFile(join(f.root, 'allowed'), 'utf8'), 'approved')
  assert.equal(f.ctx.permissionPresets.current(owner.session), 'read-only')
  await f.run('return await tools.write({file_path:"not-inherited", content:"no"});')
  await assert.rejects(access(join(f.root, 'not-inherited')))
  outcome = 'rejected'
  await f.run(write('rejected'))
  await assert.rejects(access(join(f.root, 'rejected')))
  off()
  let reached = false
  let answer!: (value: ApprovalOutcome) => void
  const stop = f.ctx.on('approval/request', () => { reached = true; return new Promise<ApprovalOutcome>(resolve => { answer = resolve }) })
  const running = f.run(write('cancelled'))
  const cancelled = assert.rejects(running, /cancelled/i)
  await until(() => reached)
  await f.ctx.agent.cancel()
  await cancelled
  answer('allowed-once')
  stop()
  await assert.rejects(access(join(f.root, 'cancelled')))
  assert.deepEqual(owner.session.snapshotEvents().filter(event => event.type === 'approval/decided').map(event => event.data.outcome), ['allowed-once', 'rejected', 'cancelled'])
})

test('PTC failures remain repairable, worker loops are bounded and in-flight shell work cancels', { timeout: 60000, skip: process.platform === 'win32' }, async t => {
  const f = await fixture(t, [{ id: 'code-runtime', config: { computeMs: 300, maxWallMs: 30000 } }])
  await f.select()
  assert.match(await f.run('const = ;'), /exception|syntax/i)
  assert.match(await f.run('return "PTC_REPAIRED";'), /PTC_REPAIRED/)
  assert.match(await f.run('while (true) {}'), /timeout/i)
  assert.match(await f.run('return "AFTER_TIMEOUT";'), /AFTER_TIMEOUT/)
  // Observe the actual Host PID; confined Linux shells report namespace PIDs.
  await f.permission('danger-full-access')
  const command = `printf '%s' "$$" > worker-shell.pid; sleep 30; touch orphaned`
  const running = f.run(`return await tools.bash(${JSON.stringify({ command, description: 'Wait for cancellation' })});`)
  const cancelled = assert.rejects(running, /cancelled/i)
  await until(async () => access(join(f.root, 'worker-shell.pid')).then(() => true, () => false))
  const pid = Number(await readFile(join(f.root, 'worker-shell.pid'), 'utf8'))
  assert.ok(Number.isInteger(pid) && pid > 0)
  await f.ctx.agent.cancel()
  await cancelled
  await until(() => { try { process.kill(pid, 0); return false } catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH' } })
  await assert.rejects(access(join(f.root, 'orphaned')))
  assert.match(await f.run('return "AFTER_CANCEL";'), /AFTER_CANCEL/)
})

test('generated SDK creates, updates, saves and disposes a real dynamic plugin', { timeout: 60000 }, async t => {
  const f = await fixture(t)
  await f.select()
  const source = (text: string) => `return { inject: ['moduleViews','tools'], apply(ctx) {
    ctx.moduleViews.publish({module:'ptc-view',title:'PTC module',text:${JSON.stringify(text)},values:{}});
    harness.registerTool(ctx, harness.defineTool({name:'ptc_module_value',description:'Read the current module value',parameters:{},
      output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},
      async execute(){return ${JSON.stringify(text)}}}));
  } }`
  const first = JSON.parse(await f.run(`const p = await tools.cordis_define(${JSON.stringify({ plugin: { kind: 'new', idPrefix: 'ptc' }, name: 'PTC module', purpose: 'Create a workspace capability', code: { host: source('First version') } })}); await tools.cordis_run({...p,mode:'run'}); return p;`)) as { pluginId: string; packageId: string }
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'First version')
  assert.equal(await f.run('return await tools.ptc_module_value({});'), 'First version')
  const second = JSON.parse(await f.run(`const p = await tools.cordis_define(${JSON.stringify({ plugin: { kind: 'existing', pluginId: first.pluginId }, name: 'PTC module', purpose: 'Revise a workspace capability', code: { host: source('Revised version') } })}); await tools.cordis_run({...p,mode:'update'}); return p;`)) as typeof first
  assert.equal(second.pluginId, first.pluginId)
  assert.notEqual(second.packageId, first.packageId)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Revised version')
  assert.equal(await f.run('return await tools.ptc_module_value({});'), 'Revised version')
  await f.run(`return await tools.module_save_plugin(${JSON.stringify({ ...second, name: 'ptc-module', icon: 'module' })});`)
  const [draft] = await f.ctx.modules.listDrafts()
  assert.equal(draft?.status, 'pending')
  assert.equal((await f.ctx.modules.inspectDraft(draft!.id)).source, source('Revised version'))
  await f.run(`return await tools.cordis_stop({pluginId:${JSON.stringify(first.pluginId)}});`)
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  assert.equal(await f.run('return typeof tools.ptc_module_value;'), 'undefined')
  assert.doesNotMatch(String(f.model.requests.at(-1)!.messages.find(row => row.role === 'system')?.content), /function ptc_module_value/)
  await f.run(`return await tools.cordis_undefine({pluginId:${JSON.stringify(first.pluginId)}});`)
  assert.deepEqual(f.ctx.dynamicModules.list(), [])
})

test('an absent code backend rejects PTC selection while native sessions stay usable', { timeout: 60000 }, async t => {
  const f = await fixture(t, [{ id: 'code-runtime', disabled: true }])
  await assert.rejects(f.select(), /code runtime|codeRuntime|requires/i)
  assert.equal(f.model.requests.length, 0)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'rove')
  await f.ctx.agent.run('Continue with ordinary tools.')
  assert.ok(f.model.requests.at(-1)!.tools!.some(tool => tool.function.name === 'read'))
})

test('an original user preset copy can select both presentations and retain them on restart', { timeout: 60000 }, async t => {
  const f = await fixture(t)
  await f.ctx.agentPresets.copy('ptc', 'mixed-tools', 'Mixed tools')
  const copy = await f.ctx.agentPresets.resolve('mixed-tools')
  await writeFile(copy.path, (await readFile(copy.path, 'utf8')).replace('mode: ptc', 'mode: both'))
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'mixed-tools')
  await f.run('return await tools.write({file_path:"mixed.txt",content:"Both presentations work"});')
  const catalog = f.model.requests.at(-1)!.tools!.map(tool => tool.function.name)
  assert.ok(catalog.includes('run_code') && catalog.includes('read'))
  f.model.call('read', { file_path: 'mixed.txt' })
  await f.ctx.agent.run('Read the file using an ordinary tool call.')
  assert.match(String(f.model.requests.at(-1)!.messages.findLast(row => row.role === 'tool')?.content), /Both presentations work/)
  const owner = f.ctx.agent.native(), count = f.model.requests.length
  await f.restart(owner.id)
  assert.equal(f.model.requests.length, count)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'mixed-tools')
  assert.match(await f.run('return await tools.read({file_path:"mixed.txt"});'), /Both presentations work/)
  assert.deepEqual(f.model.requests.at(-1)!.tools!.map(tool => tool.function.name), catalog)
})
