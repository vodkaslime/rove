import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-plugins/client'
import type { DynamicPlugin } from '@rove/runtime'
import type { ClientRuntime } from './client-types.js'

const slots = ['rove.workspace', 'settings.section', 'settings.general.item', 'rove.settings', 'settings.plugin.item'] as const
const noPackages: ReturnType<ClientRuntime['runner']['getSnapshot']> = []

/** Live winners and original component ownership; registrant labels are not identity. */
export function useModuleContributions(client: ClientRuntime | undefined, plugin: DynamicPlugin | undefined) {
  const subscribe = useCallback((changed: () => void) => {
    const disposers = slots.map(slot => client?.slots.subscribe(slot, changed))
    return () => disposers.forEach(dispose => dispose?.())
  }, [client])
  const version = useCallback(() => slots.map(slot => client?.slots.getVersion(slot) ?? 0).join(':'), [client])
  useSyncExternalStore(subscribe, version)
  const subscribeRunner = useCallback((changed: () => void) => client?.runner.subscribe(changed) ?? (() => {}), [client])
  const packages = useCallback(() => client?.runner.getSnapshot() ?? noPackages, [client])
  useSyncExternalStore(subscribeRunner, packages)
  const settings = client?.ctx.get('settingsScope')?.describe()
  const subscribeSettings = useCallback((changed: () => void) => settings?.subscribe(changed) ?? (() => {}), [settings])
  const settingsSnapshot = useCallback(() => settings?.getSnapshot(), [settings])
  const described = useSyncExternalStore(subscribeSettings, settingsSnapshot)
  useEffect(() => { if (plugin) void settings?.ensure() }, [settings, plugin?.pluginId])
  return slots.flatMap(slot => !client || !plugin ? [] : client.slots.entriesOfSlot(slot).flatMap(entry => {
    const owner = client.runner.contributionOwner(entry.component)
    const id = slot === 'settings.plugin.item' ? entry.options.key : entry.options.id
    if (!id || owner?.pluginId !== plugin.pluginId || owner.agentId !== plugin.sessionId) return []
    if (slot === 'settings.plugin.item' && !described?.view?.namespaces.some(namespace => namespace.ns === id)) return []
    return [{ slot, id, label: resolveSlotLabel(entry.options.label) || id }]
  }))
}
