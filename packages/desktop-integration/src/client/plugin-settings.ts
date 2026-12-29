import { withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import { createElement } from 'react'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import { DesktopUpdatesSettings } from './DesktopUpdatesSettings.js'

export const inject = ['slots', 'locale']

/** App-owned guidance and extension seats within the original Settings pages. */
export function apply(ctx: Context) {
  const t = ctx.locale.bind('rove')
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item', id: 'rove-desktop-updates', order: 90, locale: 'rove',
  }, withLocale(ctx, DesktopUpdatesSettings)))
  ctx.inject(['roveClient'], scope => scope.slots.inject('settings.models.footer', () => scope.slots.register({
    name: 'settings.models.footer', id: 'rove-saved-profiles', locale: 'rove',
  }, withLocale(scope, () => createElement('p', { className: 'model-help' },
    window.rove.connections.remote
      ? t("These providers and credentials are stored in the remote workspace. Choose a model for each conversation from its input menu.")
      : t("For existing single-model connections and encrypted key storage, use Saved profiles in the agent sidebar. Changes to those providers here take precedence over their saved profiles."))))))
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item', id: 'rove-extensions', order: 100, locale: 'rove',
    children: { 'rove.settings': { kind: 'list', scope: 'root' } },
  }, withLocale(ctx, ({ renderSlot }: PropsRenderSlots<'rove.settings'>) => createElement('div', {
    className: 'settings-extensions', 'aria-label': t("Extension settings"),
  }, renderSlot('rove.settings', {})))))
}
