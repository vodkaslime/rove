import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionEventLikeEntry } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { useI18n } from './i18n.js'
import { friendlyErrorText } from './friendly-error.js'
import { Icon } from './WorkbenchControls.js'
import { activityEvents, activityLabel, jobStatusLabel, phaseLabel, type TimelineEvent, type TranslateLike } from './personal-agent-model.js'
import { isProactiveQueueRow, proactiveQueueSummary, proactiveQueueText, proactiveReviewPrompt } from '../../../../packages/desktop-integration/src/client/proactive-pending.js'
import { formatProactiveSummary, visibleProactiveDetail } from '../../../../packages/desktop-integration/src/client/proactive-copy.js'
type PersonalAgentClient = { ctx: Context }

export const PERSONAL_AGENT_PANEL_ID = 'rove-personal-agent' as MainPanelId

type NativeState = Awaited<ReturnType<Window['rove']['state']>>
type GoalState = { goal: { id: string; revision: number; objective: string; phase: 'active' | 'paused' | 'blocked' | 'complete'; maxGoalRounds: number; blockedReason?: { message: string } }; roundsStarted: number } | null | undefined
type GoalRemote = {
  create(sessionId: string, request: { objective: string }): Promise<{ ok: boolean; error?: { message?: string } }>
  edit(sessionId: string, ref: { id: string; revision: number }, request: { objective: string }): Promise<{ ok: boolean; error?: { message?: string } }>
  pause(sessionId: string, ref: { id: string; revision: number }): Promise<{ ok: boolean; error?: { message?: string } }>
  resume(sessionId: string, ref: { id: string; revision: number }): Promise<{ ok: boolean; error?: { message?: string } }>
  complete(sessionId: string, ref: { id: string; revision: number }): Promise<{ ok: boolean; error?: { message?: string } }>
}
const emptySnapshot = () => undefined
const loose = (translate: ReturnType<typeof useI18n>['t']): TranslateLike => translate as unknown as TranslateLike

function emptySubscribe() { return () => {} }

function useCurrentSession(ctx: Context) {
  const list = ctx.sessions.list
  const listSnapshot = useSyncExternalStore(list.subscribe, list.getSnapshot)
  const currentId = listSnapshot.current
  const binding = currentId === undefined ? undefined : ctx.sessions.binding(currentId)
  const session = binding?.session
  const sessionSnapshot = useSyncExternalStore(session?.subscribe ?? emptySubscribe, session?.getSnapshot ?? emptySnapshot)
  const goalFace = session?.projections.faceOf('goal')
  const goal = useSyncExternalStore(goalFace?.subscribe ?? emptySubscribe, goalFace?.getSnapshot ?? emptySnapshot) as GoalState
  const eventSource = binding?.eventSource
  const eventWindow = useSyncExternalStore(eventSource?.subscribe ?? emptySubscribe, eventSource?.getSnapshot ?? emptySnapshot)
  return { currentId, binding, session, sessionSnapshot, goal, eventWindow, listSnapshot }
}

function timeLabel(value: number | string | undefined, locale: string): string {
  if (value === undefined) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
}

