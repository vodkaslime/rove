import type { ISessions, SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

export type LiveSessions = Awaited<ReturnType<typeof window.rove.state>>['liveSessions']

/** Resolve the ordinary workspace owner while the original Client displays a nested child. */
export function nativeConversation(state: SessionListState): SessionId | undefined {
  let id = state.currentAddress?.parentSessionId ?? state.current
  const seen = new Set<SessionId>()
  while (id !== undefined && !seen.has(id)) {
    seen.add(id)
    const summary = state.byId[id]
    if (!summary) return undefined
    if (summary.origin !== 'subagent') return id
    id = summary.parentId
  }
  return undefined
}

/** Restore startup selection once; reveal an author only after explicit navigation succeeds. */
export function createSessionList(sessions: ISessions, current: string, onOpenAuthor: () => void) {
  const select = async (id?: string, agentPreset?: string) => {
    const selected = await window.rove.sessions.select(id, agentPreset)
    await sessions.refresh()
    sessions.open(selected as SessionId)
  }
  const openConversation = async (id: string, parentSessionId?: string) => {
    if (!parentSessionId) { await select(id); return }
    await sessions.refresh()
    const links: { parent: SessionId; child: SessionId }[] = [{ parent: parentSessionId as SessionId, child: id as SessionId }]
    const seen = new Set<SessionId>([id as SessionId])
    let parent: SessionId | undefined = parentSessionId as SessionId
    while (parent !== undefined) {
      if (seen.has(parent)) throw new Error('This conversation has an invalid parent relationship.')
      seen.add(parent)
      const summary: SessionListState['byId'][SessionId] | undefined = sessions.list.getSnapshot().byId[parent]
      if (!summary) throw new Error('The parent conversation is unavailable. Refresh the conversation list and try again.')
      if (summary.origin !== 'subagent') break
      if (!summary.parentId) throw new Error('This subagent has no available parent conversation.')
      links.push({ parent: summary.parentId, child: parent })
      parent = summary.parentId
    }
    let address: Parameters<ISessions['openSubagent']>[0] | undefined
    // Original direct-parent catalogs validate every step and remain available
    // for Back to parent, without selecting intermediate children.
    for (const link of links.reverse()) {
      await sessions.refreshSubagents(link.parent)
      const catalog = sessions.list.getSnapshot().subagentsByParent[link.parent]
      const child = catalog?.entries.find(entry => entry.id === link.child)
      if (catalog?.state !== 'ready' || child?.kind !== 'child') throw new Error('This subagent conversation is unavailable. Open its parent to review the task history.')
      address = { parentSessionId: link.parent, childSessionId: child.id, mode: child.mode }
    }
    sessions.openSubagent(address!)
  }
  return {
    store: sessions.list,
    select,
    openConversation,
    async initialize() {
      let initialized = false
      const restore = () => {
        const selected = sessions.list.getSnapshot()
        if (initialized || selected.phase !== 'ready' || !selected.byId[current as SessionId]) return
        initialized = true
        const parent = nativeConversation(selected)
        // Preserve a child only under the same native parent. Restore during
        // the original list notification, before Workspace's empty-selection
        // policy can create a new conversation from that same list.
        if (parent !== current) sessions.open(current as SessionId)
      }
      const release = sessions.list.subscribe(restore)
      try { restore(); await sessions.refresh(); restore() }
      finally { release() }
    },
    async showParent() {
      const address = sessions.list.getSnapshot().currentAddress
      if (!address) return
      await sessions.refresh()
      const parent = sessions.list.getSnapshot().byId[address.parentSessionId]
      if (!parent) throw new Error('The parent conversation is unavailable. Refresh the conversation list and try again.')
      // A cold page retains only the selected child's address. Discover the
      // parent's original address before opening a nested parent.
      if (parent.origin === 'subagent') {
        if (!parent.parentId) throw new Error('This subagent has no available parent conversation.')
        await openConversation(parent.id, parent.parentId)
      } else sessions.open(parent.id)
    },
    refresh: () => sessions.refresh(),
    async openAuthor(id: string, parentSessionId?: string) {
      await openConversation(id, parentSessionId)
      onOpenAuthor()
    },
  }
}
