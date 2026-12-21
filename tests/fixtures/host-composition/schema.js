import { z } from 'zod'

const codec = (name, schema) => ({ mode: 'strict', typeSymbol: `@rove-fixture/host-composition#${name}`, schema })
const targets = ['settings', 'credentials', 'storage-json', 'storage-domain', 'session-persistence', 'session-controller', 'agents', 'llm']
const invocations = [{
  id: 'hostComposition/change', service: 'hostComposition', namespace: 'hostComposition', method: 'change',
  invocation: { kind: 'direct' },
  parameters: [
    { name: 'target', wire: 'target', source: 'json', codec: codec('Target', z.enum(targets)) },
    { name: 'mode', wire: 'mode', source: 'json', codec: codec('Mode', z.enum(['disabled', 'alternate', 'original'])) },
  ],
  result: codec('State', z.object({ active: z.boolean(), owner: z.string(), failures: z.array(z.string()) })),
}]
export const TYPERT = { package: '@rove-fixture/host-composition', face: 'host', schemas: [], invocations, model: { services: [], events: [], objects: [] } }
export const remote = { package: TYPERT.package, descriptors: invocations }
