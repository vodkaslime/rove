import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createServer } from 'node:http'
import { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent-presets'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-session-projection'
import type {} from '@deepseek-ai/dsh-settings-file'
import { createRoveRuntime } from '../dist/index.js'
import { createDesktopRuntime } from './desktop-runtime.js'
import { respondCompletion } from '../../../tests/model-fixture.js'

interface Request { messages: Array<{ role: string; content: unknown }>; tools: Array<{ function: { name: string } }> }
async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-agent-presets-'))
  const requests: Request[] = []
  let delegate = false
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const parsed = JSON.parse(body) as Request
    requests.push(parsed)
    if (delegate && parsed.messages.some(row => row.role === 'user' && JSON.stringify(row.content).includes('DELEGATE_PRESET'))) {
      delegate = false
      respondCompletion(response, { choices: [{ message: { tool_calls: [{ id: 'preset-child', type: 'function', function: { name: 'subagent', arguments: JSON.stringify({ description: 'Inspect inherited tools', prompt: 'CHILD_PRESET', run_in_background: false }) } }] } }] })
    } else respondCompletion(response, { choices: [{ message: { content: 'Preset task finished.' } }] })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const profile = { provider: 'fixture', model: 'presets', endpoint: `http://127.0.0.1:${(server.address() as { port: number }).port}` }
  let runtime = await createDesktopRuntime({ rootDir, profile })
  t.after(async () => { server.closeAllConnections(); await runtime.dispose(); await new Promise<void>(done => server.close(() => done())); await rm(rootDir, { recursive: true, force: true }) })
  return {
    rootDir, requests, get ctx() { return runtime.ctx },
    delegate() { delegate = true },
    async restart(id: string, desktop = true) {
      await runtime.dispose()
      runtime = await (desktop ? createDesktopRuntime : createRoveRuntime)({ rootDir, profile, resumeSessionId: id })
    },
    async custom(id: string, marker: string) {
      await runtime.ctx.agentPresets.copy('rove', id, `Custom ${id}`)
      const preset = await runtime.ctx.agentPresets.resolve(id)
      const dir = dirname(preset.path)
      await mkdir(join(dir, 'skills'), { recursive: true })
      await writeFile(join(dir, 'skills', `${id}.md`), `---\nname: ${id}\ndescription: ${marker}_SKILL\n---\n${marker}_INSTRUCTION\n`)
      await writeFile(join(dir, 'prompt.mjs'), `export const inject = ['systemPrompt']; export function apply(ctx) { ctx.systemPrompt.section({ name: 'custom', order: 0, text: '${marker}_PROMPT' }) }`)
      const rows = [
        { name: '@deepseek-ai/dsh-tool-fs-search', config: { sampleOverCapGlobResults: false } }, { name: '@deepseek-ai/dsh-tool-skill' },
        { name: '@deepseek-ai/dsh-skill-filesystem', config: { includeDefaultRoots: false, customSkillDirs: [join(dir, 'skills')] } },
        { name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn' } }, { name: './prompt.mjs' },
      ]
      await writeFile(preset.path, JSON.stringify(rows))
      return { dir, path: preset.path, rows }
    },
  }
}

test('presets control actual model tools, prompts and Skills; selection is logged and retained across restart and fork', async t => {
  const f = await fixture(t)
  const first = f.ctx.agent.native()
  assert.equal(first.session.header.agentPreset, 'rove')
  assert.equal(f.ctx.tools.schemas().some(tool => tool.name === 'module_create'), false)
  await f.ctx.agent.run('WORKSPACE_REQUEST')
  assert.ok(f.requests.at(-1)!.tools.some(tool => tool.function.name === 'module_create'))
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /cordis-plugin-development/)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /Resolve discoverable facts by inspection\./)
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)!.messages), /module_api for Rove-specific service signatures/)
  await assert.rejects(f.ctx.agentPresets.select(first, 'shell'), /already started/)

  const shellId = await f.ctx.agent.select()
  const shell = f.ctx.agent.native()
  await f.ctx.agentPresets.select(shell, 'shell')
  assert.equal(shell.session.header.agentPreset, 'rove', 'creation header remains immutable')
  assert.equal(f.ctx.sessionProjections.stateOf(shell.session, 'agentPreset'), 'shell')
  assert.ok(shell.session.snapshotEvents().some(event => event.type === 'agent-preset/selected'))
  assert.equal(f.ctx.appTools.list().some(tool => tool.name === 'module_list'), false)
  await assert.rejects(f.ctx.appTools.execute('module_list', {}), /unknown tool/i)
  assert.deepEqual(await f.ctx.appTools.execute('workspace_describe', {}), f.ctx.workspace.describe())
  await f.ctx.agent.run('SHELL_REQUEST')
  const request = f.requests.at(-1)!
  assert.ok(request.tools.some(tool => tool.function.name === 'bash'))
  assert.equal(request.tools.some(tool => ['module_create', 'skill', 'read', 'cordis_define'].includes(tool.function.name)), false)
  assert.match(JSON.stringify(request.messages), /Rove's shell agent/)
  assert.doesNotMatch(JSON.stringify(request.messages), /cordis-plugin-development|workspace agent|cordis_inspect_query|supports interactive/)
  assert.ok(f.ctx.tools.schemas(first).some(tool => tool.name === 'cordis_define'))
  await f.restart(shellId)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'shell')
  const fork = await f.ctx.sessionController.fork({ sessionId: SessionId(shellId) })
  await f.ctx.agent.select(fork.sessionId)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'shell')
  assert.equal(f.ctx.appTools.list().some(tool => tool.name === 'skill'), false)
  await f.restart(fork.sessionId, false)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'shell', 'CLI resumes the projected selection too')
})

