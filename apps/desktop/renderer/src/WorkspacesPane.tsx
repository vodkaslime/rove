import { useI18n } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import type { ClientRuntime, FrameProps } from './client-types.js'
import { openNativeWorkspace } from './workspace-navigation.js'
import { ConnectionControl } from './ConnectionControl.js'
import { ActionMenu, Icon } from './WorkbenchControls.js'
import { friendlyErrorText } from './friendly-error.js'
import type { WorkspaceLayoutControls } from './Workspace.js'

/** Folder navigation remains available when the current Host cannot boot. */
export function WorkspaceControl({ name, client, renderSlot, layout }: { name?: string; client?: ClientRuntime; renderSlot?: FrameProps['renderSlot']; layout?: WorkspaceLayoutControls }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const [navigationError, setNavigationError] = useState('')
  useEffect(() => window.rove.workspaces.onShow(() => setOpen(true)), [])
  useEffect(() => window.rove.workspaces.onNavigate(path => {
    setNavigationError('')
    const navigation = client ? openNativeWorkspace(client.ctx, path) : window.rove.workspaces.reopen(path)
    void navigation.catch(error => setNavigationError(friendlyErrorText(error, t)))
  }), [client])
  return <>
    {name ? <ActionMenu label={t("Workspace menu")} className="workspace-picker" actions={[
      { id: 'open', label: t("Open workspace…"), icon: 'folder', shortcut: 'Mod O', run: () => setOpen(true) },
      ...(layout ? [
        { id: 'divider', type: 'separator' as const },
        { id: 'status', type: 'label' as const, text: layout.saving ? t("Saving layout…") : layout.changed ? t("Layout changed") : layout.canSave ? t("Workspace layout") : t("Layout saved") },
        { id: 'save', label: t("Save layout"), icon: 'layout' as const, disabled: layout.saving || !layout.canSave, run: layout.save },
        { id: 'help', label: t("Terminal shortcuts"), run: layout.showShortcuts },
      ] : []),
    ]}><span className="workspace-name">{name}</span>{layout?.changed && <span className="workspace-layout-indicator" aria-label={t("Layout changed")} title={t("Layout changed — save from this menu")}>•</span>}<Icon name="chevron" /></ActionMenu>
      : <button className="workspace-picker" aria-label={t("Open workspace")} title={t("Open workspace (Ctrl/Cmd+O)")} onClick={() => setOpen(true)}><span>{t("Open workspace…")}</span><Icon name="chevron" /></button>}
    {navigationError && <span className="error" role="alert">{navigationError}</span>}
    {open && <WorkspacesPane client={client} renderSlot={renderSlot} onClose={() => setOpen(false)} />}
  </>
}