function GoalCard({ client, sessionId, goal, onRefresh }: { client: PersonalAgentClient; sessionId?: string; goal: GoalState; onRefresh(): void }) {
  const { t: rawT } = useI18n(); const t = loose(rawT)
  const [editing, setEditing] = useState(false)
  const [objective, setObjective] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = goal?.goal
  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    if (!sessionId || busy) return
    setBusy(true); setError('')
    try {
      const result = await action() as { ok: boolean; error?: { message?: string } }
      if (!result.ok) throw new Error(result.error?.message || t('The goal could not be updated.'))
      after?.()
      onRefresh()
    } catch (reason) { setError(friendlyErrorText(reason, rawT)) }
    finally { setBusy(false) }
  }
  const goals = (client.ctx.remote as unknown as { goals: GoalRemote }).goals
  const create = () => void run(() => goals.create(sessionId!, { objective: objective.trim() }), () => { setObjective(''); setEditing(false) })
  const save = () => {
    if (!current || !objective.trim()) return
    void run(() => goals.edit(sessionId!, { id: current.id, revision: current.revision }, { objective: objective.trim() }), () => setEditing(false))
  }
  const beginEditing = () => { setObjective(current?.phase === 'complete' ? '' : current?.objective ?? ''); setEditing(true); setError('') }
  const ref = current && { id: current.id, revision: current.revision }
  const progress = current?.phase === 'complete' ? 100 : Math.min(100, Math.round((goal?.roundsStarted ?? 0) / Math.max(1, current?.maxGoalRounds ?? 1) * 100))
  return <section className="personal-agent-card personal-agent-goal-card" aria-labelledby="personal-agent-goal-title">
    <div className="personal-agent-card-heading"><div><span className="personal-agent-eyebrow">{t('Current goal')}</span><h2 id="personal-agent-goal-title"><Icon name="star" /> {current ? phaseLabel(current.phase, t) : t('Ready for a goal')}</h2></div>
      {current && <span className={`personal-agent-status personal-agent-status-${current.phase}`}>{phaseLabel(current.phase, t)}</span>}
    </div>
    {current && !editing ? <>
      <p className="personal-agent-goal-objective">{current.objective}</p>
      {current.phase === 'blocked' && current.blockedReason?.message && <p className="personal-agent-goal-blocked" role="status">{current.blockedReason.message}</p>}
      <div className="personal-agent-progress" aria-label={t('Goal progress')}><span style={{ width: `${progress}%` }} /></div>
      <div className="personal-agent-goal-meta"><span>{t('{rounds} rounds used', { rounds: goal?.roundsStarted ?? 0 })}</span><span>{t('Up to {rounds} rounds', { rounds: current.maxGoalRounds })}</span></div>
      <div className="personal-agent-actions">
        {current.phase === 'complete' && <button className="personal-agent-button-primary" disabled={busy} onClick={beginEditing}>{t('Start a new goal')}</button>}
        {current.phase !== 'complete' && <button disabled={busy} onClick={beginEditing}>{t('Edit')}</button>}
        {current.phase === 'active' && <button disabled={busy} onClick={() => void run(() => goals.pause(sessionId!, ref!))}>{busy ? t('Updating…') : t('Pause')}</button>}
        {current.phase !== 'active' && current.phase !== 'complete' && <button disabled={busy} onClick={() => void run(() => goals.resume(sessionId!, ref!))}>{busy ? t('Updating…') : t('Resume')}</button>}
        {current.phase !== 'complete' && <button className="personal-agent-button-primary" disabled={busy} onClick={() => void run(() => goals.complete(sessionId!, ref!))}>{t('Mark complete')}</button>}
      </div>
    </> : editing ? <form className="personal-agent-goal-form" onSubmit={event => { event.preventDefault(); if (!objective.trim()) return; current && current.phase !== 'complete' ? save() : create() }}>
      <input autoFocus value={objective} onChange={event => setObjective(event.target.value)} placeholder={t('What should Rove help you accomplish?')} aria-label={t('Goal objective')} />
      <div className="personal-agent-actions"><button type="button" disabled={busy} onClick={() => setEditing(false)}>{t('Cancel')}</button><button type="submit" className="personal-agent-button-primary" disabled={busy || !objective.trim()}>{busy ? t('Updating…') : current && current.phase !== 'complete' ? t('Save') : t('Start goal')}</button></div>
    </form> : <div className="personal-agent-empty-goal"><p>{t('Give Rove a durable outcome to work toward. You can still use the conversation for one-off questions.')}</p><button className="personal-agent-button-primary" onClick={() => setEditing(true)}>{t('Start a goal')}</button></div>}
    {error && <p className="personal-agent-error" role="alert">{error}</p>}
  </section>
}

