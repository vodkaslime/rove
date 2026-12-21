/** Prebuilt Harness factory artifact, sharing the app's React and component kit. */
window.__ModuleLoader__.load({
  id: '@rove-example/focus-timer',
  factory(require) {
    const React = require('react')
    const { Button } = require('@deepseek-ai/dsh-client-ui-primitives')
    const { formatDuration } = require('@rove-example/format-duration')
    function FocusTimer() {
      const [seconds, setSeconds] = React.useState(0)
      const [running, setRunning] = React.useState(false)
      React.useEffect(() => {
        if (!running) return
        const started = Date.now() - seconds * 1000
        const interval = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250)
        return () => clearInterval(interval)
      }, [running])
      return React.createElement('section', { 'aria-label': 'Focus timer', style: { padding: 16, color: 'var(--dsw-alias-label-primary)' } },
        React.createElement('h2', { style: { margin: '0 0 6px', fontSize: 14, fontWeight: 600 } }, 'Focus timer'),
        React.createElement('p', { style: { color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.6 } }, 'Keep a small focus session beside your terminal.'),
        React.createElement('output', { 'aria-label': 'Elapsed time', style: { display: 'block', fontSize: 28, marginBottom: 12, fontVariantNumeric: 'tabular-nums' } }, formatDuration(seconds)),
        React.createElement(Button, { variant: 'primary', onClick: () => setRunning(!running) }, running ? 'Pause' : 'Start'),
        React.createElement(Button, { onClick: () => { setRunning(false); setSeconds(0) } }, 'Reset'))
    }
    return {
      inject: ['slots'],
      apply(ctx) { ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'example:focus-timer', label: 'Focus timer' }, FocusTimer)) },
    }
  },
})
