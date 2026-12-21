window.__ModuleLoader__.load({
  id: '@rove-example/layout-composition',
  factory(require) {
    const React = require('react')
    const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')
    return { inject: ['slots', 'layout'], apply(ctx) {
      window.holdNextDraftFailure = () => {
        const carrier = ctx.get('roveConversation'), original = carrier.send
        delete window.releaseDraftFailure
        carrier.send = async (...args) => {
          carrier.send = original
          try { return await original.apply(carrier, args) }
          catch (error) {
            await new Promise(resolve => { window.releaseDraftFailure = resolve })
            throw error
          }
        }
      }
      ctx.effect(() => () => { delete window.holdNextDraftFailure; delete window.releaseDraftFailure })
      const state = createSnapshotStore({ busy: false, mode: 'native', report: 'Layout ready' })
      const actions = createSnapshotStore(0)
      let releaseFrame = () => {}, releasePanel = () => {}
      function Panel() {
        const [count, setCount] = React.useState(0)
        return React.createElement('section', { 'aria-label': 'Plugin main panel' },
          React.createElement('h1', null, 'Ordinary plugin page'),
          React.createElement('button', { onClick: () => setCount(count + 1) }, 'Panel clicks: ' + count))
      }
      const mountPanel = () => {
        releasePanel()
        releasePanel = ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'layout-fixture' }, Panel))
      }
      mountPanel()
      ctx.slots.inject('rove.terminal.toolbar', () => ctx.slots.register({ name: 'rove.terminal.toolbar', id: 'layout-native-action' }, function NativeAction() {
        const count = React.useSyncExternalStore(actions.subscribe, actions.getSnapshot)
        return React.createElement('button', { onClick: () => actions.set(count + 1) }, 'Plugin action: ' + count)
      }))
      function Alternate({ frame }) {
        const panel = frame.usePanelInfo(info => info.activePanelId)
        return React.createElement('main', { 'aria-label': 'Alternative workspace frame' },
          React.createElement('h1', null, 'Alternative workspace'),
          frame.renderSlot('main', {}, { entryKey: panel ?? 'conversation' }),
          frame.renderSlot('shell.overlay', {}))
      }
      async function changeFrame(mode) {
        state.set({ ...state.getSnapshot(), busy: true })
        try {
          const entry = [...ctx.loader.entries()].find(row => row.options.name === '@rove/desktop')
          if (!entry) throw new Error('Desktop frame entry missing')
          if (mode === 'native') {
            await entry.update({ disabled: false })
            await ctx.loader.await()
            releaseFrame(); releaseFrame = () => {}
          } else {
            await entry.update({ disabled: true })
            await ctx.loader.await()
            releaseFrame(); releaseFrame = () => {}
            if (mode === 'alternate') releaseFrame = ctx.slots.register({ name: 'layout.frame', priority: -20 }, Alternate)
          }
          state.set({ busy: false, mode, report: 'Frame: ' + mode })
        } catch (error) { state.set({ ...state.getSnapshot(), busy: false, report: String(error) }) }
      }
      async function changeCapability(name, enabled) {
        state.set({ ...state.getSnapshot(), busy: true })
        try {
          const entry = [...ctx.loader.entries()].find(row => row.options.name === '@rove/desktop-' + name)
          if (!entry) throw new Error('Capability entry missing: ' + name)
          await entry.update({ disabled: !enabled })
          await ctx.loader.await()
          state.set({ ...state.getSnapshot(), busy: false, report: name + ': ' + (enabled ? 'enabled' : 'disabled') })
        } catch (error) { state.set({ ...state.getSnapshot(), busy: false, report: String(error) }) }
      }
      function Controls() {
        const snapshot = React.useSyncExternalStore(state.subscribe, state.getSnapshot)
        const report = value => state.set({ ...state.getSnapshot(), report: value })
        return React.createElement('aside', {
          'aria-label': 'Layout plugin controls',
          style: { position: 'fixed', bottom: 0, left: 0, maxWidth: 300, zIndex: 1000, pointerEvents: 'auto', background: 'var(--dsw-alias-bg-base)', padding: 8 },
        },
          React.createElement('button', { onClick: () => { ctx.layout.selectPanel('layout-fixture'); report('Plugin panel selected') } }, 'Open plugin panel'),
          React.createElement('button', { onClick: () => {
            try { ctx.layout.selectPanel('missing-panel'); report('Invalid panel unexpectedly accepted') }
            catch { report('Invalid panel refused') }
          } }, 'Select invalid panel'),
          React.createElement('button', { onClick: () => { releasePanel(); report('Plugin panel withdrawn') } }, 'Withdraw plugin panel'),
          React.createElement('button', { onClick: () => { mountPanel(); report('Plugin panel restored') } }, 'Restore plugin panel'),
          ...['alternate', 'default', 'native'].map(mode => React.createElement('button', {
            key: mode, disabled: snapshot.busy || mode === snapshot.mode, onClick: () => void changeFrame(mode),
          }, 'Use ' + mode + ' frame')),
          ...['integration', 'terminal'].flatMap(name => [false, true].map(enabled => React.createElement('button', {
            key: name + enabled, disabled: snapshot.busy, onClick: () => void changeCapability(name, enabled),
          }, (enabled ? 'Enable ' : 'Disable ') + name))),
          React.createElement('p', { role: 'status' }, snapshot.report))
      }
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'layout-fixture' }, Controls))
      ctx.effect(() => () => { releaseFrame(); releasePanel() })
    } }
  },
})
