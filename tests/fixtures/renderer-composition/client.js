window.__ModuleLoader__.load({
  id: '@rove-example/renderer-composition',
  factory(require) {
    const React = require('react')
    const { createRoot } = require('react-dom/client')
    return { apply(ctx) {
      // This fixture's controls deliberately outlive the service under test.
      const controls = document.createElement('aside')
      controls.setAttribute('aria-label', 'Renderer plugin controls')
      Object.assign(controls.style, { position: 'fixed', bottom: '0', right: '0', zIndex: '1000', background: '#ddd', color: '#111', padding: '8px' })
      const report = document.createElement('p')
      report.setAttribute('role', 'status')
      report.textContent = 'Renderer ready'
      let alternate
      const buttons = []
      async function change(mode) {
        for (const button of buttons) button.disabled = true
        try {
          const entry = [...ctx.loader.entries()].find(row => row.options.name === '@deepseek-ai/dsh-client-ui-renderer')
          if (!entry) throw new Error('Original renderer entry missing')
          await alternate?.dispose(); alternate = undefined
          await entry.update({ disabled: mode !== 'original' })
          await ctx.loader.await()
          if (mode === 'alternate') {
            alternate = ctx.plugin({ name: 'alternative-renderer', apply(scope) {
              scope.provide('uiRenderer', { mount(container) {
                const root = createRoot(container)
                function Alternative() {
                  const [count, setCount] = React.useState(0)
                  return React.createElement('main', { 'aria-label': 'Alternative renderer' },
                    React.createElement('h1', null, 'Alternative renderer'),
                    React.createElement('button', { onClick: () => setCount(count + 1) }, 'Renderer clicks: ' + count))
                }
                root.render(React.createElement(Alternative))
                return () => root.unmount()
              } })
            } })
            await alternate
            await ctx.loader.await()
          }
          report.textContent = 'Renderer: ' + mode
          controls.dataset.state = JSON.stringify({
            mode,
            entries: [...ctx.loader.entries()].map(row => ({ name: row.options.name, state: row.fiber?.state })),
            root: ctx.get('slots')?.entries('root').length,
            failures: await Promise.all([...ctx.registry.values()].flatMap(runtime => runtime.fibers).filter(fiber => fiber.state === 3).map(async fiber => {
              try { await fiber.await(); return null } catch (error) { return String(error) }
            })),
          })
        } catch (error) { report.textContent = String(error) }
        finally { for (const button of buttons) button.disabled = false }
      }
      for (const mode of ['disabled', 'alternate', 'original']) {
        const button = document.createElement('button')
        button.textContent = 'Use ' + mode + ' renderer'
        button.onclick = () => void change(mode)
        buttons.push(button)
        controls.append(button)
      }
      controls.append(report)
      document.body.append(controls)
      ctx.effect(() => () => controls.remove())
    } }
  },
})
