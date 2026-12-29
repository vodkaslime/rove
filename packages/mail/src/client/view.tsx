import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MailAccount, MailDraft, MailMessage, MailThread } from '../types.js'
import type { MailController } from './controller.js'

import { detectMailPreset, presetEndpoints, mailPresets, presetForAccount, type MailPresetId } from './mail-presets.js'

function Icon({ name }: { name: 'mail' | 'plus' | 'refresh' | 'settings' | 'send' | 'archive' | 'check' | 'close' | 'download' | 'folder' | 'trash' | 'draft' | 'spam' | 'pause' | 'play' | 'chevronLeft' | 'chevronRight' }) { const path = { mail: 'M2 4h12v9H2zM2 5l6 5 6-5', plus: 'M8 3v10M3 8h10', refresh: 'M13 7a5 5 0 1 0 1 3', settings: 'M3 2v12M8 2v12M13 2v12M1 5h4M6 10h4M11 6h4', send: 'm2 3 12 5-12 5 3-5zM5 8h9', archive: 'M2 5h12v8H2zM2 7h12M6 10h4', check: 'm3 8 3 3 7-7', close: 'm4 4 8 8m0-8-8 8', download: 'M8 2v8m-3-3 3 3 3-3M3 13h10', folder: 'M2 4h4l1.5 2H14v7H2z', trash: 'M3 5h10M6 5V3h4v2m-6 0 1 9h6l1-9', draft: 'M3 3h10v10H3zM5 6h6M5 9h4', spam: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 3v4m0 2v.1', pause: 'M5 3v10M11 3v10', play: 'm5 3 7 5-7 5z', chevronLeft: 'm10 3-5 5 5 5', chevronRight: 'm6 3 5 5-5 5' }[name]; return <svg viewBox="0 0 16 16" aria-hidden="true"><path d={path} /></svg> }
const formatAddress = (item: { name?: string; address: string }) => item.name ? `${item.name} <${item.address}>` : item.address
const formatDate = (value: string) => { const date = new Date(value); return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date) : value }
const formatDateParts = (value: string) => { const date = new Date(value); return Number.isFinite(date.getTime()) ? { date: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date), time: new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date) } : { date: value, time: '' } }
function Button({ icon, children, ...props }: { icon: Parameters<typeof Icon>[0]['name']; children?: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) { return <button className="mail-button" type="button" {...props}><Icon name={icon} />{children && <span>{children}</span>}</button> }

function AccountDialog({ mail, close, edit }: { mail: MailController; close(): void; edit: boolean }) {
  const current = edit ? mail.account() : undefined
  const initialPreset = current?.provider === 'imap-smtp' ? presetForAccount(current.email, current.inbound?.host) : 'custom'
  const [provider, setProvider] = useState<MailAccount['provider']>(current?.provider ?? 'imap-smtp')
  const [imapPreset, setImapPreset] = useState<MailPresetId>(initialPreset)
  const [presetManuallyChosen, setPresetManuallyChosen] = useState(Boolean(current))
  const [advanced, setAdvanced] = useState(initialPreset === 'custom')
  const [displayName, setDisplayName] = useState(current?.displayName ?? '')
  const [email, setEmail] = useState(current?.email ?? '')
  const [host, setHost] = useState(current?.inbound?.host ?? '')
  const [port, setPort] = useState(String(current?.inbound?.port ?? 993))
  const [imapTls, setImapTls] = useState(current?.inbound?.tls ?? 'implicit')
  const [smtpHost, setSmtpHost] = useState(current?.outbound?.host ?? '')
  const [smtpPort, setSmtpPort] = useState(String(current?.outbound?.port ?? 465))
  const [smtpTls, setSmtpTls] = useState(current?.outbound?.tls ?? 'implicit')
  const [username, setUsername] = useState(current?.inbound?.username ?? '')
  const [password, setPassword] = useState('')
  const [smtpUsername, setSmtpUsername] = useState(current?.outbound?.username ?? '')
  const [smtpPassword, setSmtpPassword] = useState('')
  const [separateCredentials, setSeparateCredentials] = useState(Boolean(current?.inbound?.username && current?.outbound?.username && current.inbound.username !== current.outbound.username))
  const [clientId, setClientId] = useState(current?.oauth?.clientId ?? '')
  const [clientSecret, setClientSecret] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [refreshToken, setRefreshToken] = useState('')
  const [tenant, setTenant] = useState(current?.oauth?.tenant ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [oauthSession, setOauthSession] = useState<{ state: string; url: string; expiresAt: number }>()
  const [oauthWaiting, setOauthWaiting] = useState(false)
  const [oauthConfig, setOauthConfig] = useState<{ gmail?: { clientId?: string }; microsoft?: { clientId?: string } }>()
  const oauthRun = useRef<string | undefined>(undefined)
  useEffect(() => { if (provider === 'imap-smtp') return; void mail.oauthProviders().then(setOauthConfig).catch(() => setOauthConfig(undefined)) }, [mail, provider])
  const preset = mailPresets[imapPreset]
  const endpoints = presetEndpoints(imapPreset, email)
  const providerChoice = provider === 'imap-smtp' ? `imap:${imapPreset}` : provider
  const chooseProvider = (value: string) => {
    if (oauthSession) { oauthRun.current = undefined; void mail.cancelOAuth(oauthSession.state).catch(() => {}); setOauthSession(undefined); setOauthWaiting(false) }
    if (value.startsWith('imap:')) {
      const next = value.slice(5) as MailPresetId
      setProvider('imap-smtp'); setImapPreset(next); setAdvanced(next === 'custom'); setPresetManuallyChosen(true)
    } else { setProvider(value as MailAccount['provider']); setAdvanced(false); setPresetManuallyChosen(true) }
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const input: Record<string, unknown> = { ...(current ? { id: current.id } : {}), provider, displayName, email }
      if (provider === 'imap-smtp') {
        const useCustomServers = advanced || imapPreset === 'custom'
        const inbound: Record<string, unknown> = { host: useCustomServers ? host : endpoints.imapHost, port: useCustomServers ? Number(port) : 993, tls: useCustomServers ? imapTls : 'implicit', username: username || email }
        const outbound: Record<string, unknown> = { host: useCustomServers ? smtpHost : endpoints.smtpHost, port: useCustomServers ? Number(smtpPort) : 465, tls: useCustomServers ? smtpTls : 'implicit', username: separateCredentials ? (smtpUsername || email) : (username || email) }
        if (password) inbound.password = password
        if (separateCredentials ? smtpPassword : password) outbound.password = separateCredentials ? smtpPassword : password
        Object.assign(input, { inbound, outbound })
      } else input.oauth = { ...(clientId ? { clientId } : {}), clientSecret: clientSecret || undefined, accessToken: accessToken || undefined, refreshToken: refreshToken || undefined, ...(provider === 'microsoft' && tenant ? { tenant } : {}) }
      await mail.saveAccount(input); dismiss()
    } catch (error) { setError(mail.friendlyError(error)) } finally { setBusy(false) }
  }
  const beginOAuth = async () => {
    if (provider === 'imap-smtp') return
    setBusy(true); setError('')
    // Reserve the browser window while this click still has a user gesture.
    // Some desktop shells block a provider page opened after the Host round trip.
    const popup = window.open('about:blank', '_blank')
    try {
      const next = await mail.beginOAuth({ provider, ...(current?.id ? { accountId: current.id } : {}), ...(clientId.trim() ? { clientId: clientId.trim() } : {}), ...(clientSecret ? { clientSecret } : {}), ...(tenant ? { tenant } : {}), ...(email ? { email } : {}), ...(displayName ? { displayName } : {}) })
      setOauthSession(next)
      setOauthWaiting(true)
      oauthRun.current = next.state
      if (popup) popup.location.href = next.url
      else window.open(next.url, '_blank', 'noopener,noreferrer')
      // The Host owns the loopback callback and waits until the provider
      // redirects back. Complete and save the account automatically.
      void mail.completeOAuth(next.state).then(() => {
        if (oauthRun.current !== next.state) return
        oauthRun.current = undefined
        setOauthSession(undefined)
        setOauthWaiting(false)
        close()
      }).catch(error => {
        if (oauthRun.current !== next.state) return
        oauthRun.current = undefined
        setOauthSession(undefined)
        setOauthWaiting(false)
        setError(mail.friendlyError(error))
      })
    } catch (error) {
      if (popup && !popup.closed) popup.close()
      setError(mail.friendlyError(error))
    } finally { setBusy(false) }
  }
  const dismiss = () => {
    const state = oauthSession?.state
    oauthRun.current = undefined
    if (state) void mail.cancelOAuth(state).catch(() => {})
    close()
  }
  const onEmailChange = (value: string) => {
    setEmail(value)
    if (provider === 'imap-smtp' && !presetManuallyChosen) {
      const detected = detectMailPreset(value)
      if (detected !== 'custom') { setImapPreset(detected); setAdvanced(false) }
    }
  }
  const customServers = advanced || imapPreset === 'custom'
  const builtInOAuth = provider !== 'imap-smtp' && Boolean(oauthConfig?.[provider]?.clientId)
  const oauthManualSave = Boolean(accessToken.trim() || refreshToken.trim())
  const imapFields = <section className="mail-provider-fields"><h3>{preset.label}</h3><p className="mail-help">{preset.hint} For QQ and NetEase, this is an authorization code, not your normal sign-in password.</p><label>App password / authorization code<input required={!current} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} placeholder={current ? 'Leave empty to keep it' : 'Paste the code from your mail settings'} /></label>{customServers && <div className="mail-custom-servers"><h3>Advanced server settings</h3><div className="mail-form-grid"><label>IMAP host<input required value={host} onChange={event => setHost(event.target.value)} placeholder="imap.example.com" /></label><label>IMAP port<input required type="number" value={port} onChange={event => setPort(event.target.value)} /></label><label>IMAP security<select value={imapTls} onChange={event => setImapTls(event.target.value as 'implicit' | 'starttls')}><option value="implicit">TLS</option><option value="starttls">STARTTLS</option></select></label><label>SMTP host<input required value={smtpHost} onChange={event => setSmtpHost(event.target.value)} placeholder="smtp.example.com" /></label><label>SMTP port<input required type="number" value={smtpPort} onChange={event => setSmtpPort(event.target.value)} /></label><label>SMTP security<select value={smtpTls} onChange={event => setSmtpTls(event.target.value as 'implicit' | 'starttls')}><option value="implicit">TLS</option><option value="starttls">STARTTLS</option></select></label><label className="mail-span-2">Login username<input required value={username || email} onChange={event => setUsername(event.target.value)} placeholder="usually your full email" /></label><label className="mail-span-2 mail-check"><input type="checkbox" checked={separateCredentials} onChange={event => setSeparateCredentials(event.target.checked)} />Use a different SMTP login or password</label>{separateCredentials && <><label>SMTP username<input required value={smtpUsername || email} onChange={event => setSmtpUsername(event.target.value)} /></label><label>SMTP password<input required={!current} type="password" autoComplete="new-password" value={smtpPassword} onChange={event => setSmtpPassword(event.target.value)} placeholder={current ? 'Leave empty to keep it' : 'SMTP password'} /></label></>}</div><p className="mail-help">Most providers use port 993 with TLS for IMAP and port 465 with TLS for SMTP. Your sign-in details stay on this computer.</p></div>}{!customServers && <button type="button" className="mail-advanced-toggle" aria-expanded={advanced} onClick={() => setAdvanced(true)}>Advanced server settings</button>}</section>
  const oauthFields = <section className="mail-provider-fields"><h3>{provider === 'gmail' ? 'Gmail' : 'Microsoft 365 / Outlook'}</h3>{builtInOAuth ? <p className="mail-oauth-ready">Rove’s secure sign-in is ready. Continue in your browser.</p> : <><p className="mail-help">This build needs a public desktop client ID for {provider === 'gmail' ? 'Google' : 'Microsoft'} sign-in.</p><label>OAuth client ID <span className="mail-required">required</span><input required value={clientId} onChange={event => { setClientId(event.target.value); if (error) setError('') }} placeholder={provider === 'gmail' ? 'From Google Cloud' : 'From Microsoft Entra'} /></label></>}<div className="mail-oauth-actions"><button type="button" className="mail-primary" disabled={busy || oauthWaiting} onClick={() => void beginOAuth()}>{oauthWaiting ? 'Waiting for sign-in…' : `Sign in with ${provider === 'gmail' ? 'Google' : 'Microsoft'}`}</button>{oauthSession && <a className="mail-oauth-link" href={oauthSession.url} target="_blank" rel="noreferrer">Open sign-in page again</a>}</div><details className="mail-advanced-auth"><summary>Advanced sign-in settings</summary><div className="mail-form-grid">{builtInOAuth && <label>OAuth client ID <span className="mail-optional">override</span><input value={clientId} onChange={event => { setClientId(event.target.value); if (error) setError('') }} placeholder="Use another public client" /></label>}<label>Client secret <span className="mail-optional">optional</span><input type="password" autoComplete="new-password" value={clientSecret} onChange={event => setClientSecret(event.target.value)} placeholder="Only for a custom client or local testing" /></label>{provider === 'microsoft' && <label>Tenant <span className="mail-optional">optional</span><input value={tenant} onChange={event => setTenant(event.target.value)} placeholder="common" /></label>}</div><div className="mail-token-fields"><p className="mail-help">Use an existing token</p><div className="mail-form-grid"><label className="mail-span-2">Access token<input type="password" autoComplete="new-password" value={accessToken} onChange={event => setAccessToken(event.target.value)} placeholder={current ? 'Leave empty to keep it' : 'Paste an OAuth access token'} /></label><label className="mail-span-2">Refresh token<input type="password" autoComplete="new-password" value={refreshToken} onChange={event => setRefreshToken(event.target.value)} placeholder="Recommended for long-lived access" /></label></div></div></details><p className="mail-help">{builtInOAuth ? 'Your tokens stay on this computer. Sign-in returns through a secure local window.' : 'Enter a public client ID. Your tokens stay on this computer and sign-in returns through a secure local window.'}</p></section>
  return <dialog className="mail-dialog" open onCancel={dismiss}><form onSubmit={submit}><header><div><small>MAIL ACCOUNT</small><h2>{current ? 'Edit account' : 'Connect an account'}</h2><p className="mail-dialog-subtitle">Choose your mail service. Rove keeps your sign-in details on this computer.</p></div><button className="mail-icon-button" type="button" aria-label="Close" onClick={dismiss}><Icon name="close" /></button></header><div className="mail-form-grid"><label className="mail-span-2">Mailbox provider<select value={providerChoice} onChange={event => chooseProvider(event.target.value)}><option value="imap:qq">QQ Mail</option><option value="imap:netease">163 / NetEase Mail</option><option value="imap:custom">Other IMAP / SMTP</option><option value="gmail">Gmail</option><option value="microsoft">Microsoft 365 / Outlook</option></select></label><label>Email<input required={provider === 'imap-smtp'} type="email" value={email} onChange={event => onEmailChange(event.target.value)} placeholder="you@example.com (optional for OAuth)" /></label><label>Account name <span className="mail-optional">optional</span><input value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Uses your email by default" /></label></div>{provider === 'imap-smtp' ? imapFields : oauthFields}{error && <p className="mail-error" role="alert">{error}</p>}<footer>{current && <button className="mail-danger" type="button" disabled={busy || oauthWaiting} onClick={async () => { setBusy(true); await mail.removeAccount(current.id); dismiss() }}>Remove account</button>}<button className="mail-secondary" type="button" onClick={dismiss}>Cancel</button>{(provider === 'imap-smtp' || oauthManualSave) && <button className="mail-primary" disabled={busy || oauthWaiting} type="submit">{busy ? 'Connecting…' : provider === 'imap-smtp' ? 'Save account' : 'Save token account'}</button>}</footer></form></dialog>
}

