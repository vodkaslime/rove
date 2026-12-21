return { inject: ['settings', 'workspace', 'cordisInspect'], apply(ctx) {
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { return { ok: true, value: await action(args) }; }
    catch (error) { return { ok: false, message: String(error.message || error) }; }
  }));
  const root = ctx.workspace.rootDir;
  let hash = 2166136261;
  for (const char of root) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const suffix = (hash >>> 0).toString(16) + '-' + moduleName;
  const namespace = 'rove-filter-' + suffix;
  const service = 'roveOutputFilter-' + suffix;
  const scope = ctx.settings.register(namespace, Schema.object({
    contains: Schema.string().max(256).default(''),
    excludes: Schema.string().max(256).default(''),
    caseSensitive: Schema.boolean().default(false),
    limit: Schema.number().step(1).min(1).max(1000).default(200),
  }));
  const transform = text => {
    if (typeof text !== 'string' || text.length > 131072) throw new Error('Expected at most 131072 characters.');
    const options = scope.get();
    const normalize = value => options.caseSensitive ? value : value.toLowerCase();
    const include = normalize(options.contains), exclude = normalize(options.excludes);
    const input = text.split(/\r?\n/), lines = [];
    let matched = 0;
    for (let index = 0; index < input.length; index++) {
      const value = normalize(input[index]);
      if (include && !value.includes(include) || exclude && value.includes(exclude)) continue;
      matched++;
      if (lines.length < options.limit) lines.push({ number: index + 1, text: input[index] });
    }
    return { lines, matched, total: input.length, truncated: matched > lines.length };
  };
  ctx.provide(service, { apiVersion: 1, instanceId: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2), name: moduleName, workspaceRoot: root, transform });
  ctx.effect(() => ctx.cordisInspect.register({
    manifest: { id: service, description: 'Literal line filtering in ' + root + ': ' + moduleName,
      methods: [{ name: 'contract', description: 'Read the live output-filter service contract. This does not filter data.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: {} }] },
    query() { return { service, apiVersion: 1, workspaceRoot: root,
      signature: 'transform(text: string): { lines: Array<{ number: number; text: string }>; matched: number; total: number; truncated: boolean }',
      maxCharacters: 131072, settingsNamespace: namespace, behavior: 'Literal include/exclude matching, bounded results, original line numbers. Read current settings through RoveRuntime.settings.' }; },
  }));
  const read = () => {
    const row = ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === namespace);
    if (!row) throw new Error('Filter settings are unavailable.');
    return { namespace, revision: row.revision, value: row.value, writable: ctx.settings.writable, service };
  };
  handle('read', read);
  handle('save', async args => {
    if (!Number.isSafeInteger(args.revision) || args.revision < 0) throw new Error('Reload filter settings before writing.');
    if (!args.value || Object.keys(args.value).some(key => !['contains', 'excludes', 'caseSensitive', 'limit'].includes(key))) throw new Error('Unknown filter setting.');
    await ctx.settings.update(namespace, args.value, args.revision);
    return read();
  });
  handle('preview', args => transform(args.text));
} };
