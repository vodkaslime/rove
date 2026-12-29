import { statusLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { DynamicPlugin, ModuleDraftInfo, ModuleSourceSnapshot, ModuleView, RoveModule } from '@rove/runtime'
import type { ClientRuntime } from './client-types.js'
import type { WorkspaceLayoutControls } from './Workspace.js'
import type { WorkspaceView } from '../../electron/workspace-model.js'
import { ModuleDetails } from './ModuleDetails.js'
import { ActionMenu, Icon, type WorkbenchAction } from './WorkbenchControls.js'
import { ModuleIcon } from './ModuleIcon.js'
import { friendlyErrorText } from './friendly-error.js'
import { useModuleContributions } from './module-contributions.js'
import { ImportModule } from './ImportModule.js'

export interface ModuleLibraryData { sessionId: string; modules: RoveModule[]; plugins: DynamicPlugin[]; views: ModuleView[]; drafts: ModuleDraftInfo[] }
type Item = { id: string; name: string; description: string; status: string; origin: string; icon?: string; review?: boolean; module?: RoveModule; plugin?: DynamicPlugin; drafts: ModuleDraftInfo[] }
const empty: ModuleLibraryData = { sessionId: '', modules: [], plugins: [], views: [], drafts: [] }
const attention = { error: 'Error', failed: 'Failed', waiting: 'Waiting for services', 'awaiting-approval': 'Awaiting approval', unavailable: 'Unavailable' } as const

/** A projection of existing owners. Selection never activates or disposes a module. */
export function ModulesLibrary({ open, onClose, client, workspaceRoot, data = empty, refresh, controls, terminal, renderTerminalSettings, onConfigure, onWorkspace, onAgent, selectionRequest }: {
  open: boolean; onClose(): void; client?: ClientRuntime; workspaceRoot: string; data?: ModuleLibraryData; refresh(): void
  controls?: WorkspaceLayoutControls
  terminal: { enabled?: boolean; available: boolean; busy: boolean; error: string; change(enabled: boolean): Promise<void> }
  renderTerminalSettings(): ReactNode; onWorkspace(): void; onAgent(): void
  onConfigure?(section: string): void
  selectionRequest?: { id: string; sequence: number }
}) {
  const { t, locale } = useI18n()
  const [selection, setSelection] = useState('terminal')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [detail, setDetail] = useState(false)
  const [configuring, setConfiguring] = useState(false)
  const [intent, setIntent] = useState('')
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [importing, setImporting] = useState<ModuleSourceSnapshot>()
  const [picking, setPicking] = useState(false)
  const importOpener = useRef<HTMLElement | null>(null)
  const [disableSessions, setDisableSessions] = useState<{ id: string; name: string }[]>()
  const visible = useRef(open); visible.current = open
  useEffect(() => () => { visible.current = false }, [])
  const search = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const intentInput = useRef<HTMLTextAreaElement>(null)
  const disableDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!open) { setDisableSessions(undefined); setImporting(undefined); return }
    const task = requestAnimationFrame(() => (search.current?.getClientRects().length ? search.current : heading.current)?.focus())
    return () => cancelAnimationFrame(task)
  }, [open])
  useEffect(() => { if (disableSessions) disableDialog.current?.showModal() }, [disableSessions])
  const pending = (draft: ModuleDraftInfo) => ['pending', 'failed', 'invalid'].includes(draft.status)
  const ownedDrafts = new Set<string>()
  const items: Item[] = [
    { id: 'terminal', name: t("Terminal"), description: t("Your shell, in your workspace."), status: terminal.enabled === undefined ? 'opening' : !terminal.enabled ? 'disabled' : !terminal.available ? 'unavailable' : 'enabled', origin: t("Built in"), icon: 'terminal', drafts: [] },
    { id: 'files', name: t("Files"), description: t("Browse workspace files and open previews in tabs inside Files."), status: 'enabled', origin: t("Built in"), icon: 'files', drafts: [] },
  ]
  for (const module of data.modules.filter(module => module.source !== 'builtin')) {
    const plugin = data.plugins.find(plugin => plugin.pluginId === module.pluginId)
    const drafts = data.drafts.filter(draft => draft.origin
      ? module.pluginId !== undefined && draft.origin.pluginId === module.pluginId && draft.origin.sessionId === (plugin?.sessionId ?? module.sessionId)
      : !module.packageName && draft.name === module.name)
    drafts.forEach(draft => ownedDrafts.add(draft.id))
    const builtin = module.packageName === '@rove/editor'
      ? { name: t("Text editor"), description: t("Edit text and code with documents, search, file browsing and built-in preferences.") }
      : module.packageName === '@rove/kitty-mode'
        ? { name: t("Kitty mode"), description: t("A little cat visits the edge of your workspace while you work.") }
        : module.packageName === '@rove/quake' ? { name: t("Quake"), description: t("A brief shake across your workspace, from any module.") }
        : module.packageName === '@rove/party-popper' ? { name: t("Party popper"), description: t("A colorful paper burst for every deliberate Enter.") }
        : module.packageName === '@rove/memo' ? { name: t("Memos"), description: t("A quiet place for thoughts, dates and reminders. Shared with your Agent.") }
        : module.packageName === '@rove/media' ? { name: t("Media player"), description: t("Audio, video and moments worth keeping. Connected to your modules and Agent.") }
        : module.packageName === '@rove/agent-reactions' ? { name: t("Active mode"), description: t("Let the Agent notice important events and follow up when something needs attention.") }
        : module.packageName === '@rove/mail' ? { name: t("Mail"), description: t("A focused mail workspace for people and their Agent, with IMAP/SMTP, Gmail and Microsoft providers.") } : undefined
    items.push({ id: `module:${module.name}`, name: builtin?.name ?? module.displayName ?? module.name, description: builtin?.description ?? module.description, status: module.status ?? 'saved', origin: builtin ? t("Built in") : module.packageName ? t("Installed") : t("Saved"), icon: module.icon, module, plugin, drafts, review: module.startup === 'changed' || drafts.some(pending) })
  }
  for (const plugin of data.plugins.filter(plugin => !plugin.projectName && plugin.workspaceRoot === workspaceRoot)) {
    const drafts = data.drafts.filter(draft => draft.origin?.pluginId === plugin.pluginId && draft.origin.sessionId === plugin.sessionId)
    drafts.forEach(draft => ownedDrafts.add(draft.id))
    items.push({ id: `plugin:${plugin.pluginId}`, name: plugin.name, description: plugin.purpose, status: plugin.activeRun ? 'running' : plugin.latestRun?.status ?? 'defined', origin: t("Temporary"), icon: plugin.name, plugin, drafts, review: drafts.some(pending) || plugin.latestRun?.status === 'awaiting-approval' })
  }
  for (const draft of data.drafts.filter(draft => !ownedDrafts.has(draft.id) && pending(draft))) {
    items.push({ id: `draft:${draft.id}`, name: draft.name, description: draft.summary, status: 'changed', origin: t("Draft"), icon: draft.name, drafts: [draft], review: true })
  }
  const shown = items.filter(item => `${item.name} ${item.description} ${item.origin}`.toLowerCase().includes(query.trim().toLowerCase())
    && (filter === 'all' || filter === 'review' && item.review || filter === 'running' && ['enabled', 'active', 'running', 'starting', 'waiting'].includes(item.status)))
  // Follow the saved identity without remounting an in-flight source review.
  const appliedDraft = selection.startsWith('draft:') && data.drafts.find(draft => draft.id === selection.slice(6) && draft.status === 'applied')
  const promoted = data.modules.find(module => selection === `plugin:${module.pluginId}`
    || appliedDraft && !module.packageName && module.name === appliedDraft.name)
  const selected = items.find(item => item.id === (promoted ? `module:${promoted.name}` : selection))
  const contributions = useModuleContributions(client, selected?.plugin)
  const choose = (id: string) => { setSelection(id); setDetail(true); setConfiguring(false); setError(''); requestAnimationFrame(() => (id === 'create' ? intentInput.current : heading.current)?.focus()) }
  useEffect(() => { if (selectionRequest && open) choose(selectionRequest.id) }, [selectionRequest?.sequence, open])
  const openView = (source: WorkspaceView) => { onWorkspace(); controls?.openView(source) }
  const closeImport = () => { setImporting(undefined); requestAnimationFrame(() => { if (importOpener.current?.isConnected) importOpener.current.focus() }) }
  const importFile = async () => {
    if (picking) return
    importOpener.current = document.activeElement as HTMLElement
    setPicking(true); setError('')
    try { const source = await window.rove.modules.importFile(); if (source && visible.current) setImporting(source) }
    catch (error) { if (visible.current) { setError(friendlyErrorText(error, t)); setDetail(true) } }
    finally { setPicking(false) }
  }
  const customize = async (item?: Item, request?: string) => {
    if (!client || !data.sessionId || preparing) return
    setPreparing(true); setError('')
    try {
      const plugin = item?.plugin
      if (plugin) {
        await client.sessionList.openAuthor(plugin.sessionId, plugin.parentSessionId)
        if (client.sessionList.store.getSnapshot().currentAddress?.mode === 'one-shot') {
          throw new Error(t("This extension belongs to a read-only conversation. Save an editable copy to continue customizing it."))
        }
      } else if (client.sessionList.store.getSnapshot().currentAddress) {
        await client.sessionList.openAuthor(data.sessionId)
      }
      const owner = plugin?.sessionId ?? data.sessionId
      const input = client.ctx.conversation.input.for(client.sessionContext(owner))
      const text = request ?? (item?.id === 'terminal'
        ? t("Help me configure the Terminal module using its existing settings. I want to change: ")
        : item?.module?.packageName ? t("Help me customize the installed module {value}. Check its existing settings first. If this requires a source change, inspect its saved source and make an editable copy; keep the installed package intact. I want to change: ", { value: JSON.stringify(item.module.name) })
        : plugin ? t("Help me customize @{pluginId}. Check its existing settings first. If this requires a source change, inspect and update this existing extension. I want to change: ", { pluginId: plugin.pluginId })
          : t("Help me customize the saved module {value}. Check its existing settings first. If this requires a source change, inspect its existing source before proposing an update. I want to change: ", { value: JSON.stringify(item?.module?.name) }))
      const previous = input.state.getSnapshot().draft
      input.setDraft(previous ? `${previous}\n\n${text}` : text)
      onAgent()
    } catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setPreparing(false) }
  }
  const attachedViews = controls?.sources.filter(source => source.kind === 'slot'
    ? selection === 'files' ? source.key === 'rove-files'
      : contributions.some(entry => entry.slot === 'rove.workspace' && entry.id === source.key)
    : selected?.plugin?.viewKeys ? selected.plugin.viewKeys.includes(source.key)
      : source.key === (selected?.module?.name ?? selected?.plugin?.pluginId)) ?? []
  const settings = [...new Map(contributions.filter(entry => entry.slot !== 'rove.workspace').map(entry => {
    const section = entry.slot === 'settings.section' ? { id: entry.id, label: entry.label }
      : entry.slot === 'settings.plugin.item' ? { id: 'plugins', label: t("Extensions") } : { id: 'general', label: t("General") }
    return [section.id, section]
  })).values()]
  const libraryActions: WorkbenchAction[] = [
    ...(client ? [{ id: 'import', label: picking ? t("Opening source…") : t("Import module source…"), disabled: picking || !data.sessionId, run: () => { void importFile() } }] : []),
    { id: 'install', label: t("Install packages…"), run: () => {
      setError(''); void window.rove.packages.open().catch(error => { setError(friendlyErrorText(error, t)); setDetail(true) })
    } },
    ...(client ? [{ id: 'refresh', label: t("Refresh modules"), run: () => {
      setError(''); void window.rove.modules.scan().then(refresh).catch(error => { setError(friendlyErrorText(error, t)); setDetail(true) })
    } }] : []),
  ]
  const filters = [['all', t("All")], ['running', t("Running")], ...(items.some(item => item.review) || filter === 'review' ? [['review', t("Needs review")]] : [])]
  const moduleActions = <>
    {attachedViews.map(source => <button key={`${source.kind}:${source.key}`} className="primary-action" onClick={() => openView(source)}>{attachedViews.length > 1 ? t("Open {view}", { view: source.title }) : t("Open view")}</button>)}
    {settings.map(section => <button key={section.id} disabled={!onConfigure} onClick={() => {
      setError(''); try { onConfigure?.(section.id) } catch (error) { setError(friendlyErrorText(error, t)) }
    }}>{t("Configure")}{settings.length > 1 ? ` ${section.label}` : ''}</button>)}
    {client && selected && (selected.plugin || selected.module) && <button disabled={!data.sessionId || preparing} onClick={() => void customize(selected)}>{t("Customize with Agent")}</button>}
  </>
  return <section id="workspace-modules" className={`modules-library${detail ? " showing-detail" : ''}`} aria-label={t("Modules")} hidden={!open} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing && !event.defaultPrevented && !(event.target as Element).closest('dialog')) { event.preventDefault(); event.stopPropagation(); onClose() }
  }}>
    <aside className="module-library-index" aria-label={t("Module library")}>
      <header><h1>{t("Modules")}</h1><div className="module-library-actions"><button className="workbench-button" aria-label={t("New module")} title={t("New module")} onClick={() => choose('create')}><Icon name="plus" /></button><ActionMenu label={t("Library actions")} actions={libraryActions} /></div></header>
      <div className="module-search"><Icon name="search" /><input ref={search} type="search" aria-label={t("Search modules")} placeholder={t("Find a module…")} value={query} onChange={event => setQuery(event.target.value)} /></div>
      {(items.length > 1 || filter !== 'all') && <div className="module-library-filters" role="group" aria-label={t("Filter modules")}>{filters.map(([key, label]) => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>}
      <nav className="module-library-list" aria-label={t("Choose a module")}>{shown.map(item => <button key={item.id} aria-current={selected?.id === item.id ? 'true' : undefined} onClick={() => choose(item.id)}>
        <ModuleIcon icon={item.icon} name={item.module?.name ?? item.name} packageName={item.module?.packageName} /><span className="module-library-label"><strong>{item.name}</strong><small>{item.status in attention ? t(attention[item.status as keyof typeof attention]) : (item.review ? t("Needs review") : item.origin)}</small></span><span className={`library-state${item.review ? " needs-review" : ''}`} data-state={item.status} title={statusLabel(t, item.status)} aria-label={statusLabel(t, item.status)} />
      </button>)}{!shown.length && <p className="empty-state" role="status">{t("No modules match your search.")}</p>}</nav>
      {(!!controls?.sources.length || selection === 'views') && <div className="module-library-secondary"><button aria-current={selection === 'views' ? 'true' : undefined} onClick={() => choose('views')}><Icon name="layout" /> {t(" Available views ")}<span>{controls?.sources.length ?? 0}</span></button></div>}
    </aside>
    <div className="module-library-detail">
      <button className="library-back" onClick={() => { setDetail(false); requestAnimationFrame(() => search.current?.focus()) }}>{t("← All modules")}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {selection === 'create' ? <>
        <h2 tabIndex={-1} ref={heading}>{t("New module")}</h2><p>{t("Describe a tool. Build it with the Agent, then save it here.")}</p>
        {client && data.sessionId ? <form className="module-intent" onSubmit={event => { event.preventDefault(); void customize(undefined, t("Create a Rove module for this workspace. {value}", { value: intent.trim() })) }}><label>{t("What would you like to build?")}<textarea ref={intentInput} autoFocus value={intent} onChange={event => setIntent(event.target.value)} placeholder={t("Watch my dev servers and show when they're ready…")} rows={4} /></label><button className="primary-action" disabled={!intent.trim() || preparing}>{t("Continue with Agent")}</button><small>{t("You can edit the message before sending.")}</small></form> : <p>{t("Open an Agent conversation to create a module.")}</p>}
        {client && data.sessionId && <details className="module-template-options"><summary>{t("Start from a template")}</summary><ModuleDetails key="create" onCreated={name => { setQuery(''); setFilter('all'); choose(`module:${name}`) }} create client={client} {...empty} sessionId={data.sessionId} refresh={refresh} /></details>}
      </> : selection === 'views' ? <>
        <span className="library-eyebrow">{t("WORKSPACE")}</span><h2 tabIndex={-1} ref={heading}>{t("Available views")}</h2><p>{t("Open a view or return to its existing pane. Closing a view keeps its module running.")}</p>
        <div className="library-view-list">{controls?.sources.map(source => <div key={`${source.kind}:${source.key}`}><strong>{source.title}</strong><button onClick={() => openView(source)} aria-label={t("Open {title} view", { title: source.title })}>{t("Open")}</button></div>)}</div>
        {!controls?.sources.length && <p className="empty-state">{t("Enabled modules can provide interactive views here.")}</p>}
      </> : selected ? <>
        <span className="library-eyebrow">{selected.origin}</span><h2 tabIndex={-1} ref={heading}><ModuleIcon icon={selected.icon} name={selected.module?.name ?? selected.name} packageName={selected.module?.packageName} />{selected.name}</h2><p className="library-description">{selected.description}</p>
        <div className="library-facts"><span>{statusLabel(t, selected.status)}</span>{selected.module?.unsavedChanges && <span>{t("Unsaved changes")}</span>}</div>
        {selection === 'files' ? <>
          <div className="library-primary-actions"><button className="primary-action" disabled={!controls || !attachedViews.length} onClick={() => { onWorkspace(); if (attachedViews[0]) controls?.openView(attachedViews[0]) }}>{t("Open files")}</button></div>
          <p className="module-lifecycle">{t("Files is a system module. Its pane participates in the same tabs, splits, resize handles and saved layouts as Terminal, Text editor and Memos.")}</p>
        </> : selection === 'terminal' ? <>
          <div className="library-primary-actions"><button className="primary-action" disabled={!terminal.enabled || !terminal.available || !controls} onClick={() => { onWorkspace(); controls?.openTerminal() }}>{t("Open terminal")}</button>
            <button disabled={!terminal.available} aria-expanded={configuring} onClick={() => setConfiguring(value => !value)}>{t("Configure")}</button>
            {client && <button disabled={!data.sessionId || preparing} onClick={() => void customize(selected)}>{t("Customize with Agent")}</button>}
          </div>
          {terminal.error && <p role="alert" className="error">{terminal.error}</p>}
          {configuring && renderTerminalSettings()}
          <div className="module-lifecycle"><div><strong>{terminal.enabled === undefined ? t("Opening Terminal…") : terminal.enabled ? t("Enabled in this workspace") : t("Disabled in this workspace")}</strong><p>{t("Disabling ends this workspace's terminal sessions. Settings are kept.")}</p></div>
            <button disabled={terminal.busy || terminal.enabled === undefined} onClick={() => {
              if (!terminal.enabled) { void terminal.change(true); return }
              setError(''); void window.rove.terminal.moduleState(workspaceRoot).then(state => { if (visible.current) setDisableSessions(state.sessions) }).catch(error => setError(friendlyErrorText(error, t)))
            }}>{terminal.busy ? t("Updating…") : terminal.enabled ? t("Disable Terminal") : t("Enable Terminal")}</button>
          </div>
        </> : client ? <ModuleDetails key={selection} client={client} sessionId={data.sessionId} modules={selected.module ? [selected.module] : []} plugins={selected.plugin ? [selected.plugin] : []} drafts={selected.drafts} views={data.views.filter(view => attachedViews.some(source => source.key === view.module))} refresh={refresh} actions={moduleActions}
          onCopy={source => { importOpener.current = document.activeElement as HTMLElement; setImporting(source) }} /> : <div className="library-primary-actions">{moduleActions}</div>}
      </> : <div className="modules-empty"><h2 tabIndex={-1} ref={heading}>{t("Choose a module")}</h2><p>{t("Your tools, ready when you need them.")}</p></div>}
    </div>
    {importing && open && <ImportModule source={importing} workspaceRoot={workspaceRoot} names={data.modules.filter(module => !module.packageName).map(module => module.name)} onClose={closeImport} onPrepared={draft => {
      setImporting(undefined); setQuery(''); setFilter('all'); choose(`draft:${draft.id}`); refresh()
    }} />}
    {disableSessions && <dialog ref={disableDialog} className="settings-dialog terminal-dialog" aria-label={t("Disable Terminal")} onCancel={() => setDisableSessions(undefined)}>
      <h2>{t("Disable Terminal in this workspace?")}</h2><p>{disableSessions.length ? t(disableSessions.length === 1 ? "This ends {count} terminal session and its running commands:" : "This ends {count} terminal sessions and their running commands:", { count: disableSessions.length }) : t("No terminal sessions are running.")}</p>
      <ul>{disableSessions.map(session => <li key={session.id}>{session.name}</li>)}</ul><p>{t("Settings and other modules are kept. Re-enabling opens new shells.")}</p><div className="module-actions"><button autoFocus onClick={() => setDisableSessions(undefined)}>{t("Keep enabled")}</button><button disabled={terminal.busy} onClick={() => { setDisableSessions(undefined); void terminal.change(false) }}>{t("Disable and end sessions")}</button></div>
    </dialog>}
  </section>
}
