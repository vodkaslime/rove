import { freemem, hostname, loadavg, totalmem, uptime } from 'node:os'
import { Context, Service } from '@deepseek-ai/cordis'

declare module '@deepseek-ai/cordis' {
  interface Context { system: SystemService }
}

/** Rove's local metrics provider, consumed through the Harness context facade. */
export class SystemService extends Service {
  constructor(ctx: Context) { super(ctx, 'system') }
  metrics() {
    return { hostname: hostname(), freeMemory: freemem(), totalMemory: totalmem(), loadAverage: loadavg(), uptime: uptime() }
  }
}
