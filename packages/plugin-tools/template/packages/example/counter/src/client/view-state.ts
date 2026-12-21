import { Context, Service } from '@deepseek-ai/cordis'
import { namespace } from './locales.js'

/** Client-local presentation state, separate from the shared Host count. */
export interface CounterViewSnapshot {
  /** Current heading displayed by the counter. */
  label: string
}

declare module '@deepseek-ai/cordis' {
  interface Context { exampleCounterView: CounterViewState }
  interface Events {
    /** Emitted after the local counter heading changes. */
    'example/counter-view': (snapshot: CounterViewSnapshot) => void
  }
}

/** Public Client service that other Client plugins can discover and compose. */
export class CounterViewState extends Service {
  private label = ''
  private renamed = false

  constructor(ctx: Context) {
    super(ctx, 'exampleCounterView')
    const t = ctx.locale.bind(namespace)
    this.label = t('title')
    ctx.effect(() => ctx.locale.subscribe(() => {
      if (this.renamed) return
      this.label = t('title')
      ctx.emit('example/counter-view', this.read())
    }))
  }

  /** Read a copy of the current presentation state. */
  read(): CounterViewSnapshot { return { label: this.label } }

  /** Rename the counter heading and notify Client observers. */
  rename(label: string): CounterViewSnapshot {
    if (!label.trim() || label.length > 80) throw new Error(this.ctx.locale.bind(namespace)('invalidLabel'))
    this.renamed = true
    this.label = label.trim()
    const snapshot = this.read()
    this.ctx.emit('example/counter-view', snapshot)
    return snapshot
  }
}