function Compose({ mail, close }: { mail: MailController; close(): void }) {
  const [to, setTo] = useState(''), [cc, setCc] = useState(''), [subject, setSubject] = useState(''), [bodyText, setBodyText] = useState(''), [attachments, setAttachments] = useState<MailMessage['attachments']>([]), [busy, setBusy] = useState(false), [draftId, setDraftId] = useState<string>(), [error, setError] = useState(''), input = useRef<HTMLInputElement>(null)
  const parse = (value: string) => value.split(',').map(item => item.trim()).filter(Boolean).map(address => ({ address }))
  const payload = () => ({ to: parse(to), cc: parse(cc), bcc: [], subject, bodyText, attachments })
  const addFiles = async (files: FileList | File[]) => {
    const next = [...attachments]
    for (const file of [...files]) {
      if (file.size > 32 * 1024 * 1024) { setError(`${file.name} is larger than 32 MiB.`); continue }
      if (next.length >= 20) { setError('A message can have up to 20 attachments.'); break }
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(reader.error ?? new Error('Could not read attachment.')); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.readAsDataURL(file) })
      next.push({ id: crypto.randomUUID(), filename: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, providerRef: `outgoing:${file.name}`, contentBase64: data })
    }
    setAttachments(next)
  }
  const save = async () => { setBusy(true); setError(''); try { const result = await mail.saveDraft({ ...(draftId ? { id: draftId } : {}), ...payload() }); setDraftId(result.providerRef ?? result.id) } catch (error) { setError(mail.friendlyError(error)) } finally { setBusy(false) } }
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setBusy(true); setError(''); try { await mail.send({ ...(draftId ? { id: draftId } : {}), ...payload() }); if (!mail.getSnapshot().error) close() } catch (error) { setError(mail.friendlyError(error)) } finally { setBusy(false) } }
  return <dialog className="mail-dialog" open onCancel={close}><form onSubmit={submit}><header><div><small>NEW MESSAGE</small><h2>Compose</h2></div><button className="mail-icon-button" type="button" aria-label="Close" onClick={close}><Icon name="close" /></button></header><label>To<input autoFocus required value={to} onChange={event => setTo(event.target.value)} placeholder="name@example.com, …" /></label><label>Cc<input value={cc} onChange={event => setCc(event.target.value)} /></label><label>Subject<input required value={subject} onChange={event => setSubject(event.target.value)} /></label><label>Message<textarea required rows={10} value={bodyText} onChange={event => setBodyText(event.target.value)} /></label><div className="mail-compose-attachments"><input ref={input} hidden type="file" multiple onChange={event => { if (event.target.files) void addFiles(event.target.files); event.target.value = '' }} /><button className="mail-secondary" type="button" onClick={() => input.current?.click()}><Icon name="plus" />Attach files</button>{attachments.map(item => <span key={item.id} className="mail-compose-attachment">{item.filename}<button type="button" aria-label={`Remove ${item.filename}`} onClick={() => setAttachments(value => value.filter(file => file.id !== item.id))}><Icon name="close" /></button></span>)}</div>{error && <p className="mail-error" role="alert">{error}</p>}<footer><button className="mail-secondary" type="button" onClick={close}>Discard</button><button className="mail-secondary" disabled={busy || !to || !subject} type="button" onClick={() => void save()}>Save draft</button><button className="mail-primary" disabled={busy} type="submit"><Icon name="send" />{busy ? 'Sending…' : 'Send'}</button></footer></form></dialog>
}

