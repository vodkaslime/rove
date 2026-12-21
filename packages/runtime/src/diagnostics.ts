import { inspect } from 'node:util'
import { Logger, type Context, type Exporter } from '@deepseek-ai/cordis'
import { redactModelError } from './model-profile.js'
import type {} from '@deepseek-ai/cordis-plugin-loader'

/** Serializable display projection of one original Cordis warning or error. */
export interface HostDiagnostic {
  id: number
  timestamp: number
  severity: 'warn' | 'error'
  source: string
  entryId?: string
  message: string
  truncated: boolean
}

export interface DiagnosticsSnapshot {
  entries: HostDiagnostic[]
  /** Entries evicted since the last clear, not warnings that have been resolved. */
  dropped: number
  limit: number
}

/** Bounded, process-local display history; the original logger owns log production. */
export class RuntimeDiagnostics {
  private entries: HostDiagnostic[] = []
  private dropped = 0
  private listeners = new Set<() => void>()
  private active = true
  private pending = false
  private readonly limit = 200

  constructor(ctx: Context) {
    const object = (value: unknown) => inspect(value, {
      colors: false, depth: 4, maxArrayLength: 50, maxStringLength: null,
      customInspect: false, getters: false,
    })
    // Harness's installLogSink uses this explicit WARN threshold: Cordis's
    // default buffer admits INFO and ERROR but otherwise drops WARN.
    const exporter: Exporter = {
      colors: false, levels: { default: 2 }, maxLength: Infinity,
      formatters: { o: object, O: object },
      export: record => {
        if (!this.active || (record.type !== 'warn' && record.type !== 'error')) return
        let formatted: string
        try { formatted = Logger.format(exporter, record) }
        catch { formatted = 'This log message could not be formatted.' }
        const model = ctx.get('model')
        const redact = (value: string, limit = 2000) => model ? model.redactError(value, limit) : redactModelError(value, undefined, limit)
        // Redact before display truncation, including source and Loader ids.
        const message = redact(formatted, Infinity)
        const entryId = record.fiber?.deref()?.entry?.id
        this.entries.push({ id: record.sn, timestamp: record.ts, severity: record.type,
          source: redact(record.name).slice(0, 128),
          ...(entryId ? { entryId: redact(entryId).slice(0, 512) } : {}),
          message: message.slice(0, 2000), truncated: message.length > 2000,
        })
        if (this.entries.length > this.limit) { this.entries.shift(); this.dropped++ }
        this.changed()
      },
    }
    ctx.logger.exporter(exporter)
    ctx.effect(() => () => { this.active = false; this.listeners.clear() })
  }

  /** Read detached JSON values; no Error, Fiber or log arguments leave the Host. */
  read(): DiagnosticsSnapshot {
    return { entries: this.entries.map(entry => ({ ...entry })), dropped: this.dropped, limit: this.limit }
  }

  /** Clear captured history without changing plugin configuration or lifecycle. */
  clear(): void {
    this.entries = []
    this.dropped = 0
    this.changed()
  }

  /** Subscribe to coalesced invalidations until unsubscribed or the Host is disposed. */
  subscribe(listener: () => void): () => void {
    if (this.active) this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private changed(): void {
    if (this.pending || !this.active) return
    this.pending = true
    queueMicrotask(() => {
      this.pending = false
      for (const listener of this.listeners) {
        // A disconnected display must never interrupt a plugin's logging.
        try { listener() } catch { /* Display failures do not produce recursive diagnostics. */ }
      }
    })
  }
}
