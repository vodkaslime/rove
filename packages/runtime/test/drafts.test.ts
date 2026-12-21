import { respondCompletion } from '../../../tests/model-fixture.js'
import { mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoveRuntime } from '../dist/index.js'

async function fixture(t: test.TestContext) {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-drafts-'))
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(rootDir, { recursive: true, force: true }) })
  return { rootDir, get ctx() { return runtime.ctx }, restart: async () => {
    await runtime.dispose()
    runtime = await createRoveRuntime({ rootDir, profile: null })
  } }
}
function source(name: string, text = 'Custom code') {
  return `return { inject: ['moduleViews'], apply(ctx) { ctx.effect(() => {
    ctx.moduleViews.publish({ module: ${JSON.stringify(name)}, title: 'Custom view', text: ${JSON.stringify(text)}, values: { Kind: 'custom' } });
    return () => ctx.moduleViews.remove(${JSON.stringify(name)});
  }) } }`
}
function proposal(name: string, baseDigest: string | null = null, text?: string) {
  return { name, description: 'Custom module', summary: 'Publish a custom view.', capabilities: ['view.publish'], source: source(name, text), baseDigest, icon: 'module' }
}

test('draft authorship is review-bound and older drafts without it remain readable', async t => {
  const f = await fixture(t)
  const draft = await f.ctx.modules.proposeSource(proposal('authored-module'))
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(reviewed.author?.sessionId, f.ctx.agent.native().id)
  const path = join(f.rootDir, `.rove/module-drafts/${draft.id}.json`)
  const data = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...data, author: { sessionId: 'another-author' } }))
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, reviewed.digest), /changed after review/)
  await writeFile(path, JSON.stringify({ ...data, author: { sessionId: 17 } }))
  assert.equal((await f.ctx.modules.listDrafts())[0]?.status, 'invalid')
  delete data.author
  await writeFile(path, JSON.stringify(data))
  assert.equal((await f.ctx.modules.inspectDraft(draft.id)).author, undefined)
  assert.equal((await f.ctx.modules.listDrafts())[0]?.status, 'pending')
})

test('drafts survive restart without execution; exact user review installs code, with user-owned file installation', async t => {
  const f = await fixture(t)
  const input = proposal('custom-view')
  const draft = await f.ctx.modules.proposeSource(input)
  assert.equal(draft.status, 'pending')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  assert.equal(f.ctx.modules.list().some(module => module.name === input.name), false)
  await assert.rejects(readFile(join(f.rootDir, '.rove/modules/custom-view/index.js')), { code: 'ENOENT' })
  assert.equal(f.ctx.appTools.list().some(tool => /apply|approve|load|trust/.test(tool.name)), false)
  await f.restart()
  assert.equal((await f.ctx.modules.listDrafts())[0]?.id, draft.id)
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, 'wrong'), /changed after review/)
  await f.ctx.modules.applyDraft(draft.id, reviewed.digest)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Custom code')
  assert.equal((await f.ctx.modules.listDrafts())[0]?.status, 'applied')
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, reviewed.digest), /Only pending/)
  await f.restart()
  assert.equal(f.ctx.modules.list().find(module => module.name === input.name)?.status, 'available')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
})

test('reviewed updates preserve old files and reject competing drafts without stopping the current view', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'my-note', description: 'Original' })
  const current = await f.ctx.modules.inspect('my-note')
  await writeFile(join(f.rootDir, '.rove/modules/my-note/README.md'), 'Keep this file')
  const first = await f.ctx.modules.proposeSource(proposal('my-note', current.digest, 'Updated'))
  const second = await f.ctx.modules.proposeSource(proposal('my-note', current.digest, 'Competing update'))
  assert.equal((await f.ctx.modules.inspect('my-note')).source, current.source)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Original')
  const reviewed = await f.ctx.modules.inspectDraft(first.id)
  assert.equal(reviewed.current?.source, current.source)
  await f.ctx.modules.applyDraft(first.id, reviewed.digest)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Updated')
  const applied = await f.ctx.modules.inspectDraft(first.id)
  assert.ok(applied.backupPath)
  assert.equal(await readFile(join(applied.backupPath, 'index.js'), 'utf8'), current.source)
  assert.equal(await readFile(join(applied.backupPath, 'README.md'), 'utf8'), 'Keep this file')
  assert.equal(await readFile(join(f.rootDir, '.rove/modules/my-note/README.md'), 'utf8'), 'Keep this file')
  const competing = await f.ctx.modules.inspectDraft(second.id)
  assert.match(competing.conflict!, /files changed/)
  await assert.rejects(f.ctx.modules.applyDraft(second.id, competing.digest), /files changed/)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Updated')
  await f.ctx.modules.dismissDraft(second.id)
  assert.equal((await f.ctx.modules.inspectDraft(second.id)).status, 'dismissed')
  await assert.rejects(f.ctx.modules.applyDraft(second.id, competing.digest), /Only pending/)
})

test('edits to drafts or installed files invalidate review; creating a template cannot bypass conflicts', async t => {
  const f = await fixture(t)
  const draft = await f.ctx.modules.proposeSource(proposal('my-module'))
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  const path = join(f.rootDir, `.rove/module-drafts/${draft.id}.json`)
  const saved = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(path, JSON.stringify({ ...saved, source: source('my-module', 'Tampered') }))
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, reviewed.digest), /changed after review/)
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  const edited = await f.ctx.modules.inspectDraft(draft.id)
  await f.ctx.modules.createGenerated({ name: 'my-module', description: 'Created elsewhere' })
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, edited.digest), /files changed/)
  const current = await f.ctx.modules.inspect('my-module')
  const update = await f.ctx.modules.proposeSource(proposal('my-module', current.digest))
  const updateReview = await f.ctx.modules.inspectDraft(update.id)
  await writeFile(join(f.rootDir, '.rove/modules/my-module/index.js'), current.source + '\n// local edit\n')
  await assert.rejects(f.ctx.modules.applyDraft(update.id, updateReview.digest), /files changed/)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Created elsewhere')
})

