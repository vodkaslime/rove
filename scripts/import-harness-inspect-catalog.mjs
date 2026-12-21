/** Keep the original Inspect registry discoverable within tool-result budgets. */
export function adaptInspectCatalog(name, local, source) {
  if (name !== '@deepseek-ai/dsh-tool-cordis') return source
  const replace = (pattern, replacement) => {
    const count = typeof pattern === 'string' ? source.split(pattern).length - 1 : [...source.matchAll(pattern)].length
    if (count !== 1) throw new Error(`Missing Inspect catalog integration in ${local}: ${pattern} (${count})`)
    source = source.replace(pattern, replacement)
  }
  if (['src/prompt.ts', 'lib/types/prompt.js', 'lib/index.js'].includes(local)) {
    replace('1. cordis_inspect_list: discover the current Host and Client Providers and their read-only query methods.',
      '1. cordis_inspect_list: browse current Host and Client provider/method names; follow nextOffset with offset. Then supply platform, provider and method to read that method\'s complete description and input/output schemas. These selectors belong to cordis_inspect_list; pass the described input object to cordis_inspect_query.')
  }
  if (!['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) return source
  const typed = local.endsWith('.ts')
  replace(/name: ['"]cordis_inspect_list['"],[\s\S]*?presentCall: presentInspectListCall,?/g, `name: 'cordis_inspect_list',
    description: 'Discover the current Host and connected Client Inspect providers. Without method, return a directory of provider IDs and method names, at most 20 methods per page; follow nextOffset with offset. Optionally filter by platform, or platform and provider. Supply platform, provider and method together to read one complete method description and its input/output schemas. Use that inputSchema to construct cordis_inspect_query.input; an Inspect method is a read-only query, not a business Service. Read the exact method before querying it.',
    parameters: {
      platform: { type: 'string', enum: ['host', 'client'], description: 'Filter providers by their runtime platform.' },
      provider: { type: 'string', description: 'Exact provider ID from the directory. Requires platform.' },
      method: { type: 'string', description: 'Exact method name from the directory. Requires platform and provider; returns full schemas.' },
      offset: { type: 'integer', description: 'Nonnegative nextOffset from a previous directory page. Omit when selecting an exact method.' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    execute(args, _exec)${typed ? ': Promise<JsonValue>' : ''} {
      if (args.provider !== undefined && args.platform === undefined) throw new Error('provider requires platform. Omit selectors to browse the current directory.')
      if (args.method !== undefined && (args.platform === undefined || args.provider === undefined)) throw new Error('method requires platform and provider from the directory.')
      const offset = args.offset ?? 0
      if (offset < 0) throw new Error('offset must be nonnegative.')
      if (args.method !== undefined && args.offset !== undefined) throw new Error('offset is for directory pages; omit it when selecting a method.')
      const providers = ctx.cordisInspect.list().filter(provider =>
        (args.platform === undefined || provider.platform === args.platform)
        && (args.provider === undefined || provider.id === args.provider))
      if (args.provider !== undefined && providers.length === 0) throw new Error('Inspect provider is not registered. Refresh the directory without provider or method.')
      if (args.method !== undefined) {
        const provider = providers[0]!
        const method = provider.methods.find(method => method.name === args.method)
        if (method === undefined) throw new Error('Inspect method is not registered. Omit method to browse this provider.')
        return Promise.resolve({ mode: 'method', providers: [{ ...provider, methods: [method] }],
          note: 'Use this method inputSchema to construct cordis_inspect_query.input.' }${typed ? ' as unknown as JsonValue' : ''})
      }
      const methods = providers.flatMap(provider => provider.methods.map(method => ({ provider, method })))
      const page = methods.slice(offset, offset + 20)
      const directory = providers.flatMap(provider => {
        const names = page.filter(row => row.provider === provider).map(row => ({ name: row.method.name }))
        return names.length ? [{ platform: provider.platform, id: provider.id, methods: names }] : []
      })
      return Promise.resolve({ mode: 'directory', providers: directory, totalMethods: methods.length,
        offset, ...(offset + page.length < methods.length ? { nextOffset: offset + page.length } : {}),
        note: 'Names only. Call cordis_inspect_list with platform, provider and method for the complete description and input/output schemas; pass the described input to cordis_inspect_query.input. Follow nextOffset with offset to continue this directory.' }${typed ? ' as unknown as JsonValue' : ''})
    },
    presentCall: args => args.method === undefined ? presentInspectListCall() : {
      card: 'generic', kind: 'read',
      title: 'Inspect Cordis ' + args.platform + ' ' + args.provider + '.' + args.method + ' schema',
    },`.replace('providers[0]!', typed ? 'providers[0]!' : 'providers[0]'))
  return source
}
