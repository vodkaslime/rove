import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import type { Context } from '@deepseek-ai/cordis'
import type { InputTriggerSource } from '../../../vendor/harness-client-ui-input-trigger/lib/types/types.js'
import { rankByName } from '../../../vendor/harness-client-ui-primitives/lib/types/rank-by-name.js'

const require = createRequire(new URL('../package.json', import.meta.url))

/** Load the shipped browser factory; rows are not rendered in these cache lifetime tests. */
async function fixture() {
  let apply!: (ctx: Context) => void
  const dependencies: Record<string, unknown> = {
    '@deepseek-ai/dsh-client-ui-primitives': { rankByName },
    'react': require('react'), 'react/jsx-runtime': require('react/jsx-runtime'),
  }
  runInNewContext(await readFile(new URL('../../../vendor/harness-client-ui-skill/lib/client.js', import.meta.url), 'utf8'), {
    AbortController, console,
    window: { __ModuleLoader__: { load(module: { factory: (require: (id: string) => unknown) => { apply: typeof apply } }) {
      apply = module.factory(id => { assert.ok(id in dependencies, id); return dependencies[id] }).apply
    } } },
  })
  type Catalog = { ok: true; value: { skills: Array<{ name: string; description: string; modelInvocable: boolean }> } }
  const reads: Array<{ sessionId: string; signal: AbortSignal; resolve: (catalog: Catalog) => void; reject: (reason: Error) => void }> = []
  const listeners = new Map<string, (...args: unknown[]) => void>()
  const disposers: Array<() => void> = []
  let source!: InputTriggerSource
  const on = (name: string, callback: (...args: unknown[]) => void) => {
    listeners.set(name, callback)
    disposers.push(() => { listeners.delete(name) })
  }
  const ctx = {
    remote: { $on: on, skills: { list({ sessionId }: { sessionId: string }, signal: AbortSignal) {
      return new Promise<Catalog>((resolve, reject) => reads.push({ sessionId, signal, resolve, reject }))
    } } },
    sessions: { subagentAddress: (id: string) => id === 'child' ? {} : undefined },
    locale: { register: () => () => {}, bind: () => (key: string) => key },
    slots: { inject: () => {} },
    on,
    get: () => ({ registerSource(value: InputTriggerSource) { source = value; return () => {} } }),
    effect: (effect: () => (() => void) | undefined) => { const dispose = effect(); if (dispose) disposers.push(dispose) },
  }
  // This fixture supplies only the service calls made by the original Skill entry.
  apply(ctx as unknown as Context)
  const session = (id: string) => ({ sessionId: id }) as Parameters<InputTriggerSource['candidates']>[0]
  const lookup = (id = 'first', signal = new AbortController().signal) => source.candidates(session(id), { query: '', position: 'leading', drilled: false, signal })
  const settle = (index: number, name: string) => reads[index]!.resolve({ ok: true, value: { skills: [{ name, description: name, modelInvocable: true }] } })
  return { reads, source, session, lookup, settle, emit: (event: string, ...args: unknown[]) => listeners.get(event)?.(...args),
    dispose() { for (const dispose of disposers.reverse()) dispose() }, listeners }
}

test('Skill invalidation supersedes pending reads, preserves other session keys and rejects stale candidates', async () => {
  const f = await fixture()
  try {
    const cancelled = new AbortController()
    const pending = f.lookup('first', cancelled.signal)
    const shared = f.lookup('first', cancelled.signal)
    const other = f.lookup('second')
    assert.equal(f.reads.length, 2)
    f.emit('skills/change')
    assert.ok(f.reads.every(read => read.signal.aborted))
    cancelled.abort()
    const current = f.lookup()
    f.settle(2, 'current-guide')
    assert.equal((await current)[0]!.name, 'current-guide')
    f.settle(0, 'stale-guide')
    assert.equal((await pending).length, 0)
    assert.equal((await shared).length, 0)
    assert.deepEqual(Array.from(f.source.lexicon!(f.session('first'))!), ['current-guide'])
    f.settle(1, 'old-second-guide'); await other
    assert.equal(f.source.lexicon!(f.session('second')), undefined)
    f.emit('agent-preset/selected', 'second')
    assert.equal((await f.lookup())[0]!.name, 'current-guide')
    assert.equal(f.reads.length, 3)
    assert.equal((await f.lookup('child')).length, 0)
    assert.equal(f.reads.length, 3)
  } finally { f.dispose() }
})

test('Skill catalog retries failure and reset/disposal abort owned reads and remove subscriptions', async () => {
  const f = await fixture()
  const first = f.lookup()
  f.reads[0]!.reject(new Error('Catalog unavailable'))
  await assert.rejects(first, /Catalog unavailable/)
  const retry = f.lookup()
  f.settle(1, 'recovered-guide')
  assert.equal((await retry)[0]!.name, 'recovered-guide')
  f.emit('connection/reset')
  assert.equal(f.source.lexicon!(f.session('first')), undefined)
  const pending = f.lookup()
  f.dispose()
  assert.ok(f.reads[2]!.signal.aborted)
  assert.equal(f.listeners.size, 0)
  f.settle(2, 'late-guide'); await pending
  assert.equal(f.source.lexicon!(f.session('first')), undefined)
})
