import { useState } from 'react'
import { useI18n } from '../../../../apps/desktop/renderer/src/i18n.js'
import { errorText } from '../../../../apps/desktop/electron/native-error.js'

/** The native updater belongs to this desktop, including in remote Settings. */
export function DesktopUpdatesSettings() {
  const { t } = useI18n()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const check = async () => {
    setChecking(true); setError('')
    try { await window.rove.updates.check() }
    catch (error) { setError(errorText(error)) }
    finally { setChecking(false) }
  }
  return <section className="desktop-updates-setting" aria-label={t('Application updates')}>
    <div><strong>{t('Application updates')}</strong><p>{t('Updates the desktop app on this computer.')}</p></div>
    <button disabled={checking} onClick={() => void check()}>{checking ? t('Checking for Updates…') : t('Check for Updates…')}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}
