import type { Context } from '@deepseek-ai/cordis'
import { installTerminalCaptures } from './terminal-captures.js'
import { installTerminalConversationView } from './conversation-view.js'
import { installTerminalInputRow } from './TerminalInputRow.js'
import { installApprovalDetails } from './SessionPermissions.js'
import { installDiagnostics } from './Diagnostics.js'
import { installClientInspection } from './client-inspection.js'
import * as PluginSettings from './plugin-settings.js'
import { installModuleStartup } from './module-startup.js'
import { installFileDownloads } from './FileDownloads.js'
import { installBrowserDraftFlush, installEditorDraftFlush, installModuleDraftFlush } from './browser-drafts.js'
import { TYPERT_REMOTE } from '@rove/conversation-events/remote'
import { withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { installPalette, PaletteSettings } from './palette-settings.js'
import { installProactivePendingDock } from './proactive-pending.js'
import { installProactiveCompletionRow } from './ProactiveCompletionRow.js'
import { installPersonalAgentCenter } from '../../../../apps/desktop/renderer/src/PersonalAgentCenter.js'

declare module '@deepseek-ai/cordis' {
  interface Context {
    roveTerminalCaptures: ReturnType<typeof installTerminalCaptures>
  }
}

export const inject = ['slots', 'locale']

/** Contribute native evidence and controls through the original service and slot lifetimes. */
export function apply(ctx: Context) {
  // Product-level Agent work surface. It composes the existing Harness Goal,
  // Session and approval primitives; it does not introduce another Agent loop.
  ctx.inject(['slots', 'locale', 'sessions', 'layout', 'remote', 'remote.goals'], installPersonalAgentCenter)
  ctx.inject(['theme', 'settingsScope', 'slots', 'locale'], scope => {
    const controller = installPalette(scope)
    scope.provide('rovePalette', controller)
    scope.slots.inject('settings.general.item', () => scope.slots.register({
      name: 'settings.general.item', id: 'rove-palette', order: 20, locale: 'rove',
      inject: () => ({ controller }),
    }, withLocale(scope, PaletteSettings)))
  })
  installModuleDraftFlush(ctx)
  ctx.inject(['roveEditor'], installEditorDraftFlush)
  ctx.inject(['remote'], async scope => { await scope.remote.$mount(TYPERT_REMOTE) })
  ctx.inject(['sessions'], scope => {
    installProactivePendingDock(scope)
    scope.inject(['conversation'], ctx => {
      ctx.provide('roveTerminalCaptures', installTerminalCaptures(ctx))
      installBrowserDraftFlush(ctx)
    })
    scope.inject(['toolPresentation'], installTerminalInputRow)
    scope.inject(['toolPresentation'], installProactiveCompletionRow)
    scope.inject(['chatPresentation'], ctx => {
      installApprovalDetails(ctx)
      installTerminalConversationView(ctx)
    })
  })
  installDiagnostics(ctx)
  installFileDownloads(ctx)
  ctx.plugin(PluginSettings)
  ctx.inject(['cordisInspect', 'typert'], installClientInspection)
  ctx.inject(['roveClient', 'dynamicCordisRunner'], installModuleStartup)
}
