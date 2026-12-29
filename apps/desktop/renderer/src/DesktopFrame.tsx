import { ApplicationSearch } from './ApplicationSearch.js'
import { useWorkspaceMotion } from './workspace-motion.js'
import { useApplicationProviders, searchFrame } from './search-providers.js'
import { waitForSearchTarget } from '@rove/runtime/search'
import { useI18n } from './i18n.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { ClientRuntime, DesktopClient, FrameProps } from './client-types.js'
import type { ModuleView, RoveModule, TerminalContext } from '@rove/runtime'
import { WorkspaceControl, WorkspaceTransition } from './WorkspacesPane.js'
import { ClientPackageStatus } from './ClientPackageStatus.js'
import { friendlyErrorText } from './friendly-error.js'
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels'
import { ConnectionControl, ConnectionNotice } from './ConnectionControl.js'
import { Icon } from './WorkbenchControls.js'
import { Brand } from './Brand.js'
import type { WorkspaceLayoutControls } from './Workspace.js'
import { ModulesLibrary, type ModuleLibraryData } from './ModulesLibrary.js'

const NO_VIEWS: ModuleView[] = []

export function frameSlots(frame: FrameProps['frame'], native: FrameProps['renderSlot']): FrameProps['renderSlot'] {
  return (slot, props, options) => slot === 'main' || slot === 'shell.overlay' || slot === 'sidebar'
    ? frame.renderSlot(slot, props as never, options as never)
    : native(slot, props, options)
}

function RuntimeTransition() {
  const { t, locale } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => window.rove.onRuntimeChange(busy => {
    if (busy) dialog.current?.showModal()
    else dialog.current?.close()
  }), [])
  return <dialog ref={dialog} className="runtime-transition" aria-label={t("Updating extensions")} onCancel={event => event.preventDefault()}>
    <h2>{t("Updating extensions")}</h2>
    <p role="status">{t("Installing and checking the updated workspace…")}</p>
    <p>{t("Your workspace will reopen when the update finishes. Check Extensions for details.")}</p>
  </dialog>
}

