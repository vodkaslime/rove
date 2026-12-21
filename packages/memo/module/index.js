return { inject: ['workspace', 'session', 'roveMemos'], async apply(ctx) {
  const info = await ctx.roveMemos.open(ctx.workspace.rootDir);
  ctx.effect(() => () => ctx.roveMemos.close(info.lease));
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { return { ok: true, value: await action(args) }; }
    catch (error) { return { ok: false, code: error.code || 'storage', message: error.message || String(error), ...(error.current ? { current: error.current } : {}) }; }
  }));
  handle('info', () => ({ ...info, sessionId: ctx.session.sessionId, workspaceId: ctx.get('workspaceRegistry')?.list().find(item => item.path === info.root)?.id, snapshot: ctx.roveMemos.snapshot(info.lease) }));
  handle('snapshot', () => ctx.roveMemos.snapshot(info.lease));
  handle('watch', args => ctx.roveMemos.watch(info.lease, args.generation, args.revision));
  handle('reminders', () => ctx.roveMemos.reminders(info.lease));
  handle('attachment', async args => ({ data: (await ctx.roveMemos.readAttachment(info.lease, args)).toString('base64') }));
  handle('export', args => ctx.roveMemos.export(info.lease, args.ids));
  handle('import', args => ctx.roveMemos.import(info.lease, args));
  for (const method of ['create', 'update', 'patch', 'delete', 'restore', 'dismiss', 'archive', 'unarchive', 'snooze']) handle(method, args => ctx.roveMemos.mutate(info.lease, method, args));
} };
