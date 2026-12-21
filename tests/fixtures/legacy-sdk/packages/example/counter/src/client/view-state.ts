import { Context, Service } from '@rove/cordis'

/** Client-local presentation state, separate from the shared Host count. */
export interface CounterViewSnapshot {
  /** Current heading displayed by the counter. */
  label: string
}

declare module '@rove/cordis' {
  interface Context { exampleCounterView: CounterViewState }
  interface Events {
    /** Emitted after the local counter heading changes. */
    'example/counter-view': (snapshot: CounterViewSnapshot) => void
  }
}

/** Public Client service that other Client plugins can discover and compose. */
export class CounterViewState extends Service {
  private label = 'Example counter'

  constructor(ctx: Context) { super(ctx, 'exampleCounterView') }

  /** Read a copy of the current presentation state. */
  read(): CounterViewSnapshot { return { label: this.label } }

  /** Rename the counter heading and notify Client observers. */
  rename(label: string): CounterViewSnapshot {
    if (!label.trim() || label.length > 80) throw new Error('Enter a label of 1–80 characters')
    this.label = label.trim()
    const snapshot = this.read()
    this.ctx.emit('example/counter-view', snapshot)
    return snapshot
  }
}
