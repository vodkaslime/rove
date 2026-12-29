import { useI18n } from './i18n.js'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { ClientRuntime, AppProps } from './client-types.js'
import { JobsPane } from './JobsPane.js'
import { ModelSettings } from './ModelSettings.js'
import { friendlyErrorText } from './friendly-error.js'
import { SessionsPane } from './SessionsPane.js'
import type { PublicJobSnapshot, AgentStatus, ModuleView, SessionEvent, TerminalContext } from '@rove/runtime'
import { DesktopFrame, frameSlots } from './DesktopFrame.js'
import { SubagentPane } from './SubagentPane.js'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { nativeConversation } from '../../../../packages/desktop-client/src/client/session-list.js'
import { ActionMenu, Icon } from './WorkbenchControls.js'

type AppState = Awaited<ReturnType<typeof window.rove.state>>

function ChatPane({ client, renderSlot, sessionId, title, model, modelWarning, events, agent, agentBusy, jobs, liveSessions, onRefresh, actions, openSettings }: { client: ClientRuntime; sessionId: string; title?: string; model: string; modelWarning?: string; events: SessionEvent[]; agent: AgentStatus; agentBusy: boolean; jobs: PublicJobSnapshot[]; liveSessions: AppState['liveSessions']; onRefresh: () => void; actions: ReactNode; openSettings?: (id: string) => void } & Pick<AppProps, 'renderSlot'>) {
  const { t, locale } = useI18n()
  const [error, setError] = useState('')
  const busy = agent.phase === 'running' || agent.phase === 'cancelling'
  const preview = events.filter(event => (event.type === 'assistant/message' && event.data.mode === 'local')
    || (event.type === 'user/message' && !event.data.message))
  const [showModelConfig, setShowModelConfig] = useState(false)
  const [showSessions, setShowSessions] = useState(false)
  const [switching, setSwitching] = useState(false)
  const interactions = client.ctx.uiSession.pendingInteractions
  const pendingInteractions = useSyncExternalStore(interactions.subscribe, interactions.getSnapshot)
  const pendingInteraction = pendingInteractions.get(sessionId as SessionId)
  const configureModels = () => {
    setError('')
    try { openSettings?.('models') } catch (error) { setError(friendlyErrorText(error, t)) }
  }
  const selectSession = async (id?: string) => {
    setSwitching(true); setError('')
    try { await client.sessionList.select(id); onRefresh() }
    catch (error) { setError(friendlyErrorText(error, t)) }
    finally { setSwitching(false) }
  }


  return (
    <aside className="chat-pane">
      <div className="pane-header agent-heading">
        <h1 title={title}><Icon name="chat" /><span>{title?.trim() || t("New conversation")}</span></h1>
        <div className="header-actions">
          <button className="workbench-button" aria-label={t("Conversations")} title={t("Conversation history")} disabled={switching} onClick={() => setShowSessions(true)}><Icon name="history" /></button>
          <button className="workbench-button" aria-label={t("New conversation")} title={t("New conversation")} disabled={switching} onClick={() => void selectSession()}><Icon name="plus" /></button>
          <ActionMenu label={t("Agent options")} actions={[
            ...(busy && (pendingInteraction || agent.activity === 'compaction') ? [{ id: 'stop', label: t("Stop generating"), icon: 'stop' as const, disabled: agent.phase === 'cancelling', run: () => {
              setError('')
              void window.rove.agent.cancel(sessionId).catch(error => setError(friendlyErrorText(error, t)))
            } }] : []),
            { id: 'models', label: t("Model settings"), icon: 'settings', disabled: !openSettings, run: configureModels },
            ...(!window.rove.connections.remote ? [{ id: 'profiles', label: t("Saved profiles"), run: () => setShowModelConfig(true) }] : []),
          ]} />
        </div>
      </div>
      {liveSessions.filter(session => session.id !== sessionId && (['running', 'cancelling'].includes(session.phase) || session.activeJobs > 0)).map(session => <button className="background-conversation" disabled={switching} key={session.id} onClick={() => void selectSession(session.id)}>{pendingInteractions.has(session.id as SessionId) ? pendingInteractions.get(session.id as SessionId)?.kind === 'approval' ? t("Approval needed in") : t("Input needed in") : ['running', 'cancelling'].includes(session.phase) ? t("Running in") : t("Background tasks in")} {session.title ?? t("another conversation")} {t(" · Open")}</button>)}
      <div className="sidebar-extension-actions" aria-label={t("Sidebar actions")}>{actions}</div>
      {showModelConfig && <ModelSettings agentBusy={agentBusy || busy} onClose={() => setShowModelConfig(false)} onChanged={onRefresh} />}
      {showSessions && <SessionsPane client={client} currentId={sessionId} onSelected={onRefresh} onClose={() => setShowSessions(false)} />}
      {modelWarning && <p className="error" role="alert">{modelWarning} {!window.rove.connections.remote && <button className="config-button" onClick={() => setShowModelConfig(true)}>{t("Saved profiles")}</button>}</p>}
      <div className="agent-status" data-state={pendingInteraction ? "attention" : agent.phase} role="status">{agent.phase === 'cancelled' ? t("Cancelled · completed changes were kept") : agent.phase === 'cancelling' ? t("Cancelling · waiting for the current action to finish") : agent.phase === 'running' ? pendingInteraction ? pendingInteraction.kind === 'approval' ? t("Waiting for approval") : t("Waiting for your answer") : t("Agent running") : agent.phase === 'failed' ? t("Agent failed · you can try again") : ''}</div>
      {agent.phase === 'failed' && agent.error && <div className="error" role="alert"><p>{friendlyErrorText(agent.error, t)}</p><details><summary>{t("Error details")}</summary><pre>{agent.error}</pre></details></div>}
      <div className="agent-welcome"><Icon name="terminal" /><h2>{t("Work with your code")}</h2><p>{t("Work with your code, explore terminal output, or build a tool beside your shell.")}</p></div>
      {model === 'not configured' && !modelWarning && <div className="model-onboarding"><p>{t("Connect your model to use the Agent.")}</p><button disabled={!openSettings} onClick={configureModels}>{t("Model settings")}</button></div>}
      {preview.length > 0 && <details className="preview-history"><summary>{t("Local preview history")}</summary>{preview.map(event =>
        <div key={event.id} className={`message ${event.type === 'user/message' ? 'user' : 'assistant'}`}><div className="message-text">{String(event.data.text ?? '')}</div></div>)}</details>}
      <section className="conversation-history original-conversation" aria-label={t("Task history")}>{renderSlot('main', {}, { entryKey: 'conversation' })}</section>
      <JobsPane jobs={jobs} sessionId={sessionId} />
      {error && <p className="error" role="alert">{error}</p>}
    </aside>
  )
}

