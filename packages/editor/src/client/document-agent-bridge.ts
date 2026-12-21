import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { DocumentAgentBridge } from './document-agent-session.js'

/** Use the selected original conversation; never create another model runner. */
export function documentAgentBridge(ctx: Context): DocumentAgentBridge {
  return { async prepare(root) {
    const sessions = ctx.get('sessions', false) as Context['sessions'] | undefined
    if (!sessions) throw new Error('The Agent conversation service is unavailable.')
    const selection = sessions.list.getSnapshot(), id = selection.current
    if (!id || selection.currentAddress || selection.byId[id]?.cwd !== root) throw new Error('Choose an open Agent conversation in this workspace before sending a selection.')
    const binding = sessions.binding(id)
    if (!binding || binding.session.getSnapshot().removed) throw new Error('Choose an open Agent conversation in this workspace before sending a selection.')
    const conversation = binding.ctx.get('conversation', false) as Context['conversation'] | undefined
    if (!conversation) throw new Error('The Agent conversation service is unavailable.')
    let armed = false, observed = false
    const busy = () => { const state = binding.session.getSnapshot(); return state.running || state.awaitingFirstTurn || state.queue.length > 0 || state.pendingSubmissions.length > 0 }
    const observe = () => { if (armed && busy()) observed = true }
    const unsubscribe = binding.session.subscribe(observe)
    return { sessionId: id,
      async send(prompt) {
        armed = true; observe()
        await conversation.send(prompt); observe()
        const native = ctx.get('roveDesktop', false) as { agentPanel?: { update(change: (state: { collapsed: boolean }) => void): void } } | undefined
        native?.agentPanel?.update(state => { state.collapsed = false })
      },
      finished: () => observed && !busy(),
      dispose: unsubscribe,
    }
  } }
}
