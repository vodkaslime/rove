export type MailProvider = 'imap-smtp' | 'gmail' | 'microsoft'
export type TlsMode = 'implicit' | 'starttls'

export interface MailAddress { name?: string; address: string }
export interface MailAttachment {
  id: string
  filename: string
  mimeType: string
  size: number
  contentId?: string
  providerRef: string
  /** Present only for a new outgoing draft. Never populated for received mail. */
  contentBase64?: string
}
export interface MailMessage {
  id: string
  threadId: string
  folder: string
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  replyTo: MailAddress[]
  date: string
  preview: string
  bodyText: string
  bodyHtml?: string
  isRead: boolean
  isStarred: boolean
  attachments: MailAttachment[]
  providerRef: string
}
export interface MailThread {
  id: string
  subject: string
  participants: MailAddress[]
  latestAt: string
  snippet: string
  messageCount: number
  unread: boolean
  starred: boolean
  folder: string
  providerRef: string
}
export interface MailDraft {
  id: string
  threadId?: string
  inReplyTo?: string
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  subject: string
  bodyText: string
  bodyHtml?: string
  attachments: MailAttachment[]
  updatedAt: string
  providerRef?: string
}
export interface MailFolder { id: string; name: string; unread: number; total?: number; kind?: string }
export interface MailCapabilities {
  serverSearch: boolean
  folders: boolean
  labels: boolean
  drafts: boolean
  sentCopy: boolean
  threadIds: boolean
  pushUpdates: boolean
  attachmentRanges: boolean
}
export interface MailAccount {
  id: string
  provider: MailProvider
  displayName: string
  email: string
  enabled: boolean
  inbound?: { protocol: 'imap'; host: string; port: number; tls: TlsMode; username: string; passwordRef: string }
  outbound?: { protocol: 'smtp'; host: string; port: number; tls: TlsMode; username: string; passwordRef: string }
  oauth?: { clientId: string; clientSecretRef?: string; tokenKey: string; tenant?: string }
  capabilities: MailCapabilities
  createdAt: string
  updatedAt: string
  lastConnectedAt?: string
  lastError?: string
}
export interface MailCursor { accountId: string; folder: string; cursor?: string; updatedAt: string }
export interface MailSnapshot { accounts: MailAccount[]; capabilities: Record<string, MailCapabilities>; folders: Record<string, MailFolder[]>; revision: number }
export interface MailInfo { lease: string; root: string; viewId: string; snapshot: MailSnapshot; sessionId?: string; workspaceId?: string }
export type MailRequest = <T>(method: string, args?: unknown) => Promise<T>

export interface MailSearchRequest { accountId: string; query?: string; folder?: string; cursor?: string; limit?: number }
export interface MailSearchResult { threads: MailThread[]; cursor?: string; total?: number; totalUnit?: 'threads' | 'messages' }
export interface MailProviderConnection {
  listFolders(signal?: AbortSignal): Promise<MailFolder[]>
  search(input: MailSearchRequest, signal?: AbortSignal): Promise<MailSearchResult>
  readThread(accountId: string, threadId: string, signal?: AbortSignal): Promise<MailMessage[]>
  listAttachments(accountId: string, threadId: string, signal?: AbortSignal): Promise<MailAttachment[]>
  getAttachment(accountId: string, attachment: MailAttachment, signal?: AbortSignal): Promise<Uint8Array>
  createDraft(accountId: string, draft: MailDraft, signal?: AbortSignal): Promise<MailDraft>
  updateDraft(accountId: string, draft: MailDraft, signal?: AbortSignal): Promise<MailDraft>
  send(accountId: string, draft: MailDraft, signal?: AbortSignal): Promise<{ messageId: string; threadId?: string; sentCopy?: boolean; sentCopyError?: string }>
  markRead(accountId: string, threadId: string, read: boolean, signal?: AbortSignal): Promise<void>
  archive(accountId: string, threadId: string, signal?: AbortSignal): Promise<void>
  move(accountId: string, threadId: string, folder: string, signal?: AbortSignal): Promise<void>
  label(accountId: string, threadId: string, label: string, add: boolean, signal?: AbortSignal): Promise<void>
  close(): Promise<void>
}

export interface MailProviderFactory {
  connect(account: MailAccount, credentials: MailCredentials, signal?: AbortSignal): Promise<MailProviderConnection>
}
export interface MailCredentials {
  username?: string
  password?: string
  inboundPassword?: string
  outboundPassword?: string
  accessToken?: string
  refreshToken?: string
  clientId?: string
  clientSecret?: string
  tenant?: string
  /** Host-owned refresh hook. Providers call it once after a 401 and never see credentials. */
  refreshAccessToken?: () => Promise<{ accessToken: string; refreshToken?: string; expiresAt?: number }>
}
