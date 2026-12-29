import type { ChatNode, ChatSnapshot, ToolCallBlock } from '@deepseek-ai/dsh-client-ui-chat/client'
import { PROACTIVE_COMPLETE_TOOL } from '@rove/runtime/proactive-prompt'

export type ProactiveCheckStatus = 'context' | 'checking' | 'waiting' | 'quiet' | 'reviewed' | 'failed' | 'stopped' | 'incomplete'

function proactiveEvent(node: ChatNode | undefined): node is ChatNode<'context'> {
  return node?.kind === 'context' && node.data.source !== null && typeof node.data.source === 'object'
    && 'plugin' in node.data.source && node.data.source.plugin === 'rove-proactive'
}

/** Only an explicitly completed automatic review may retire its transient process rows. */
export function quietProactiveTurn(snapshot: ChatSnapshot, turn: number): boolean {
  const location = snapshot.timeline.turns.get(turn)
  if (location?.status !== 'closed' || location.end?.data.reason.kind !== 'completed'
    || location.data.get('turn-tail')?.closing) return false
  const observations = snapshot.locations.getTurn(turn).map(key => snapshot.nodes.get(key) as ChatNode | undefined).filter(proactiveEvent)
  const node = observations[0]
  const source = node?.data.source as { proactiveWake?: unknown } | undefined
  return observations.length === 1 && node !== undefined
    && proactiveCheckStatus(snapshot, node, source?.proactiveWake === true) === 'quiet'
}

function waitingForAnswer(call: ToolCallBlock): boolean {
  return (!('kind' in call) && call.name === 'ask_user_question') || call.subCalls.some(waitingForAnswer)
}

function quietResult(call: ToolCallBlock, eventId: unknown): boolean {
  if (!('kind' in call) || call.isError || call.call?.name !== PROACTIVE_COMPLETE_TOOL) return false
  try {
    const result = JSON.parse(call.content.flatMap(block => block.type === 'text' ? [block.text] : []).join(''))
    return typeof eventId === 'string' && result.eventId === eventId && result.outcome === 'no-suggestion'
  } catch { return false }
}

/** Derive status from this event's own durable Turn, never from session-wide activity. */
export function proactiveCheckStatus(snapshot: ChatSnapshot, node: ChatNode<'context'>, wokeAgent: boolean): ProactiveCheckStatus {
  if (!wokeAgent || (node.location.kind !== 'turn' && node.location.kind !== 'step')) return 'context'
  const turn = snapshot.timeline.turns.get(node.location.turn.turn)
  if (!turn) return 'context'
  const reason = turn.end?.data.reason.kind
  if (reason === 'error') return 'failed'
  if (reason === 'aborted' || reason === 'interrupted') return 'stopped'
  if (reason !== undefined && reason !== 'completed') return 'incomplete'

  const nodes = snapshot.locations.getTurn(turn.turn).map(key => snapshot.nodes.get(key) as ChatNode | undefined)
  const tools = nodes.filter((item): item is ChatNode<'tool-call'> => item?.kind === 'tool-call')
  if (turn.status === 'open') {
    return tools.some(item => waitingForAnswer(item.data.root)) ? 'waiting' : 'checking'
  }
  // A paged or incomplete history is not evidence of a successful empty check.
  if (reason !== 'completed' || !turn.start) return 'context'
  const tail = turn.data.get('turn-tail')
  if (!tail) return 'context'
  const hasUserMessage = nodes.some(item => item?.kind === 'user' || item?.kind === 'steering')
  const hasVisibleAnswer = nodes.some(item => item?.kind === 'assistant-step'
    && item.data.blocks.some(block => block.kind !== 'reasoning'
      && !(block.kind === 'tool-call' && block.name === PROACTIVE_COMPLETE_TOOL)
      && (block.kind !== 'text' || block.text.trim() !== '')))
  // A quiet review means no user-facing answer or action. It does not mean the
  // original problem is fixed, and must not conceal tool activity or a user task.
  const source = node.data.source as { proactiveEventId?: unknown }
  const completed = tools.filter(item => quietResult(item.data.root, source.proactiveEventId))
  if (tail.closing || hasVisibleAnswer || tools.length !== completed.length || hasUserMessage
    || nodes.filter(proactiveEvent).length !== 1) return 'reviewed'
  return completed.length > 0 ? 'quiet' : 'incomplete'
}