test('copy, default, generations, broken diagnostics and delete use the original preset service', async t => {
  const f = await fixture(t)
  const custom = await f.custom('research', 'RESEARCH')
  await f.ctx.settings.update('agent-presets', { default: 'research' })
  const id = await f.ctx.agent.select()
  const first = f.ctx.agent.native()
  assert.equal(first.session.header.agentPreset, 'research')
  await f.ctx.agent.run('CUSTOM_REQUEST')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /RESEARCH_PROMPT/)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /RESEARCH_SKILL/)
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)!.messages), /cordis-plugin-development/)
  assert.equal(f.requests.at(-1)!.tools.some(tool => tool.function.name === 'write'), false)

  await writeFile(custom.path, JSON.stringify([...custom.rows, { name: '@deepseek-ai/dsh-tool-web', config: { search: false } }]))
  await f.ctx.agent.select()
  assert.ok(f.ctx.appTools.list().some(tool => tool.name === 'web_fetch'))
  assert.equal(f.ctx.tools.schemas(first).some(tool => tool.name === 'web_fetch'), false)
  await f.ctx.agent.select(id)
  f.delegate()
  await f.ctx.agent.run('DELEGATE_PRESET')
  const child = f.requests.find(row => row.messages.some(message => message.role === 'user' && JSON.stringify(message.content).includes('CHILD_PRESET')))!
  assert.ok(child)
  assert.match(JSON.stringify(child.messages), /RESEARCH_PROMPT/)
  assert.equal(child.tools.some(tool => tool.function.name === 'web_fetch'), false, 'child joins its parent generation, not the changed file')

  await f.ctx.agentPresets.copy('shell', 'broken')
  const broken = await f.ctx.agentPresets.resolve('broken')
  await writeFile(broken.path, '- name: missing-rove-fixture-package\n')
  const roster = await f.ctx.agentPresets.remoteExportList()
  assert.match(roster.presets.find(row => row.id === 'broken')!.broken!, /missing-rove-fixture-package/)
  await assert.rejects(f.ctx.agentPresets.copy('shell', 'research'), /already exists|already taken/)
  await assert.rejects(f.ctx.agentPresets.remove('rove'), /ships with the deployment/)
  await f.ctx.agentPresets.remove('research')
  assert.equal(f.ctx.agentPresets.defaultId, 'rove')
  await f.ctx.agent.run('CONTINUE_DELETED_PRESET')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /RESEARCH_PROMPT/)
  assert.equal(f.requests.at(-1)!.tools.some(tool => tool.function.name === 'web_fetch'), false)
  await f.ctx.agent.select()
  const replacement = f.ctx.agent.native()
  await assert.rejects(f.ctx.agentPresets.select(replacement, 'broken'), /missing-rove-fixture-package/)
  assert.equal(f.ctx.agentPresets.composedPreset(replacement.ctx), 'rove')
  await f.ctx.agentPresets.remove('broken')
  assert.equal((await f.ctx.agentPresets.remoteExportList()).presets.some(row => row.id === 'broken'), false)
})

test('legacy sessions retain the former Workspace composition after the default changes', async t => {
  const f = await fixture(t)
  const legacy = await f.ctx.agents.create({ sessionId: SessionId('legacy-rove'), meta: { cwd: f.rootDir } })
  assert.equal(legacy.agent.session.header.agentPreset, undefined)
  await legacy.dispose()
  await f.ctx.settings.update('agent-presets', { default: 'shell' })
  await f.restart('legacy-rove')
  assert.equal(f.ctx.agent.native().session.header.agentPreset, undefined)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'rove')
  assert.ok(f.ctx.appTools.list().some(tool => tool.name === 'module_create'))
  const stored = await f.ctx.sessionPersistence.stat(SessionId('legacy-rove'))
  assert.equal(stored!.header.agentPreset, undefined, 'resuming never rewrites the creation record')
  await f.ctx.agent.select()
  assert.equal(f.ctx.agent.native().session.header.agentPreset, 'shell')
  await f.restart('legacy-rove', false)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'rove')
})

