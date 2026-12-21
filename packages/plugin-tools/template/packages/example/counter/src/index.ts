import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'

declare module '@deepseek-ai/cordis' {
  interface Context { exampleCounter: Counter }
  interface Events { 'example/counter': (value: number) => void }
}

/** Shared counter whose public methods are reflected and exported by Typert. */
export default class Counter extends TypertRemoteService {
  private value = 0

  constructor(ctx: Context) { super(ctx, 'exampleCounter') }

  /** Read the current count. */
  @Remote
  read(): number { return this.value }

  /** Add an amount and return the new count. */
  @Remote
  increment(amount: number): number {
    this.value += amount
    this.ctx.emit('example/counter', this.value)
    return this.value
  }
}