function ThreadRow({ thread, active, open }: { thread: MailThread; active: boolean; open(): void }) { const date = formatDateParts(thread.latestAt); return <button className="mail-thread-row" data-active={active} data-unread={thread.unread} onClick={open}><span className="mail-thread-dot" /><div className="mail-thread-copy"><strong>{thread.subject}</strong><small>{thread.participants.map(formatAddress).join(', ')}</small><p>{thread.snippet}</p></div><time dateTime={thread.latestAt} aria-label={[date.date, date.time].filter(Boolean).join(' ')}><span>{date.date}</span>{date.time && <span>{date.time}</span>}</time></button> }
function MailLoading() { return <div className="mail-loading" role="status" aria-live="polite"><span className="mail-loading-spinner" aria-hidden="true" /><strong>Loading mail</strong><small>Fetching the latest messages…</small></div> }
function folderIcon(item: { id: string; name: string; kind?: string }): Parameters<typeof Icon>[0]['name'] { const value = `${item.id} ${item.name} ${item.kind ?? ''}`.toLowerCase(); if (value.includes('sent') || value.includes('\u53d1\u4ef6')) return 'send'; if (value.includes('draft') || value.includes('\u8349\u7a3f')) return 'draft'; if (value.includes('trash') || value.includes('deleted') || value.includes('\u5783\u573e')) return 'trash'; if (value.includes('spam') || value.includes('junk')) return 'spam'; if (value.includes('archive') || value.includes('\u5f52\u6863')) return 'archive'; return 'folder' }
function Message({ message, mail }: { message: MailMessage; mail: MailController }) { const [expanded, setExpanded] = useState(true); return <article className="mail-message"><header><div><strong>{message.from.map(formatAddress).join(', ') || 'Unknown sender'}</strong><small>to {message.to.map(formatAddress).join(', ')}</small></div><time>{formatDate(message.date)}</time><button className="mail-icon-button" aria-label={expanded ? 'Collapse message' : 'Expand message'} onClick={() => setExpanded(value => !value)}>{expanded ? '−' : '+'}</button></header>{expanded && <div className="mail-message-body"><pre>{message.bodyText}</pre>{message.attachments.length > 0 && <div className="mail-attachments">{message.attachments.map(attachment => <button key={attachment.id} className="mail-attachment" onClick={async () => { try { const result = await mail.request<{ filename: string; mimeType: string; data: string }>('attachment', { accountId: mail.getSnapshot().accountId, attachment }); const blob = new Blob([Uint8Array.from(atob(result.data), char => char.charCodeAt(0))], { type: result.mimeType }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = result.filename; link.click(); URL.revokeObjectURL(link.href) } catch (error) { mail.reportError(error) } }}><Icon name="download" />{attachment.filename}</button>)}</div>}</div>}</article> }

export function MailView({ mail }: { mail: MailController }) {
  const state = useSyncExternalStore(mail.subscribe, mail.getSnapshot)
  const [accountDialog, setAccountDialog] = useState<'add' | 'edit'>()
  const [compose, setCompose] = useState(false)
  const [sidebarExpanded, setSidebarExpanded] = useState(false)
  const [listWidth, setListWidth] = useState(320)
  const [resizing, setResizing] = useState(false)
  const [searchText, setSearchText] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const resizeStart = useRef<{ x: number; width: number } | undefined>(undefined)
  const root = useRef<HTMLDivElement>(null)
  const selected = useMemo(() => state.threads.find(item => item.id === state.selectedThread), [state.threads, state.selectedThread])
  const visibleFolders = useMemo(() => {
    const priority = (item: { id: string; name: string; kind?: string }) => {
      const value = `${item.id} ${item.name} ${item.kind ?? ''}`.toLocaleLowerCase()
      if (value.includes('\\inbox') || value === 'inbox') return 0
      if (value.includes('\\sent') || value.includes('sent') || value.includes('发件') || value.includes('已发送')) return 1
      if (value.includes('\\draft') || value.includes('draft') || value.includes('草稿')) return 2
      if (value.includes('\\archive') || value.includes('archive') || value.includes('归档')) return 3
      if (value.includes('\\trash') || value.includes('trash') || value.includes('deleted') || value.includes('已删除')) return 4
      if (value.includes('\\junk') || value.includes('junk') || value.includes('spam') || value.includes('垃圾')) return 5
      return 10
    }
    // Keep every folder available. QQ Mail can return the Sent folder after a
    // long list of user folders; slicing before the priority sort made it
    // disappear from the module entirely.
    return state.folders.filter(item => item.id.toLocaleLowerCase() !== 'inbox').sort((left, right) => priority(left) - priority(right))
  }, [state.folders])
  const first = state.threads.length ? (state.page - 1) * 50 + 1 : 0
  const last = first ? first + state.threads.length - 1 : 0
  const selectedFolder = state.folders.find(item => item.id === state.folder)
  const knownTotal = !state.query && selectedFolder?.total !== undefined ? selectedFolder.total : undefined
  const total = state.total ?? knownTotal
  const count = total === undefined ? `${state.threads.length} threads` : state.totalUnit === 'messages' ? `${state.threads.length} threads · ~${total} messages` : `${first}–${last} of ${total}`
  const selectedIsSent = selectedFolder?.kind === '\\Sent' || `${selectedFolder?.id ?? ''} ${selectedFolder?.name ?? ''}`.toLocaleLowerCase().includes('sent') || `${selectedFolder?.id ?? ''} ${selectedFolder?.name ?? ''}`.includes('发件')
  const qqSentEmpty = !state.busy && !state.query && selectedIsSent && total === 0 && /(?:^|\.)qq\.com$/i.test(mail.account()?.inbound?.host ?? '')
  const needsGmailReauth = state.error?.startsWith('Gmail authorization is missing mail access.') ?? false

  useEffect(() => { void mail.refresh() }, [mail])
  useEffect(() => { setSearchText(state.query) }, [state.accountId])
  useEffect(() => () => { if (searchTimer.current) clearTimeout(searchTimer.current) }, [])
  useEffect(() => root.current ? mail.bindView?.(root.current) : undefined, [mail])
  useEffect(() => {
    if (!state.notice) return
    const timer = setTimeout(() => mail.dismissNotice(), 3500)
    return () => clearTimeout(timer)
  }, [state.notice, mail])
  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!resizeStart.current) return
      const next = resizeStart.current.width + event.clientX - resizeStart.current.x
      setListWidth(Math.max(220, Math.min(520, next)))
    }
    const end = () => {
      resizeStart.current = undefined
      setResizing(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end) }
  }, [])
  const startListResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    resizeStart.current = { x: event.clientX, width: listWidth }
    setResizing(true)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const adjustListWidth = (delta: number) => setListWidth(value => Math.max(220, Math.min(520, value + delta)))
  const layoutStyle = { '--mail-sidebar-width': sidebarExpanded ? '220px' : '54px', '--mail-list-width': `${listWidth}px` } as React.CSSProperties

  if (!state.snapshot.accounts.length) return <div className="rove-mail" ref={root}>
    <div className="mail-empty"><Icon name="mail" /><small>MAIL</small><h1>Your inbox, in Rove.</h1><p>Connect an IMAP/SMTP mailbox, Gmail or Microsoft 365. Sign-in details stay on this computer. Your Agent can help organize mail, with your approval before sending.</p><button className="mail-primary" onClick={() => setAccountDialog('add')}><Icon name="plus" />Connect an account</button></div>
    {accountDialog && <AccountDialog mail={mail} edit={accountDialog === 'edit'} close={() => setAccountDialog(undefined)} />}
  </div>

  return <div className="rove-mail" ref={root}>
    <header className="mail-heading"><div className="mail-brand"><Icon name="mail" /><div><small>ROVE / MODULE</small><h1>Mail</h1></div></div><div className="mail-heading-actions"><select aria-label="Mail account" value={state.accountId} onChange={event => { void mail.selectAccount(event.target.value) }}>{state.snapshot.accounts.map(account => <option key={account.id} value={account.id}>{account.displayName || account.email}</option>)}</select><Button icon="refresh" aria-label="Refresh" onClick={() => { void mail.refresh() }} /><Button icon="settings" aria-label="Account settings" onClick={() => setAccountDialog('edit')} /><button className="mail-primary mail-compose" onClick={() => setCompose(true)}><Icon name="plus" />Compose</button></div></header>
    <div className="mail-layout" style={layoutStyle}>
      <aside className="mail-sidebar" data-expanded={sidebarExpanded}>
        <button className="mail-sidebar-toggle" type="button" aria-expanded={sidebarExpanded} title={sidebarExpanded ? 'Collapse folder names' : 'Show folder names'} onClick={() => setSidebarExpanded(value => !value)}><Icon name={sidebarExpanded ? 'chevronLeft' : 'chevronRight'} /><span>Folders</span></button>
        <button className="mail-folder-row" title="Inbox" aria-label="Inbox" data-active={!state.folder} onClick={() => { void mail.search(state.query, '') }}><Icon name="mail" /><span className="mail-folder-label">Inbox</span>{(state.folders.find(item => item.id.toLowerCase() === 'inbox')?.unread ?? 0) > 0 && <strong>{state.folders.find(item => item.id.toLowerCase() === 'inbox')?.unread}</strong>}</button>
        {visibleFolders.map(item => <button key={item.id} className="mail-folder-row" title={item.name} aria-label={item.name} data-active={state.folder === item.id} onClick={() => { void mail.search(state.query, item.id) }}><Icon name={folderIcon(item)} /><span className="mail-folder-label">{item.name}</span>{item.unread > 0 && <strong>{item.unread}</strong>}</button>)}
        <div className="mail-sidebar-foot"><button title="Add account" aria-label="Add account" onClick={() => setAccountDialog('add')}><Icon name="plus" /><span className="mail-folder-label">Add account</span></button>{state.accountId && <button title={mail.account()?.enabled ? 'Pause sync' : 'Enable sync'} aria-label={mail.account()?.enabled ? 'Pause sync' : 'Enable sync'} onClick={() => void mail.patchAccount({ id: state.accountId, enabled: !mail.account()?.enabled })}><Icon name={mail.account()?.enabled ? 'pause' : 'play'} /><span className="mail-folder-label">{mail.account()?.enabled ? 'Pause sync' : 'Enable sync'}</span></button>}</div>
      </aside>
      <section className="mail-list"><div className="mail-list-toolbar"><input ref={searchRef} type="search" placeholder="Search mail" value={searchText} onChange={event => { const value = event.target.value; setSearchText(value); if (searchTimer.current) clearTimeout(searchTimer.current); searchTimer.current = setTimeout(() => { void mail.search(value, state.folder) }, 350) }} /><span>{state.loading ? 'Loading mail…' : state.busy ? 'Working…' : count}</span></div>{state.error && <div className="mail-error-block" role="alert"><p className="mail-error">{state.error}</p>{needsGmailReauth && <button className="mail-secondary mail-error-action" type="button" onClick={() => setAccountDialog('edit')}>Reconnect Gmail</button>}</div>}{state.loading && !state.threads.length ? <MailLoading /> : <>{state.threads.map(thread => <ThreadRow key={thread.id} thread={thread} active={thread.id === state.selectedThread} open={() => void mail.openThread(thread.id)} />)}<div className="mail-pagination" aria-label="Mail pages"><button className="mail-button" aria-label="Previous page" title="Previous page" disabled={state.busy || state.page <= 1} onClick={() => void mail.previousPage()}><Icon name="chevronLeft" /></button><span>Page {state.page}</span><button className="mail-button" aria-label="Next page" title="Next page" disabled={state.busy || !state.cursor} onClick={() => void mail.nextPage()}><Icon name="chevronRight" /></button></div>{!state.threads.length && !state.busy && <div className="mail-list-empty">{qqSentEmpty ? <><strong>QQ IMAP reports an empty Sent folder.</strong><p className="mail-folder-note">Messages sent from QQ web or its official clients may not be exposed through IMAP. Rove can show the messages QQ makes available here; SMTP messages saved to the server should appear after refresh.</p></> : 'No messages found.'}</div>}</>}</section>
      <div className="mail-resize-handle" data-separator={resizing ? 'active' : undefined} role="separator" tabIndex={0} aria-label="Resize message list" aria-valuemin={220} aria-valuemax={520} aria-valuenow={listWidth} onPointerDown={startListResize} onKeyDown={event => { if (event.key === 'ArrowLeft') { event.preventDefault(); adjustListWidth(-16) } else if (event.key === 'ArrowRight') { event.preventDefault(); adjustListWidth(16) } }} />
      <main className="mail-reader">{selected ? <><header className="mail-reader-heading"><div><small>{selected.participants.map(formatAddress).join(', ')}</small><h2>{selected.subject}</h2></div><div><Button icon="check" aria-label="Mark read" onClick={() => void mail.markRead(selected.id, true)} /><Button icon="archive" aria-label="Archive" onClick={() => void mail.archive(selected.id)} /></div></header><div className="mail-messages">{state.messages.map(message => <Message key={message.id} message={message} mail={mail} />)}</div></> : <div className="mail-reader-empty"><Icon name="mail" /><p>Select a thread to read it.</p></div>}</main>
    </div>{accountDialog && <AccountDialog mail={mail} edit={accountDialog === 'edit'} close={() => setAccountDialog(undefined)} />}{compose && <Compose mail={mail} close={() => setCompose(false)} />}
  </div>
}
