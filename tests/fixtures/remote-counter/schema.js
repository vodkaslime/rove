import { z } from 'zod'

// Explicit strict contributions are an upstream supported API. The same
// actual codecs are bundled into the Client; this fixture needs no generator.
const codec = (name, schema) => ({ mode: 'strict', typeSymbol: `@rove-fixture/remote-counter#${name}`, schema })
const count = codec('Count', z.number().int().nonnegative())
const amount = codec('Amount', z.number().int().min(1).max(10))
const stats = codec('Stats', z.object({ watching: z.number(), completed: z.number(), waiting: z.number() }))
const method = (name, result, parameters = [], options = {}) => ({
  id: `remoteCounter/${name}`, service: 'remoteCounter', namespace: 'remoteCounter', method: name,
  invocation: { kind: 'direct' }, parameters, result, ...options,
})
export const invocations = [
  method('read', count),
  method('increment', count, [{ name: 'amount', wire: 'amount', source: 'json', codec: amount }]),
  method('watch', count, [], { mode: 'stream', cancellation: { parameter: 'signal' } }),
  method('wait', count, [], { cancellation: { parameter: 'signal' } }),
  method('stats', stats),
  method('pendingReads', count),
]
export const TYPERT = {
  package: '@rove-fixture/remote-counter', face: 'host', schemas: [], invocations,
  model: {
    services: [{
      key: 'remoteCounter', exportName: 'RemoteCounter', tags: [], description: 'A shared counter with cancellable change subscriptions.',
      members: [
        { kind: 'method', name: 'read', signature: 'read(): number' },
        { kind: 'method', name: 'increment', signature: 'increment(amount: number): number', summary: 'Add an integer from 1 through 10 and emit fixture/counter.' },
        { kind: 'method', name: 'watch', signature: 'watch(signal: AbortSignal): AsyncIterable<number>' },
        { kind: 'method', name: 'stats', signature: 'stats(): CounterStats' },
        { kind: 'method', name: 'pendingReads', signature: 'pendingReads(): number' },
      ],
      types: [{ name: 'CounterStats', declaration: 'interface CounterStats { watching: number; completed: number; waiting: number }' }],
    }],
    events: [{ name: 'fixture/counter', mode: 'emit', signature: "'fixture/counter'(count: number): void", tags: [], description: 'The new counter value after increment.' }],
    objects: [],
  },
}
export const remote = { package: TYPERT.package, descriptors: invocations }
