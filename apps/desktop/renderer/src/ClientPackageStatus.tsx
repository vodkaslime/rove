import { useI18n } from './i18n.js'
import { useSyncExternalStore } from 'react'
import type { NativeDesktop } from './client-types.js'
import { friendlyErrorText } from './friendly-error.js'

/** Display the original Loader's missing dependencies and activation failures. */
export function ClientPackageStatus({ client }: { client: NativeDesktop }) {
  const { t, locale } = useI18n()
  const failures = useSyncExternalStore(client.packageFailures.subscribe, client.packageFailures.getSnapshot)
  if (!Object.keys(failures).length) return null
  return <div className="error" role="alert" aria-label={t("Extension startup issues")}>
    <strong>{t("Some extensions are waiting or could not start.")}</strong>
    {Object.values(failures).map((message, index) => <p key={index}>{t("An extension needs attention.")} {friendlyErrorText(message, t)}</p>)}
    <p>{t("Open Extensions to repair the affected extension. Other workspace tools remain available.")}</p>
  </div>
}
