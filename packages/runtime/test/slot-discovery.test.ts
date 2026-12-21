import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-compaction-tool-result-pruner'
import { SlotRegistry } from '../../../vendor/harness-client-ui-renderer/lib/types/client/registry.js'
import { clientInspectProviders } from '../../../vendor/harness-cordis-client-runner/lib/types/client/providers.js'
import { CLIENT_SLOT_API } from '../../../vendor/harness-cordis-client-runner/lib/types/client/slot-catalog.js'
import { createDesktopRuntime } from './desktop-runtime.js'

type Node = ReturnType<SlotRegistry['snapshot']>[number]
type DirectoryNode = Pick<Node, 'name' | 'kind' | 'scope'> & { childCount: number }
type SlotResult = { trees: Array<Pick<Node, 'name' | 'kind' | 'scope'> & { children: DirectoryNode[] }>; selected?: {
  name: string; occupants: Node['occupants']; catalog?: { allowedKeys?: Array<{ value: string }>; description: string;
    registration: Array<{ name: string; required: boolean }>; ownerProps: string[]; standardProps: string[]; replaceRisk: string }
}; requestedRoot?: { name: string; available: boolean } }

test('progressive Slot queries retain the complete live topology under the original tool budget', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'rove-slot-discovery-'))
  const runtime = await createDesktopRuntime({ rootDir, profile: null })
  const client = new Context()
  t.after(async () => { try { await client.fiber.dispose() } finally { try { await runtime.dispose() } finally { await rm(rootDir, { recursive: true, force: true }) } } })
  await client.plugin(SlotRegistry)
  // Dynamic test declarations deliberately exceed the complete-tree budget.
  // They use the original registry, including its declaration withdrawal.
  // The fixture declares keys at runtime, outside the static SlotMap union.
  const slots = client.slots as unknown as { register(options: object, component: () => null): () => void }
  const declare = (name: string, keys: string[]) => slots.register({ name,
    children: Object.fromEntries(keys.map(key => [key, { kind: 'single', scope: 'root' }])),
  }, () => null)
  const groups = Array.from({ length: 12 }, (_, index) => `fixture.group-${index}`)
  let release = declare('root', [...groups, 'tool.view.cordis'])
  for (const group of groups) declare(group, Array.from({ length: 12 }, (_, index) => `${group}.child-${index}`))
  const provider = clientInspectProviders(client).find(row => row.manifest.id === 'Slots')!
  const removeProvider = runtime.ctx.cordisInspect.register({ ...provider, manifest: { ...provider.manifest, id: 'SlotFixture' } })
  t.after(removeProvider)
  let largest = 0
  const query = async (root?: string): Promise<SlotResult> => {
    // Use the original tool renderer and pruner. Native acceptance separately
    // exercises the Client query transport in the actual desktop application.
    const result = await runtime.ctx.tools.execute({ name: 'cordis_inspect_query', arguments: {
      platform: 'host', provider: 'SlotFixture', method: 'listSubTree', ...(root ? { input: { root } } : {}),
    }, agent: runtime.ctx.agent.native(), callId: ToolCallId(crypto.randomUUID()), signal: new AbortController().signal })
    assert.ok(!result.isError)
    const retained = runtime.ctx.toolResultPruner.pruneContent(result.content) ?? result.content
    const text = retained.filter(block => block.type === 'text').map(block => block.text).join('')
    assert.doesNotMatch(text, /tool result middle pruned/, `navigation for ${root ?? 'directory'} must survive pruning`)
    largest = Math.max(largest, text.length)
    return JSON.parse(text).data
  }
  const all = (nodes: Node[]): string[] => nodes.flatMap(node => [node.name, ...all(node.children)])
  const expected = all(client.slots.snapshot()).sort()
  const initial = await query()
  assert.equal(initial.selected, undefined)
  const queue = initial.trees.map(node => node.name), found: string[] = []
  while (queue.length) {
    const key = queue.shift()!
    const result = await query(key)
    const live = client.slots.snapshot(key)[0]!
    assert.deepEqual(result.requestedRoot, { name: key, available: true })
    assert.equal(result.selected?.name, key)
    assert.deepEqual(result.selected?.occupants, live.occupants)
    assert.deepEqual(result.trees[0]!.children.map(child => child.name), live.children.map(child => child.name))
    for (const child of result.trees[0]!.children) {
      assert.equal(child.childCount, live.children.find(node => node.name === child.name)!.children.length)
      assert.ok(!('children' in child), 'children advertise further navigation without recursively expanding it')
      queue.push(child.name)
    }
    found.push(key)
  }
  assert.deepEqual(found.sort(), expected)
  const guarded = await query('tool.view.cordis')
  assert.deepEqual(guarded.selected?.catalog?.allowedKeys?.map(key => key.value), ['self'])
  assert.ok(guarded.selected?.catalog?.description)
  release()
  assert.deepEqual((await query(groups[0])).requestedRoot, { name: groups[0], available: false })
  release = declare('root', ['fixture.restored'])
  assert.deepEqual((await query('root')).trees[0]!.children.map(child => child.name), ['fixture.restored'])
  release()
  // Exercise the shipped application contracts through the original query tool
  // and result pruning, then withdraw the actual declarations again.
  const application = CLIENT_SLOT_API.filter(entry => entry.key.startsWith('rove.') || entry.key === 'layout.frame')
  assert.equal(application.length, 12)
  release = slots.register({ name: 'root', children: Object.fromEntries(application.map(entry =>
    [entry.key, { kind: entry.kind, scope: entry.scope }])) }, () => null)
  for (const entry of application) {
    const result = await query(entry.key)
    assert.deepEqual(result.requestedRoot, { name: entry.key, available: true })
    const contract = result.selected?.catalog
    assert.ok(contract, `${entry.key} must expose its registration contract`)
    assert.equal(contract.description, entry.doc)
    assert.deepEqual(contract.ownerProps, entry.ownerProps)
    assert.deepEqual(contract.standardProps, entry.standardProps)
    assert.equal(contract.replaceRisk, entry.replaceRisk)
    if (entry.kind === 'list') assert.equal(contract.registration.find(option => option.name === 'id')?.required, true)
  }
  const workspace = (await query('rove.workspace')).selected!.catalog!
  assert.match(workspace.description, /dockable module view/)
  assert.match(workspace.description, /ctx\.slots\.inject/)
  assert.ok(workspace.registration.some(option => option.name === 'label' && !option.required))
  assert.match((await query('rove.workspace.layout')).selected!.catalog!.ownerProps.join('\n'), /workspaceRoot: string/)
  assert.match((await query('rove.workspace.directoryFlow')).selected!.catalog!.ownerProps.join('\n'), /onPicked: \(path: string\) => void/)
  release()
  const absent = await query('rove.workspace')
  assert.deepEqual(absent.requestedRoot, { name: 'rove.workspace', available: false })
  assert.equal(absent.selected, undefined, 'a static contract must not advertise an unmounted live slot')
  t.diagnostic(`All ${expected.length} live keys recovered; largest rendered query: ${largest} characters.`)
})
