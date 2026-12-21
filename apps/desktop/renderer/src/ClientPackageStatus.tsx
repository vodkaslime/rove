import { useI18n } from './i18n.js'
import { useSyncExternalStore } from 'react'
import type { NativeDesktop } from './client-types.js'

/** Display the original Loader's missing dependencies and activation failures. */
export function ClientPackageStatus({ client }: { client: NativeDesktop }) {
  const { t, locale } = useI18n()
  const failures = useSyncExternalStore(client.packageFailures.subscribe, client.packageFailures.getSnapshot)
  if (!Object.keys(failures).length) return null
  return <div className="error" role="alert" aria-label={t("Plugin startup failures")}>
    <strong>{t("Some plugins are waiting or could not start.")}</strong>
    {Object.entries(failures).map(([name, message]) => <p key={name}>{name}: {message}</p>)}
    <p>{t("Enable the missing provider or correct and rebuild the plugin. Other workspace tools remain available.")}</p>
  </div>
}
