import type {} from '@rove/conversation-events/remote'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ConversationEventCursor, ConversationEventHit } from '@rove/conversation-events/types'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import { waitForSearchTarget, type ApplicationSearch, type SearchProvider } from '@rove/runtime/search'
import type { Translate } from '@rove/runtime/i18n'
import type { ClientRuntime } from './client-types.js'

export function conversationSearch(search: ApplicationSearch, workspaceRoot: string, client: ClientRuntime, t: () => Translate): SearchProvider {
  return { id: 'app:conversations', label: () => t()('Conversations'), workspaceRoot, viewIds: ['app:conversation'], async search(request) {
    const remote = client.ctx.get('remote.roveConversationEvents')
    if (!remote) throw new Error('Conversation search is unavailable on this connection.')
    const selected = client.sessionList.store.getSnapshot(), sessionId = selected.currentAddress?.childSessionId ?? selected.current
    if (request.scope === 'current' && !sessionId) return { items: [] }
    let cursor: ConversationEventCursor | undefined
    if (request.cursor) { try { cursor = JSON.parse(request.cursor) } catch { throw new Error('Refresh the search before loading more results.') } }
    const result = await remote.search({ query: request.query, limit: request.limit, workspace: workspaceRoot, messagesOnly: true,
      ...(request.scope === 'current' ? { sessionId } : {}), ...(cursor ? { cursor } : {}) }, request.signal)
    if (!result.ok) throw new Error(t()('Something went wrong. Try again.'))
    return { items: result.value.items.map((hit: ConversationEventHit) => ({ id: hit.sessionId + ':' + hit.seq, title: hit.type === 'user/message' ? t()('You') : t()('Agent'),
      excerpt: hit.snippet, location: (selected.byId[hit.sessionId as SessionId]?.displayTitle ?? t()('Conversation')) + ' · ' + new Date(hit.time).toLocaleString(), reveal: async (signal: AbortSignal) => {
        await search.navigate({ kind: 'conversation' }, signal)
        await client.sessionList.openConversation(hit.sessionId, hit.parentId); signal.throwIfAborted()
        const binding = await waitForSearchTarget(() => client.ctx.sessions.binding(hit.sessionId as SessionId), signal)
        await binding.session.loadThrough(hit.seq as SessionSeq); signal.throwIfAborted()
        const ui = client.ctx.get('uiConversation')
        if (!ui) throw new Error('Conversation search is unavailable on this connection.')
        const assembly = ui.binding(binding); assembly.activate('chat')
        const row = await waitForSearchTarget(() => {
          const node = assembly.target('chat').getSnapshot()?.nodes.values().find(node => node.anchorSeq === hit.seq)
          return node && document.querySelector<HTMLElement>(`#rove-agent-panel-content [data-chat-anchor-key="${CSS.escape(node.key)}"]`)
        }, signal)
        // Use Harness's own collapsed-process reveal event before scrolling.
        for (let parent: HTMLElement | null = row; parent; parent = parent.parentElement) if (parent.hidden || parent.hasAttribute('data-turn-process-hidden')) parent.dispatchEvent(new Event('beforematch'))
        row.scrollIntoView({ block: 'center' }); row.tabIndex = -1; row.focus({ preventScroll: true })
        row.animate([{ background: 'var(--dsw-alias-interactive-bg-active)' }, { background: 'transparent' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1000 })
      } })), ...(result.value.next ? { cursor: JSON.stringify(result.value.next) } : {}), coverage: t()('User and assistant message text in this workspace, including older conversations. Tool payloads and media are available in complete event search.') }
  } }
}
