import type { Context } from '@rove/cordis'
import type {} from '@rove/harness-api-gateway/client'
import type {} from '@rove/harness-client-ui-renderer/client'
import type { TypertContribution } from '@rove/harness-typert-registry'
import { useEffect, useState } from 'react'
import { TYPERT_REMOTE } from '@rove-example/counter/remote'
import { TYPERT } from '@rove-example/counter/client/typert'
import { CounterViewState } from './view-state.js'
import styles from './counter.module.css'

declare module '@rove/harness-client-ui-slots' {
  interface SlotMap {
    'rove.workspace': { kind: 'list'; scope: 'root'; owner: Record<string, never> }
  }
}

export const inject = ['remote', 'slots', 'typert']

/** Mount generated descriptors and own the resulting view through Cordis. */
export async function apply(ctx: Context): Promise<void> {
  new CounterViewState(ctx)
  ctx.typert.register(TYPERT as TypertContribution)
  await ctx.remote.$mount(TYPERT_REMOTE)
  await ctx.inject(['remote.exampleCounter'], ctx => {
    function CounterView() {
      const [view, setView] = useState(() => ctx.exampleCounterView.read())
      useEffect(() => { const off = ctx.on('example/counter-view', setView); return () => { off() } }, [])
      const [count, setCount] = useState<number>()
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      useEffect(() => {
        let active = true
        void ctx.remote.exampleCounter.read().then(result => {
          if (!active) return
          if (result.ok) setCount(result.value)
          else setError(result.error.message)
        }).catch(reason => { if (active) setError(String(reason)) })
        return () => { active = false }
      }, [])
      async function increment() {
        setBusy(true)
        try {
          const result = await ctx.remote.exampleCounter.increment(1)
          if (result.ok) { setCount(result.value); setError('') }
          else setError(result.error.message)
        } catch (reason) { setError(String(reason)) }
        finally { setBusy(false) }
      }
      return <section className={styles.panel} aria-label="Example counter">
        <h2>{view.label}</h2>
        <p>A shared counter beside your terminal.</p>
        <output aria-label="Count">{count ?? 'Loading…'}</output>
        <button disabled={busy || count === undefined} onClick={() => void increment()}>Increment</button>
        {error && <p role="alert">{error}</p>}
      </section>
    }
    ctx.slots.inject('rove.workspace', () => ctx.slots.register({ name: 'rove.workspace', id: 'example:counter', label: 'Counter' }, CounterView))
  })
}
