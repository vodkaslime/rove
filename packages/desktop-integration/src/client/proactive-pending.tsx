import { useEffect, useMemo, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, QueuedMessage, SessionFace } from '@deepseek-ai/dsh-api-session-controller/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { formatProactiveSummary, visibleProactiveDetail } from './proactive-copy.js'
import { PROACTIVE_EVENT_PREFIX, proactiveReviewPrompt } from '@rove/runtime/proactive-prompt'

export { PROACTIVE_EVENT_PREFIX, proactiveReviewPrompt }

/** Return the text projection used by the session queue for one pending row. */
export function proactiveQueueText(row: Pick<QueuedMessage, 'text' | 'preview'>): string {
  return (row.text ?? row.preview).trim()
}

/** Keep proactive rows separate from ordinary queued user messages. */
export function isProactiveQueueRow(row: Pick<QueuedMessage, 'placement' | 'text' | 'preview'>): boolean {
  return row.placement === 'context' && proactiveQueueText(row).startsWith(PROACTIVE_EVENT_PREFIX)
}

/** Extract the bounded one-line observation title without exposing the full prompt. */
export function proactiveQueueSummary(row: Pick<QueuedMessage, 'text' | 'preview'>): string {
  const firstLine = proactiveQueueText(row).split(/\r?\n/, 1)[0] ?? ''
  return firstLine.slice(PROACTIVE_EVENT_PREFIX.length).trim() || firstLine
}

interface PendingObservation {
  readonly id: QueuedMessage['id']
  readonly summary: string
  readonly detail: string
  readonly evidence: string
}

function ProactivePendingDock({ useInput, useSession, inputActions, sessionId, sessionFor }: PropsRuntime<'conversation.input.dock'> & {
  sessionId: SessionId
  sessionFor: (sessionId: SessionId) => SessionFace | undefined
}) {
  const { t: rawT } = useI18n()
  const t = rawT as unknown as (key: string, params?: Record<string, string | number>) => string
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState<string | 'all' | null>(null)
  const [error, setError] = useState(false)
  const pending = useSession(state => state.queue)
  const draft = useInput(state => state.draft)
  const phase = useInput(state => state.phase)
  const observations = useMemo<readonly PendingObservation[]>(() => pending.filter(isProactiveQueueRow).map(row => {
    const summary = formatProactiveSummary(proactiveQueueSummary(row), t)
    const evidence = proactiveQueueText(row)
    return { id: row.id, summary, evidence, detail: visibleProactiveDetail(evidence, summary) }
  }), [pending, t])
  useEffect(() => {
    if (observations.length === 0) {
      setBusy(null)
      setError(false)
    }
  }, [observations.length])

  if (observations.length === 0) return null
  const count = observations.length
  const canAct = draft.trim() === '' && phase === 'plain' && busy === null

  const currentSession = () => sessionFor(sessionId)

  const runQueueAction = async (observation: PendingObservation, action: 'review' | 'dismiss') => {
    if (busy !== null || (action === 'review' && !canAct)) return
    const session = currentSession()
    if (!session) {
      setError(true)
      return
    }
    setBusy(observation.id)
    setError(false)
    try {
      const removed = await session.updateQueue(observation.id, { kind: 'remove' })
      if (!removed.ok) {
        setError(true)
        return
      }
      if (action === 'review') {
        inputActions.setDraft(proactiveReviewPrompt(observation))
        // Let the draft update publish before the normal submit path reads it.
        queueMicrotask(() => inputActions.submit())
      }
    } catch {
      setError(true)
    } finally {
      setBusy(null)
    }
  }

  return <section className="rove-proactive-pending" aria-label={t('Needs your attention')}>
    <div className="rove-proactive-pending-row">
      <button
        type="button"
        className="rove-proactive-pending-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
      >
        <span className="rove-proactive-pending-dot" aria-hidden />
        <span className="rove-proactive-pending-label">{t('Needs your attention')}</span>
        <span className="rove-proactive-pending-count">{t('{count} waiting', { count })}</span>
        <span className="rove-proactive-pending-chevron" aria-hidden>{expanded ? '⌃' : '⌄'}</span>
      </button>
    </div>
    {expanded && <div className="rove-proactive-pending-body">
      <ul className="rove-proactive-pending-list">
        {observations.map(observation => <li key={observation.id} className="rove-proactive-pending-item">
          <div className="rove-proactive-pending-item-heading">
            <span className="rove-proactive-pending-item-summary">{observation.summary}</span>
            <button type="button" disabled={!canAct} onClick={() => void runQueueAction(observation, 'review')}>
              {busy === observation.id ? t('Working…') : t('Ask Rove')}
            </button>
            <button type="button" className="rove-proactive-pending-item-dismiss" aria-label={t('Dismiss observation')} disabled={busy !== null} onClick={() => void runQueueAction(observation, 'dismiss')}>×</button>
          </div>
          {observation.detail !== observation.summary && <p>{observation.detail}</p>}
        </li>)}
      </ul>
      {error && <p className="rove-proactive-pending-error" role="alert">{t('Could not update pending observations. Try again.')}</p>}
      <p>{draft.trim() === '' ? t('Choose one item to ask Rove about. You can leave the rest here for later.') : t('Finish or clear your current draft to ask Rove about an item.')}</p>
      <button type="button" className="rove-proactive-pending-later" onClick={() => setExpanded(false)}>{t('Later')}</button>
    </div>}
  </section>
}

/** Make passive Agent observations visible at the composer without waking the model. */
export function installProactivePendingDock(ctx: Context) {
  const sessions = ctx.get('sessions') as ISessions | undefined
  if (!sessions) return
  const component = withLocale(ctx, (props: PropsRuntime<'conversation.input.dock'>) => <ProactivePendingDock
    {...props}
    sessionFor={sessionId => sessions.binding(sessionId)?.session}
  />)
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock', id: 'rove-proactive-pending', order: 90, locale: 'rove',
  }, component))
}