/** Shared native presentation; conversation contributions supply only their actual controls and state. */
export function DesktopFrame({ client, frame, renderSlot: native, workspace, navigationClient, views = NO_VIEWS, modules = [], onAttach, moduleData, refreshModules, moduleNotice, actions, notices, conversation, conversationStatus }: FrameProps & {
  client: DesktopClient
  workspace?: { rootDir: string; name: string }
  navigationClient?: ClientRuntime
  views?: ModuleView[]
  modules?: RoveModule[]
  onAttach?(): (capture: TerminalContext) => void
  moduleData?: ModuleLibraryData
  refreshModules?(): void
  moduleNotice?: string
  actions?: ReactNode
  notices?: ReactNode
  conversation?: ReactNode | ((openSettings: ((id: string) => void) | undefined) => ReactNode)
  conversationStatus?: string
}) {
  const { t, locale } = useI18n()
  const subscribeTerminal = useCallback((notify: () => void) => client.slots.subscribe('rove.workspace.terminal', notify), [client])
  const terminalAvailable = useSyncExternalStore(subscribeTerminal, () => client.slots.entriesOfSlot("rove.workspace.terminal").length > 0)
  // Cordis service reads return traced proxies; retain one between real service changes.
  const [search, setSearch] = useState(() => client.ctx.get('roveSearch'))
  useEffect(() => {
    setSearch(client.ctx.get('roveSearch'))
    const release = client.ctx.on('internal/service', name => { if (name === 'roveSearch') setSearch(client.ctx.get('roveSearch')) })
    return () => { release() }
  }, [client])
  const filesNavigation = client.ctx.get('roveFiles')!
  const filesRequest = useSyncExternalStore(filesNavigation.store.subscribe, filesNavigation.store.getSnapshot)
  const handledFilesRequest = useRef(0)
  const [moduleSelection, setModuleSelection] = useState<{ id: string; sequence: number }>()
  const [modulesOpen, setModulesOpen] = useState(false)
  const modulesButton = useRef<HTMLButtonElement>(null)
  const onManageModules = useCallback(() => setModulesOpen(true), [])
  const [terminalEnabled, setTerminalEnabled] = useState<boolean>()
  const [terminalError, setTerminalError] = useState('')
  const [terminalBusy, setTerminalBusy] = useState(false)
  const terminalRevision = useRef(0)
  const currentWorkspace = useRef(workspace?.rootDir); currentWorkspace.current = workspace?.rootDir
  const readTerminal = useCallback(() => {
    const revision = ++terminalRevision.current
    if (!workspace) return
    void window.rove.terminal.moduleState(workspace.rootDir).then(value => {
      if (revision === terminalRevision.current) setTerminalEnabled(value.enabled)
    }).catch(error => { if (revision === terminalRevision.current) setTerminalError(friendlyErrorText(error, t)) })
  }, [workspace?.rootDir])
  useEffect(() => {
    setTerminalEnabled(undefined); setTerminalBusy(false); setTerminalError(''); readTerminal()
    const off = window.rove.terminal.onModuleChanged(error => { if (error) setTerminalError(friendlyErrorText(error, t)); readTerminal() })
    return () => { ++terminalRevision.current; off() }
  }, [readTerminal])
  const changeTerminal = async (enabled: boolean) => {
    if (!workspace || terminalBusy) return
    const directory = workspace.rootDir
    setTerminalBusy(true); setTerminalError('')
    try { await window.rove.terminal.setEnabled(directory, enabled) }
    catch (error) { if (currentWorkspace.current === directory) setTerminalError(friendlyErrorText(error, t)) }
    finally { if (currentWorkspace.current === directory) { setTerminalBusy(false); readTerminal() } }
  }
  const activePanel = frame.usePanelInfo(info => info.activePanelId)
  const renderSlot = frameSlots(frame, native)
  const preferences = useSyncExternalStore(client.agentPanel.subscribe, client.agentPanel.getSnapshot)
  const [stacked, setStacked] = useState(() => window.matchMedia("(max-width: 680px)").matches)
  useEffect(() => {
    const media = window.matchMedia("(max-width: 680px)")
    const update = () => setStacked(media.matches)
    update(); media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const initialPreferences = useRef(preferences)
  const agentPanel = usePanelRef()
  const agentContent = useRef<HTMLDivElement>(null)
  const agentToggle = useRef<HTMLButtonElement>(null)
  const [agentCollapsed, setAgentCollapsed] = useState(preferences.collapsed)
  const [focusAgent, setFocusAgent] = useState(false)
  const [layoutControls, setLayoutControls] = useState<WorkspaceLayoutControls>()
  const [userResize, recordUserResize] = useState(0)
  const persistedResize = useRef(0)
  const hasConversation = conversation !== undefined
  useLayoutEffect(() => {
    if (!userResize || userResize === persistedResize.current || !agentPanel.current) return
    persistedResize.current = userResize
    // Keep the desktop width when narrow windows temporarily stack the same panels.
    const size = agentPanel.current.getSize()
    client.agentPanel.update(state => {
      state.collapsed = size.inPixels === 0
      if (!state.collapsed && !stacked) state.width = Math.max(320, Math.round(size.inPixels))
    })
  }, [agentPanel, client, userResize, stacked])
  useEffect(() => {
    const panel = agentPanel.current
    if (!panel || !hasConversation) return
    if (preferences.collapsed) panel.collapse()
    else panel.resize(stacked ? '50%' : preferences.width)
  }, [agentPanel, hasConversation, preferences.collapsed, preferences.width, stacked])
  useEffect(() => {
    if (!focusAgent || agentCollapsed) return
    const request = requestAnimationFrame(() => {
      (agentContent.current?.querySelector<HTMLElement>('[data-composer-card] [role="textbox"][contenteditable="true"]') ?? agentContent.current)?.focus()
      setFocusAgent(false)
    })
    return () => cancelAnimationFrame(request)
  }, [agentCollapsed, focusAgent])
  const setAgentVisible = (visible: boolean, focus = false) => {
    const panel = agentPanel.current
    if (!panel) return
    client.agentPanel.update(state => { state.collapsed = !visible })
    if (visible) panel.resize(stacked ? '50%' : client.agentPanel.getSnapshot().width)
    else panel.collapse()
    setFocusAgent(visible && focus)
    if (focus && !visible) agentToggle.current?.focus()
  }
  const attach = onAttach && (() => {
    const accept = onAttach()
    const owner = navigationClient?.sessionList.store.getSnapshot()
    const ownerId = owner?.currentAddress?.childSessionId ?? owner?.current
    return (capture: TerminalContext) => {
      const selected = navigationClient?.sessionList.store.getSnapshot()
      setAgentVisible(true, ownerId !== undefined && ownerId === (selected?.currentAddress?.childSessionId ?? selected?.current))
      accept(capture)
    }
  })
  const showWorkspace = () => {
    setModulesOpen(false)
    client.ctx.layout.selectPanel(null)
  }
  const openWorkspace = () => {
    showWorkspace()
    requestAnimationFrame(() => layoutControls?.focus())
  }
  const openFiles = () => {
    const source = layoutControls?.sources.find(source => source.kind === 'slot' && source.key === 'rove-files')
    showWorkspace()
    if (source) requestAnimationFrame(() => layoutControls?.openView(source))
  }
  useEffect(() => {
    if (!filesRequest || !workspace || !layoutControls || filesRequest.workspaceRoot !== workspace.rootDir) return
    const sessionId = navigationClient?.sessionList.store.getSnapshot().currentAddress?.childSessionId
      ?? navigationClient?.sessionList.store.getSnapshot().current
    if (!sessionId || filesRequest.sessionId !== sessionId || handledFilesRequest.current === filesRequest.sequence) return
    handledFilesRequest.current = filesRequest.sequence
    const source = layoutControls.sources.find(source => source.kind === 'slot' && source.key === 'rove-files')
    if (!source) return
    showWorkspace()
    requestAnimationFrame(() => layoutControls.openView(source))
  }, [filesRequest, layoutControls, navigationClient, workspace?.rootDir])
  const closeModules = () => {
    setModulesOpen(false)
    requestAnimationFrame(() => modulesButton.current?.focus())
  }
  const [settingsNavigation, setSettingsNavigation] = useState<{ open(id: string): void }>()
  const receiveSettingsNavigation = useCallback((open: ((id: string) => void) | undefined) => {
    setSettingsNavigation(open ? { open } : undefined)
  }, [])
  useEffect(() => {
    if (!search || !workspace || !agentContent.current || !hasConversation) return
    return search.bindView({ id: 'app:conversation', providerIds: ['app:conversations'], workspaceRoot: workspace.rootDir, element: agentContent.current, label: () => t('Conversation') })
  }, [search, workspace?.rootDir, hasConversation, t])
  useEffect(() => {
    const element = document.getElementById('workspace-modules')
    if (!search || !workspace || !element || !modulesOpen) return
    return search.bindView({ id: 'app:modules-view', providerIds: ['app:modules'], workspaceRoot: workspace.rootDir, element, label: () => t('Modules') })
  }, [search, workspace?.rootDir, modulesOpen, t])
  useApplicationProviders({ search, root: workspace?.rootDir, client, navigationClient, data: moduleData, controls: layoutControls, t })
  useEffect(() => {
    if (!search) return
    return search.setNavigator(async (destination, signal) => {
      signal.throwIfAborted()
      if (destination.kind === 'conversation') {
        setAgentVisible(true)
        await waitForSearchTarget(() => agentContent.current && !agentContent.current.hidden && agentContent.current, signal)
      } else if (destination.kind === 'settings') {
        if (!settingsNavigation) throw new Error('The search destination is unavailable.')
        settingsNavigation.open(destination.id)
        if (destination.field) {
          const label = await waitForSearchTarget(() => {
            const control = document.querySelector<HTMLElement>(`[role="dialog"][aria-modal="true"] [data-search-setting="${CSS.escape(destination.field!)}"]`)
            return control && control.getClientRects().length && !control.matches(':disabled') ? control : undefined
          }, signal)
          label.scrollIntoView({ block: 'center' }); label.focus()
        }
      } else if (destination.kind === 'module') {
        setModulesOpen(true); setModuleSelection({ id: destination.id, sequence: Date.now() })
      } else {
        if (!layoutControls || layoutControls.workspaceRoot !== workspace?.rootDir) throw new Error('The search destination is unavailable.')
        showWorkspace()
        if (destination.kind === 'tab') layoutControls.openTab(destination.id)
        else {
          const source = layoutControls.sources.find(source => source.key === destination.id)
          if (!source) throw new Error('The search destination is unavailable.')
          layoutControls.openView(source)
        }
        // Workspace selection schedules its own focus; let it settle before exact-match focus.
        await searchFrame(signal); await searchFrame(signal)
      }
    })
  }, [search, layoutControls, settingsNavigation, workspace?.rootDir, stacked])
  const visualFrame = useRef<HTMLElement>(null)
  const motion = useWorkspaceMotion(visualFrame, workspace?.rootDir, !modulesOpen && activePanel === null)
  return <main ref={visualFrame} className={`app-shell${conversation === undefined ? " terminal-only" : ''}`}>
    <RuntimeTransition />
    <WorkspaceTransition />
    <Group className={`desktop-panels${stacked ? " stacked" : ''}`} orientation={stacked ? 'vertical' : 'horizontal'} onLayoutChanged={(_, meta) => {
      if (meta.isUserInteraction) recordUserResize(value => value + 1)
    }}>
    <Panel id="rove-work-panel" minSize={stacked ? '30%' : '280px'}>
    <section className="work-area">
      <header className="topbar">
        <div className="workspace-identity"><Brand className="brand" />
          <span className="workspace-divider" aria-hidden="true">/</span><WorkspaceControl name={workspace?.name} client={navigationClient} renderSlot={renderSlot}
            layout={layoutControls?.workspaceRoot === workspace?.rootDir ? layoutControls : undefined} />
          <ConnectionControl remoteOnly />
        </div>
        <div className="header-actions">
          <nav className="workspace-navigation" aria-label={t("Application")}>
            <button className="config-button" aria-label={t("Workspace")} aria-current={!modulesOpen ? 'page' : undefined} onClick={openWorkspace}><Icon name="layout" /><span>{t("Workspace")}</span></button>
            <button className="config-button" aria-label={t("Files")} title={t("Workspace files")} onClick={openFiles}><Icon name="folder" /><span>{t("Files")}</span></button>
            <button ref={modulesButton} className="config-button modules-toggle" aria-label={t("Modules")} aria-expanded={modulesOpen} aria-current={modulesOpen ? 'page' : undefined} aria-controls="workspace-modules" onClick={() => modulesOpen ? openWorkspace() : onManageModules()}>
              <Icon name="grid" /><span>{t("Modules")}</span>{moduleNotice && <span className="module-notice" role="status">{moduleNotice}</span>}
            </button>
          </nav>
          {search && workspace && <button className="config-button" aria-label={t('Search Rove')} title={t('Search Rove (Ctrl/⌘ Shift F)')} onClick={() => search.open('all')}><Icon name="search" /></button>}
          {actions}
          {renderSlot('rove.header.actions', {})}
          {hasConversation && <button ref={agentToggle} className="config-button agent-panel-toggle" aria-controls="rove-agent-panel-content"
            aria-expanded={!agentCollapsed} aria-label={agentCollapsed ? t("Show Agent sidebar") : t("Hide Agent sidebar")}
            title={conversationStatus ? t("Agent · {conversationStatus}", { conversationStatus: conversationStatus }) : t("Show or hide the Agent sidebar")}
            onClick={() => setAgentVisible(agentCollapsed, true)}>
            <Icon name="chat" /><span>{t("Agent")}</span> {conversationStatus && <span className="agent-panel-activity" role="status" aria-label={conversationStatus} />}
          </button>}
          <div className="settings-control">{renderSlot('sidebar.settings', { wide: false, onSectionNavigation: receiveSettingsNavigation })}</div>
        </div>
      </header>
      <ConnectionNotice />
      {notices}
      <div className="terminal-toolbar" role="toolbar" aria-label={t("Terminal toolbar")}>{renderSlot('rove.terminal.toolbar', {})}</div>
      <ClientPackageStatus client={client} />
      <div className="workspace-content-shell" hidden={modulesOpen}>
        <div className="terminal-resident" hidden={activePanel !== null}>
          {workspace && renderSlot('rove.workspace.layout', { workspaceRoot: workspace.rootDir,
            sessionId: navigationClient?.sessionList.store.getSnapshot().currentAddress?.childSessionId ?? navigationClient?.sessionList.store.getSnapshot().current,
            terminalEnabled, active: !modulesOpen && activePanel === null, onAttach: attach, views, modules, onManageModules, onLayoutControls: setLayoutControls })}
          {terminalError && <p className="error" role="alert">{terminalError} <button onClick={readTerminal}>{t("Retry module settings")}</button></p>}
        </div>
        {activePanel !== null && <section className="global-panel" aria-label={t("Workspace panel")}>
          <button onClick={() => client.ctx.layout.selectPanel(null)}>{t("Back to workspace")}</button>
          {renderSlot('main', {}, { entryKey: activePanel })}
        </section>}
      </div>
      {workspace && <ModulesLibrary key={workspace.rootDir} open={modulesOpen} onClose={closeModules} client={navigationClient} workspaceRoot={workspace.rootDir}
        selectionRequest={moduleSelection} data={moduleData} refresh={refreshModules ?? (() => {})} controls={layoutControls?.workspaceRoot === workspace.rootDir ? layoutControls : undefined}
        terminal={{ enabled: terminalEnabled, available: terminalAvailable, busy: terminalBusy, error: terminalError, change: changeTerminal }}
        renderTerminalSettings={() => renderSlot('rove.module.terminal.settings', {})}
        onConfigure={settingsNavigation?.open}
        onWorkspace={showWorkspace} onAgent={() => setAgentVisible(true, true)} />}

      <footer className="workspace-status" aria-label={t("Workspace status")}><span className="workspace-location" title={workspace?.name}><Icon name={window.rove.connections.remote ? 'globe' : 'folder'} />{workspace?.name ?? t("Opening workspace…")}</span><div className="plugin-panel-control">{renderSlot('sidebar.footer.action', { wide: true })}</div>{renderSlot('rove.status', { workspaceRoot: workspace?.rootDir, onOpenView: id => {
        const source = layoutControls?.sources.find(source => source.kind === 'slot' && source.key === id)
        if (source) { showWorkspace(); layoutControls?.openView(source) }
      } })}</footer>
    </section>
    </Panel>
    {hasConversation && <Separator className="agent-panel-separator" aria-label={t("Resize Agent sidebar")} />}
    {hasConversation && <Panel id="rove-agent-panel" panelRef={agentPanel} collapsible collapsedSize={0} minSize={stacked ? '40%' : '320px'} maxSize={stacked ? '70%' : '60%'}
      defaultSize={initialPreferences.current.collapsed ? 0 : stacked ? '50%' : initialPreferences.current.width} groupResizeBehavior={stacked ? 'preserve-relative-size' : 'preserve-pixel-size'}
      onResize={size => {
        const collapsed = size.inPixels === 0
        setAgentCollapsed(collapsed)
        if (collapsed && agentContent.current?.contains(document.activeElement)) agentToggle.current?.focus()
      }}>
      <div id="rove-agent-panel-content" ref={agentContent} className="agent-panel-content" hidden={agentCollapsed} tabIndex={-1}>
        {typeof conversation === 'function' ? conversation(settingsNavigation?.open) : conversation}
      </div>
    </Panel>}
    </Group>
    {renderSlot('rove.workspace.effects', { workspaceRoot: workspace?.rootDir, motion })}
    {renderSlot('shell.overlay', {})}
    {search && workspace && <ApplicationSearch search={search} workspaceRoot={workspace.rootDir} modules={moduleData?.modules.filter(module => module.status === 'active' && module.source !== 'builtin').map(module => ({ id: module.packageName === '@rove/editor' ? 'text-editor' : module.name, label: module.packageName === '@rove/agent-reactions' ? t("Active mode") : module.displayName ?? module.name }))} />}
  </main>
}

/** Native project selection exists independently of canonical conversation selection. */
export function TerminalFrame(props: FrameProps & { client: DesktopClient }) {
  const { t } = useI18n()
  const [workspace, setWorkspace] = useState<{ rootDir: string; name: string }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void window.rove.workspaces.list().then(snapshot => {
      if (active) setWorkspace({ rootDir: snapshot.current, name: snapshot.recent.find(row => row.path === snapshot.current)?.title ?? snapshot.current })
    }).catch(error => { if (active) setError(friendlyErrorText(error, t)) })
    return () => { active = false }
  }, [])
  return <DesktopFrame {...props} workspace={workspace} notices={error && <p className="error" role="alert">{error}</p>} />
}
