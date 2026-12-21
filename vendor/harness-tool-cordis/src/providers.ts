/** First-party Host inspect providers registered by the Cordis tool package. */

import type { Context } from '@deepseek-ai/cordis'
import { HOST_BUILTIN_INSPECTION } from '@deepseek-ai/dsh-cordis-host-runner'
import type { HostCordisInspectProviderRegistration } from '@deepseek-ai/dsh-cordis-host-runner'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { EVENT_API, SERVICE_API, queryEventApi, queryServiceApi } from './api-catalog.ts'

const EMPTY_INPUT = { type: 'object', properties: {}, additionalProperties: false } as const
const ANY_OUTPUT = { description: 'JSON data owned by this inspect provider.' } as const
const SERVICE_INPUT = {
  type: 'object',
  properties: {
    service: { type: 'string', description: 'Exact Service key. Omit it for a paginated key directory.' },
    member: { type: 'string', description: 'Exact returned member signature. Requires service; returns complete member documentation and referenced type names.' },
    type: { type: 'string', description: 'Exact returned type name. Requires service and member; returns all matching complete declarations.' },
    offset: { type: 'integer', description: 'Nonnegative nextOffset from a Service or member directory. Omit for exact member and type queries.' },
  },
  additionalProperties: false,
} as const;
const EVENT_INPUT = {
  type: 'object',
  properties: {
    event: { type: 'string', description: 'Exact Event name. Omit it for a paginated name directory.' },
    type: { type: 'string', description: 'Exact type name returned by the event query; returns all matching complete declarations.' },
    offset: { type: 'integer', description: 'Nonnegative nextOffset from the Event directory. Omit when selecting an event.' },
  },
  additionalProperties: false,
} as const;
const SERVICE_OUTPUT = {
  description: 'Paginated Service keys or member signatures, complete selected member documentation and type names, or complete selected type declarations. Reference documentation does not establish live service availability.',
} as const
const EVENT_OUTPUT = {
  description: 'Paginated Event names, one complete listener contract with type names, or complete selected type declarations. Reference documentation does not establish a live publisher.',
} as const
const HOST_EVENTS = EVENT_API.filter(event => !event.name.startsWith('cordis/'))

/**
 * Construct Host providers over generated Catalogs, evaluator declarations, and live Tool scope.
 * @param ctx - Host context used for Agent-scoped live Tool queries.
 * @returns registrations for static catalogs and live Host capabilities.
 */
export function hostInspectProviders(ctx: Context): HostCordisInspectProviderRegistration[] {
  return [
    registration(
      'Service',
      'Host Service reference discovery: paginated keys, paginated member signatures, complete selected member, then referenced type declarations. Follow nextOffset with offset on directories.',
      'listService',
      input => inspectHostService(input) as unknown as JsonValue,
      SERVICE_INPUT,
      SERVICE_OUTPUT,
    ),
    registration(
      'Event',
      'Host Event reference discovery: paginated names, complete selected listener, then referenced type declarations. Follow nextOffset with offset on the directory.',
      'listEvents',
      input => inspectHostEvent(input) as unknown as JsonValue,
      EVENT_INPUT,
      EVENT_OUTPUT,
    ),
    registration('Builtin', 'Plain-JavaScript symbols available to a dynamic Host half.', 'listBuiltins', () => ({
      builtins: HOST_BUILTIN_INSPECTION,
      referencedTypes: [],
    } as unknown as JsonValue)),
    {
      manifest: {
        id: 'Tool',
        description: 'Tools visible to the requesting Agent, including scoped and dynamic registrations.',
        methods: [{
          name: 'listTools',
          description: 'List visible Tool names, at most 20 per page. Follow nextOffset with input.offset; select input.name for one complete original Tool description and parameter schema.',
          inputSchema: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Exact Tool name from the directory. Returns its complete description and parameter schema.' },
              offset: { type: 'integer', description: 'Nonnegative nextOffset from a directory page. Omit when selecting a Tool name.' },
            },
            additionalProperties: false,
          },
          outputSchema: ANY_OUTPUT,
        }],
      },
      query(method, input, context) {
        if (method !== 'listTools') throw new Error(`unknown Tool inspect method "${method}"`)
        const name = readExact(input, 'name'), offset = referenceOffset(input)
        if (name !== undefined && offset !== undefined) throw new Error('offset is for the Tool directory; omit it for an exact name.')
        const tools = ctx.tools.schemas(context.agent)
        if (name !== undefined) {
          const tool = tools.find(row => row.name === name)
          if (tool === undefined) throw new Error('No Tool with that name is visible to this Agent. Omit name to browse the current directory.')
          return Promise.resolve({ mode: 'tool', tools: [tool] } as unknown as JsonValue)
        }
        const { items, ...page } = referencePage(tools, offset)
        return Promise.resolve({ mode: 'catalog', tools: items.map(row => ({ name: row.name })), ...page,
          note: 'Names only. Follow nextOffset with offset, or select name for the complete original Tool description and parameter schema. Tool visibility follows the requesting Agent.' })
      },
    },
  ]
}

