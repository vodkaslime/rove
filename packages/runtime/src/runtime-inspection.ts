import { hostInspectProviders } from '@deepseek-ai/dsh-tool-cordis/providers'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type {} from '@deepseek-ai/dsh-settings'
import { SERVICE_API, queryServiceApi, type TypeApiEntry } from '@deepseek-ai/dsh-tool-cordis/catalog'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { ROVE_EVENT_API, ROVE_SERVICE_API, ROVE_TYPES } from './runtime-api.js'

// Apply the original catalog's referenced-type closure to package and Rove
// metadata. The upstream catalog still owns closure for its own services.
function referencedTypes(signature: string, types: readonly TypeApiEntry[]): readonly TypeApiEntry[] {
  // Each declaration of a shared name can contribute different dependencies.
  const included = new Set<TypeApiEntry>()
  let frontier = [signature]
  while (frontier.length) {
    const next: string[] = []
    for (const entry of types) {
      if (included.has(entry)) continue
      const pattern = new RegExp(`\\b${entry.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
      if (!frontier.some(text => pattern.test(text))) continue
      included.add(entry)
      next.push(entry.declaration)
    }
    frontier = next
  }
  return types.filter(entry => included.has(entry))
}

const memberGuidance = 'Set member to one exact returned signature for its documentation and referenced type names. If nextOffset is present, pass it as offset to read the next member page.'
const typeGuidance = 'To read a referenced type declaration, query the same service and member with type set to its exact returned name.'

function inspectTypes(types: readonly TypeApiEntry[], name: string | undefined, field: 'types' | 'referencedTypes') {
  if (name === undefined) return { typeNames: [...new Set(types.map(({ name }) => name))] }
  const selected = types.filter(type => type.name === name)
  if (!selected.length) throw new Error(`No referenced type "${name}" in this member. Query the same service and member without type for its available type names.`)
  return { [field]: selected }
}

/** Project live Harness Typert contributions into the agent's existing Inspect directory. */
export function installRuntimeInspection(ctx: Context) {
  const packages = () => ctx.get('typert')?.listPackages({ face: 'host' }) ?? []
  ctx.effect(() => ctx.cordisInspect.register({
    manifest: {
      id: 'RoveRuntime',
      description: 'Mounted Host services, registered settings and declared events, including coding contracts published by installed plugins. The Service and Event providers are larger upstream reference catalogs.',
      methods: [
        { name: 'settings', description: 'Read current Host settings without opening files or running a plugin. Omit input for registered namespace names; select ns for its original Schemastery schema as compact schemaJson, redacted values, user overrides, revision and effect timing. This method never writes settings.',
          inputSchema: { type: 'object', properties: {
            ns: { type: 'string', description: 'An exact namespace returned by this directory. Omit to list namespaces.' },
          }, additionalProperties: false }, outputSchema: {} },
        { name: 'services', description: 'Omit input for mounted service keys. Query one service for member signatures, include member for its complete documentation and type names, then type for a referenced declaration. Follow nextOffset for further member pages. Plugin names are separate from service keys.',
          inputSchema: { type: 'object', properties: {
            service: { type: 'string', description: 'An exact service key returned by the services directory.' },
            member: { type: 'string', description: 'One exact signature returned by the selected service, including its parameters and result. Requires service.' },
            type: { type: 'string', description: 'One exact referenced type name returned by a member query. Requires service and member.' },
            offset: { type: 'integer', description: 'The nonnegative nextOffset returned by a member directory. Requires service; cannot be combined with member or type. Pages contain at most 20 signatures.' },
          }, additionalProperties: false }, outputSchema: {} },
        { name: 'events', description: 'List declared Host events, query one exact listener contract and its referenced type names, then add type for a complete declaration. Declarations do not assert that a producer is currently emitting.',
          inputSchema: { type: 'object', properties: {
            event: { type: 'string', description: 'An exact event name returned by the events directory.' },
            type: { type: 'string', description: 'One exact referenced type name returned by an event query. Requires event; returns matching declarations with their publishing packages.' },
          }, additionalProperties: false }, outputSchema: {} },
      ],
    },
    async query(method, input): Promise<JsonValue> {
      const fields = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
      if (method === 'settings') {
        const settings = ctx.get('settings')
        if (!settings) throw new Error('This Host has no mounted Settings provider.')
        const namespaces = settings.describe({ redactSecrets: true })
        if (typeof fields.ns !== 'string') return {
          writable: settings.writable,
          namespaces: namespaces.map(({ ns, applies }) => ({ ns, applies })),
          next: 'Query this method with input:{ns:"exact namespace"} for its current schema, values and revision.',
        }
        const namespace = namespaces.find(row => row.ns === fields.ns)
        if (!namespace) throw new Error(`Settings namespace "${fields.ns}" is not registered on this Host. Query method:"settings" without input to list current namespaces.`)
        // Keep the original schema intact while avoiding deeply indented graph
        // metadata consuming the original Tool result's character budget.
        const { schema, ...values } = namespace
        return { writable: settings.writable, namespace: { ...values, schemaJson: JSON.stringify(schema) },
          next: 'To change these preferences, inspect the settings service mutate member, then use the original Cordis Host runner with inject:["settings"]. Pass this revision as expectedRevision, edit only requested paths, and query this namespace again to verify. On a conflict, read the current values before deciding whether to retry. Stop the temporary plugin after verification; persisted preferences remain.' } as unknown as JsonValue
      }
      const loaded = packages()
      if (method === 'events') {
        if (fields.type !== undefined && typeof fields.event !== 'string') throw new Error('A type query requires event. Omit input to discover declared event names first.')
        const events = [
          ...ROVE_EVENT_API.map(event => ({ ...event, package: '@rove/runtime', types: ROVE_TYPES })),
          ...loaded.flatMap(pkg => pkg.model.events.map(event => ({ ...event, package: pkg.package,
            types: [...pkg.model.services, ...pkg.model.objects].flatMap(item => item.types) }))),
        ]
        if (typeof fields.event === 'string') {
          const matches = events.filter(event => event.name === fields.event)
          if (!matches.length) throw new Error(`Event "${fields.event}" has no declaration in this workspace. Call cordis_inspect_query with platform:"host", provider:"RoveRuntime", method:"events" and omit input to list declared event names.`)
          const contracts = matches.map(({ types, ...event }) => ({ ...event, types: referencedTypes(event.signature, types) }))
          if (typeof fields.type === 'string') {
            const selected = contracts.map(event => ({ ...event, types: event.types.filter(type => type.name === fields.type) }))
              .filter(event => event.types.length > 0)
            if (!selected.length) throw new Error(`No referenced type "${fields.type}" in this event. Query the same event without type for its available type names.`)
            return { events: selected } as unknown as JsonValue
          }
          return { events: contracts.map(({ types, ...event }) => ({ ...event, typeNames: [...new Set(types.map(type => type.name))] })),
            next: 'To read a referenced type declaration, query the same event with type set to its exact returned name.' } as unknown as JsonValue
        }
        return { events: events.map(({ name, mode, signature, package: owner }) => ({ name, ...(mode ? { mode } : {}), signature, package: owner })) }
      }
      if (method !== 'services') throw new Error(`Unknown RoveRuntime method "${method}"`)
      if (fields.member !== undefined && typeof fields.service !== 'string') throw new Error('A member query requires service. Omit input to discover mounted service keys first.')
      if (fields.type !== undefined && typeof fields.member !== 'string') throw new Error('A type query requires service and member. Discover the member and its type names first.')
      if (fields.offset !== undefined && (typeof fields.service !== 'string' || fields.member !== undefined || fields.type !== undefined)) throw new Error('offset requires a service directory query without member or type.')
      if (fields.offset !== undefined && (typeof fields.offset !== 'number' || !Number.isSafeInteger(fields.offset) || fields.offset < 0)) throw new Error('offset must be a nonnegative safe integer returned by a member directory.')
      const names = [...new Set(Object.getOwnPropertySymbols(ctx.reflect.store).map(key => ctx.reflect.store[key]?.name).filter((key): key is string => Boolean(key)))].sort()
      const published = loaded.flatMap(pkg => pkg.model.services.map(service => ({
        key: service.key, package: pkg.package, description: service.description ?? service.summary ?? '',
        methods: service.members.map(member => ({ signature: member.signature, description: member.jsDoc ?? member.summary ?? '' })),
        types: service.types,
      })))
      if (typeof fields.service === 'string') {
        const key = fields.service
        if (!names.includes(key)) throw new Error(`Service "${key}" is not mounted in this workspace. Call cordis_inspect_query with platform:"host", provider:"RoveRuntime", method:"services" and omit input to list mounted service keys. Plugin names are separate from service keys.`)
        const member = typeof fields.member === 'string' ? fields.member : undefined
        const rove = ROVE_SERVICE_API.find(service => service.key === key)
        const local = published.find(service => service.key === key) ?? (rove ? { ...rove, types: ROVE_TYPES } : undefined)
        const upstream = SERVICE_API.find(service => service.key === key)
        const methods = local?.methods ?? upstream?.methods ?? []
        const selected = methods.filter(method => method.signature === member)
        if (member !== undefined && !selected.length) throw new Error(`Service "${key}" has no member with signature "${member}". Query input:{service:${JSON.stringify(key)}} without member for its available signatures.`)
        const type = typeof fields.type === 'string' ? fields.type : undefined
        const offset = typeof fields.offset === 'number' ? fields.offset : 0
        if (offset > methods.length) throw new Error(`Offset ${offset} exceeds this service's ${methods.length} members. Query the service without offset to start again.`)
        const page = methods.slice(offset, offset + 20).map(({ signature }) => ({ signature }))
        const navigation = { next: memberGuidance, ...(offset + page.length < methods.length ? { nextOffset: offset + page.length } : {}) }
        if (local) {
          const { types, ...service } = local
          return member === undefined
            ? { ...service, methods: page, ...navigation } as unknown as JsonValue
            : { ...service, methods: selected, ...inspectTypes(referencedTypes(member, types), type, 'types'), next: typeGuidance } as unknown as JsonValue
        }
        if (upstream) {
          if (member !== undefined) {
            const catalog = queryServiceApi(key, [{ ...upstream, methods: upstream.methods.filter(method => method.signature === member) }]) as { mode: string; service: Record<string, JsonValue>; referencedTypes: TypeApiEntry[] }
            const { referencedTypes, ...service } = catalog
            return { ...service, ...inspectTypes(referencedTypes, type, 'referencedTypes'), next: typeGuidance } as JsonValue
          }
          // Ask the original catalog for service access rules, without pulling
          // every member's documentation and transitive types into the directory.
          const catalog = queryServiceApi(key, [{ ...upstream, methods: [] }]) as { mode: string; service: Record<string, JsonValue> }
          return { mode: catalog.mode, service: { ...catalog.service, methods: page }, ...navigation }
        }
        return { key, methods: [], note: 'No coding metadata is published. Query the service\'s Inspect Provider or its package documentation before calling it.' }
      }
      // Full signatures can exceed the original tool-result budget and hide
      // service keys when its middle is pruned. Exact queries own those APIs.
      return { services: names.map(key => ({ key })) }
    },
  }))

}

/** Original process-global inspection providers, shared by every preset. */
export const harnessInspection = {
  inject: ['cordisInspect', 'tools'],
  apply(ctx: Context) {
    for (const provider of hostInspectProviders(ctx)) {
      ctx.effect(() => ctx.cordisInspect.register(provider), `tool-cordis: inspect ${provider.manifest.id}`)
    }
  },
}
