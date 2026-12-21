/** Keep the original Host reference catalogs readable through their existing providers. */
export function adaptHostReferenceInspection(name, local, source) {
  if (name !== '@deepseek-ai/dsh-tool-cordis'
    || !['src/providers.ts', 'lib/types/providers.js', 'lib/index.js'].includes(local)) return source
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? source.split(pattern).length - 1 : [...source.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Missing Host reference inspection integration in ${local}: ${pattern} (${count})`)
    source = source.replace(pattern, replacement)
  }
  const typed = local.endsWith('.ts')
  if (local !== 'lib/index.js') replace('{ EVENT_API, queryEventApi, queryServiceApi }', '{ EVENT_API, SERVICE_API, queryEventApi, queryServiceApi }')
  replace(/const SERVICE_INPUT = exactInput\(['"]service['"], ['"]Exact Service key\. Omit it for the compact Service and method-signature directory\.['"]\);?/g, `const SERVICE_INPUT = {
  type: 'object',
  properties: {
    service: { type: 'string', description: 'Exact Service key. Omit it for a paginated key directory.' },
    member: { type: 'string', description: 'Exact returned member signature. Requires service; returns complete member documentation and referenced type names.' },
    type: { type: 'string', description: 'Exact returned type name. Requires service and member; returns all matching complete declarations.' },
    offset: { type: 'integer', description: 'Nonnegative nextOffset from a Service or member directory. Omit for exact member and type queries.' },
  },
  additionalProperties: false,
}${typed ? ' as const' : ''};`)
  replace(/const EVENT_INPUT = exactInput\(['"]event['"], ['"]Exact Event name\. Omit it for the compact Event and listener-signature directory\.['"]\);?/g, `const EVENT_INPUT = {
  type: 'object',
  properties: {
    event: { type: 'string', description: 'Exact Event name. Omit it for a paginated name directory.' },
    type: { type: 'string', description: 'Exact type name returned by the event query; returns all matching complete declarations.' },
    offset: { type: 'integer', description: 'Nonnegative nextOffset from the Event directory. Omit when selecting an event.' },
  },
  additionalProperties: false,
}${typed ? ' as const' : ''};`)
  replace('Compact Service directory, or one exact Service contract with only its referenced type declarations.',
    'Paginated Service keys or member signatures, complete selected member documentation and type names, or complete selected type declarations. Reference documentation does not establish live service availability.')
  replace('Compact Event directory, or one exact Event contract with only its referenced type declarations.',
    'Paginated Event names, one complete listener contract with type names, or complete selected type declarations. Reference documentation does not establish a live publisher.')
  replace('Progressive Host Service discovery: compact capability/signature directory, then one exact coding contract.',
    'Host Service reference discovery: paginated keys, paginated member signatures, complete selected member, then referenced type declarations. Follow nextOffset with offset on directories.')
  replace('Progressive Host Event discovery: compact listener directory, then one exact event contract.',
    'Host Event reference discovery: paginated names, complete selected listener, then referenced type declarations. Follow nextOffset with offset on the directory.')
  replace(/queryServiceApi\(readExact\(input, ['"]service['"]\)\)/g, 'inspectHostService(input)')
  replace(/queryEventApi\(readExact\(input, ['"]event['"]\), HOST_EVENTS\)/g, 'inspectHostEvent(input)')
  replace(/description: ['"]Return every Tool schema currently callable by this Agent\.['"],\s*inputSchema: EMPTY_INPUT,/g, `description: 'List visible Tool names, at most 20 per page. Follow nextOffset with input.offset; select input.name for one complete original Tool description and parameter schema.',
          inputSchema: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Exact Tool name from the directory. Returns its complete description and parameter schema.' },
              offset: { type: 'integer', description: 'Nonnegative nextOffset from a directory page. Omit when selecting a Tool name.' },
            },
            additionalProperties: false,
          },`)
  replace(/query\(method, _input, context\)/g, 'query(method, input, context)')
  replace(/return Promise\.resolve\(\{\s*tools: ctx\.tools\.schemas\(context\.agent\)\s*\}(?: as unknown as JsonValue)?\);?/g, `const name = readExact(input, 'name'), offset = referenceOffset(input)
        if (name !== undefined && offset !== undefined) throw new Error('offset is for the Tool directory; omit it for an exact name.')
        const tools = ctx.tools.schemas(context.agent)
        if (name !== undefined) {
          const tool = tools.find(row => row.name === name)
          if (tool === undefined) throw new Error('No Tool with that name is visible to this Agent. Omit name to browse the current directory.')
          return Promise.resolve({ mode: 'tool', tools: [tool] }${typed ? ' as unknown as JsonValue' : ''})
        }
        const { items, ...page } = referencePage(tools, offset)
        return Promise.resolve({ mode: 'catalog', tools: items.map(row => ({ name: row.name })), ...page,
          note: 'Names only. Follow nextOffset with offset, or select name for the complete original Tool description and parameter schema. Tool visibility follows the requesting Agent.' })`)
  // Replace the now-unused exactInput helper, retaining the original input reader.
  replace(/function exactInput\([\s\S]*?\n}\n/g, `function referenceOffset(input${typed ? ': JsonValue | undefined' : ''})${typed ? ': number | undefined' : ''} {
  const offset = input && typeof input === 'object' && !Array.isArray(input) ? input.offset : undefined
  if (offset !== undefined && (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0)) throw new Error('offset must be a nonnegative integer from a directory page.')
  return offset${typed ? ' as number | undefined' : ''}
}

function referencePage${typed ? '<T>' : ''}(items${typed ? ': readonly T[]' : ''}, offset = 0) {
  const page = items.slice(offset, offset + 20)
  return { items: page, total: items.length, offset,
    ...(offset + page.length < items.length ? { nextOffset: offset + page.length } : {}) }
}

function inspectHostService(input${typed ? ': JsonValue | undefined' : ''})${typed ? ': object' : ''} {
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
  const original = queryServiceApi(key, [{ ...entry, methods }])${typed ? ' as { service: Record<string, JsonValue>; referencedTypes: Array<{ name: string; declaration: string }> }' : ''}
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

function inspectHostEvent(input${typed ? ': JsonValue | undefined' : ''})${typed ? ': object' : ''} {
  const name = readExact(input, 'event'), type = readExact(input, 'type'), offset = referenceOffset(input)
  if (type !== undefined && name === undefined) throw new Error('type requires event. Query an exact event for type names.')
  if (name !== undefined && offset !== undefined) throw new Error('offset is for the Event directory; omit it for an exact event or type.')
  if (name === undefined) {
    const { items, ...page } = referencePage(HOST_EVENTS, offset)
    return { mode: 'catalog', events: items.map(row => ({ name: row.name, mode: row.mode })), ...page,
      note: 'Reference names only. Follow nextOffset with offset, or select event for the complete listener contract and referenced type names.' }
  }
  const original = queryEventApi(name, HOST_EVENTS)${typed ? ' as { event: Record<string, JsonValue>; referencedTypes: Array<{ name: string; declaration: string }> }' : ''}
  if (type === undefined) return { mode: 'event', event: original.event,
    typeNames: [...new Set(original.referencedTypes.map(row => row.name))],
    note: 'Complete listener documentation. Add a returned type name to read all of its referenced declarations.' }
  const referencedTypes = original.referencedTypes.filter(row => row.name === type)
  if (!referencedTypes.length) throw new Error('No referenced type with that name. Query this event without type to list exact names.')
  return { mode: 'type', event: { name }, referencedTypes }
}
`)
  return source
}
