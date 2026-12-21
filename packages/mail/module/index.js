return { inject: ['workspace', 'session', 'roveMail'], async apply(ctx) {
  const info = await ctx.roveMail.open(ctx.workspace.rootDir);
  ctx.effect(() => () => ctx.roveMail.close(info.lease));
  const jsonValue = value => {
    if (value === undefined) return null;
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.map(jsonValue);
    if (typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, jsonValue(item)]));
    return String(value);
  };
  const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
    try { return { ok: true, value: jsonValue(await action(args || {})) }; }
    catch (error) { return { ok: false, code: error.code || 'mail', message: error.message || String(error) }; }
  }));
  handle('info', () => ({ ...info, sessionId: ctx.session.sessionId, workspaceId: ctx.get('workspaceRegistry')?.list().find(item => item.path === info.root)?.id, snapshot: ctx.roveMail.snapshot(info.lease) }));
  handle('snapshot', () => ctx.roveMail.snapshot(info.lease));
  handle('folders', args => ctx.roveMail.folders(info.lease, args.accountId));
  handle('configure', args => ctx.roveMail.configure(info.lease, args));
  handle('oauthBegin', args => ctx.roveMail.oauthBegin(info.lease, args));
  handle('oauthComplete', args => ctx.roveMail.oauthComplete(info.lease, args.state));
  handle('oauthCancel', args => ctx.roveMail.oauthCancel(info.lease, args.state));
  handle('patch', args => ctx.roveMail.patch(info.lease, args));
  handle('remove', args => ctx.roveMail.remove(info.lease, args.accountId));
  handle('search', args => ctx.roveMail.search(info.lease, args));
  handle('readThread', args => ctx.roveMail.readThread(info.lease, args));
  handle('attachments', args => ctx.roveMail.attachments(info.lease, args));
  handle('attachment', async args => { const result = await ctx.roveMail.attachment(info.lease, args.accountId, args.attachment); return { filename: result.filename, mimeType: result.mimeType, data: Buffer.from(result.data).toString('base64') }; });
  handle('draftCreate', args => ctx.roveMail.draft(info.lease, 'create', args));
  handle('draftUpdate', args => ctx.roveMail.draft(info.lease, 'update', args));
  handle('send', args => ctx.roveMail.send(info.lease, args));
  handle('markRead', args => ctx.roveMail.markRead(info.lease, args));
  handle('archive', args => ctx.roveMail.archive(info.lease, args));
  handle('move', args => ctx.roveMail.move(info.lease, args));
  handle('label', args => ctx.roveMail.label(info.lease, args));
} };
