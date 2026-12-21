import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { en, zh, type MessageKey, type Translate } from '@rove/runtime/i18n'
import { DocumentRecipient } from '../client/document-recipient.js'
import { DocumentRecipientView } from '../client/document-recipient-view.js'
import { DocumentCollaborationTransport } from '../client/document-collaboration-transport.js'
import { LocalRecipientCopies } from './local-copies.js'
import { observeRecipientOffline, type RecipientOfflineState } from './offline.js'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { PdfPresentationContext } from '../client/inline-pdf.js'
import { openPdf, renderPdfPage } from 'rove:recipient-pdf'
import '@blocknote/core/style.css'
import '@blocknote/mantine/style.css'
import 'react-image-crop/dist/ReactCrop.css'
import 'katex/dist/katex.min.css'
import '../../../../vendor/harness-client-ui-theme/src/styles/base.css'
import '../../../../vendor/harness-client-ui-theme/src/styles/design-platform.css'
import './recipient.css'
import { SavedRecipientCopies, SavedRecipientCopyView } from './saved-copies.js'
import type { RecipientSavedCopy } from '../client/recipient-saved-copy.js'
import { recipientRecoverySnapshot } from '../client/recipient-offline-editor.js'
import { recipientLocalDownload, type RecipientRecoveryRecord } from '../client/recipient-recovery.js'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { rove: MessageKey }
}

const scope = new Context(), locale = new LocaleRuntime(scope)
const lifetime = new AbortController(), pdf = createSnapshotStore({ presentation: { openPdf, renderPdfPage }, signal: lifetime.signal })
locale.register('rove', { en, zh }); const t = locale.bind('rove') as Translate
const initialToken = location.hash.slice(1)
if (location.hash) history.replaceState(null, '', location.pathname)
let owner: DocumentRecipient | undefined
function App() {
  const language = useSyncExternalStore(callback => locale.subscribe(callback), () => locale.getSnapshot()).active
  const [theme, setTheme] = useState<'light' | 'dark'>('dark'), [recipient, setRecipient] = useState<DocumentRecipient>()
  const [savedCopy, setSavedCopy] = useState<RecipientSavedCopy>()
  const [token, setToken] = useState(initialToken), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine), [offline, setOffline] = useState<RecipientOfflineState>('preparing')
  const admitting = useRef(false)
  useEffect(() => observeRecipientOffline(setOffline), [])
  useEffect(() => {
    const changed = () => setOnline(navigator.onLine)
    window.addEventListener('online', changed); window.addEventListener('offline', changed)
    return () => { window.removeEventListener('online', changed); window.removeEventListener('offline', changed) }
  }, [])
  useEffect(() => { document.documentElement.lang = language; document.body.toggleAttribute('data-ds-dark-theme', theme === 'dark'); document.documentElement.style.colorScheme = theme; document.title = t('Shared document') + ' · Rove' }, [language, theme])
  const open = async (token: string) => {
    if (admitting.current || !navigator.onLine) return
    admitting.current = true
    setBusy(true); setError('')
    try {
      const transport = await DocumentCollaborationTransport.connect(location.origin, token.trim())
      try { owner = await DocumentRecipient.open(transport, lifetime.signal); setRecipient(owner); setSavedCopy(undefined); setToken('') }
      catch (error) { await transport.dispose(); throw error }
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { admitting.current = false; setBusy(false) }
  }
  const openPrivate = async (copy: RecipientSavedCopy) => {
    if (admitting.current) return
    admitting.current = true; setBusy(true); setError('')
    try { owner = await DocumentRecipient.openPrivate(copy, lifetime.signal); setRecipient(owner); setSavedCopy(undefined) }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { admitting.current = false; setBusy(false) }
  }
  const continueRecovery = async (record: RecipientRecoveryRecord, index: number) => {
    recipientLocalDownload(localStorage, record, index)
    await openPrivate(recipientRecoverySnapshot(record, index, location.origin))
  }
  useEffect(() => { if (initialToken) void open(initialToken) }, [])
  const close = async () => {
    const current = owner
    if (!current) return
    await current.close()
    if (owner === current) { owner = undefined; setRecipient(undefined); setError('') }
  }
  return <main className="recipient-shell"><header className="recipient-heading"><strong>rove</strong><span>{t('Shared document')}</span>
    <div><select aria-label={t('Language')} value={language} onChange={event => locale.setLocale(event.target.value)}><option value="en">English</option><option value="zh">简体中文</option></select>
      <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{t(theme === 'dark' ? 'Light' : 'Dark')}</button></div>
  </header>{recipient ? <DocumentRecipientView recipient={recipient} t={t} language={language} theme={theme} close={close} /> : savedCopy ? <SavedRecipientCopyView copy={savedCopy} t={t} language={language} theme={theme} close={() => { setSavedCopy(undefined); setError('') }} edit={() => void openPrivate(savedCopy)} busy={busy} error={error} /> : <div className="recipient-start"><form className="recipient-intake" onSubmit={event => { event.preventDefault(); void open(token) }}>
    <h1>{t('Open a shared document')}</h1><label>{t('Document invitation')}<input autoComplete="off" type="password" value={token} onChange={event => setToken(event.target.value)} disabled={busy} autoFocus /></label>
    <button disabled={busy || !token.trim() || !online}>{t(busy ? 'Opening shared document…' : 'Open')}</button>
    {!online && <p role="status">{t('You are offline. Copies on this device are still available below. Reconnect to open an invitation.')}</p>}
    {error && <p role="alert">{t(error as MessageKey, {} as never)}</p>}
  </form><SavedRecipientCopies t={t} open={setSavedCopy} /><LocalRecipientCopies t={t} offline={offline} edit={continueRecovery} busy={busy} /></div>}</main>
}
createRoot(document.getElementById('root')!).render(<PdfPresentationContext.Provider value={pdf}><App /></PdfPresentationContext.Provider>)
window.addEventListener('pagehide', () => { lifetime.abort(); void owner?.dispose(); void scope.fiber.dispose() }, { once: true })