test('copies of the complete Workspace preset share Host inspection without sharing Agent tool scopes', async t => {
  const f = await fixture(t)
  const providers = f.ctx.cordisInspect.list()
  const first = f.ctx.agent.native()
  await f.ctx.agentPresets.copy('rove', 'second-workspace')
  await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'second-workspace')
  assert.deepEqual(f.ctx.cordisInspect.list(), providers)
  const result = await f.ctx.appTools.execute('cordis_inspect_list', {})
  assert.ok(result && typeof result === 'object' && 'mode' in result && 'providers' in result)
  assert.equal(result.mode, 'directory')
  assert.deepEqual(result.providers, providers.map(provider => ({ platform: provider.platform, id: provider.id,
    methods: provider.methods.map(method => ({ name: method.name })),
  })))
  assert.equal(f.ctx.agentPresets.composedPreset(first.ctx), 'rove')
  await f.ctx.agent.run('COPIED_WORKSPACE_REQUEST')
  assert.ok(f.requests.at(-1)!.tools.some(tool => tool.function.name === 'cordis_define'))
  const shellId = await f.ctx.agent.select()
  await f.ctx.agentPresets.select(f.ctx.agent.native(), 'shell')
  await assert.rejects(f.ctx.appTools.execute('cordis_inspect_list', {}), /unknown tool/i)
  assert.equal(f.ctx.agent.native().id, shellId)
})

for (const desktop of [true, false]) test(`explicit Creator creation preserves the existing conversation and default in ${desktop ? 'desktop' : 'standalone'} composition`, async t => {
  const f = await fixture(t)
  const original = f.ctx.agent.native().id
  if (!desktop) await f.restart(original, false)
  await f.ctx.agent.run('ORIGINAL_WORKSPACE')
  if (desktop) await f.ctx.settings.update('agent-presets', { default: 'shell' })
  const defaultId = f.ctx.agentPresets.defaultId
  const creatorId = await f.ctx.agent.select(undefined, 'cordis')
  const creator = f.ctx.agent.native()
  assert.equal(creator.session.header.agentPreset, 'cordis')
  assert.equal(f.ctx.agentPresets.defaultId, defaultId)
  await f.ctx.agent.run('CREATOR_REQUEST')
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /Rove's Creator agent/)
  assert.match(JSON.stringify(f.requests.at(-1)!.messages), /editing-cordis-compositions/)
  assert.ok(f.requests.at(-1)!.tools.some(tool => tool.function.name === 'cordis_define'))
  await assert.rejects(f.ctx.agent.select(original, 'cordis'), /only when creating a new conversation/)
  await assert.rejects(f.ctx.agent.select(undefined, 'missing-preset'), /preset/i)
  assert.equal(f.ctx.agent.native(), creator)
  assert.equal(f.ctx.session.selectedId, creatorId)
  await f.ctx.agentPresets.copy('shell', 'broken-creator')
  await writeFile((await f.ctx.agentPresets.resolve('broken-creator')).path, '- name: missing-creator-provider\n')
  await assert.rejects(f.ctx.agent.select(undefined, 'broken-creator'), /missing-creator-provider/)
  assert.equal(f.ctx.session.selectedId, creatorId)
  await f.ctx.agent.select(original)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'rove')
  await f.ctx.agent.run('CONTINUE_ORIGINAL_WORKSPACE')
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)!.messages), /Rove's Creator agent/)
  await f.ctx.agent.select()
  assert.equal(f.ctx.agent.native().session.header.agentPreset, defaultId)
  await f.restart(creatorId, desktop)
  assert.equal(f.ctx.agentPresets.composedPreset(f.ctx.agent.native().ctx), 'cordis')
  if (!desktop) {
    await f.ctx.model.configure({ ...f.ctx.model.profile!, model: 'updated-creator' })
    await f.ctx.agent.run('CONTINUE_CREATOR_WITH_UPDATED_MODEL')
    assert.match(JSON.stringify(f.requests.at(-1)!.messages), /powered by updated-creator/)
    assert.equal(f.ctx.agent.native().session.requestHeader()?.config.model, 'updated-creator')
    assert.match(JSON.stringify(f.ctx.agent.native().session.snapshotEvents()), /model-selection/)
  }
})
