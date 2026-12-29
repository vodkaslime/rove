import { withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useI18n } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import type { ChatNodeViewProps, ChatPresentation } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { TerminalContext } from '@rove/runtime'
import { TerminalContextCard } from './TerminalContextCard.js'
import { formatProactiveSummary, visibleProactiveDetail } from './proactive-copy.js'
import { proactiveCheckStatus, quietProactiveTurn, type ProactiveCheckStatus } from './proactive-status.js'

type ProactiveSource = { plugin?: unknown; summary?: unknown; proactivePolicy?: unknown; proactiveType?: unknown; proactiveSource?: unknown; proactiveWake?: unknown }

function isInternalContext(source: unknown): boolean {
  if (source === null || typeof source !== 'object' || !('plugin' in source)) return false
  const plugin = (source as { plugin?: unknown }).plugin
  if (typeof plugin !== 'string') return false
  return plugin === 'cordis-host-runner'
    || plugin === 'time-context'
    || plugin === 'rove:workspace'
    || plugin === '@deepseek-ai/dsh-system-prompt'
    || plugin.startsWith('@deepseek-ai/dsh-')
}

function checkLabel(status: ProactiveCheckStatus, t: ReturnType<typeof useI18n>['t']): string {
  switch (status) {
    case 'checking': return t('Checking whether help is needed')
    case 'waiting': return t('Waiting for your answer')
    case 'quiet': return t('Check complete — no suggestion')
    case 'reviewed': return t('Checked')
    case 'failed': return t('Could not finish checking')
    case 'stopped': return t('Check stopped')
    case 'incomplete': return t('Check incomplete')
    case 'context': return t('Related context')
  }
}

export function ProactiveContextCard({ source, node, useChat }: Pick<ChatNodeViewProps<'context'>, 'node' | 'useChat'> & { source: ProactiveSource }) {
  const { t } = useI18n()
  const summary = formatProactiveSummary(source.summary, t, source.proactiveType)
  const status = useChat(snapshot => proactiveCheckStatus(snapshot, node, source.proactiveWake === true))
  const rawBody = node.data.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
  const body = visibleProactiveDetail(rawBody, summary)
  const label = checkLabel(status, t)
  const heading = <span className="rove-proactive-label"><strong>{label}</strong><small title={summary}>{summary}</small></span>
  return <article className="rove-proactive-card" data-check-status={status} aria-label={label}>
    {status === 'quiet' && <svg className="rove-proactive-complete-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m3 8 3 3 7-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>}
    {body !== summary ? <details>
      <summary className="rove-proactive-summary">{heading}<span className="rove-proactive-meta">{t('Details')}</span></summary>
      <div className="rove-proactive-body"><p>{body}</p></div>
    </details> : <div className="rove-proactive-summary">{heading}</div>}
  </article>
}

/** Quiet completion has no answer to anchor Harness's usual process disclosure. */
function AssistantNode(props: ChatNodeViewProps<'assistant-step'> & { presentation: ChatPresentation }) {
  const location = props.node.location
  const quiet = props.useChat(snapshot => (location.kind === 'turn' || location.kind === 'step')
    && quietProactiveTurn(snapshot, location.turn.turn))
  if (quiet) return null
  const { AssistantNodeView } = props.presentation
  return <AssistantNodeView {...props} />
}

/** Keep Rove's captured terminal evidence in the original context-node seat. */
function ContextNode(props: ChatNodeViewProps<'context'> & { presentation: ChatPresentation }) {
  const { ContextMessageNodeView } = props.presentation
  const data = props.node.data
  if (isInternalContext(data.source)) return null
  if (data.source !== null && typeof data.source === 'object' && 'plugin' in data.source && data.source.plugin === 'rove-proactive') {
    return <ProactiveContextCard source={data.source as ProactiveSource} node={props.node} useChat={props.useChat} />
  }
  if (data.source !== null && typeof data.source === 'object' && 'plugin' in data.source && data.source.plugin === 'rove-terminal-context') {
    try {
      const text = data.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
      const capture = JSON.parse(text) as TerminalContext
      if (typeof capture.text === 'string' && typeof capture.terminal?.name === 'string'
        && typeof capture.capturedAt === 'string' && typeof capture.terminal.initialCwd === 'string') {
        return <TerminalContextCard capture={capture} />
      }
    } catch { /* Original context rendering keeps malformed historical data readable. */ }
  }
  return <ContextMessageNodeView {...props} />
}

/** Contribute captured terminal evidence when the configured Chat plugin owns its node seat. */
export function installTerminalConversationView(ctx: Context) {
  const presentation = ctx.chatPresentation
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node', key: 'context', priority: -10, locale: 'chat',
    inject: () => ({ presentation }),
  }, withLocale(ctx, ContextNode)))
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node', key: 'assistant-step', priority: -10, locale: 'chat',
    inject: () => ({ presentation }),
  }, AssistantNode))
}
