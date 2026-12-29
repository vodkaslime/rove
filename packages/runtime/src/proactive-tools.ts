import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { PROACTIVE_COMPLETE_TOOL } from './proactive-prompt.js'

/** Record an intentional quiet outcome through the original Tool/Turn lifecycle. */
export function registerProactiveCompletion(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: PROACTIVE_COMPLETE_TOOL,
    description: 'Finish an automatic Rove observation review only when neither useful help nor a necessary clarification is available: arbitrary noise, an evidenced expected or resolved result, or an unchanged duplicate without a useful follow-up. Do not use for a recognizable blocked task, a fresh failed attempt after advice, or a new useful clue. Previous explanations or quiet outcomes do not justify silence. Call alone, with the Event ID, and no preliminary prose. Does not mark the underlying problem fixed. Cannot conclude user-requested work.',
    parameters: { eventId: { type: 'string', required: true, description: 'Event ID of the automatic observation being reviewed.' } },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        eventId: { type: 'string', required: true }, outcome: { type: 'string', enum: ['no-suggestion'], required: true },
      } },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
    execute: async (args, exec) => {
      const session = exec.agent?.session
      if (!session) throw new Error('Quiet completion requires an owning Agent.')
      const events = session.snapshotEvents()
      const start = events.findLastIndex(event => event.type === 'turn/start')
      const turn = events.slice(start)
      if (start < 0 || turn.some(event => event.type === 'turn/end')) throw new Error('No active review to complete.')
      const observations = turn.filter(event => event.type === 'user/message' && event.data.source.kind === 'plugin'
        && event.data.source.plugin === 'rove-proactive')
      const observed = observations[0]
      const source = observed?.type === 'user/message' ? observed.data.source : undefined
      if (observations.length !== 1 || !source || !('proactiveEventId' in source)
        || source.proactiveEventId !== args.eventId || !('proactiveWake' in source) || source.proactiveWake !== true) {
        throw new Error('Quiet completion only applies to this turn\'s single automatic observation.')
      }
      if (turn.some(event => (event.type === 'user/message' && event.data.source.kind === 'user')
        || (event.type === 'tool/call' && event.data.name !== PROACTIVE_COMPLETE_TOOL)
        || (event.type === 'assistant/message' && event.data.message.content.some(block =>
          (block.type === 'text' && block.text.trim() !== '') || (block.type === 'tool-call' && block.name !== PROACTIVE_COMPLETE_TOOL))))) {
        throw new Error('This turn contains user work, an answer or other actions; continue it normally.')
      }
      exec.concludeTurn()
      return { eventId: args.eventId, outcome: 'no-suggestion' as const }
    },
  }))
}
