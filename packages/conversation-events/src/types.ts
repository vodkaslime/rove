/** Continue after one event in the same query and captured Session prefix. */
export interface ConversationEventCursor {
  query: string
  sessionId: string
  seq: number
  throughSeq: number
  scope?: string
}

/** A literal query over every event field, including replaced and plugin-owned events. */
export interface ConversationEventSearchRequest {
  query: string
  limit: number
  cursor?: ConversationEventCursor
  workspace?: string
  sessionId?: string
  messagesOnly?: boolean
}

/** A bounded text excerpt and an exact address in the original logical log. */
export interface ConversationEventHit {
  sessionId: string
  seq: number
  type: string
  time: number
  field: string
  snippet: string
  workspace: string
  parentId?: string
}

export interface ConversationEventSearchPage {
  items: ConversationEventHit[]
  next?: ConversationEventCursor
}

