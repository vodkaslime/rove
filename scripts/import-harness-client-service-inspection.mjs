/** Expose original Client contracts one member or declaration at a time. */
export function adaptClientServiceInspection(name, local, source) {
  if (name !== '@deepseek-ai/dsh-cordis-client-runner'
    || !['src/client/providers.ts', 'lib/types/client/providers.js', 'lib/client.js'].includes(local)) return source
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? source.split(pattern).length - 1 : [...source.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Missing Client Service inspection integration in ${local}: ${pattern} (${count})`)
    source = source.replace(pattern, replacement)
  }
  const typed = local.endsWith('.ts')
  if (local !== 'lib/client.js') replace('{ queryEventApi, queryServiceApi }', '{ queryEventApi, queryServiceApi, SERVICE_API }')
  replace(/const SERVICE_INPUT = exactInput\(['"]service['"], ['"]Exact Service key\. Omit it for the compact Service and method-signature directory\.['"]\);?/g,
    `const SERVICE_INPUT = {
  type: 'object',
  properties: {
    service: { type: 'string', description: 'Exact Service key. Omit all selectors for the original directory.' },
    member: { type: 'string', description: 'Exact returned member signature. Requires service; returns full member documentation and referenced type names.' },
    type: { type: 'string', description: 'Exact returned type name. Requires service and member; returns every matching declaration.' },
  },
  additionalProperties: false,
}${typed ? ' as const' : ''};`)
  replace('Compact Service directory, or one exact Service contract with only its referenced type declarations.',
    'Service and member-signature directories, complete member documentation with type names, or a selected complete type declaration. Missing and invalid selectors return navigation notes.')
  replace('Progressive Client Service discovery: compact capability/signature directory, then one exact coding contract.',
    'Progressive Client Service discovery: directory, exact service member signatures, exact member documentation and type names, then an exact type declaration.')
  replace(/queryServiceApi\(readExact\(input, ['"]service['"]\)\)/g, 'inspectClientService(input)')
  replace('function exactInput(', `function inspectClientService(input${typed ? ': JsonValue | undefined' : ''})${typed ? ': object' : ''} {
  const key = readExact(input, 'service')
  const member = readExact(input, 'member')
  const type = readExact(input, 'type')
  if ((member !== undefined && key === undefined) || (type !== undefined && (key === undefined || member === undefined))) {
    return { mode: 'invalid', note: 'Query a service first, then use an exact returned member signature and type name.' }
  }
  if (key === undefined) return queryServiceApi()
  const entry = SERVICE_API.find(row => row.key === key)
  if (entry === undefined) return { mode: 'missing', note: 'No catalogued Service with that key. Omit all selectors to list Service keys.' }
  const methods = member === undefined ? entry.methods : entry.methods.filter(row => row.signature === member)
  if (member !== undefined && methods.length === 0) return { mode: 'missing', note: 'No member with that signature. Query this service without member or type to list exact signatures.' }
  const original = queryServiceApi(key, [{ ...entry, methods }])${typed ? ' as { service: Record<string, JsonValue>; referencedTypes: Array<{ name: string; declaration: string }> }' : ''}
  if (member === undefined) return {
    mode: 'service',
    service: { ...original.service, methods: methods.map(row => ({ signature: row.signature })) },
  }
  if (type === undefined) return {
    mode: 'service', service: original.service,
    typeNames: [...new Set(original.referencedTypes.map(row => row.name))],
  }
  const referencedTypes = original.referencedTypes.filter(row => row.name === type)
  if (referencedTypes.length === 0) return { mode: 'missing', note: 'No referenced type with that name. Query this service and member without type to list exact type names.' }
  return { mode: 'service', service: original.service, referencedTypes }
}

function exactInput(`)
  return source
}
