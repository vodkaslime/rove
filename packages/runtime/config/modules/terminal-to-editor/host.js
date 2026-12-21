return { inject: ['workspace', 'workspaceRegistry', 'terminal', 'cordisInspect'], apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspaceId = ctx.workspaceRegistry.list().find(item => item.path === root)?.id;
  let live = true;
  ctx.effect(() => () => { live = false; });
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { return { ok: true, value: await action(args) }; }
    catch (error) { return { ok: false, message: String(error.message || error) }; }
  }));
  const filters = () => ctx.cordisInspect.list().filter(item => item.platform === 'host' && item.id.startsWith('roveOutputFilter-')).flatMap(item => {
    const provider = ctx.get(item.id);
    return provider?.apiVersion === 1 && provider.workspaceRoot === root ? [{ key: item.id, name: provider.name }] : [];
  });
  const terminal = id => {
    if (!ctx.terminal.listSessions(root).some(item => item.id === id)) throw new Error('Choose an available terminal from this workspace.');
    return id;
  };
  handle('list', () => ({ root, workspaceId, terminals: ctx.terminal.listSessions(root), filters: filters() }));
  handle('commands', args => ctx.terminal.listCommands(terminal(args.terminalId)));
  handle('read', async args => {
    const id = terminal(args.terminalId);
    const provider = args.filterKey ? ctx.get(args.filterKey) : undefined;
    if (args.filterKey && !filters().some(row => row.key === args.filterKey)) throw new Error('The selected output filter is unavailable.');
    if (args.filterInstanceId && provider?.instanceId !== args.filterInstanceId) throw new Error('The output filter changed. Preview again.');
    const capture = await ctx.terminal.readCommand(id, args.commandId);
    if (!live) throw new Error('The output module stopped.');
    if (args.filterKey && ctx.get(args.filterKey)?.instanceId !== provider.instanceId) throw new Error('The output filter changed. Preview again.');
    const result = provider?.transform(capture.text);
    return { capture, text: result ? result.lines.map(line => line.text).join('\n') : capture.text,
      truncated: capture.truncated || !!result?.truncated,
      ...(provider ? { filter: { key: args.filterKey, name: provider.name, instanceId: provider.instanceId } } : {}) };
  });
} };