function WorkspacesPane({ onClose, client, renderSlot }: { onClose(): void; client?: ClientRuntime; renderSlot?: FrameProps['renderSlot'] }) {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof window.rove.workspaces.list>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [remotePath, setRemotePath] = useState('')
  const remote = window.rove.connections.remote
  const [browsing, setBrowsing] = useState(false)
  const close = () => { client?.ctx.layout.beginNavigation(); onClose() }
  const refresh = async () => {
    try { setSnapshot(await window.rove.workspaces.list()); setError('') }
    catch (error) { setError(friendlyErrorText(error, t)) }
  }
  useEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    element.showModal()
    void refresh()
    return () => {
      element.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  const open = async (path?: string) => {
    if (remote && client && path === undefined) {
      if (!renderSlot || client.slots.entries('rove.workspace.directoryFlow').length === 0) {
        setError(t("Remote folder browsing is temporarily unavailable. Reconnect the workspace and try again."))
        return
      }
      client.ctx.layout.beginNavigation()
      dialog.current?.close()
      setBrowsing(true)
      return
    }
    setBusy(true); setError('')
    let changed = false
    try {
      changed = client ? await openNativeWorkspace(client.ctx, path) : (await window.rove.workspaces.reopen(path)).changed
      if (changed) onClose()
    }
    catch (error) { setError(friendlyErrorText(error, t)) }
    finally {
      setBusy(false)
      if (browsing) {
        setBrowsing(false)
        if (!changed && dialog.current?.isConnected) dialog.current.showModal()
      }
    }
  }
  const forget = async (path: string) => {
    setBusy(true); setError('')
    try { setSnapshot(await window.rove.workspaces.forget(path)) }
    catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setBusy(false) }
  }
  const openWindow = async () => {
    setBusy(true); setError('')
    try { if ((await window.rove.workspaces.openWindow()).changed) onClose() }
    catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setBusy(false) }
  }
  return <><dialog ref={dialog} className="settings-dialog workspaces-dialog" aria-labelledby="workspaces-title" onCancel={event => { event.preventDefault(); if (client || !busy) close() }}>
    <header><h2 id="workspaces-title">{t("Workspaces")}</h2><button disabled={!client && busy} onClick={close}>{t("Close")}</button></header>
    <p className="workspaces-intro">{t("Each folder keeps its own saved modules, conversations and saved layout.")}</p>
    {snapshot && <p className="workspace-current">{t("Current folder: ")}<code>{snapshot.current.split(/[\\/]/).filter(Boolean).at(-1) ?? snapshot.current}</code></p>}
    <p className="workspaces-detail">{remote ? t("Choose a folder in the remote workspace. Switching keeps its terminals, extensions and drafts with that folder.") : client ? t("Switching keeps terminals, extensions and drafts with each folder.") : t("Open a folder to restart the workspace. Saved modules and conversation history remain available.")}</p>
    <div className="workspaces-actions" aria-label={t("Workspace")}>
      {remote && !client ? <form className="workspaces-remote-form" onSubmit={event => { event.preventDefault(); void open(remotePath) }}>
        <label>{t("Remote folder")}<input autoFocus required value={remotePath} onChange={event => setRemotePath(event.target.value)} /></label><button className="workspaces-action workspaces-action-primary" disabled={busy}>{t("Open remote folder")}</button>
      </form> : <button className="workspaces-action workspaces-action-primary" autoFocus disabled={busy} onClick={() => void open()}>{t("Open folder…")}</button>}
      {!remote && <button className="workspaces-action" disabled={busy} onClick={() => void openWindow()}>{t("Open in new window…")}</button>}
      {!remote && <ConnectionControl showAuthentication={false} className="workspaces-action" />}
    </div>
    {error && <p className="error" role="alert">{error} <button disabled={busy} onClick={() => void refresh()}>{t("Refresh recent folders")}</button></p>}
    {!snapshot && !error && <p role="status">{t("Loading recent folders…")}</p>}
    {snapshot && <>
      <h3>{t("Recent folders")}</h3>
      {!snapshot.recent.length && <p className="empty-state">{t("No recent folders yet.")}</p>}
      <ul className="session-list">{snapshot.recent.map(entry => <li className={`session-row${entry.path === snapshot.current ? ' current' : ''}`} key={entry.path} data-workspace-path={entry.path}>
        <button className="session-select" disabled={busy || !entry.available || entry.path === snapshot.current} aria-current={entry.path === snapshot.current ? 'true' : undefined} onClick={() => void open(entry.path)}>
          <strong>{entry.title}{entry.path === snapshot.current ? t(" · Current") : ''}</strong>
          <small className="workspace-path">{entry.path}</small>
          {!entry.available && <small>{t("Folder unavailable")}{entry.error && <details><summary>{t("Why it is unavailable")}</summary><pre>{entry.error}</pre></details>}</small>}
        </button>
        {entry.path !== snapshot.current && <button className="config-button" disabled={busy} aria-label={t("Forget {title}", { title: entry.title })} onClick={() => void forget(entry.path)}>{t("Forget")}</button>}
      </li>)}</ul>
      <p className="session-help">{t("Forget removes a folder from this list. Its files and conversations stay on disk.")}</p>
    </>}
  </dialog>
    {remote && renderSlot?.('rove.workspace.directoryFlow', { open: browsing, busy,
      onPicked: path => { void open(path) },
      onCancel: () => { setBrowsing(false); dialog.current?.showModal() },
      onError: message => { setError(message); setBrowsing(false); dialog.current?.showModal() },
    })}
  </>
}

export function WorkspaceTransition() {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => window.rove.workspaces.onChanging(busy => {
    if (busy) dialog.current?.showModal()
    else dialog.current?.close()
  }), [])
  return <dialog ref={dialog} className="runtime-transition" aria-label={t("Opening workspace")} onCancel={event => event.preventDefault()}>
    <h2>{t("Opening workspace")}</h2>
    <p role="status">{t("Closing the current workspace and loading the selected folder…")}</p>
  </dialog>
}