export function App({ client, frame, renderSlot: renderNativeSlot }: AppProps) {
  const { t, locale } = useI18n()
  const renderSlot = frameSlots(frame, renderNativeSlot)
  const [state, setState] = useState<AppState>()
  const reviewCount = (state?.drafts.filter(draft => ['pending', 'failed', 'invalid'].includes(draft.status)).length ?? 0)
    + (state?.modules.filter(module => module.startup === 'changed').length ?? 0)
  const failedCount = (state?.modules.filter(module => module.status === 'error').length ?? 0)
    + (state?.plugins.filter(plugin => !plugin.projectName && plugin.latestRun?.status === 'failed').length ?? 0)
  const moduleNotice = [reviewCount ? t("{reviewCount} to review", { reviewCount: reviewCount }) : '', failedCount ? t("{failedCount} failed", { failedCount: failedCount }) : ''].filter(Boolean).join(' · ')
  const sessionList = useSyncExternalStore(client.sessionList.store.subscribe, client.sessionList.store.getSnapshot)
  const child = sessionList.currentAddress ? client.ctx.sessions.binding(sessionList.currentAddress.childSessionId) : undefined
  const currentParent = nativeConversation(sessionList)
  const interactions = client.ctx.uiSession.pendingInteractions
  const pendingInteractions = useSyncExternalStore(interactions.subscribe, interactions.getSnapshot)
  const visibleSession = sessionList.currentAddress?.childSessionId ?? currentParent
  const pendingInteraction = visibleSession ? pendingInteractions.get(visibleSession as SessionId) : undefined
  const conversationStatus = pendingInteraction ? pendingInteraction.kind === 'approval' ? t("Approval needed") : t("Answer needed")
    : state?.agentBusy ? t("Agent work is running") : state?.agent.phase === 'failed' ? t("Agent failed") : undefined
  const nativeReady = state !== undefined && state.sessionId === currentParent
  const selectedSession = useRef('')
  selectedSession.current = sessionList.currentAddress?.childSessionId ?? currentParent ?? ''
  const attachTerminal = useCallback(() => {
    const address = client.sessionList.store.getSnapshot().currentAddress
    if (address?.mode === 'one-shot') throw new Error(t("One-shot subagent records cannot accept terminal context"))
    const id = selectedSession.current
    if (!id) throw new Error(t("Wait for the conversation to open"))
    const captures = client.ctx.get('roveTerminalCaptures')
    if (!captures) throw new Error(t("Terminal attachments are unavailable"))
    return (capture: TerminalContext) => {
      captures.attach(id, capture)
      if (selectedSession.current === id) requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-composer-card] [role="textbox"][contenteditable="true"]')?.focus())
    }
  }, [client])
  const [views, setViews] = useState<ModuleView[]>([])
  const [error, setError] = useState('')
  const [sessionListError, setSessionListError] = useState('')
  const changingHost = useRef(false)
  const readSessionList = () => {
    if (changingHost.current) return
    setSessionListError('')
    void client.sessionList.refresh().catch(error => { if (!changingHost.current) setSessionListError(friendlyErrorText(error, t)) })
  }
  const revision = useRef(0)
  const viewRevision = useRef(0)
  const refreshQueue = useRef({ running: false, pending: false, disposed: false })
  const refresh = () => {
    const queue = refreshQueue.current
    if (changingHost.current || queue.disposed) return
    ++revision.current
    queue.pending = true
    if (queue.running) return
    queue.running = true
    void (async () => {
      try {
        // Session events can arrive faster than a complete native snapshot.
        // Retain one follow-up read instead of accumulating obsolete responses.
        while (queue.pending && !queue.disposed && !changingHost.current) {
          queue.pending = false
          const current = revision.current
          const viewsAtRequest = viewRevision.current
          const id = nativeConversation(client.sessionList.store.getSnapshot())
          try {
            if (id !== undefined) {
              const admitted = await window.rove.sessions.remember(id)
              if (current !== revision.current || changingHost.current) continue
              if (admitted && admitted !== id) { client.ctx.sessions.open(admitted as SessionId); continue }
            }
            const value = await window.rove.state(id)
            if (current !== revision.current) continue
            setState(value)
            setError('')
            if (viewsAtRequest === viewRevision.current) setViews(value.views)
          } catch (error) { if (current === revision.current) setError(friendlyErrorText(error, t)) }
        }
      } finally {
        queue.running = false
      }
    })()
  }
  useEffect(() => {
    refreshQueue.current.disposed = false
    refresh()
    readSessionList()
    const rememberSelection = () => {
      if (changingHost.current) return
      refresh()
    }
    // The departing page keeps its old Session IDs until native navigation
    // replaces it. Do not send them to the next workspace's Host.
    const transition = (busy: boolean) => {
      changingHost.current = busy
      ++revision.current
      if (!busy) { rememberSelection(); readSessionList() }
    }
    const offWorkspace = window.rove.workspaces.onChanging(transition)
    const offRuntime = window.rove.onRuntimeChange(transition)
    const offSelection = client.sessionList.store.subscribe(rememberSelection)
    rememberSelection()
    const offEvents = window.rove.onSessionEvent(refresh)
    const offViews = window.rove.onModuleViews(views => { viewRevision.current++; setViews(views) })
    const offJobs = window.rove.jobs.onChanged(refresh)
    const offModel = window.rove.model.onChanged(refresh)
    const offSessions = window.rove.sessions.onChanged(() => { refresh(); readSessionList() })
    const offPlugins = [
      client.runner.subscribe(refresh),
      client.remote.$on('cordis/dynamic-package', refresh),
      client.remote.$on('cordis/dynamic-retract', refresh),
      client.remote.$on('cordis/request-run', refresh),
      client.remote.$on('cordis/request-run-resolved', refresh),
    ]
    const offModules = window.rove.modules.onChanged(refresh)
    return () => { ++revision.current; refreshQueue.current.disposed = true; refreshQueue.current.pending = false; offWorkspace(); offRuntime(); offSelection(); offEvents(); offViews(); offJobs(); offModel(); offSessions(); for (const off of offPlugins) off(); offModules() }
  }, [])

  return <DesktopFrame client={client} frame={frame} renderSlot={renderNativeSlot} workspace={state?.workspace} navigationClient={client}
    views={views} modules={state?.modules} onAttach={attachTerminal} conversationStatus={conversationStatus}
    moduleNotice={moduleNotice} refreshModules={refresh} moduleData={nativeReady ? { sessionId: state.sessionId, modules: state.modules, plugins: state.plugins, views, drafts: state.drafts } : undefined}
    notices={<>
      {error && <p className="error" role="alert">{error}</p>}
      {sessionListError && <p className="error" role="alert">{t("Conversation list could not load: ")}{sessionListError} <button className="config-button" onClick={readSessionList}>{t("Retry conversation list")}</button></p>}
      {state?.sessionWarning && <p className="empty-state" role="status">{state.sessionWarning}</p>}
      {state?.workspaceWarning && <p className="error" role="alert">{state.workspaceWarning}</p>}
    </>}
    conversation={openSettings => nativeReady ? (child ? <SubagentPane key={child.sessionId} client={client} binding={child} renderSlot={renderSlot} onRefresh={refresh} /> : <ChatPane key={state.sessionId} client={client} renderSlot={renderSlot} sessionId={state.sessionId} title={state.liveSessions.find(session => session.id === state.sessionId)?.title}
      model={state.model} modelWarning={state.modelWarning} events={state.events} jobs={state.jobs} agent={state.agent}
      agentBusy={state.agentBusy} liveSessions={state.liveSessions} onRefresh={refresh} actions={renderSlot('rove.sidebar.actions', {})} openSettings={openSettings} />) : <aside className="chat-pane" aria-label={t("Conversation")}><p role="status">{currentParent ? t("Opening conversation…") : t("No conversation selected")}</p><button onClick={() => void client.sessionList.select().catch(error => setError(friendlyErrorText(error, t)))}>{t("New conversation")}</button></aside>}
  />
}
