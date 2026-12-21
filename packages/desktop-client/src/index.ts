import type { Context } from '@deepseek-ai/cordis'
import * as Locale from '@deepseek-ai/dsh-client-locale'

/** Native Client contribution and the original durable language preference. */
export function apply(ctx: Context): void {
  ctx.plugin(Locale)
}
