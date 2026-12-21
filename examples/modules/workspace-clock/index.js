return {
  inject: ['moduleViews', 'timer'],
  apply(ctx) {
    ctx.effect(() => {
      const update = () => ctx.moduleViews.publish({
        module: 'workspace-clock',
        title: 'Workspace clock',
        text: 'This view belongs to a local Cordis Fiber.',
        values: { 'Local time': new Date().toLocaleTimeString() },
      })
      update()
      const dispose = ctx.interval(update, 1000)
      return () => {
        dispose()
        ctx.moduleViews.remove('workspace-clock')
      }
    })
  },
}
