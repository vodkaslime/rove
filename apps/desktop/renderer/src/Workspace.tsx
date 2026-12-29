import { terminalStatusLabel } from './status-label.js'
import { useI18n } from './i18n.js'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Separator, TabCloseButton, TabsetMaximizeButton, Workspace, useWorkspaceRef } from 'react-resizable-panels'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import type { DesktopClient } from './client-types.js'
import type { TerminalStatus } from '../../electron/workspace-model.js'
import type { WorkspaceMemory } from '../../../../packages/desktop-client/src/client/workspace-memory.js'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import type { ModuleView, RoveModule, TerminalContext } from '@rove/runtime'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { newLayout, parseLayout, serializeLayout, starting, tabsets, viewKey, type LayoutModel, type WorkspaceTab, type WorkspaceTabData, type WorkspaceView } from '../../electron/workspace-model.js'
import { friendlyErrorText } from './friendly-error.js'
import { ActionMenu, Icon } from './WorkbenchControls.js'
import { ModuleIcon } from './ModuleIcon.js'
import { scrollHorizontal } from './horizontal-wheel.js'
import { moduleForCanonicalName, moduleNameForRegistrant, moduleNameForView } from './module-identity.js'

const classNames = {
  header: 'terminal-tab-header', tab: 'terminal-tab', tabList: 'terminal-tabs', toolbar: 'terminal-tab-tools',
  tabContent: 'terminal-tab-content', tabPanels: 'terminal-tab-panels', tabset: 'terminal-tabset',
  dropIndicator: 'terminal-drop-indicator', dragPreview: 'terminal-drag-preview',
}
/** Presentation actions for the current project's menu; layout ownership stays here. */
export interface WorkspaceLayoutControls {
  workspaceRoot: string
  changed: boolean
  saving: boolean
  canSave: boolean
  save(): void
  showShortcuts(): void
  openTerminal(): void
  openTab(id: string): void
  openView(source: WorkspaceView): void
  focus(): void
  sources: WorkspaceView[]
  terminalCount: number
}
/** Current project and actions supplied to the independent workspace contribution. */
export interface WorkspaceOwner {
  /** Absolute project directory whose terminals and saved arrangement are shown. */
  workspaceRoot: string
  /** Session used for workspace-scoped module capabilities such as Files. */
  sessionId?: SessionId
  /** Persisted per-project module choice. Undefined while opening preferences. */
  terminalEnabled?: boolean
  /** Whether this application destination is visible. */
  active: boolean
  /** Current Host-published cards to present alongside terminal and Client views. */
  views: ModuleView[]
  /** Module metadata used to keep workspace tabs visually connected to Modules. */
  modules?: RoveModule[]
  /** Begin a terminal capture; the returned function submits the selected evidence. */
  onAttach?(): (capture: TerminalContext) => void
  /** Open module management when the active frame provides it. */
  onManageModules?(): void
  /** Publish layout actions while this workspace presentation is mounted. */
  onLayoutControls?(controls: WorkspaceLayoutControls | undefined): void
}
type Props = WorkspaceOwner & { client: DesktopClient } & PropsRenderSlots<'rove.workspace' | 'rove.workspace.terminal'>
type InitialLayout = WorkspaceMemory
type Dialog = { kind: 'rename'; tab: WorkspaceTab } | { kind: 'help' } | { kind: 'views'; tabsetId?: string }

/** Workspace navigation remounts presentation while Cordis retains each project's shells. */
export function WorkspaceLayout(props: Props) {
  return <WorkspaceOpening key={props.workspaceRoot} {...props} />
}

