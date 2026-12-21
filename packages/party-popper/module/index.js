return { inject: ['workspace', 'workspaceRegistry', 'settings'], apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspace = ctx.workspaceRegistry.list().find(item => item.path === root);
  if (!workspace) throw new Error('The workspace is not registered.');
  const namespace = 'rove-party-popper-' + workspace.id;
  ctx.settings.register(namespace, Schema.object({
    enterTrigger: Schema.union(['all', 'terminal', 'off']).default('all'),
    intensity: Schema.union(['light', 'medium', 'celebration']).default('medium'),
    palette: Schema.union(['classic', 'neon', 'pastel', 'metallic', 'jewel', 'monochrome']).default('classic'),
  }));
  ctx.effect(() => harness.handle('info', () => ({ namespace, root })));
} };
