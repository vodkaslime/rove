import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { createDesktopRuntime } from './desktop-runtime.js'
import { planningCompaction, planningFixture, planningReply, planningTool } from '../../../tests/planning-fixture.js'

test('the complete module authoring workflow fits the unchanged tool-result budget', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-guide-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const result = await runtime.ctx.tools.execute({ name: 'module_api', arguments: {}, agent: runtime.ctx.agent.native(),
    callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
  assert.ok(!result.isError, JSON.stringify(result))
  const pruned = runtime.ctx.toolResultPruner.pruneContent(result.content)
  assert.ok(pruned === null, 'module_api must retain its complete JSON result under the original policy')
  const text = result.content.filter(block => block.type === 'text').map(block => block.text).join('')
  const { guide } = JSON.parse(text) as { guide: string }
  assert.match(guide, /cordis-plugin-development/)
  assert.match(guide, /cordis_inspect_list/)
  assert.match(guide, /module_propose/)
  assert.match(guide, /module_save_plugin/)
  assert.match(guide, /baseDigest/)
  assert.match(guide, /module_draft_inspect/)
  assert.match(guide, /Saving never installs or runs code/)
  assert.match(guide, /Icon is optional/)
  t.diagnostic(`Complete module_api result: ${text.length} characters.`)
})

test('an Agent can propose the received guide example and retains the review boundary in a subsequent request', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-module-guide-model-'))
  const model = await planningFixture()
  const runtime = await createDesktopRuntime({ rootDir, profile: {
    provider: 'fixture', model: 'module-guide-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192,
  } })
  t.after(async () => { try { await runtime.dispose() } finally { await model.close(); await rm(rootDir, { recursive: true, force: true }) } })
  let phase = 0, callId = '', guideId = '', guideText = '', example = '', draftId = '', failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    try {
      if (phase++ === 0) {
        callId = planningTool(response, 'module_api', {}); guideId = callId
        return
      }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result)
      const text = String(result.content)
      assert.doesNotMatch(text, /tool result middle pruned/)
      if (phase === 2) {
        guideText = text
        const { guide } = JSON.parse(text) as { guide: string }
        example = guide.match(/```js\n([\s\S]*?)\n```/)?.[1] ?? ''
        assert.ok(example, 'the received guide supplies a complete Host example')
        callId = planningTool(response, 'module_propose', { name: 'workspace-clock', description: 'A clock from the documented example',
          summary: 'Publish a clock card and remove its view and timer on stop.', source: example,
          capabilities: ['moduleViews', 'timer'], baseDigest: null, icon: 'activity' })
      } else {
        const receipt = JSON.parse(text)
        assert.equal(receipt.status, 'pending')
        assert.match(receipt.nextStep, /Nothing has executed/)
        draftId = receipt.id
        assert.deepEqual(runtime.ctx.moduleViews.list(), [])
        assert.equal(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === guideId)?.content, guideText)
        planningReply(response, 'The clock source is saved for review; it has not run.')
      }
    } catch (error) { failure = error; planningReply(response, 'Retain the failed module-guide evidence.') }
  })
  await runtime.ctx.agent.run('Read the module authoring guide and propose its clock example for review.')
  if (failure) throw failure
  assert.equal(phase, 3)
  const draft = await runtime.ctx.modules.inspectDraft(draftId)
  assert.equal(draft.source, example)
  assert.equal(draft.status, 'pending')
  await runtime.ctx.modules.applyDraft(draft.id, draft.digest)
  const view = runtime.ctx.moduleViews.list().find(view => view.module === 'workspace-clock')
  assert.ok(view)
  assert.equal(view.text, 'Local time')
  assert.ok(Number.isFinite(Date.parse(view.values!.Time!)))
  await runtime.ctx.modules.unregister('workspace-clock')
  assert.deepEqual(runtime.ctx.moduleViews.list(), [])
})