/** Read before mounting any panes so restoration never replaces a newly allocated shell. */
function WorkspaceOpening(props: Props) {
  const { t, locale } = useI18n()
  const layout = props.client.workspaceMemory.forWorkspace(props.workspaceRoot)
  const [initial, setInitial] = useState<InitialLayout | undefined>(() => layout.getSnapshot())
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const revision = useRef<number | null>(null)
  const savedLayout = useRef<string | null>(null)
  useEffect(() => {
    if (layout.getSnapshot() || props.terminalEnabled === undefined) return
    let active = true
    setError('')
    void Promise.all([window.rove.layout.read(props.workspaceRoot), window.rove.terminal.list(props.workspaceRoot)]).then(([snapshot, live]) => {
      if (!active) return
      revision.current = snapshot.revision
      savedLayout.current = snapshot.layout
      const text = snapshot.draft ?? snapshot.layout
      const value = text === null ? newLayout(props.terminalEnabled) : parseLayout(text)
      const sets = tabsets(value.model.root)
      if (text === null && live.length) sets[0]!.tabs = []
      const present = new Set(sets.flatMap(set => set.tabs).map(tab => tab.id))
      for (const terminal of live) if (!present.has(terminal.tabId)) {
        sets[0]!.tabs.push({ id: terminal.tabId, title: terminal.name, data: starting })
      }
      props.client.ctx.get('roveTerminalWorkspace')?.forWorkspace(props.workspaceRoot).restore(live)
      if (!props.terminalEnabled) for (const set of sets) { set.tabs = set.tabs.filter(tab => tab.data.kind !== 'terminal'); if (!set.tabs.some(tab => tab.id === set.selectedId)) set.selectedId = set.tabs[0]?.id }
      const restored = { value, revision: snapshot.revision, saved: snapshot.layout }
      layout.set(restored)
      setInitial(restored)
    }).catch(error => { if (active) setError(friendlyErrorText(error, t)) })
    return () => { active = false }
  }, [attempt, layout, props.workspaceRoot, props.terminalEnabled])
  if (!initial) return <section className="terminal-workspace workspace-opening" aria-label={t("Workspace panes")}>
    {error ? <><p role="alert">{t("Saved layout could not open: ")}{error}</p><div>
      <button onClick={() => setAttempt(attempt + 1)}>{t("Retry layout")}</button>
      <button onClick={() => setInitial({ value: newLayout(props.terminalEnabled === true), revision: revision.current, saved: savedLayout.current })}>{t("Start with a new layout")}</button>
    </div><p>{t("Your saved layout will only change when you choose Save layout.")}</p></> : <p role="status">{t("Opening workspace layout…")}</p>}
  </section>
  return <WorkspacePanes {...props} initial={initial} />
}

