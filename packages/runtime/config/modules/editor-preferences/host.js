return { inject: ['workspace', 'workspaceRegistry'], apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspaceId = ctx.workspaceRegistry.list().find(item => item.path === root)?.id;
  ctx.effect(() => harness.handle('info', () => ({ root, workspaceId })));
} };
