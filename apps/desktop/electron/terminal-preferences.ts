import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@rove/runtime'
import { DEFAULT_TERMINAL_PREFERENCES as defaults, TERMINAL_COLOR_KEYS, TERMINAL_SETTINGS_NAMESPACE, type TerminalPreferences } from './terminal-options.js'

export const name = 'rove-terminal-preferences'
export const inject = ['settings', 'terminal']

/** Keep the Agent's parsed terminal history aligned with the desktop preference. */
export function apply(ctx: Context) {
  const schema: z<TerminalPreferences> = z.object({
    fontFamily: z.string().pattern(/\S/).max(256).default(defaults.fontFamily),
    fontSize: z.number().step(1).min(8).max(32).default(defaults.fontSize),
    minimumContrastRatio: z.number().step(0.1).min(1).max(21).default(defaults.minimumContrastRatio),
    colors: z.dict(z.string().pattern(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).required(), z.union<string>(TERMINAL_COLOR_KEYS))
      .description('Terminal color overrides as opaque #RGB or #RRGGBB values. Unset an entry to follow the app theme or xterm ANSI palette. Applies live to all terminals on this Host.').default(defaults.colors),
    cursorStyle: z.union(['block', 'bar', 'underline']).default(defaults.cursorStyle),
    cursorBlink: z.boolean().default(defaults.cursorBlink),
    screenReaderMode: z.boolean().default(defaults.screenReaderMode),
    scrollback: z.number().step(1).min(0).max(100000).default(defaults.scrollback),
    nativeShortcuts: z.boolean().default(defaults.nativeShortcuts),
    restoreOutput: z.boolean().default(defaults.restoreOutput),
    restoreDirectory: z.boolean().default(defaults.restoreDirectory),
  })
  const scope = ctx.settings.register(TERMINAL_SETTINGS_NAMESPACE, schema)
  ctx.terminal.setScrollback(scope.get().scrollback)
  ctx.effect(() => scope.watch(next => { ctx.terminal.setScrollback(next.scrollback) }))
}
