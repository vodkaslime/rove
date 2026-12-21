import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatSessionReferenceMention } from '@deepseek-ai/dsh-session-reference'
import type {} from '../../../vendor/harness-api-workspace-files/lib/types/index.js'
import { planningFixture } from '../../../tests/planning-fixture.js'
import { createDesktopRuntime } from './desktop-runtime.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-files-'))
  await mkdir(join(rootDir, 'docs'))
  await writeFile(join(rootDir, 'docs', 'release notes.md'), '# Cobalt release\nFILE_CONTENT_EVIDENCE\n')
  const model = await planningFixture()
  const profile = { provider: 'fixture', model: 'files', endpoint: model.endpoint }
  let runtime = await createDesktopRuntime({ rootDir, profile })
  t.after(async () => { await runtime.dispose(); await model.close(); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, model, get ctx() { return runtime.ctx }, get diagnostics() { return runtime.diagnostics }, async restart() {
    const id = runtime.ctx.agent.native().id
    await runtime.dispose()
    runtime = await createDesktopRuntime({ rootDir, profile, resumeSessionId: id })
  } }
}

test('file reference prompts clean up without warnings when a cold child continuation releases its Agent', async t => {
  const f = await fixture(t)
  f.model.call('subagent', { description: 'Read project references', prompt: 'Report the available reference workflow.' })
  await f.ctx.agent.run('Delegate a reference review.')
  const firstDeadline = Date.now() + 10000
  while (f.ctx.agent.hasRunningTasks()) {
    assert.ok(Date.now() < firstDeadline, 'the initial child must finish before restarting')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  const [child] = await f.ctx.subagents.listChildren(f.ctx.agent.native().id)
  assert.ok(child)
  await f.restart()
  let released = false
  f.ctx.on('agent/disposed', ({ agent }) => { if (agent.id === child.id) released = true })
  await f.ctx.subagents.sendMessage(f.ctx.agent.native(), child.id, [{ type: 'text', text: 'Continue the reference review.' }], { signal: new AbortController().signal })
  const deadline = Date.now() + 10000
  while (!released || f.ctx.agent.hasRunningTasks()) {
    assert.ok(Date.now() < deadline, 'the child continuation must settle and release its Agent')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.equal(f.ctx.agents.get(child.id), undefined)
  assert.deepEqual(f.diagnostics.read().entries, [])
  const parent = f.ctx.agent.native()
  assert.ok((await f.ctx.fileReferences.list(parent, 'release', new AbortController().signal)).some(row => row.path === 'docs/release notes.md'))
  await f.ctx.agent.run('Continue the parent reference review.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /do not claim to have inspected it before reading/)
})

test('original path and session references reach the actual Agent and keep their distinct durable context semantics', async t => {
  const f = await fixture(t)
  const prior = f.ctx.agent.native().id
  await f.ctx.agent.run('SESSION_REFERENCE_EVIDENCE: ship the cobalt release.')
  await f.ctx.agent.rename(prior, 'Cobalt decision')
  await f.ctx.agent.select()
  const agent = f.ctx.agent.native(), signal = new AbortController().signal
  const files = await f.ctx.fileReferences.list(agent, 'release', signal)
  assert.ok(files.some(file => file.path === 'docs/release notes.md'))
  const sessions = await f.ctx.sessionReferenceResolver.listCandidates(agent, 'Cobalt')
  assert.ok(sessions.some(session => session.sessionId === prior))
  assert.ok(sessions.every(session => session.sessionId !== agent.id))
  const mention = formatSessionReferenceMention({ sessionId: prior, label: 'Cobalt decision' })
  await f.ctx.agent.run(`Use @"docs/release notes.md" and ${mention}.`)
  const input = JSON.stringify(f.model.requests.at(-1)!.messages)
  assert.match(input, /SESSION_REFERENCE_EVIDENCE/)
  assert.match(input, /@\\"docs\/release notes.md\\"/)
  assert.doesNotMatch(input, /FILE_CONTENT_EVIDENCE/)
  assert.match(input, /do not claim to have inspected it before reading/)
  const contexts = agent.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'session-reference')
  assert.equal(contexts.length, 1)
  f.model.call('read', { file_path: 'docs/release notes.md' })
  await f.ctx.agent.run('Read the referenced file.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /FILE_CONTENT_EVIDENCE/)
  await f.restart()
  await f.ctx.agent.run('Continue from both references.')
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /SESSION_REFERENCE_EVIDENCE/)
  assert.match(JSON.stringify(f.model.requests.at(-1)!.messages), /FILE_CONTENT_EVIDENCE/)
})

test('present records real file deliveries, rejects absent files and directories, and reopens current bytes after restart', async t => {
  const f = await fixture(t)
  f.model.call('present', { files: [{ path: 'docs/release notes.md', description: 'Release decision' }] })
  await f.ctx.agent.run('Deliver the release notes.')
  let events = f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'deliverables/presented')
  assert.equal(events.length, 1)
  assert.deepEqual(events[0]!.data.files, [{ path: 'docs/release notes.md', description: 'Release decision' }])
  for (const path of ['missing.md', 'docs']) {
    f.model.call('present', { files: [{ path }] })
    await f.ctx.agent.run('Try an unavailable delivery.')
    assert.match(String(f.model.requests.at(-1)!.messages.findLast(message => message.role === 'tool')?.content), /not found|not a regular file/)
  }
  await f.restart()
  events = f.ctx.agent.native().session.snapshotEvents().filter(event => event.type === 'deliverables/presented')
  assert.equal(events.length, 1)
  await writeFile(join(f.rootDir, 'docs/release notes.md'), 'UPDATED_CURRENT_FILE')
  const scope = { sessionId: f.ctx.agent.native().id, workspaceRoot: f.rootDir }, signal = new AbortController().signal
  const current = await f.ctx.workspaceFiles.readAll(scope, 'docs/release notes.md', signal)
  assert.equal(Buffer.from(current.data, 'base64').toString(), 'UPDATED_CURRENT_FILE')
  await rm(join(f.rootDir, 'docs/release notes.md'))
  await assert.rejects(f.ctx.workspaceFiles.readAll(scope, 'docs/release notes.md', signal), /no entry|not found|does not exist/i)
})

test('original workspace file reads retain paging, binary, workspace-listing and cancellation boundaries', async t => {
  const f = await fixture(t)
  const scope = { sessionId: f.ctx.agent.native().id, workspaceRoot: f.rootDir }, signal = new AbortController().signal
  const page = await f.ctx.workspaceFiles.read(scope, 'docs/release notes.md', { offset: 2, limit: 1 }, signal)
  assert.equal(page.text, 'FILE_CONTENT_EVIDENCE')
  assert.equal(page.lines, 1)
  const listing = await f.ctx.workspaceFiles.list(scope, 'docs', signal)
  assert.deepEqual(listing.entries.map(entry => entry.name), ['release notes.md'])
  await assert.rejects(f.ctx.workspaceFiles.list(scope, '..', signal), /workspace|relative/i)
  await writeFile(join(f.rootDir, 'binary.bin'), Buffer.from([0, 1, 2, 3]))
  await assert.rejects(f.ctx.workspaceFiles.read(scope, 'binary.bin', {}, signal), /binary/i)
  assert.equal((await f.ctx.workspaceFiles.readAll(scope, 'binary.bin', signal)).data, 'AAECAw==')
  const aborted = AbortSignal.abort(new Error('file preview cancelled'))
  await assert.rejects(f.ctx.workspaceFiles.read(scope, 'docs/release notes.md', {}, aborted), /cancel|abort/i)
})
