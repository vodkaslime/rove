import type { EditorState, Transaction } from '@codemirror/state'
import type { LiveTextJoined, LiveTextRequest, LiveTextResponse } from '../shared/live-text.js'
import { LiveTextClient } from './live-text.js'
import type { LivePresenceUpdate } from '../shared/live-presence.js'

export interface LiveTextOwner {
  state(): EditorState | undefined;
  exchange(request: LiveTextRequest): Promise<LiveTextResponse>;
  leave(): Promise<unknown>;
  apply(transaction: Transaction, saved?: { text: string; version: string; historyWarning?: string }): void;
  changed(): void;
  presence?(): LivePresenceUpdate;
}

/** One in-flight exchange per original source buffer. Errors retain both the
 * CodeMirror queue and the original durable draft until explicit retry/leave. */
export class LiveTextSession {
  readonly client: LiveTextClient
  private timer?: ReturnType<typeof setTimeout>
  private scheduledAt = 0
  private work?: Promise<void>
  private closing = false
  private stopped = false
  error = ''
  constructor(joined: LiveTextJoined, private readonly owner: LiveTextOwner, reviewedDraft?: string) { this.client = new LiveTextClient(joined, reviewedDraft) }
  get saving() { return !!this.work }
  start(delay = 500) {
    if (!this.stopped && !this.closing && !this.error && this.timer && this.scheduledAt <= Date.now() + delay) return
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.stopped && !this.closing && !this.error) {
      this.scheduledAt = Date.now() + delay
      this.timer = setTimeout(() => { this.timer = undefined; void this.flush() }, delay)
    }
  }
  local(transactions: readonly Transaction[]) {
    try { for (const transaction of transactions) this.client.local(transaction) }
    catch (error) { this.error = error instanceof Error ? error.message : String(error); this.owner.changed() }
    this.start(120)
  }
  async flush(retry = false): Promise<void> {
    if (this.stopped || this.closing) return
    if (this.work) { await this.work; if (retry || this.client.pending) return this.flush(retry); return }
    if (this.error && !retry) return
    this.error = ''; clearTimeout(this.timer); this.timer = undefined
    this.work = Promise.resolve().then(async () => {
      try {
        let batches = 0
        do {
          const response = await this.owner.exchange(this.client.request(this.owner.presence?.())), state = this.owner.state()
          if (this.stopped || !state) return
          const transaction = this.client.receive(response, state)
          this.owner.apply(transaction, this.client.caughtUp ? { text: this.client.savedText, version: this.client.fileVersion, historyWarning: response.historyWarning } : undefined)
        } while (!this.closing && (this.client.pending || !this.client.caughtUp) && ++batches < 32)
      } catch (error) { if (!this.stopped) this.error = error instanceof Error ? error.message : String(error) }
      finally { this.work = undefined; if (!this.stopped) { this.owner.changed(); this.start() } }
    })
    this.owner.changed(); await this.work
  }
  async stop() {
    if (this.stopped) return
    this.closing = true; clearTimeout(this.timer)
    await this.work; this.stopped = true
    await this.owner.leave().catch(() => {})
  }
}
