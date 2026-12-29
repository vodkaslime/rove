import type { SessionEventLikeEntry } from '@deepseek-ai/dsh-api-session-controller/client'

export type TimelineEvent = { type: string; time: number; seq: unknown; data?: unknown }
export type TranslateLike = (key: string, params?: Record<string, string | number>) => string
export type ActivityItem = { title: string; detail?: string; tone: string }

function entryEvent(entry: SessionEventLikeEntry): TimelineEvent | undefined {
  return entry.type === 'event' ? entry.event as unknown as TimelineEvent : undefined
}

function friendlyActionName(name: unknown): string | undefined {
  if (typeof name !== 'string') return undefined
  const value = name.toLowerCase()
  if (value.includes('terminal') || value.includes('bash') || value.includes('shell')) return 'Terminal'
  if (value.includes('search')) return 'Search'
  if (value.includes('mail')) return 'Mail'
  if (value.includes('file') || value.includes('document')) return 'Files'
  if (value.includes('browser') || value.includes('web')) return 'Browser'
  return undefined
}

/** Convert low-level session events into a small, user-readable activity vocabulary. */
export function activityLabel(event: TimelineEvent | undefined, t: TranslateLike): ActivityItem | undefined {
  if (!event) return undefined
  const data = event.data && typeof event.data === 'object' ? event.data as Record<string, unknown> : {}
  if (event.type === 'user/message') return { title: t('You gave Rove a direction'), detail: typeof data.text === 'string' ? data.text : undefined, tone: 'user' }
  if (event.type === 'assistant/message') return { title: t('Rove shared an update'), detail: typeof data.text === 'string' ? data.text : undefined, tone: 'assistant' }
  if (event.type === 'turn/end') return { title: t('Rove finished a work cycle'), tone: 'success' }
  if (event.type === 'step/end') return { title: t('Rove finished a step'), tone: 'success' }
  if (event.type === 'tool/result' && data.error) return { title: t('Rove hit a problem'), detail: typeof data.error === 'string' ? data.error : undefined, tone: 'error' }
  if (event.type === 'turn/start' || event.type === 'step/start') return { title: t('Rove is working'), tone: 'working' }
  if (event.type === 'tool/call') return { title: t('Rove is taking an action'), detail: friendlyActionName(data.name), tone: 'working' }
  if (event.type === 'request/context') return { title: t('Rove received new context'), tone: 'context' }
  if (event.type === 'rove/proactive-event') return { title: t('A module reported an update'), tone: 'context' }
  return undefined
}

/** Keep the Activity surface high-signal; raw tool traces stay in the conversation. */
export function activityEvents(entries: readonly SessionEventLikeEntry[]): TimelineEvent[] {
  return entries.map(entryEvent).filter((event): event is TimelineEvent => Boolean(event) && Boolean(activityLabel(event, key => key)))
    .slice(-30).reverse()
}

export function phaseLabel(phase: string, t: TranslateLike) {
  if (phase === 'active') return t('In progress')
  if (phase === 'paused') return t('Paused')
  if (phase === 'blocked') return t('Blocked')
  if (phase === 'complete') return t('Completed')
  return t('No active goal')
}

export function jobStatusLabel(status: unknown, t: TranslateLike) {
  if (status === 'running') return t('Running')
  if (status === 'stopping') return t('Stopping')
  if (status === 'completed') return t('Completed')
  if (status === 'failed') return t('Failed')
  if (status === 'killed' || status === 'cancelled') return t('Cancelled')
  return t('Queued')
}
