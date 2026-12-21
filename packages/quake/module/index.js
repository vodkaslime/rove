return { inject: ['workspace', 'workspaceRegistry', 'settings'], apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspace = ctx.workspaceRegistry.list().find(item => item.path === root);
  if (!workspace) throw new Error('The workspace is not registered.');
  const namespace = 'rove-quake-' + workspace.id;
  ctx.settings.register(namespace, Schema.object({
    enterTrigger: Schema.union(['all', 'terminal', 'off']).default('all'),
    scope: Schema.union(['app', 'pane']).default('app'),
    strength: Schema.union(['light', 'medium', 'strong']).default('medium'),
  }));
  ctx.effect(() => harness.handle('info', () => ({ namespace, root })));
} };
