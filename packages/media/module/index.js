return { inject: ['sessions', 'roveMedia'], apply(ctx) {
  let opening, info, live = true;
  // Dynamic RPC is Host-scoped. The Client supplies its original Session
  // selection once; never infer ownership from the Host's last active window.
  const ready = args => {
    if (!live) throw new Error('Media player has stopped.');
    if (!opening) {
      const sessionId = args?.sessionId;
      if (typeof sessionId !== 'string') throw new Error('Choose an owning conversation.');
      const root = ctx.sessions.get(sessionId)?.header.cwd;
      if (!root) throw new Error('The owning conversation has no workspace directory.');
      const workspaceId = ctx.get('workspaceRegistry')?.list().find(item => item.path === root)?.id;
      opening = ctx.roveMedia.open(root).then(value => info = { ...value, sessionId, ...(workspaceId ? { workspaceId } : {}) });
    }
    return opening;
  };
  ctx.effect(() => async () => { live = false; if (opening) { const value = await opening; await ctx.roveMedia.close(value.lease); } });
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { return { ok: true, value: await action(args) }; }
    catch (error) { return { ok: false, message: error.message || String(error) }; }
  }));
  handle('info', async args => { const value = await ready(args); return { ...value, snapshot: ctx.roveMedia.snapshot(value.lease) }; });
  handle('snapshot', () => ctx.roveMedia.snapshot(info.lease));
  for (const method of ['add', 'queue', 'select', 'checkpoint', 'bookmark', 'subtitle', 'removeSubtitle', 'configure', 'attach', 'report', 'poll', 'command']) handle(method, args => ctx.roveMedia[method](info.lease, args));
  handle('detach', args => { ctx.roveMedia.detach(info.lease, args.id); return null; });
} };
