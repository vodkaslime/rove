import type { SessionEvent as HarnessEvent } from '@deepseek-ai/dsh-session'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { ToolResult, ToolCallView, ToolResultView } from '@deepseek-ai/dsh-tools'
import type { AgentStatus, SessionEvent } from './index.js'

function textOf(content: readonly ContentBlock[]) {
  return content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
}
type Presentation = { callView?: ToolCallView; resultView?: ToolResultView; presentationError?: string }

/** Shared display projection over original canonical events; never activates or resumes an Agent. */
export function projectSessionHistory(sessionId: string, canonical: readonly HarnessEvent[], cached: readonly SessionEvent[] = [],
  present: (name: string, args: unknown, result?: ToolResult) => Presentation = () => ({})) {
  let status: AgentStatus | undefined
  const restored: Omit<SessionEvent, 'id' | 'sessionId'>[] = cached.filter(event =>
    event.type.startsWith('module/') || event.type === 'session/status'
    || (event.type === 'assistant/message' && event.data.mode === 'local')
    || (event.type === 'user/message' && !event.data.message))
  const calls = new Map<string, { name: string; args: unknown }>()
  const record = (event: HarnessEvent, type: SessionEvent['type'], data: Record<string, unknown>) => {
    restored.push({ timestamp: new Date(event.time).toISOString(), type, data })
  }
  for (const event of canonical) {
    record(event, 'harness/event', { event })
    if (event.type === 'user/message') {
      record(event, event.data.source.kind === 'user' ? 'user/message' : 'agent/context', { text: textOf(event.data.content), message: event.data })
    } else if (event.type === 'assistant/message') {
      const text = textOf(event.data.message.content)
      if (text) record(event, 'assistant/message', { text, mode: 'model', model: event.data.message.source.model, interrupted: event.data.interrupted ?? false })
    } else if (event.type === 'tool/call') {
      let args: unknown = event.data.arguments
      try { args = JSON.parse(event.data.arguments) } catch { /* Retain malformed arguments. */ }
      calls.set(event.data.callId, { name: event.data.name, args })
      record(event, 'agent/action', { phase: 'requested', tool: event.data.name, callId: event.data.callId, arguments: args, ...present(event.data.name, args) })
    } else if (event.type === 'tool/result') {
      const block = event.data.message.content[0]
      const call = calls.get(block.toolCallId)
      const result: ToolResult = { content: block.content, isError: block.isError ?? false, ...(event.data.meta === undefined ? {} : { meta: event.data.meta }) }
      const prior = cached.find(item => item.type === 'agent/action' && item.data.callId === block.toolCallId && item.data.phase !== 'requested')?.data
      // Cached display descriptors are optional. Canonical outcome always wins,
      // including a recovered unknown result after a crash during dispatch.
      const display: { callView?: ToolCallView; resultView?: ToolResultView; presentationError?: string } = call ? present(call.name, call.args, result) : {}
      record(event, 'agent/action', { phase: result.isError ? 'failed' : 'completed', tool: call?.name ?? 'Unknown tool', callId: block.toolCallId,
        content: result.content, ...(result.meta === undefined ? {} : { meta: result.meta }),
        ...(result.isError ? { error: textOf(result.content) } : {}), ...display,
        ...(!result.isError && prior?.phase === 'completed' ? {
          callView: prior.callView ?? display.callView, resultView: prior.resultView ?? display.resultView,
        } : {}),
      })
    } else if (event.type === 'turn/end') {
      const reason = event.data.reason
      status = { phase: reason.kind === 'aborted' || reason.kind === 'interrupted' ? 'cancelled' : reason.kind === 'error' ? 'failed' : 'completed',
        turnId: `${sessionId}:${event.data.turn}`, ...(reason.kind === 'error' ? { error: reason.error.message } : {}) }
      record(event, 'agent/status', { ...status, reason })
    }
  }
  restored.sort((left, right) => left.timestamp.localeCompare(right.timestamp))
  return { events: restored, status }
}
