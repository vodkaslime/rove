return { inject: ['workspace'], apply(ctx) {
  ctx.effect(() => harness.handle('info', () => ({ root: ctx.workspace.rootDir })))
} }
