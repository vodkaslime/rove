import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-session-query'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import {
  readConversationEvent, searchConversationEvents,
  type ConversationEventSearchPage, type ConversationEventSearchRequest,
} from './search.js'

export type { ConversationEventCursor, ConversationEventSearchRequest, ConversationEventSearchPage, ConversationEventHit } from './types.js'

declare module '@deepseek-ai/cordis' {
  interface Context { roveConversationEvents: ConversationEvents }
}

/** Read complete original histories without activating their Agents. */
export default class ConversationEvents extends TypertRemoteService {
  static inject = ['sessionQuery']

  constructor(ctx: Context) { super(ctx, 'roveConversationEvents') }

  /** Search every logical event field, with an explicit page continuation. */
  @Remote
  search(request: ConversationEventSearchRequest, signal: AbortSignal): Promise<ConversationEventSearchPage> {
    return searchConversationEvents(this.ctx.sessionQuery, request, signal)
  }

  /** Read complete event JSON, preserving fields of unknown external events. */
  @Remote
  async read(sessionId: string, seq: number, signal: AbortSignal): Promise<string> {
    return JSON.stringify(await readConversationEvent(this.ctx.sessionQuery, sessionId, seq, signal), null, 2)
  }
}