export function PersonalAgentCenter({ client }: { client: PersonalAgentClient }) {
  const { t: rawT, locale } = useI18n(); const t = loose(rawT)
  const { currentId, session, sessionSnapshot, goal, eventWindow, listSnapshot } = useCurrentSession(client.ctx)
  const [tab, setTab] = useState<'overview' | 'activity'>('overview')
  const [nativeState, setNativeState] = useState<NativeState>()
  const [nativeError, setNativeError] = useState('')
  const [observationBusy, setObservationBusy] = useState<string | null>(null)
  const [observationError, setObservationError] = useState('')
  const [newSessionBusy, setNewSessionBusy] = useState(false)
  const refreshQueue = useRef({ running: false, pending: false, disposed: false })
  const refresh = useCallback(() => {
    const queue = refreshQueue.current
    if (!currentId || queue.disposed) return
    queue.pending = true
    if (queue.running) return
    queue.running = true
    void (async () => {
      try {
        while (queue.pending && !queue.disposed) {
          queue.pending = false
          try {
            const value = await window.rove.state(currentId)
            if (!queue.disposed) { setNativeState(value); setNativeError('') }
          } catch (error) { if (!queue.disposed) setNativeError(friendlyErrorText(error, rawT)) }
        }
      } finally { queue.running = false }
    })()
  }, [currentId, rawT])
  useEffect(() => {
    refreshQueue.current.disposed = false
    refresh()
    return () => { refreshQueue.current.disposed = true; refreshQueue.current.pending = false }
  }, [refresh])
  useEffect(() => window.rove.onSessionEvent(event => { if (event.sessionId === currentId) refresh() }), [currentId, refresh])
  const interactions = client.ctx.uiSession.pendingInteractions
  const pendingInteractions = useSyncExternalStore(interactions.subscribe, interactions.getSnapshot)
  const pendingInteraction = currentId ? pendingInteractions.get(currentId as never) : undefined
  const queue = sessionSnapshot?.queue ?? []
  const observations = useMemo(() => queue.filter(isProactiveQueueRow), [queue])
  const events = useMemo(() => activityEvents(eventWindow && typeof eventWindow === 'object' && 'entries' in eventWindow ? eventWindow.entries as readonly SessionEventLikeEntry[] : []), [eventWindow])
  const jobs = nativeState?.jobs ?? []
  const activeJobs = jobs.filter(job => !['completed', 'failed', 'killed'].includes(String(job.status)))
  const title = currentId ? nativeState?.liveSessions.find(row => row.id === currentId)?.title : undefined
  const sessionListLoading = listSnapshot.phase === 'pending'
  const startConversation = async () => {
    if (newSessionBusy) return
    setNewSessionBusy(true); setNativeError('')
    try {
      const id = await client.ctx.sessions.create()
      client.ctx.sessions.open(id)
    } catch (error) { setNativeError(friendlyErrorText(error, rawT)) }
    finally { setNewSessionBusy(false) }
  }
  const actOnObservation = async (id: string, action: 'review' | 'dismiss') => {
    if (!session || observationBusy) return
    const row = observations.find(item => String(item.id) === id)
    if (!row) return
    setObservationBusy(id); setObservationError('')
    try {
      if (action === 'review') {
        const summary = formatProactiveSummary(proactiveQueueSummary(row), rawT as never)
        const evidence = proactiveQueueText(row)
        const result = await session.prompt([{ type: 'text', text: proactiveReviewPrompt({ summary, evidence, detail: visibleProactiveDetail(evidence, summary) }) }], 'queue')
        if (!result.ok) throw new Error(t('Could not ask Rove about this observation. Try again.'))
      }
      const removed = await session.updateQueue(row.id, { kind: 'remove' })
      if (!removed.ok) throw new Error(t('Could not update pending observations. Try again.'))
      if (action === 'review') {
        client.ctx.layout.selectPanel(null)
      }
    } catch (error) { setObservationError(friendlyErrorText(error, rawT)) }
    finally { setObservationBusy(null) }
  }
  return <section className="personal-agent-center" aria-label={t('Personal Agent')}>
    <header className="personal-agent-header"><div><span className="personal-agent-eyebrow">{t('Personal Agent')}</span><h1>{t('Your work, in one place')}</h1><p>{title || t('Rove keeps goals, progress and decisions together.')}</p></div><button className="workbench-button" aria-label={t('Back to workspace')} title={t('Back to workspace')} onClick={() => client.ctx.layout.selectPanel(null)}><Icon name="close" /></button></header>
    <nav className="personal-agent-tabs" aria-label={t('Personal Agent sections')}><button aria-current={tab === 'overview' ? 'page' : undefined} onClick={() => setTab('overview')}><Icon name="star" />{t('Overview')}</button><button aria-current={tab === 'activity' ? 'page' : undefined} onClick={() => setTab('activity')}><Icon name="activity" />{t('Activity')}{events.length > 0 && <span>{events.length}</span>}</button></nav>
    {nativeError && <p className="personal-agent-error" role="alert">{nativeError} <button onClick={refresh}>{t('Retry')}</button></p>}
    {sessionListLoading ? <div className="personal-agent-loading" role="status"><span className="personal-agent-spinner" aria-hidden="true" />{t('Loading your work…')}</div> : !currentId || !session ? <div className="personal-agent-loading personal-agent-no-session"><Icon name="chat" /><p>{t('No conversation selected')}</p><button className="personal-agent-button-primary" disabled={newSessionBusy} onClick={() => void startConversation()}>{newSessionBusy ? t('Starting…') : t('New conversation')}</button></div> : tab === 'overview' ? <div className="personal-agent-grid">
      <GoalCard client={client} sessionId={currentId} goal={goal} onRefresh={refresh} />
      <section className="personal-agent-card" aria-labelledby="personal-agent-now-title"><div className="personal-agent-card-heading"><div><span className="personal-agent-eyebrow">{t('Right now')}</span><h2 id="personal-agent-now-title"><Icon name="activity" /> {t('What needs your attention')}</h2></div></div>
        {pendingInteraction && <div className="personal-agent-attention"><strong>{t('A decision is waiting')}</strong><p>{t('Rove paused until you review an action in the Agent conversation.')}</p><button onClick={() => client.ctx.layout.selectPanel(null)}>{t('Open Agent')}</button></div>}
        {observations.length > 0 && <div className="personal-agent-attention"><strong>{t('{count} observations waiting', { count: observations.length })}</strong><p>{t('Choose what Rove should do with each update.')}</p><ul className="personal-agent-attention-list">{observations.slice(0, 5).map(row => { const summary = formatProactiveSummary(proactiveQueueSummary(row), rawT as never); return <li key={String(row.id)}><span title={summary}>{summary}</span><div><button disabled={observationBusy !== null} onClick={() => void actOnObservation(String(row.id), 'review')}>{observationBusy === String(row.id) ? t('Working…') : t('Ask Rove')}</button><button className="personal-agent-dismiss" aria-label={t('Dismiss observation')} disabled={observationBusy !== null} onClick={() => void actOnObservation(String(row.id), 'dismiss')}>×</button></div></li> })}</ul>{observations.length > 5 && <small className="personal-agent-attention-more">{t('{count} more waiting', { count: observations.length - 5 })}</small>}</div>}
        {!pendingInteraction && observations.length === 0 && <p className="personal-agent-muted">{t('Nothing needs your attention right now.')}</p>}
        {observationError && <p className="personal-agent-error" role="alert">{observationError}</p>}
      </section>
      <section className="personal-agent-card personal-agent-work-card" aria-labelledby="personal-agent-work-title"><div className="personal-agent-card-heading"><div><span className="personal-agent-eyebrow">{t('Background work')}</span><h2 id="personal-agent-work-title"><Icon name="play" /> {t('Running and recent work')}</h2></div><span className="personal-agent-count">{activeJobs.length}</span></div>
        {jobs.length === 0 ? <p className="personal-agent-muted">{t('No background work is running.')}</p> : <ul className="personal-agent-job-list">{jobs.slice(0, 5).map(job => <li key={job.id}><span className={`personal-agent-job-dot ${job.status}`} /><span><strong>{job.label || t('Background task')}</strong><small>{jobStatusLabel(job.status, t)}</small></span></li>)}</ul>}
      </section>
    </div> : <section className="personal-agent-activity" aria-label={t('Activity timeline')}>
      {events.length === 0 ? <div className="personal-agent-empty-activity"><Icon name="activity" /><p>{t('Activity will appear here as Rove works.')}</p></div> : <ol>{events.map(event => { const item = activityLabel(event, t); if (!item) return null; return <li key={`${String(event.seq)}-${event.time}`} data-tone={item.tone}><span className="personal-agent-timeline-mark" /><div><div className="personal-agent-activity-heading"><strong>{item.title}</strong><time>{timeLabel(event.time, locale)}</time></div>{item.detail && <p>{item.detail.slice(0, 240)}{item.detail.length > 240 ? '…' : ''}</p>}</div></li> })}</ol>}
    </section>}
  </section>
}

export function installPersonalAgentCenter(ctx: Context) {
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PERSONAL_AGENT_PANEL_ID, locale: 'rove' }, () => <PersonalAgentCenter client={{ ctx }} />))
  ctx.slots.inject('rove.header.actions', () => ctx.slots.register({ name: 'rove.header.actions', id: 'rove-personal-agent' }, () => {
    const { t: rawT } = useI18n(); const t = loose(rawT)
    return <button className="config-button personal-agent-trigger" aria-label={t('Personal Agent')} title={t('Open Personal Agent')} onClick={() => ctx.layout.selectPanel(PERSONAL_AGENT_PANEL_ID)}><Icon name="star" /><span>{t('Agent work')}</span></button>
  }))
}
