import type { MessageKey } from '@rove/runtime/i18n'
import { useI18n } from './i18n.js'
import { useEffect, useState } from 'react'
import type { PackageProgressSnapshot } from '../../electron/package-progress.js'
import { Brand } from './Brand.js'
import { errorText } from '../../electron/native-error.js'

/** Keep native repair reachable when the Client graph cannot mount Modules. */
export function StartupPluginRepair() {
  const { t } = useI18n()
  const [error, setError] = useState('')
  return <>
    <button onClick={() => { setError(''); void window.rove.packages.open().catch(error => setError(errorText(error))) }}>{t('Manage plugins…')}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </>
}

const phases = {
  preparing: 'Preparing your workspace…',
  installing: 'Preparing the installed runtime…',
  checking: 'Checking the runtime…',
  activating: 'Activating the runtime…',
  restarting: 'Starting your workspace…',
  completed: 'Opening your workspace…',
  failed: 'Startup failed',
} as const satisfies Record<PackageProgressSnapshot['phase'], MessageKey>

/** Native setup feedback stays available before the original Client kernel can load. */
export function StartupDetails({ progress }: { progress: PackageProgressSnapshot | null }) {
  const { t, locale } = useI18n()
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  if (!progress) return null
  const copy = async () => {
    try { await window.rove.client.copyStartup(); setCopied(true); setError('') }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
  }
  return <div className="startup-details">
    <details><summary>{t("Startup details")}</summary><pre aria-label={t("Startup output")}>{progress.output || t("No additional output yet.")}</pre></details>
    <button onClick={() => void copy()}>{t("Copy startup details")}</button>
    {copied && <span role="status">{t("Copied")}</span>}
    {error && <p role="alert">{error}</p>}
  </div>
}

/** Installation/update feedback is separate from an ordinary application launch. */
export function SetupProgress({ progress, stopping }: { progress: PackageProgressSnapshot; stopping: boolean }) {
  const { t, locale } = useI18n()
  const [openedAt] = useState(Date.now)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const elapsed = Math.max(0, Math.floor(((progress?.finishedAt ?? now) - (progress?.startedAt ?? openedAt)) / 1000))
  return <main className="boot-screen startup-screen" aria-label={t("Workspace startup")} data-phase={stopping ? 'closing' : progress?.phase ?? 'preparing'}>
    <div className="startup-content">
      <p className="startup-brand"><Brand /></p>
      <h1>{stopping ? t("Closing Rove") : t("Preparing Rove")}</h1>
      <p role="status">{stopping ? t("Finishing the current setup operation before closing…") : t(phases[progress?.phase ?? 'preparing'])}</p>
      <progress aria-label={t("Startup progress")} />
      <p className="startup-hint">{stopping ? t("Rove will close when the operation has settled.") : t("Preparing the bundled environment for installation or an update.")}</p>
      <p className="startup-elapsed" aria-label={t("Elapsed time")}>{elapsed < 60 ? t("{seconds}s elapsed", { seconds: elapsed }) : t("{minutes}m {seconds}s elapsed", { minutes: Math.floor(elapsed / 60), seconds: elapsed % 60 })}</p>
      <StartupDetails progress={progress} />
      <button disabled={stopping} onClick={() => window.rove.client.quit()}>{t("Quit")}</button>
    </div>
  </main>
}
