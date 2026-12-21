import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'

/** A real independent Cordis service with unary and cancellable stream APIs. */
export default class RemoteCounter extends TypertRemoteService {
  count = 0
  watching = 0
  completed = 0
  waiting = 0
  reading = 0
  lifetime = new AbortController()
  constructor(ctx) {
    super(ctx, 'remoteCounter')
    // Service calls receive the caller's Context. Keep provider shutdown on
    // the Context that owns this service, independently of individual calls.
    ctx.effect(() => () => this.lifetime.abort(new Error('Counter stopped')))
  }
  read() { return this.count }
  increment(amount) { this.count += amount; this.ctx.emit('fixture/counter', this.count); return this.count }
  stats() { return { watching: this.watching, completed: this.completed, waiting: this.waiting } }
  pendingReads() { return this.reading }
  async wait(signal) {
    signal = AbortSignal.any([signal, this.lifetime.signal])
    this.waiting++
    try {
      signal.throwIfAborted()
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      return this.count
    } finally { this.waiting-- }
  }
  async *watch(signal) {
    signal = AbortSignal.any([signal, this.lifetime.signal])
    this.watching++
    const queue = [this.count]
    let wake
    let stopped = false
    const off = this.ctx.on('fixture/counter', value => { queue.push(value); wake?.() })
    const stop = () => { stopped = true; wake?.() }
    const release = this.ctx.effect(() => stop)
    signal.addEventListener('abort', stop, { once: true })
    try {
      while (!stopped && !signal.aborted) {
        if (queue.length) yield queue.shift()
        else {
          this.reading++
          try { await new Promise(resolve => { wake = resolve }) }
          finally { this.reading-- }
        }
      }
    } finally {
      signal.removeEventListener('abort', stop)
      await off(); await release()
      this.watching--; this.completed++
    }
  }
}
