return { inject: ['terminal', 'workspace', 'cordisInspect'], apply(ctx) {
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { return { ok: true, value: await action(args) }; }
    catch (error) { return { ok: false, message: String(error.message || error) }; }
  }));
  const root = ctx.workspace.rootDir;
  let live = true;
  ctx.effect(() => () => { live = false; });
  const list = () => {
    const filters = ctx.cordisInspect.list().filter(item => item.platform === 'host' && item.id.startsWith('roveOutputFilter-'))
      .flatMap(item => {
        const value = ctx.get(item.id);
        return value && value.apiVersion === 1 && value.workspaceRoot === root ? [{ key: item.id, name: value.name }] : [];
      });
    return { terminals: ctx.terminal.listSessions(root), filters };
  };
  const selected = id => {
    if (typeof id !== 'string' || !ctx.terminal.listSessions(root).some(item => item.id === id)) throw new Error('Choose an available terminal from this workspace.');
    return id;
  };
  handle('list', list);
  handle('commands', async args => {
    const commands = await ctx.terminal.listCommands(selected(args.terminalId));
    if (!live) throw new Error('The output inspector stopped.');
    return commands;
  });
  handle('read', async args => {
    const terminalId = selected(args.terminalId);
    const allowed = list().filters.some(item => item.key === args.filterKey);
    if (!allowed) throw new Error('Choose an enabled output filter from this workspace.');
    const filter = ctx.get(args.filterKey);
    const capture = await ctx.terminal.readCommand(terminalId, args.commandId);
    if (!live) throw new Error('The output inspector stopped.');
    if (ctx.get(args.filterKey)?.instanceId !== filter.instanceId) throw new Error('The filter changed while reading. Refresh to use the current filter.');
    // Recheck availability after the asynchronous read; never retain a stopped provider.
    const current = ctx.get(args.filterKey);
    if (!current || current.workspaceRoot !== root) throw new Error('The filter is no longer available.');
    const result = current.transform(capture.text);
    return { capture, result, filter: { key: args.filterKey, name: current.name } };
  });
} };