/** Original slot outlets and retained terminals share the layout library's tab owners. */
function WorkspacePanes({ client, workspaceRoot, sessionId, renderSlot, views, modules = [], onAttach, onManageModules, onLayoutControls, terminalEnabled, active: visible, initial }: Props & { initial: InitialLayout }) {
  const { t, locale } = useI18n()
  const layout = client.workspaceMemory.forWorkspace(workspaceRoot)
  const subscribeTerminal = useCallback((notify: () => void) => client.slots.subscribe('rove.workspace.terminal', notify), [client])
  const terminalVersion = useSyncExternalStore(subscribeTerminal, () => client.slots.getVersion("rove.workspace.terminal"))
  const terminalAvailable = terminalEnabled === true && client.slots.entriesOfSlot("rove.workspace.terminal").length > 0
  const terminals = client.ctx.get('roveTerminalWorkspace')?.forWorkspace(workspaceRoot)
  const memory = useSyncExternalStore(layout.subscribe, layout.getSnapshot) ?? initial
  const workspace = useWorkspaceRef<WorkspaceTabData>()
  const container = useRef<HTMLElement>(null)
  const lastActiveTab = useRef<string | undefined>(undefined)
  const [, setFocusedId] = useState('')
  const [model, setModel] = useState(initial.value.model)
  const current = useRef(model)
  const hidden = useRef(new Set(initial.value.hiddenViews))
  const [hiddenViews, setHiddenViews] = useState(initial.value.hiddenViews)
  const seen = useRef(new Set([...initial.value.hiddenViews, ...tabsets(model.root).flatMap(set => set.tabs)
    .flatMap(tab => tab.data.kind === 'terminal' ? [] : [viewKey(tab.data)])]))
  const sequence = useRef(Math.max(1, ...tabsets(model.root).flatMap(set => set.tabs).map(tab => Number(/^Terminal (\d+)$/.exec(tab.title ?? '')?.[1] ?? 0))))
  const [dialog, setDialog] = useState<Dialog>()
  const { revision, saved } = memory
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [memoryError, setMemoryError] = useState('')
  const [conflict, setConflict] = useState(false)
  useEffect(() => {
    layout.set({ ...(layout.getSnapshot() ?? initial), value: { model, hiddenViews } })
  }, [layout, model, hiddenViews])
  const subscribe = useCallback((callback: () => void) => client.slots.subscribe('rove.workspace', callback), [client])
  const getVersion = useCallback(() => client.slots.getVersion("rove.workspace"), [client])
  const slotVersion = useSyncExternalStore(subscribe, getVersion)
  const sources = useMemo<WorkspaceView[]>(() => {
    // Keep dry cells on the original renderer's error path after an entry abdicates.
    const winners = client.slots.entriesOfSlot("rove.workspace")
    const entries = client.slots.entries('rove.workspace')
    const ids = [...new Set(entries.flatMap(entry => entry.options.id === undefined ? [] : [entry.options.id]))]
    return [...ids.map(key => {
      const entry = winners.find(entry => entry.options.id === key) ?? entries.find(entry => entry.options.id === key)!
      const moduleName = moduleNameForRegistrant(entry.registrant, modules)
      return { kind: 'slot' as const, key, title: resolveSlotLabel(entry.options.label) ?? key,
        ...(moduleName ? { moduleName } : {}) }
    }), ...views.map(view => {
      const moduleName = moduleNameForView(view.module, modules)
      return { kind: 'module' as const, key: view.module, title: view.title, ...(moduleName ? { moduleName } : {}) }
    })]
  }, [client, modules, slotVersion, views, locale])
  // Resolve live labels without rewriting saved layouts or user-renamed tabs.
  // Saved layouts retain their stored title when its origin is unknown.
  const tabTitle = useCallback((tab: WorkspaceTab) => {
    const data = tab.data
    return data.kind !== 'terminal' && data.titleFromSource
      ? sources.find(source => viewKey(source) === viewKey(data))?.title.slice(0, 200) ?? tab.title : tab.title
  }, [sources])
  const tabIcon = useCallback((tab: WorkspaceTab) => {
    const data = tab.data
    if (data.kind === 'terminal') return { icon: 'terminal' }
    const source = sources.find(item => viewKey(item) === viewKey(data))
    const moduleName = data.moduleName ?? source?.moduleName ?? (data.kind === 'module' ? data.key : undefined)
    if (moduleName === 'files') return { icon: 'files', name: 'files' }
    const module = moduleForCanonicalName(moduleName, modules)
    return { icon: module?.icon, name: module?.name ?? moduleName ?? data.key, packageName: module?.packageName }
  }, [modules, sources])
  const serialized = serializeLayout(model, hiddenViews)
  // A retained draft may already contain edits on reload. Only the untouched
  // single-terminal arrangement is quiet before the first explicit save.
  const defaultArrangement = model.root.type === 'tabset' && hiddenViews.length === 0
    && model.root.tabs.length === 1 && model.root.tabs[0]?.data.kind === 'terminal'
    && model.root.tabs[0].title === 'Terminal 1'
  const layoutChanged = saved === null ? !defaultArrangement : serialized !== saved
  useEffect(() => {
    let active = true
    void window.rove.layout.remember(serialized, workspaceRoot).then(
      () => { if (active) setMemoryError('') },
      error => { if (active) setMemoryError(t("Current layout could not be retained for reload: {value}", { value: friendlyErrorText(error, t) })) },
    )
    return () => { active = false }
  }, [serialized, workspaceRoot])
  const focusPane = useCallback((id?: string) => {
    if (!id) return
    lastActiveTab.current = id
    requestAnimationFrame(() => {
      if (lastActiveTab.current !== id) return
      const pane = container.current?.querySelector<HTMLElement>(`[data-terminal-tab="${CSS.escape(id)}"], [data-workspace-view="${CSS.escape(id)}"]`)
      const target = pane?.querySelector<HTMLElement>('.xterm-helper-textarea') ?? pane?.querySelector<HTMLElement>('textarea, button, input, [tabindex="0"]') ?? pane
      target?.focus()
    })
  }, [])
  const active = useCallback(() => {
    const api = workspace.current
    if (!api) return undefined
    const sets = tabsets(api.getModel().root)
    const set = sets.find(item => item.tabs.some(tab => tab.id === lastActiveTab.current))
      ?? sets.find(item => item.id === api.getActiveTabsetId()) ?? sets[0]
    return { set, tab: set?.tabs.find(tab => tab.id === set.selectedId) ?? set?.tabs[0] }
  }, [workspace])
  const add = useCallback((region?: 'right' | 'bottom', tabsetId?: string) => {
    if (!terminalAvailable) return
    const tab: WorkspaceTab = { id: crypto.randomUUID(), title: t("Terminal {current}", { current: ++sequence.current }), data: starting }
    const set = tabsetId ? tabsets(workspace.current!.getModel().root).find(set => set.id === tabsetId) : active()?.set
    workspace.current?.addTab(tab, region && set?.tabs.length ? { target: { tabsetId: set.id, region } } : { tabsetId: set?.id })
    lastActiveTab.current = tab.id
    focusPane(tab.id)
  }, [active, focusPane, workspace, terminalAvailable])
  const openView = useCallback((source: WorkspaceView, focus = true, tabsetId?: string) => {
    const api = workspace.current
    if (!api) return
    const key = viewKey(source)
    hidden.current.delete(key); setHiddenViews([...hidden.current]); seen.current.add(key)
    const sets = tabsets(api.getModel().root)
    const existing = sets.flatMap(set => set.tabs).find(tab => (tab.data.kind === 'slot' || tab.data.kind === 'module') && viewKey(tab.data) === key)
    if (existing) {
      if (focus) { api.selectTab(existing.id); lastActiveTab.current = existing.id; focusPane(existing.id) }
      return
    }
    const tab: WorkspaceTab = { id: crypto.randomUUID(), title: source.title.slice(0, 200), data: { kind: source.kind, key: source.key,
      ...(source.moduleName ? { moduleName: source.moduleName } : {}), titleFromSource: true } }
    const viewSet = tabsetId ? undefined : sets.find(set => set.tabs.some(tab => tab.data.kind === 'slot' || tab.data.kind === 'module'))
    const target = sets.find(set => set.id === tabsetId) ?? active()?.set ?? sets[0]
    // Discovering a module's view must not select it over ongoing writing. A
    // first view in a new pane remains visible; explicit Open still selects it.
    api.addTab(tab, { ...(tabsetId ? { tabsetId } : viewSet ? { tabsetId: viewSet.id } : target?.tabs.length
      ? { target: { tabsetId: target.id, region: 'right' as const } } : { tabsetId: target?.id }), select: focus })
    if (focus) { lastActiveTab.current = tab.id; focusPane(tab.id) }
  }, [active, focusPane, workspace])
  useEffect(() => {
    for (const source of sources) {
      const key = viewKey(source)
      if (seen.current.has(key)) continue
      seen.current.add(key)
      // Files is an explicit workspace tool. It should be available from the
      // header/module library without taking a pane on every startup.
      if (!hidden.current.has(key) && key !== 'slot:rove-files') openView(source, false)
    }
  }, [sources, openView])
  useEffect(() => {
    const files = client.ctx.get('roveFiles')
    if (!files) return
    let handled = 0
    const reveal = () => {
      const request = files.store.getSnapshot()
      if (!request || request.workspaceRoot !== workspaceRoot || request.sessionId !== sessionId || request.sequence === handled) return
      handled = request.sequence
      const source = sources.find(item => item.kind === 'slot' && item.key === 'rove-files')
      if (source) openView(source, true)
    }
    reveal()
    return files.store.subscribe(reveal)
  }, [client, openView, sessionId, sources, workspaceRoot])
  useEffect(() => {
    if (terminalEnabled !== false) return
    for (const tab of tabsets(current.current.root).flatMap(set => set.tabs)) if (tab.data.kind === 'terminal') workspace.current?.closeTab(tab.id)
  }, [terminalEnabled, workspace])
  // react-resizable-panels owns the tab-list markup, so use one delegated
  // listener for every pane. A normal wheel scrolls the tabs horizontally;
  // trackpad horizontal deltas keep working as-is. At an edge we do not
  // cancel the event, allowing the surrounding surface to retain its normal
  // scrolling behaviour.
  useEffect(() => {
    const host = container.current
    if (!host) return
    const wheel = (event: WheelEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const strip = target.closest<HTMLElement>('.terminal-tabs')
      if (!strip || !host.contains(strip)) return
      if (scrollHorizontal(strip, event.deltaX, event.deltaY, event.deltaMode)) event.preventDefault()
    }
    host.addEventListener('wheel', wheel, { passive: false })
    return () => host.removeEventListener('wheel', wheel)
  }, [])
  const close = useCallback((id?: string) => {
    const tab = id ?? active()?.tab?.id
    if (tab) workspace.current?.closeTab(tab)
    focusPane(active()?.tab?.id)
  }, [active, focusPane, workspace])
  const rename = useCallback((tab = active()?.tab) => { if (tab) setDialog({ kind: 'rename', tab: { ...tab, title: tabTitle(tab) } }) }, [active, tabTitle])
  const onStatus = useCallback((id: string, status: TerminalStatus) => { workspace.current?.updateTab(id, { data: { kind: 'terminal', ...status } }) }, [workspace])
  const renderContent = useCallback((tab: WorkspaceTab) => {
    if (tab.data.kind === 'terminal') return terminalAvailable
      ? renderSlot('rove.workspace.terminal', { workspaceRoot, tabId: tab.id, name: tab.title ?? t("Terminal"), onStatus, onAttach })
      : <div className="workspace-view-unavailable"><p>{t("Terminal is unavailable.")}</p><button onClick={onManageModules}>{t("Open Modules")}</button></div>
    const data = tab.data
    const source = sources.find(source => viewKey(source) === viewKey(data))
    const view = data.kind === 'module' ? views.find(view => view.module === data.key) : undefined
    return <section className="workspace-plugin-pane" tabIndex={-1} data-workspace-view={tab.id} aria-label={t("{title} view", { title: tabTitle(tab) ?? t("Extension view") })}>
      {!source ? <div className="workspace-view-unavailable"><strong>{tab.title} {t(" is not available")}</strong>
        <p>{onManageModules
          ? t("Open module controls to enable or reload its extension. This pane will reconnect when the view is available.")
          : t("This pane will reconnect when its extension provides the view again. Check extension settings, or choose another available view.")}</p>
        <p>{t("Temporary extensions must be recreated after restarting the app.")}</p>
        {onManageModules && <button onClick={onManageModules}>{t("Show module controls")}</button>}
        <button onClick={() => setDialog({ kind: 'views' })}>{t("Browse available views")}</button>
      </div> : data.kind === 'slot' ? renderSlot('rove.workspace', { workspaceRoot, sessionId }, { only: data.key }) : view && <article className="workspace-module-view">
        <h2>{view.title}</h2><p>{view.text}</p><dl>{Object.entries(view.values).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        <small>{t("Updated ")}{new Date(view.updatedAt).toLocaleTimeString(locale)}</small>
      </article>}
    </section>
  }, [terminalAvailable, terminalVersion, workspaceRoot, sessionId, onAttach, onManageModules, onStatus, renderSlot, sources, views, tabTitle, locale, t])

  const save = useCallback(async (replace = false) => {
    setSaving(true); setError(''); setConflict(false)
    try {
      const text = serializeLayout(workspace.current!.getModel(), [...hidden.current])
      parseLayout(text)
      const expected = replace || revision === null ? await window.rove.layout.read(workspaceRoot) : { revision, layout: saved }
      const result = await window.rove.layout.save(text, expected.revision, workspaceRoot, { layout: expected.layout })
      // A pending save can finish after navigation unmounts this presentation.
      // Retain its revision without replacing any newer unsaved arrangement.
      layout.set({ ...(layout.getSnapshot() ?? initial), revision: result.revision, saved: text })
    } catch (error) {
      const message = friendlyErrorText(error, t)
      setError(message); setConflict(/revision|conflict/i.test(message))
    } finally { setSaving(false) }
  }, [workspace, workspaceRoot, layout, initial, revision, saved])
  useEffect(() => {
    onLayoutControls?.({ workspaceRoot, changed: layoutChanged, saving, canSave: serialized !== saved,
      save: () => { void save() }, showShortcuts: () => setDialog({ kind: 'help' }),
      openTerminal: () => { const tabs = tabsets(current.current.root).flatMap(set => set.tabs); const tab = tabs.find(tab => tab.data.kind === 'terminal'); if (tab) { workspace.current?.selectTab(tab.id); focusPane(tab.id) } else add() },
      openTab: id => { if (!tabsets(current.current.root).some(set => set.tabs.some(tab => tab.id === id))) throw new Error('The search destination is unavailable.'); workspace.current?.selectTab(id); focusPane(id) },
      openView, sources, terminalCount: tabsets(model.root).flatMap(set => set.tabs).filter(tab => tab.data.kind === 'terminal').length,
      focus: () => focusPane(active()?.tab?.id) })
    return () => onLayoutControls?.(undefined)
  }, [onLayoutControls, workspaceRoot, layoutChanged, saving, serialized, saved, save, add, openView, sources, model, active, focusPane, workspace])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!visible || event.isComposing || document.querySelector('dialog[open]')) return
      const modifier = navigator.platform.includes('Mac') ? event.metaKey : event.ctrlKey
      if (!modifier || !event.shiftKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 't') { event.preventDefault(); event.stopPropagation(); add(); return }
      if (!container.current?.contains(event.target as Node)) return
      if (key === 'f6') {
        const id = (event.target as Element).closest<HTMLElement>('[data-terminal-tab]')?.dataset.terminalTab
        const tab = id && container.current.querySelector<HTMLElement>(`[role="tab"][data-tab-id="${CSS.escape(id)}"]`)
        if (tab) { event.preventDefault(); event.stopPropagation(); tab.focus() }
      }
      else if (key === 'w') { event.preventDefault(); event.stopPropagation(); close() }
      else if (key === 'd') { event.preventDefault(); event.stopPropagation(); add('right') }
      else if (key === 'e') { event.preventDefault(); event.stopPropagation(); add('bottom') }
      else if (key === 'n') { event.preventDefault(); event.stopPropagation(); rename() }
      else if (key === 'arrowleft' || key === 'arrowright') {
        event.preventDefault(); event.stopPropagation()
        const tabs = workspace.current ? tabsets(workspace.current.getModel().root).flatMap(set => set.tabs) : []
        const index = tabs.findIndex(tab => tab.id === active()?.tab?.id)
        const next = tabs[(index + (key === 'arrowright' ? 1 : -1) + tabs.length) % tabs.length]
        if (next) { workspace.current?.selectTab(next.id); lastActiveTab.current = next.id; focusPane(next.id) }
      }
    }
    document.addEventListener('keydown', keydown, true)
    return () => document.removeEventListener('keydown', keydown, true)
  }, [active, add, close, focusPane, rename, workspace, visible])

  const remember = (target: EventTarget) => {
    if (!(target instanceof Element)) return
    const element = target.closest<HTMLElement>('[data-terminal-tab], [data-workspace-view], [data-tab-id]')
    const id = element?.dataset.terminalTab ?? element?.dataset.workspaceView ?? element?.dataset.tabId
    if (id) { lastActiveTab.current = id; setFocusedId(id) }
  }
  const changed = (next: LayoutModel) => {
    const ids = new Set(tabsets(next.root).flatMap(set => set.tabs).map(tab => tab.id))
    for (const tab of tabsets(current.current.root).flatMap(set => set.tabs)) {
      if (!ids.has(tab.id)) {
        if (tab.data.kind === 'terminal') void terminals?.close(tab.id).catch(error => console.error(t("Terminal cleanup failed:"), error))
        else if (tab.data.kind === 'slot' || tab.data.kind === 'module') hidden.current.add(viewKey(tab.data))
      }
    }
    current.current = next
    layout.set({ ...(layout.getSnapshot() ?? initial), value: { model: next, hiddenViews: [...hidden.current] } })
    setHiddenViews([...hidden.current]); setModel(next)
  }
  return <section className="terminal-workspace" aria-label={t("Workspace panes")} ref={container}
    onFocusCapture={event => remember(event.target)} onPointerDownCapture={event => remember(event.target)}>
    {memoryError && <p className="error workspace-layout-error" role="alert">{memoryError}</p>}
    <span className="layout-save-status" role="status">{saving ? t("Saving layout…") : layoutChanged ? t("Layout changed") : saved !== null ? t("Layout saved") : ''}</span>
    {error && <p className="workspace-layout-error" role="alert">{t("Could not save layout: ")}{error} {conflict && <button disabled={saving} onClick={() => void save(true)}>{t("Replace saved layout")}</button>}</p>}
    <Workspace<WorkspaceTabData> workspaceRef={workspace} defaultModel={initial.value.model} className="terminal-layout" classNames={classNames}
      hiddenTabBehavior="keep-mounted" disableDragBetweenApps tabsetMinWidth="160px" tabsetMinHeight="180px"
      renderTabContent={renderContent} onModelChanged={changed}
      renderTabsetToolbar={tabset => <div className="pane-toolbar" data-tab-id={tabset.selectedId ?? tabset.tabs[0]?.id}>
        <button className="workbench-button workspace-add" onClick={() => setDialog({ kind: 'views', tabsetId: tabset.id })}
          aria-label={t("Add to workspace")} title={t("Add a terminal or module view to this pane")}><Icon name="plus" /></button>
        <ActionMenu label={t("Pane actions for {value}", { value: tabset.tabs.length ? tabTitle(tabset.tabs.find(tab => tab.id === tabset.selectedId) ?? tabset.tabs[0]!) ?? 'empty pane' : 'empty pane' })} actions={[
          { id: 'new', label: t("New terminal"), disabled: !terminalAvailable, icon: 'terminal', shortcut: '⇧ Mod T', run: () => add(undefined, tabset.id) },
          { id: 'split', label: t("Split right"), icon: 'split', shortcut: '⇧ Mod D', disabled: !terminalAvailable || !tabset.tabs.length, run: () => add('right', tabset.id) },
          { id: 'stack', label: t("Split down"), icon: 'stack', shortcut: '⇧ Mod E', disabled: !terminalAvailable || !tabset.tabs.length, run: () => add('bottom', tabset.id) },
          { id: 'divider', type: 'separator' },
          { id: 'rename', label: t("Rename"), shortcut: 'F2', disabled: !tabset.tabs.length, run: () => rename(tabset.tabs.find(tab => tab.id === tabset.selectedId) ?? tabset.tabs[0]) },
          { id: 'close', label: t("Close pane"), disabled: !tabset.tabs.length, run: () => close(tabset.selectedId ?? tabset.tabs[0]?.id) },
        ]} />
        <TabsetMaximizeButton className="terminal-maximize" aria-label={t("Maximize pane")}
        data-tab-id={tabset.selectedId ?? tabset.tabs[0]?.id}
        onClick={event => {
          const button = event.currentTarget, id = button.dataset.tabId
          // Maximizing moves the toolbar into the library's overlay. Retain
          // keyboard focus unless the user has since selected another control.
          requestAnimationFrame(() => {
            if (!id || lastActiveTab.current !== id || (document.activeElement !== document.body && document.activeElement !== button)) return
            const buttons = container.current?.querySelectorAll<HTMLButtonElement>(`.terminal-maximize[data-tab-id="${CSS.escape(id)}"]`)
            Array.from(buttons ?? []).find(candidate => !candidate.closest('[inert]'))?.focus()
          })
        }}
        title={({ isMaximized }) => isMaximized ? t("Restore panes") : t("Maximize pane")}>
        {({ isMaximized }) => <Icon name={isMaximized ? 'restore' : 'maximize'} />}
      </TabsetMaximizeButton></div>}
      renderEmptyTabset={() => <div className="terminal-empty"><strong>{t("Your workspace is ready")}</strong><p>{t("Open a module to make it yours.")}</p>{terminalAvailable && <button onClick={() => add()}>{t("Open terminal")}</button>}<button onClick={onManageModules}>{t("Add module")}</button></div>}
      renderSeparator={orientation => <Separator className={`terminal-divider ${orientation}`} aria-label={t("Resize terminal split")} />}
      renderTab={(tab, props) => <div {...props} aria-label={tabTitle(tab)} title={`${tabTitle(tab)} · ${tab.data.kind === 'terminal' ? terminalStatusLabel(t, tab.data) : t("Extension view")}`} onDoubleClick={() => rename(tab)} onKeyDown={event => {
        if (event.key === 'F2') { event.preventDefault(); rename(tab) }
        else if (event.key === 'Enter') {
          const moving = event.currentTarget.hasAttribute('data-tab-dragging')
          props.onKeyDown?.(event)
          if (!moving) focusPane(tab.id)
        } else props.onKeyDown?.(event)
      }}>
        <span className={`terminal-tab-indicator ${tab.data.kind === 'terminal' ? tab.data.phase : 'plugin'}`} aria-hidden="true" />
        <ModuleIcon {...tabIcon(tab)} className="terminal-tab-icon" />
        <span className="terminal-tab-name">{tabTitle(tab)}</span>
        <TabCloseButton title={tab.data.kind === 'terminal' ? t("Close {title} and its shell", { title: tab.title ?? t("Extension view") }) : t("Close {title} view", { title: tabTitle(tab) ?? t("Extension view") })} />
      </div>}
    />
    {dialog && <WorkspaceDialog key={dialog.kind} dialog={dialog} sources={sources} terminalAvailable={terminalAvailable} onManageModules={onManageModules} onNewTerminal={() => { setDialog(undefined); add(undefined, dialog.kind === 'views' ? dialog.tabsetId : undefined) }}
      onOpen={source => { setDialog(undefined); openView(source, true, dialog.kind === 'views' ? dialog.tabsetId : undefined) }}
      onClose={() => { setDialog(undefined); focusPane(active()?.tab?.id) }}
      onRename={(id, title) => {
        const tab = tabsets(current.current.root).flatMap(set => set.tabs).find(tab => tab.id === id)
        if (!tab) return
        if (tab.data.kind === 'terminal') workspace.current?.updateTab(id, { title, data: tab.data })
        else if (tab.data.kind === 'slot' || tab.data.kind === 'module') workspace.current?.updateTab(id, { title, data: { ...tab.data, titleFromSource: false } })
      }} />}
  </section>
}

