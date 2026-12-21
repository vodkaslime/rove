import React from 'react'
import { remote } from './schema.js'

export const inject = ['remote', 'slots']
export async function apply(ctx) {
  await ctx.remote.$mount(remote)
  await ctx.inject(['remote.remoteCounter'], ctx => mountCounter(ctx))
}

function mountCounter(ctx) {
  function Counter() {
    const [count, setCount] = React.useState(null)
    const [status, setStatus] = React.useState('Opening stream')
    const [error, setError] = React.useState('')
    const [watching, setWatching] = React.useState(true)
    React.useEffect(() => {
      if (!watching) return
      const abort = new AbortController()
      void (async () => {
        try {
          for await (const value of ctx.remote.remoteCounter.watch(abort.signal)) { setCount(value); setStatus('Live') }
        } catch (reason) { if (!abort.signal.aborted) setError(reason.message) }
      })()
      return () => abort.abort()
    }, [watching])
    const increment = async () => {
      const result = await ctx.remote.remoteCounter.increment(1)
      if (!result.ok) setError(result.error.message)
    }
    return React.createElement('section', { 'aria-label': 'Remote counter' },
      React.createElement('h2', null, 'Remote counter'),
      React.createElement('output', { 'aria-label': 'Count' }, count),
      React.createElement('p', { role: 'status', 'aria-label': 'Connection' }, status),
      error && React.createElement('p', { role: 'alert' }, error),
      React.createElement('button', { onClick: increment }, 'Increment'),
      React.createElement('button', { onClick: () => { setWatching(value => !value); setStatus(watching ? 'Paused' : 'Opening stream') } }, watching ? 'Pause stream' : 'Resume stream'))
  }
  ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'remote-counter' }, Counter))
}
