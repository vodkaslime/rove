import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ClientCordisInspectRegistry } from '../../../vendor/harness-cordis-client-runner/lib/types/client/inspect-registry.js'

test('inspection shutdown drains an in-flight publication and clears the Host mirror last', async () => {
  const published: string[][] = []
  let started!: () => void, release!: () => void
  const entered = new Promise<void>(resolve => { started = resolve })
  const held = new Promise<void>(resolve => { release = resolve })
  const registry = new ClientCordisInspectRegistry({
    async sync(providers) {
      published.push(providers.map(provider => provider.id))
      if (providers.length) { started(); await held }
    },
    async resolve() { assert.fail('No query was submitted') },
  })
  const remove = registry.register({ manifest: { id: 'fixture', description: 'fixture', methods: [] }, async query() { return null } })
  await entered
  registry.publish()
  const closing = registry.dispose()
  assert.equal(registry.dispose(), closing)
  remove()
  registry.publish()
  await Promise.resolve()
  assert.deepEqual(published, [['fixture']])
  release()
  await closing
  await Promise.resolve()
  assert.deepEqual(published, [['fixture'], []])
})

test('inspection shutdown cancels an active query without sending its late result', async () => {
  let started!: () => void
  const entered = new Promise<void>(resolve => { started = resolve })
  const published: string[][] = []
  const registry = new ClientCordisInspectRegistry({
    async sync(providers) { published.push(providers.map(provider => provider.id)) },
    async resolve() { assert.fail('A cancelled query must not answer the Host') },
  })
  registry.register({
    manifest: { id: 'fixture', description: 'fixture', methods: [{ name: 'read', description: 'read', inputSchema: {}, outputSchema: {} }] },
    async query(_method, _input, { signal }) {
      started()
      await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
      return 'late result'
    },
  })
  const pending = registry.query({ provider: 'fixture', method: 'read', requestId: 'query', agentId: 'session' } as Parameters<ClientCordisInspectRegistry['query']>[0])
  await entered
  await registry.dispose()
  await pending
  assert.deepEqual(published.at(-1), [])
})