test('syntax, imports, size, names, malformed files, and symlinks are checked without importing drafts', async t => {
  const f = await fixture(t)
  await assert.rejects(f.ctx.modules.proposeSource({ ...proposal('invalid-code'), source: 'return {' }), /Unexpected token/)
  await assert.rejects(f.ctx.modules.proposeSource({ ...proposal('invalid-code'), source: "import x from './local.js'; return x" }), /Cannot use import|Unexpected token/)
  await assert.rejects(f.ctx.modules.proposeSource({ ...proposal('invalid-code'), source: '//'.repeat(40000) }), /65536/)
  await assert.rejects(f.ctx.modules.proposeSource(proposal('../outside')), /module name/)
  await assert.rejects(f.ctx.modules.proposeSource({ ...proposal('invalid-code'), baseDigest: undefined } as any), /baseDigest/)
  assert.deepEqual(await f.ctx.modules.listDrafts(), [])
  const draft = await f.ctx.modules.proposeSource(proposal('valid-code'))
  const path = join(f.rootDir, `.rove/module-drafts/${draft.id}.json`)
  const saved = await readFile(path, 'utf8')
  await writeFile(path, '{')
  assert.equal((await f.ctx.modules.listDrafts())[0]?.status, 'invalid')
  await assert.rejects(f.ctx.modules.inspectDraft('../outside'), /Invalid draft id/)
  if (process.platform !== 'win32') {
    await rm(path)
    const external = join(f.rootDir, 'external-draft.json')
    await writeFile(external, saved)
    await symlink(external, path)
    await assert.rejects(f.ctx.modules.inspectDraft(draft.id), /regular module file/)
  }
})

test('failed activation is recorded, effects are cleaned up, and a corrected draft can replace it', async t => {
  const f = await fixture(t)
  const input = proposal('broken-view')
  input.source = input.source.replace('}) } }', "}); throw new Error('Activation failed') } }")
  const draft = await f.ctx.modules.proposeSource(input)
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, reviewed.digest), /Activation failed/)
  assert.equal((await f.ctx.modules.inspectDraft(draft.id)).status, 'failed')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  assert.equal(f.ctx.modules.list().find(module => module.name === 'broken-view')?.status, 'error')
  const current = await f.ctx.modules.inspect('broken-view')
  const fixed = await f.ctx.modules.proposeSource(proposal('broken-view', current.digest, 'Recovered'))
  await f.ctx.modules.applyDraft(fixed.id, (await f.ctx.modules.inspectDraft(fixed.id)).digest)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Recovered')
})

test('a replacement retracts the prior run before evaluation and retains recoverable source files', async t => {
  const f = await fixture(t)
  await f.ctx.modules.createGenerated({ name: 'running-view', description: 'Still running' })
  const current = await f.ctx.modules.inspect('running-view')
  const input = proposal('running-view', current.digest)
  input.source = "throw new Error('Import failed');\n" + input.source
  const draft = await f.ctx.modules.proposeSource(input)
  const reviewed = await f.ctx.modules.inspectDraft(draft.id)
  await assert.rejects(f.ctx.modules.applyDraft(draft.id, reviewed.digest), /Import failed/)
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  assert.equal(f.ctx.modules.list().find(module => module.name === input.name)?.status, 'error')
  const failed = await f.ctx.modules.inspectDraft(draft.id)
  assert.equal(failed.status, 'failed')
  assert.equal(failed.current?.source, input.source)
  assert.equal(await readFile(join(failed.backupPath!, 'index.js'), 'utf8'), current.source)
})

test('a model reads the API, corrects a syntax error, and proposes executable source without activating it', async t => {
  const f = await fixture(t)
  let requests = 0
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    const tool = payload.messages.findLast((message: { role: string }) => message.role === 'tool')
    requests++
    let call: { name: string; arguments: string } | undefined
    if (requests === 1) call = { name: 'module_api', arguments: '{}' }
    else if (requests === 2) {
      assert.match(tool.content, /ctx.effect/)
      call = { name: 'module_propose', arguments: JSON.stringify({ ...proposal('model-view'), source: 'return {' }) }
    } else if (requests === 3) {
      assert.match(tool.content, /Unexpected token/)
      call = { name: 'module_propose', arguments: JSON.stringify(proposal('model-view', null, 'Written by a model')) }
    } else { assert.match(tool.content, /pending/); assert.match(tool.content, /Nothing has executed/) }
    response.setHeader('content-type', 'application/json')
    respondCompletion(response, { choices: [{ message: call ? { content: null, tool_calls: [{ id: `call-${requests}`, type: 'function', function: call }] } : { content: 'The custom view is ready for review.' } }] })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  await f.ctx.model.configure({ provider: 'test', model: 'author', endpoint: `http://127.0.0.1:${address.port}` })
  const result = await f.ctx.agent.run('Write a custom view')
  assert.equal(result.text, 'The custom view is ready for review.')
  assert.equal(requests, 4)
  const drafts = await f.ctx.modules.listDrafts()
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0]?.status, 'pending')
  assert.deepEqual(f.ctx.moduleViews.list(), [])
  assert.equal(f.ctx.session.events.filter(event => event.type === 'agent/action' && event.data.phase === 'failed').length, 1)
  const review = await f.ctx.modules.inspectDraft(drafts[0]!.id)
  await f.ctx.modules.applyDraft(review.id, review.digest)
  assert.equal(f.ctx.moduleViews.list()[0]?.text, 'Written by a model')
})
