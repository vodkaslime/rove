import { statusLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import type { NativeConnectionStatus } from '../../electron/connection-types.js'
import { friendlyErrorText } from './friendly-error.js'
import type { SavedConnectionsSnapshot } from '../../electron/saved-connection-types.js'
import type { SshConnectionProgress, SshPrompt } from '../../electron/ssh-types.js'

/** Keep connection actions visible while preserving the original multiline failure. */
function ConnectionError({ message }: { message: string }) {
  const { t, locale } = useI18n()
  const summary = friendlyErrorText(message, t)
  return <div className="connection-error" role="alert"><p>{summary}</p>
    <details key={message}><summary>{t("Error details")}</summary><pre>{message}</pre></details>
  </div>
}

function ConnectionLocation({ hostname, workspace, origin }: { hostname: string; workspace: string; origin: string }) {
  const { t } = useI18n()
  const shortWorkspace = workspace.split(/[\\/]/).filter(Boolean).at(-1) || workspace
  return <div className="connection-location"><strong>{hostname}</strong><br /><span>{shortWorkspace}</span>
    <details><summary>{t("Connection details")}</summary><code>{workspace}</code><small>{origin}</small></details>
  </div>
}

function SshQuestion({ prompt, destination }: { prompt: SshPrompt; destination: string }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [answer, setAnswer] = useState(''), [error, setError] = useState('')
  useEffect(() => { const element = dialog.current!; element.showModal(); return () => element.close() }, [])
  const respond = async (value?: string) => {
    setAnswer(''); setError('')
    try { await window.rove.connections.answerSsh(prompt.id, value) }
    catch (error) { setError(friendlyErrorText(error, t)) }
  }
  return <dialog ref={dialog} className="settings-dialog connection-dialog ssh-question" aria-labelledby="ssh-question-title"
    onCancel={event => { event.preventDefault(); void respond() }}>
    <h2 id="ssh-question-title">{prompt.kind === 'confirm' ? t("Verify SSH host") : t("SSH authentication")}</h2>
    <p>{destination}</p><pre>{prompt.message}</pre>
    <form className="connection-form" onSubmit={event => { event.preventDefault(); void respond(prompt.kind === 'confirm' ? 'yes' : answer) }}>
      {prompt.kind === 'secret' && <label>{t("SSH response")}<input autoFocus type="password" autoComplete="off" spellCheck={false} value={answer} onChange={event => setAnswer(event.target.value)} /></label>}
      {prompt.kind === 'confirm' && <p>{t("Check this fingerprint against the host you intend to connect to. OpenSSH will record your decision in its known-hosts file.")}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="module-actions"><button type="button" onClick={() => void respond()}>{t("Cancel SSH authentication")}</button>
        <button type="submit">{prompt.kind === 'confirm' ? t("Trust this host") : t("Continue")}</button></div>
    </form>
  </dialog>
}

function useSshStatus() {
  const [status, setStatus] = useState<SshConnectionProgress | null>(null)
  useEffect(() => {
    let active = true, revision = 0
    const refresh = async () => {
      const current = ++revision
      try { const value = await window.rove.connections.sshStatus(); if (active && current === revision) setStatus(value) }
      catch { /* The native startup/error surface owns an unavailable connection service. */ }
    }
    const off = window.rove.connections.onChanged(() => { void refresh() })
    void refresh()
    return () => { active = false; revision++; off() }
  }, [])
  return status
}

/** OpenSSH challenges remain available during startup restoration and connection recovery. */
function SshAuthentication() {
  const status = useSshStatus()
  return status?.prompt ? <SshQuestion key={status.prompt.id} prompt={status.prompt} destination={status.destination} /> : null
}

function SshPreparation() {
  const { t, locale } = useI18n()
  const status = useSshStatus()
  const [error, setError] = useState('')
  if (!status?.preparation) return null
  const preparation = status.preparation
  const labels = { checking: t("Checking remote project…"), transferring: t("Sending Rove to the remote machine…"), installing: t("Preparing the remote workspace…"), starting: t("Opening the remote workspace…") }
  return <div className="connection-notice" role="status" aria-label={t("Remote project preparation")}>
    <span>{status.destination} · {labels[preparation.phase]}</span>
    {preparation.phase === 'installing' && <p className="session-help">{t("Cancelling closes this connection. An installation already in progress finishes on the remote machine.")}</p>}
    {preparation.phase === 'transferring' && <><progress aria-label={t("Remote workspace transfer")} max={preparation.bytes} value={preparation.transferred} />
      <span>{Math.round((preparation.transferred ?? 0) / 1048576)} / {Math.round((preparation.bytes ?? 0) / 1048576)} {t(" MB")}</span></>}
    <button type="button" onClick={() => { void window.rove.connections.cancel().catch(error => setError(friendlyErrorText(error, t))) }}>{t("Cancel preparation")}</button>
    {error && <span role="alert">{error}</span>}
  </div>
}

export function useConnection() {
  const { t } = useI18n()
  const [status, setStatus] = useState<NativeConnectionStatus>()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<SavedConnectionsSnapshot>()
  useEffect(() => {
    let active = true
    let generation = 0
    const refresh = () => { const request = ++generation; void Promise.all([window.rove.connections.status(), window.rove.connections.list()]).then(([value, saved]) => {
      if (active && request === generation) { setStatus(value); setSaved(saved); setError('') }
    }, error => { if (active) setError(friendlyErrorText(error, t)) }) }
    const off = window.rove.connections.onChanged(refresh)
    refresh()
    return () => { active = false; off() }
  }, [])
  return { status, saved, error }
}

function SaveConnection({ status, saved }: { status: Extract<NativeConnectionStatus, { kind: 'remote' }>; saved: SavedConnectionsSnapshot }) {
  const { t, locale } = useI18n()
  const managed = Boolean(status.ssh?.project)
  const current = saved.connections.find(row => row.id === status.savedId)
  const [name, setName] = useState(current?.name ?? status.hostname)
  const [remember, setRemember] = useState(current?.rememberSignIn ?? false)
  const [startup, setStartup] = useState(current?.openOnStartup ?? false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [savedNotice, setSavedNotice] = useState(false)
  useEffect(() => {
    setName(current?.name ?? status.hostname); setRemember(current?.rememberSignIn ?? false); setStartup(current?.openOnStartup ?? false)
  }, [current?.id])
  const save = async () => {
    setBusy(true); setMessage(''); setSavedNotice(false)
    try { await window.rove.connections.save({ revision: saved.revision, name, rememberSignIn: managed ? false : remember, openOnStartup: startup }); setSavedNotice(true) }
    catch (error) { setMessage(friendlyErrorText(error, t)) }
    finally { setBusy(false) }
  }
  return <fieldset className="saved-connection" disabled={busy}>
    <legend>{current ? t("Saved connection") : t("Save this connection")}</legend>
    <label>{t("Connection name")}<input value={name} maxLength={100} onChange={event => setName(event.target.value)} /></label>
    {managed ? <p className="session-help">{t("Rove uses SSH to start or reconnect to this project. SSH may ask for authentication when opening it.")}</p> : <>
      <label className="connection-check"><input type="checkbox" checked={remember} disabled={!saved.storage.available && !remember} onChange={event => { setRemember(event.target.checked); if (!event.target.checked) setStartup(false) }} />{t("Remember sign-in in system credential storage")}</label>
      {!saved.storage.available && <p className="session-help">{t("System credential storage is unavailable. You can save the connection and sign in when opening it.")}</p>}
    </>}
    <label className="connection-check"><input type="checkbox" checked={startup} disabled={!managed && !remember} onChange={event => setStartup(event.target.checked)} />{t("Open when Rove starts")}</label>
    <p className="session-help">{t("Keeps this project, conversation and browser drafts. Your sign-in details are never saved.")}</p>
    {current?.error && <ConnectionError message={current.error} />}
    {savedNotice && <p role="status">{t("Connection saved.")}</p>}
    {message && <p role="alert">{message}</p>}
    <div className="module-actions"><button type="button" disabled={!name.trim()} onClick={() => void save()}>{busy ? t("Saving…") : t("Save connection")}</button></div>
  </fieldset>
}

/** Credentials exist only in this form until the native carrier exchanges them. */
function ConnectionForm({ status, saved, onConnected, recovery = false }: { status?: NativeConnectionStatus; saved?: SavedConnectionsSnapshot; onConnected?(): void; recovery?: boolean }) {
  const { t, locale } = useI18n()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [savedId, setSavedId] = useState('')
  const [transport, setTransport] = useState('url')
  const [destination, setDestination] = useState('')
  const [configFile, setConfigFile] = useState('')
  const [identityFile, setIdentityFile] = useState('')
  const [project, setProject] = useState('')
  const selected = saved?.connections.find(row => row.id === savedId)
  const [startup, setStartup] = useState(false)
  useEffect(() => setStartup(selected?.openOnStartup ?? false), [selected?.id, selected?.openOnStartup])
  const remote = status?.kind === 'remote'
  const managed = remote ? Boolean(status.ssh?.project) : selected ? Boolean(selected.ssh?.project) : transport === 'ssh-project'
  const act = async (disconnect = false) => {
    setBusy(true); setError('')
    try {
      if (disconnect) await window.rove.connections.disconnect()
      else if (remote) await window.rove.connections.reconnect(url.trim() || undefined)
      else if (selected) await window.rove.connections.open(selected.id, url.trim() || undefined)
      else if (transport === 'ssh-project') await window.rove.connections.openSshProject({ destination: destination.trim(), configFile: configFile.trim() || undefined, identityFile: identityFile.trim() || undefined }, project.trim())
      else if (transport === 'ssh') await window.rove.connections.connectSsh(url.trim(), { destination: destination.trim(), configFile: configFile.trim() || undefined, identityFile: identityFile.trim() || undefined })
      else await window.rove.connections.connect(url.trim())
      setUrl('')
      onConnected?.()
    } catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setBusy(false) }
  }
  const cancel = () => { void window.rove.connections.cancel().catch(error => setError(friendlyErrorText(error, t))) }
  const stopHost = async () => {
    setBusy(true); setError('')
    try { await window.rove.connections.stopHost() }
    catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setBusy(false) }
  }
  return <form className="connection-form" onSubmit={event => { event.preventDefault(); void act() }}>
    {remote ? <>
      <ConnectionLocation hostname={status.hostname} workspace={status.workspace} origin={status.origin} />
      {status.ssh && <p>{t("SSH · ")}{status.ssh.destination}</p>}
      <p role="status">{status.phase === 'connected' ? t("Connected") : status.phase === 'connecting' ? t("Connecting…") : t("Disconnected")}</p>
      {status.notice && <p role="status">{status.notice}</p>}
      {status.error && <ConnectionError message={status.error} />}
      <p>{t("Terminals, files and model settings stay with this remote workspace. Disconnecting keeps its shells and Agent conversations running. Closing a window closes its terminals when the workspace is reachable. Offline cleanup is retained for reconnection.")}</p>
    </> : <p>{t("Open a remote project over SSH, or connect to a running Rove workspace service. Your local workspace stays open.")}</p>}
    {!remote && !selected && <>
      <label>{t("Connection method")}<select aria-label={t("Connection method")} disabled={busy} value={transport} onChange={event => setTransport(event.target.value)}>
        <option value="url">{t("Sign-in URL")}</option><option value="ssh-project">{t("SSH project")}</option><option value="ssh">{t("SSH · running workspace")}</option>
      </select></label>
      {(transport === 'ssh' || transport === 'ssh-project') && <fieldset className="saved-connection" disabled={busy}>
        <legend>{t("SSH connection")}</legend>
        <label>{t("SSH destination")}<input required placeholder={t("devbox or user@hostname")} value={destination} onChange={event => setDestination(event.target.value)} /></label>
        {managed && <label>{t("Remote project directory")}<input required placeholder={"~/projects/my-app"} value={project} onChange={event => setProject(event.target.value)} /></label>}
        <p className="session-help">{t("Uses this computer’s OpenSSH configuration, keys, agent and host verification. ")}{managed ? t("Choose an existing directory. Rove prepares the workspace service in your remote user account and reuses it when you return.") : t("Enter the sign-in URL shown by the running remote workspace below.")}</p>
        <details><summary>{t("SSH file options")}</summary>
          <label>{t("SSH configuration file")}<input placeholder={t("Use the system SSH configuration")} value={configFile} onChange={event => setConfigFile(event.target.value)} /></label>
          <label>{t("SSH identity file")}<input placeholder={t("Use configured keys or the SSH agent")} value={identityFile} onChange={event => setIdentityFile(event.target.value)} /></label>
        </details>
      </fieldset>}
    </>}
    {!remote && Boolean(saved?.connections.length) && <>
      <label>{t("Saved connection")}<select aria-label={t("Saved connection")} disabled={busy} value={savedId} onChange={event => { setSavedId(event.target.value); setUrl(''); setError('') }}>
        <option value="">{t("New connection")}</option>
        {saved!.connections.map(row => <option key={row.id} value={row.id}>{row.name}{row.error ? t(" — needs attention") : ''}</option>)}
      </select></label>
      {selected && <>
        <ConnectionLocation hostname={selected.hostname} workspace={selected.workspace} origin={selected.origin} />
        {selected.ssh && <p>{t("SSH · ")}{selected.ssh.destination}</p>}
        {selected.error && <ConnectionError message={selected.error} />}
        <label className="connection-check"><input type="checkbox" disabled={busy || !selected.rememberSignIn && !managed} checked={startup} onChange={event => {
          setStartup(event.target.checked)
          setBusy(true)
          void window.rove.connections.startup(selected.id, event.target.checked, saved!.revision).catch(error => { setStartup(selected.openOnStartup); setError(friendlyErrorText(error, t)) }).finally(() => setBusy(false))
        }} />{t("Open when Rove starts")}</label>
        <div className="module-actions"><button className="connection-forget" type="button" disabled={busy} onClick={() => {
          setBusy(true)
          void window.rove.connections.forget(selected.id, saved!.revision).then(() => { setSavedId(''); setUrl('') }, error => setError(friendlyErrorText(error, t))).finally(() => setBusy(false))
        }}>{t("Forget saved connection")}</button></div>
        <p className="session-help">{t("Forgetting removes saved sign-in and startup preferences. Open windows, browser drafts and remote files are kept.")}</p>
      </>}
    </>}
    {status?.kind === 'local' && Boolean(status.pendingCleanup?.length) && <div role="status" aria-label={t("Pending remote cleanup")}>
      <p>{t("Closed remote windows are awaiting cleanup. Rove retries while open; after restarting, reconnect to the original workspace to finish.")}</p>
      <ul>{status.pendingCleanup!.map(row => <li key={`${row.origin}/${row.instanceId}/${row.windowId}`}>{row.hostname} · {row.workspace} · {row.origin}{' '}
        <button type="button" disabled={busy} onClick={() => { void window.rove.connections.forgetCleanup(row).catch(error => setError(friendlyErrorText(error, t))) }}>{t("Forget cleanup…")}</button></li>)}</ul>
    </div>}
    {managed && (!remote || status.phase !== 'connected') && <p className="session-help">{t("Rove will prepare this project’s remote workspace and sign in over SSH. A running workspace and its Agent conversations are reused.")}</p>}
    {!managed && (!remote || status.phase !== 'connected' || recovery) && <>
      <label>{remote || selected?.hasSignIn ? t("Sign-in URL (optional)") : t("Sign-in URL")}<input autoFocus type="password" name="host-sign-in" autoComplete="off" spellCheck={false}
        aria-label={t("Sign-in URL")} required={!remote && !selected?.hasSignIn} disabled={busy} value={url} onChange={event => setUrl(event.target.value)} /></label>
      <p className="session-help">{(remote && status.ssh || selected?.ssh || transport === 'ssh') ? t("Use the remote workspace’s sign-in URL when a fresh sign-in is needed. Rove creates the local SSH forward; the token URL is never saved.") : remote ? t("Reconnect with the current session, or enter a new sign-in URL if the workspace restarted.") : selected ? selected.hasSignIn ? t("Use saved sign-in, or enter a current URL if sign-in expired or the forwarded address changed.") : t("Sign-in was not saved. Enter the current sign-in URL.") : t("Use the complete sign-in URL shown by the workspace. It is cleared after connecting and is not saved.")}</p>
    </>}
    <SshPreparation />
    {error && <ConnectionError message={error} />}
    <div className="module-actions">
      {remote && status.phase === 'connected' && !recovery
        ? <button type="button" disabled={busy} onClick={() => void act(true)}>{t("Disconnect")}</button>
        : <button type="submit" disabled={busy || !status}>{busy ? t("Connecting…") : remote ? t("Reconnect") : t("Connect")}</button>}
      {busy && <button type="button" onClick={cancel}>{t("Cancel connection")}</button>}
      {remote && status.phase === 'connected' && status.stopSupported && !recovery && <button type="button" disabled={busy} onClick={() => void stopHost()}>{t("Stop remote workspace…")}</button>}
    </div>
    {remote && status.phase === 'connected' && saved && <SaveConnection status={status} saved={saved} />}
  </form>
}

function ConnectionDialog({ onClose }: { onClose(): void }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const { status, saved, error } = useConnection()
  useEffect(() => {
    const element = dialog.current!, previous = document.activeElement
    element.showModal()
    return () => {
      void window.rove.connections.cancel().catch(() => undefined)
      element.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  return <dialog ref={dialog} className="settings-dialog connection-dialog" aria-labelledby="connection-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header><h2 id="connection-title">{window.rove.connections.remote ? t("Remote connection") : t("Connect to remote workspace")}</h2><button onClick={onClose}>{t("Close")}</button></header>
    <div className="connection-dialog-content">
      {error && <p role="alert">{error}</p>}
      <ConnectionForm status={status} saved={saved} onConnected={onClose} />
    </div>
  </dialog>
}

/** Native connection actions remain usable without an initialized Client graph. */
export function ConnectionControl({ remoteOnly = false, showAuthentication = true, className }: { remoteOnly?: boolean; showAuthentication?: boolean; className?: string } = {}) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const { status, error } = useConnection()
  return <>
    {showAuthentication && <SshAuthentication />}
    {(!remoteOnly || window.rove.connections.remote) && <button className={['connection-control', className].filter(Boolean).join(' ')} aria-label={window.rove.connections.remote ? t("Remote connection") : t("Connect to remote workspace")}
      title={status?.kind === 'remote' ? `${status.hostname} · ${status.workspace} · ${statusLabel(t, status.phase)}` : t("Open a remote workspace")}
      onClick={() => setOpen(true)}>{status?.kind === 'remote' ? `${status.hostname} · ${statusLabel(t, status.phase)}` : t("Connect to remote workspace…")}</button>}
    {error && <span role="alert">{error}</span>}
    {open && <ConnectionDialog onClose={() => setOpen(false)} />}
  </>
}

export function RemoteRecovery() {
  const { t, locale } = useI18n()
  const { status, saved, error } = useConnection()
  return <section aria-label={t("Remote connection recovery")}>
    <SshAuthentication />
    <h1>{status?.kind === 'remote' && status.phase === 'disconnected' ? t("Remote workspace disconnected") : t("Could not open the remote workspace")}</h1>
    {error && <p role="alert">{error}</p>}
    <ConnectionForm status={status} saved={saved} recovery />
  </section>
}

/** A restarted Host must be visible even after recovery closes its connection form. */
export function ConnectionNotice() {
  const { t, locale } = useI18n()
  const { status, saved } = useConnection()
  const [error, setError] = useState('')
  if (status?.kind === 'local' && status.restoring) return <div className="connection-notice" role="status">
    {t("Opening saved remote connections…")}{' '}<button type="button" onClick={() => { void window.rove.connections.cancel().catch(error => setError(friendlyErrorText(error, t))) }}>{t("Cancel automatic opening")}</button>
    <SshPreparation />
    {error && <span role="alert">{error}</span>}
  </div>
  const message = status?.kind === 'remote' ? status.noticeKey ? t(status.noticeKey) : status.notice : saved?.connections.some(row => row.error) ? t("Some saved connections need attention. Open Remote connection to retry or update sign-in.") : undefined
  return message ? <p className="empty-state connection-notice" role="status">{message}</p> : null
}
