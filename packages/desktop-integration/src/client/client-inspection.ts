import type { Context } from '@deepseek-ai/cordis'
import type { ClientCordisInspectRegistry } from '@deepseek-ai/dsh-cordis-client-runner/client'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import type {} from '@deepseek-ai/dsh-typert-registry'

/** Expose live published Client contracts through Harness's original Inspect registry. */
export function installClientInspection(ctx: Context) {
  const registry = ctx.get('cordisInspect') as unknown as ClientCordisInspectRegistry
  ctx.effect(() => registry.register({
    manifest: {
      id: 'RoveClient',
      description: 'Client services and events published by loaded plugin packages. The Service and Event providers are upstream reference catalogs.',
      methods: [
        { name: 'services', description: 'List published mounted Client services, or inspect one exact contract and its referenced types.',
          inputSchema: { type: 'object', properties: { service: { type: 'string' } }, additionalProperties: false }, outputSchema: {} },
        { name: 'events', description: 'List published Client event declarations, or inspect one exact listener contract. A declaration does not prove an event is being emitted.',
          inputSchema: { type: 'object', properties: { event: { type: 'string' } }, additionalProperties: false }, outputSchema: {} },
      ],
    },
    async query(method, input): Promise<JsonValue> {
      const fields = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
      const packages = ctx.typert.listPackages({ face: 'client' })
      if (method === 'services') {
        const services = packages.flatMap(pkg => pkg.model.services
          .filter(service => ctx.get(service.key) !== undefined)
          .map(service => ({ ...service, package: pkg.package })))
        if (typeof fields.service === 'string') {
          const found = services.find(service => service.key === fields.service)
          // Harness accepts the first valid page answer and keeps provider
          // failures pending. An absent contract is a valid observation.
          if (!found) return { key: fields.service, available: false, note: 'No mounted published Client contract' }
          return { ...found, available: true } as unknown as JsonValue
        }
        return { services: services.map(service => ({ key: service.key, package: service.package,
          description: service.description ?? service.summary ?? '', signatures: service.members.map(member => member.signature) })) }
      }
      if (method === 'events') {
        const events = packages.flatMap(pkg => pkg.model.events.map(event => ({ ...event, package: pkg.package,
          types: [...pkg.model.services, ...pkg.model.objects].flatMap(item => item.types) })))
        if (typeof fields.event === 'string') {
          const matches = events.filter(event => event.name === fields.event)
          return { requestedEvent: { name: fields.event, available: matches.length > 0 }, events: matches } as unknown as JsonValue
        }
        return { events: events.map(({ name, signature, package: owner }) => ({ name, signature, package: owner })) }
      }
      throw new Error(`Unknown RoveClient method "${method}"`)
    },
  }))
}
