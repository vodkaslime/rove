import { ConversationDraftStorage } from '../../../../scripts/harness-draft-storage.js'

/** Purge the same draft store used by Conversation, before its Client owners can write. */
export async function removeDeletedConversationDrafts(sessionIds: readonly string[]): Promise<void> {
  if (!sessionIds.length) return
  const drafts = new ConversationDraftStorage()
  try { await drafts.removeSessions(sessionIds) }
  finally { await drafts.close() }
  // Original Conversation's per-session store key (client/ui-conversation/stores.ts).
  // Only removed Sessions are touched; other plugin stores and view selections remain.
  for (const id of sessionIds) localStorage.removeItem(`dsh.conversation.${id}`)
}
