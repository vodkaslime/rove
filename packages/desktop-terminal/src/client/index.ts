import { withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import { installTerminalPreferences } from './TerminalPreferences.js'
import { installTerminalWorkspace } from './terminal-workspace.js'
import { TerminalPane, type TerminalPaneOwner } from './TerminalPane.js'
import type { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { ThemeRuntime } from '@deepseek-ai/dsh-client-ui-theme/client'

export interface TerminalClient {
  ctx: Context
  slots: SlotRegistry
  theme: ThemeRuntime
  terminalPreferences: ReturnType<typeof installTerminalPreferences>
  terminalWorkspace: ReturnType<typeof installTerminalWorkspace>
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Terminal's existing settings editor, displayed by its module details. */
    'rove.module.terminal.settings': { kind: 'single'; scope: 'root'; owner: Record<string, never> }
    /** Render one Terminal module instance in the application-owned workspace. */
    'rove.workspace.terminal': { kind: 'single'; scope: 'root'; owner: TerminalPaneOwner }
  }
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /** Accepted, non-repeating physical Enter in a ready terminal. No command text is exposed. */
    'rove/terminal-enter'(event: { workspaceRoot: string; terminalId: string; tabId: string; cursor?: { x: number; y: number } }): void
  }
  interface Context {
    roveTerminalPreferences: ReturnType<typeof installTerminalPreferences>
    roveTerminalWorkspace: ReturnType<typeof installTerminalWorkspace>
  }
}

export const inject: string[] = []

/** Own terminal displays and settings independently of the selected application frame. */
export function apply(ctx: Context) {
  const terminalWorkspace = installTerminalWorkspace({ ctx })
  ctx.provide('roveTerminalWorkspace', terminalWorkspace)
  ctx.inject(['settingsScope', 'locale'], scope => {
    scope.provide('roveTerminalPreferences', installTerminalPreferences(scope))
  })
  ctx.inject(['slots', 'theme', 'locale', 'roveTerminalPreferences'], scope => {
    const client: TerminalClient = { ctx: scope, slots: scope.slots, theme: scope.theme, terminalPreferences: scope.roveTerminalPreferences, terminalWorkspace }
    scope.slots.inject('rove.workspace.terminal', () => scope.slots.register({
      name: 'rove.workspace.terminal',
      inject: () => ({ client }),
    }, withLocale(scope, TerminalPane)))
  })
}