function registration(
  id: string,
  description: string,
  method: string,
  query: (input: JsonValue | undefined) => JsonValue | Promise<JsonValue>,
  inputSchema: JsonValue = EMPTY_INPUT,
  outputSchema: JsonValue = ANY_OUTPUT,
): HostCordisInspectProviderRegistration {
  return {
    manifest: {
      id,
      description,
      methods: [{
        name: method,
        description,
        inputSchema,
        outputSchema,
      }],
    },
    async query(requested, input) {
      if (requested !== method) throw new Error(`unknown ${id} inspect method "${requested}"`)
      return await query(input)
    },
  }
}

function referenceOffset(input: JsonValue | undefined): number | undefined {
  const offset = input && typeof input === 'object' && !Array.isArray(input) ? input.offset : undefined
  if (offset !== undefined && (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0)) throw new Error('offset must be a nonnegative integer from a directory page.')
  return offset as number | undefined
}

function referencePage<T>(items: readonly T[], offset = 0) {
  const page = items.slice(offset, offset + 20)
  return { items: page, total: items.length, offset,
    ...(offset + page.length < items.length ? { nextOffset: offset + page.length } : {}) }
}

function inspectHostService(input: JsonValue | undefined): object {
  const key = readExact(input, 'service'), member = readExact(input, 'member'), type = readExact(input, 'type')
  const offset = referenceOffset(input)
  if (member !== undefined && key === undefined) throw new Error('member requires service. Query the Service directory first.')
  if (type !== undefined && (key === undefined || member === undefined)) throw new Error('type requires service and member. Query the exact member for type names.')
  if (member !== undefined && offset !== undefined) throw new Error('offset is for directories; omit it for an exact member or type.')
  if (key === undefined) {
    const { items, ...page } = referencePage(SERVICE_API, offset)
    return { mode: 'catalog', services: items.map(row => ({ key: row.key })), ...page,
      note: 'Reference keys only. Follow nextOffset with offset, or select service for member signatures; then select member and type for complete documentation. Check RoveRuntime.services for live availability.' }
  }
  const entry = SERVICE_API.find(row => row.key === key)
  if (entry === undefined) throw new Error('No catalogued Service with that key. Omit service to browse exact keys.')
  const methods = member === undefined ? entry.methods : entry.methods.filter(row => row.signature === member)
  if (member !== undefined && methods.length === 0) throw new Error('No member with that signature. Query this service without member or type to list signatures.')
  const original = queryServiceApi(key, [{ ...entry, methods }]) as { service: Record<string, JsonValue>; referencedTypes: Array<{ name: string; declaration: string }> }
  if (member === undefined) {
    const { items, ...page } = referencePage(methods, offset)
    return { mode: 'service', service: { ...original.service, methods: items.map(row => ({ signature: row.signature })) }, ...page,
      note: 'Follow nextOffset with offset, or select an exact returned member signature for its complete documentation and type names.' }
  }
  if (type === undefined) return { mode: 'service', service: original.service,
    typeNames: [...new Set(original.referencedTypes.map(row => row.name))],
    note: 'Complete member documentation. Add a returned type name to read all of its referenced declarations.' }
  const referencedTypes = original.referencedTypes.filter(row => row.name === type)
  if (!referencedTypes.length) throw new Error('No referenced type with that name. Query this member without type to list exact names.')
  return { mode: 'type', service: { key }, member, referencedTypes }
}

function inspectHostEvent(input: JsonValue | undefined): object {
  const name = readExact(input, 'event'), type = readExact(input, 'type'), offset = referenceOffset(input)
  if (type !== undefined && name === undefined) throw new Error('type requires event. Query an exact event for type names.')
  if (name !== undefined && offset !== undefined) throw new Error('offset is for the Event directory; omit it for an exact event or type.')
  if (name === undefined) {
    const { items, ...page } = referencePage(HOST_EVENTS, offset)
    return { mode: 'catalog', events: items.map(row => ({ name: row.name, mode: row.mode })), ...page,
      note: 'Reference names only. Follow nextOffset with offset, or select event for the complete listener contract and referenced type names.' }
  }
  const original = queryEventApi(name, HOST_EVENTS) as { event: Record<string, JsonValue>; referencedTypes: Array<{ name: string; declaration: string }> }
  if (type === undefined) return { mode: 'event', event: original.event,
    typeNames: [...new Set(original.referencedTypes.map(row => row.name))],
    note: 'Complete listener documentation. Add a returned type name to read all of its referenced declarations.' }
  const referencedTypes = original.referencedTypes.filter(row => row.name === type)
  if (!referencedTypes.length) throw new Error('No referenced type with that name. Query this event without type to list exact names.')
  return { mode: 'type', event: { name }, referencedTypes }
}

function readExact(input: JsonValue | undefined, field: string): string | undefined {
  if (input === undefined || input === null || Array.isArray(input) || typeof input !== 'object') return undefined
  const value = input[field]
  return typeof value === 'string' ? value : undefined
}
