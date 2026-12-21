window.__ModuleLoader__.load({
  id: '@rove-example/bootstrap-composition',
  factory(require) {
    const React = require('react')
    const { createRoot } = require('react-dom/client')
    return { inject: ['roveClient', 'sessions', 'locale'], apply(ctx) {
      ctx.provide('uiRenderer', { mount(container) {
        const root = createRoot(container)
        function Application() {
          const sessions = React.useSyncExternalStore(ctx.sessions.list.subscribe, ctx.sessions.list.getSnapshot)
          const [clicks, setClicks] = React.useState(0)
          const [result, setResult] = React.useState('Ready')
          const output = { display: 'block', margin: '12px 0' }
          return React.createElement('main', { 'aria-label': 'Alternative boot renderer', style: {
            padding: 24, height: '100%', boxSizing: 'border-box', background: '#fff', color: '#111', fontFamily: 'system-ui',
          } },
            React.createElement('h1', null, 'Alternative boot renderer'),
            React.createElement('p', null, 'Started through the original Harness boot kernel.'),
            React.createElement('output', { 'data-testid': 'selected-session', style: output }, sessions.current || 'none'),
            React.createElement('output', { 'data-testid': 'native-locale', style: output }, ctx.locale.getLocale().active),
            React.createElement('output', { 'data-testid': 'common-dictionary', style: output }, ctx.locale.bind('common')('cancel')),
            React.createElement('button', { onClick: () => setClicks(clicks + 1) }, 'Renderer clicks: ' + clicks),
            React.createElement('button', { onClick: async () => {
              setResult('Running')
              try {
                await window.rove.agent.submit('Continue from the alternative boot renderer', sessions.current, 'queue', crypto.randomUUID(), [])
                setResult('Submitted')
              } catch (error) { setResult(String(error)) }
            } }, 'Run in selected conversation'),
            React.createElement('output', { 'data-testid': 'submission-result' }, result))
        }
        root.render(React.createElement(Application))
        return () => root.unmount()
      } })
    } }
  },
})
