import { withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import type { ChatNodeViewProps, ChatPresentation } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { TerminalContext } from '@rove/runtime'
import { TerminalContextCard } from './TerminalContextCard.js'

/** Keep Rove's captured terminal evidence in the original context-node seat. */
function ContextNode(props: ChatNodeViewProps<'context'> & { presentation: ChatPresentation }) {
  const { ContextMessageNodeView } = props.presentation
  const data = props.node.data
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
}
