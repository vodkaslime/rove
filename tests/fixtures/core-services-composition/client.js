window.__ModuleLoader__.load({
  id: '@rove-example/core-services-composition',
  factory() {
    const packages = {
      Sessions: ['@deepseek-ai/dsh-api-session-controller', 'sessions'],
      Settings: ['@deepseek-ai/dsh-client-ui-settings', 'settingsScope'],
      Gateway: ['@deepseek-ai/dsh-api-gateway', 'remote'],
      Connection: ['@deepseek-ai/dsh-client-connection', 'connection'],
    }
    return { inject: ['modules'], apply(ctx) {
      // The test controls must remain available while their target is absent.
      const controls = document.createElement('aside')
      controls.setAttribute('aria-label', 'Core service controls')
      Object.assign(controls.style, { position: 'fixed', bottom: '0', left: '0', zIndex: '1000', background: '#eee', color: '#111', padding: '6px', maxWidth: '600px' })
      const report = document.createElement('p')
      report.setAttribute('role', 'status')
      report.textContent = 'Core services ready'
      const replacements = new Map()
      const buttons = []
      let generation = 0
      async function change(target, mode) {
        for (const button of buttons) button.disabled = true
        try {
          const [name, service] = packages[target]
          const original = await ctx.modules.import(name)
          const entry = [...ctx.loader.entries()].find(row => row.options.name === name)
          if (!entry) throw new Error('Missing original entry: ' + name)
          await replacements.get(target)?.dispose()
          replacements.delete(target)
          await entry.update({ disabled: mode !== 'original' })
          await ctx.loader.await()
          if (mode === 'alternate') {
            // Compose the published original implementation under another
            // plugin owner, retaining its dependencies and disposal rules.
            const fiber = ctx.plugin({ name: 'alternative-' + target.toLowerCase(), inject: original.inject, async apply(scope) {
              await original.apply(scope)
              generation++
            } })
            replacements.set(target, fiber)
            await fiber
            await ctx.loader.await()
          }
          controls.dataset.state = JSON.stringify({
            target, mode, generation, available: Boolean(ctx.get(service)),
            failures: await Promise.all([...ctx.registry.values()].flatMap(runtime => runtime.fibers).filter(fiber => fiber.state === 3).map(async fiber => {
              try { await fiber.await(); return null } catch (error) { return String(error) }
            })),
          })
          report.textContent = target + ': ' + mode
        } catch (error) { report.textContent = String(error) }
        finally { for (const button of buttons) button.disabled = false }
      }
      for (const target of Object.keys(packages)) {
        const row = document.createElement('div')
        for (const mode of ['disabled', 'alternate', 'original']) {
          const button = document.createElement('button')
          button.textContent = target + ': ' + mode
          button.onclick = () => void change(target, mode)
          buttons.push(button)
          row.append(button)
        }
        controls.append(row)
      }
      controls.append(report)
      document.body.append(controls)
      ctx.effect(() => () => controls.remove())
    } }
  },
})
