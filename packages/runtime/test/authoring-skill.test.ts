import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-skill'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { createDesktopRuntime } from './desktop-runtime.js'
import { planningCompaction, planningFixture, planningReply, planningTool } from '../../../tests/planning-fixture.js'

test('the bundled authoring entry and every reference fit the original Skill and file result budgets', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-authoring-references-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  t.after(async () => { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } })
  const read = async (name: string, args: Record<string, unknown>) => {
    const result = await runtime.ctx.tools.execute({ name, arguments: args, agent: runtime.ctx.agent.native(),
      callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    assert.ok(!result.isError, JSON.stringify(result))
    assert.equal(runtime.ctx.toolResultPruner.pruneContent(result.content), null, 'the original pruner must preserve this whole result')
    return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
  }
  const entry = await read('skill', { name: 'cordis-plugin-development' })
  const base = entry.match(/Base directory for this skill: (.+)/)?.[1]
  assert.ok(base)
  const references = [...entry.matchAll(/\]\((references\/[\w-]+\.md)\)/g)].map(match => match[1]!)
  assert.equal(new Set(references).size, 5)
  const sizes = [entry.length]
  for (const reference of references) {
    const path = join(base, reference)
    const content = await readFile(path, 'utf8')
    const result = await read('read', { file_path: path })
    for (const line of content.split('\n').filter(line => line.trim())) assert.ok(result.includes(line), `${reference}: ${line}`)
    sizes.push(result.length)
  }
  t.diagnostic(`All six complete tool results fit; largest result ${Math.max(...sizes)} characters.`)
})

test('an Agent follows the Skill repair reference and retains its complete instructions in a later request', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-authoring-skill-'))
  const model = await planningFixture()
  const runtime = await createDesktopRuntime({ rootDir, profile: {
    provider: 'fixture', model: 'authoring-skill-32k', endpoint: model.endpoint, contextWindow: 32768, maxTokens: 8192,
  } })
  t.after(async () => {
    try { await runtime.dispose() } finally { await model.close(); await rm(rootDir, { recursive: true, force: true }) }
  })
  const expected = new Map<string, string>()
  const definition = await runtime.ctx.skills.get('cordis-plugin-development', { cwd: rootDir, scope: runtime.ctx.agent.native() })
  assert.equal(definition?.resourceBase?.kind, 'directory')
  if (definition?.resourceBase?.kind !== 'directory') throw new Error('The bundled guide must supply its installed resource directory')
  for (const match of definition.content.matchAll(/\]\((references\/[\w-]+\.md)\)/g)) {
    if (match[1] !== 'references/lifecycle.md') continue
    const path = join(definition.resourceBase.path, match[1]!)
    expected.set(path, await readFile(path, 'utf8'))
  }
  assert.equal(expected.size, 1)
  const received = new Map<string, string>()
  const reads: string[] = []
  let callId = '', currentPath: string | undefined, phase = 0, failure: unknown
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    try {
      if (phase++ === 0) {
        callId = planningTool(response, 'skill', { name: 'cordis-plugin-development' })
        return
      }
      const result = body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === callId)
      assert.ok(result)
      const text = String(result.content)
      assert.doesNotMatch(text, /tool result middle pruned/)
      received.set(callId, text)
      if (currentPath === undefined) {
        assert.ok(text.includes(definition.content), 'the complete entry reaches the model')
        assert.match(text, /Both `code.host` and `code.client` are plain JavaScript function bodies/)
        assert.match(text, /return \{/)
        const base = text.match(/Base directory for this skill: (.+)/)?.[1]
        assert.equal(base, definition.resourceBase!.kind === 'directory' ? definition.resourceBase!.path : undefined)
        for (const match of text.matchAll(/\]\((references\/[\w-]+\.md)\)/g)) {
          if (match[1] === 'references/lifecycle.md') reads.push(join(base!, match[1]!))
        }
      } else {
        for (const line of expected.get(currentPath)!.split('\n').filter(line => line.trim())) {
          assert.ok(text.includes(line), `${currentPath} must retain: ${line}`)
        }
      }
      const next = reads.shift()
      if (next) {
        currentPath = next
        callId = planningTool(response, 'read', { file_path: next })
      } else planningReply(response, 'The complete authoring instructions are available.')
    } catch (error) { failure = error; planningReply(response, 'Retain the incomplete authoring evidence.') }
  })
  await runtime.ctx.agent.run('Load the dynamic-plugin authoring Skill and read its lifecycle and repair reference.')
  if (failure) throw failure
  assert.equal(received.size, 2)
  runtime.ctx.toolResultPruner.pruneSession(runtime.ctx.agent.native().session)
  let continued = false
  model.respond((body, response) => {
    if (planningCompaction(body, response)) return
    try {
      for (const [id, text] of received) {
        assert.equal(body.messages.findLast(row => row.role === 'tool' && row.tool_call_id === id)?.content, text)
      }
      continued = true
    } catch (error) { failure = error }
    planningReply(response, 'The original instructions remain readable in this subsequent turn.')
  })
  await runtime.ctx.agent.run('Continue using the instructions you already read.')
  if (failure) throw failure
  assert.ok(continued)
  t.diagnostic('The complete entry and selected repair reference remain exact after original pruning and a subsequent turn.')
})