function WorkspaceDialog({ dialog, sources, onOpen, onClose, onRename, onManageModules, onNewTerminal, terminalAvailable }: {
  terminalAvailable: boolean; dialog: Dialog; sources: WorkspaceView[]; onOpen(source: WorkspaceView): void; onClose(): void; onRename(id: string, name: string): void; onManageModules?(): void; onNewTerminal(): void
}) {
  const { t, locale } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(dialog.kind === 'rename' ? dialog.tab.title ?? '' : '')
  const [query, setQuery] = useState('')
  const available = sources.filter(source => `${source.title} ${source.key}`.toLowerCase().includes(query.toLowerCase()))
  useEffect(() => {
    const element = ref.current!
    element.showModal(); element.querySelector<HTMLInputElement>('input')?.select()
    return () => element.close()
  }, [])
  const dismiss = () => { ref.current?.close(); onClose() }
  const terminal = dialog.kind === 'rename' && dialog.tab.data.kind === 'terminal'
  const title = dialog.kind === 'rename' ? terminal ? t("Rename terminal") : t("Rename view") : dialog.kind === 'views' ? t("Add to workspace") : t("Terminal shortcuts")
  return <dialog className="settings-dialog terminal-dialog" ref={ref} aria-label={title}
    onCancel={event => { event.preventDefault(); dismiss() }}
    onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); dismiss() } }}>
    <header><h2>{title}</h2><button onClick={dismiss} aria-label={t("Close terminal dialog")}>{t("Close")}</button></header>
    {dialog.kind === 'rename' ? <form onSubmit={event => { event.preventDefault(); if (name.trim()) { onRename(dialog.tab.id, name.trim()); dismiss() } }}>
      <label>{terminal ? t("Terminal name") : t("View name")}<input autoFocus maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label>
      <button type="submit" disabled={!name.trim()}>{t("Save name")}</button>
    </form> : dialog.kind === 'views' ? <>
      {terminalAvailable && <button className="new-terminal-choice" onClick={() => { ref.current?.close(); onNewTerminal() }}><Icon name="terminal" /><span><strong>{t("New terminal")}</strong><small>{t("Open a shell in this workspace")}</small></span><kbd>⇧ {navigator.platform.includes('Mac') ? '⌘' : "Ctrl"} T</kbd></button>}
      <div className="view-picker-heading"><h3>{t("Module views")}</h3>{onManageModules && <button className="config-button" onClick={() => { dismiss(); onManageModules() }}>{t("Manage modules")}</button>}</div>
      {sources.length > 0 && <input type="search" aria-label={t("Search views")} placeholder={t("Find a view…")} value={query} onChange={event => setQuery(event.target.value)} />}
      {sources.length ? <ul className="workspace-view-list">{available.map(source => <li key={viewKey(source)}><span><strong>{source.title}</strong><small>{source.key}</small></span>
        <button onClick={() => { ref.current?.close(); onOpen(source) }} aria-label={t("Open {title} view", { title: source.title })}>{t("Open")}</button></li>)}</ul>
        : <><p>{t("No views are available. ")}{onManageModules
          ? t("Create or enable a module that provides a workspace view.")
          : t("Views appear here when enabled extensions provide them. Check extension settings.")}</p>
          {onManageModules && <button onClick={() => { dismiss(); onManageModules() }}>{t("Show module controls")}</button>}</>}
      {sources.length > 0 && !available.length && <p role="status">{t("No views match your search.")}</p>}
      <p className="session-help">{t("Drag tabs to arrange your workspace. Closing a module view keeps its extension running.")}</p>
    </> : <>
      <p>{t("Use Ctrl on Windows/Linux or ⌘ on macOS, together with Shift:")}</p>
      <dl>{[['T', t("New terminal")], ['D', t("Split right")], ['E', t("Split down")], ['W', t("Close pane")], ['N', t("Rename pane")], ['F', t("Search Rove")], ['F6', t("Focus the current terminal tab")], ['← / →', t("Previous / next pane")]].map(([key, action]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{action}</dd></div>)}</dl>
      <p>{t("From a terminal tab, Tab and Shift+Tab reach other interface controls; Enter returns to the shell. In the shell, Tab and Shift+Tab remain available to the foreground application. Enable screen reader support in Settings → Terminal to read and announce terminal output.")}</p>
      <p>{t("Ctrl/⌘+F searches the focused view. Ctrl/⌘+Shift+F searches all modules. Advanced find keeps each module’s own options. Terminal native shortcuts can be enabled in Settings → Terminal.")}</p>
      <p>{t("Drag terminal and extension tabs to arrange or dock them together. Arrow keys navigate focused tabs; Enter focuses their content, F2 renames, and Delete closes. Ctrl+M starts keyboard docking. Focus a divider and use arrow keys to resize.")}</p>
      <p>{t("Use the arrow button beside a pane's tabs to maximize it, then press it again to restore the arrangement. Other shells and extensions keep running. In small panes, command history and actions scroll independently of terminal output.")}</p>
      <p>{t("Hidden tabs retain their content. Closing a terminal ends its shell; closing an extension view keeps its extension running. Stop or disable an extension when you no longer need it.")}</p>
      <p>{t("Save layout remembers panes, names and sizes for this workspace. With output restoration enabled in Settings → Terminal, saved tabs retain their terminal output. Reopening starts fresh shells and reconnects available views. Running processes and temporary extension definitions end when the app closes.")}</p>
    </>}
  </dialog>
}
