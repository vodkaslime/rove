import type { MailAccount, MailAddress, MailAttachment, MailDraft, MailFolder, MailMessage, MailProviderConnection, MailProviderFactory, MailSearchRequest, MailSearchResult, MailThread, MailCredentials, MailCapabilities } from '../../types.js'
import { fetchJson, textPreview } from '../http.js'

export const microsoftCapabilities: MailCapabilities = { serverSearch: true, folders: true, labels: false, drafts: true, sentCopy: true, threadIds: true, pushUpdates: false, attachmentRanges: true }
type GraphAddress = { emailAddress?: { address?: string; name?: string } }
type GraphAttachment = { id: string; name?: string; contentType?: string; size?: number; contentBytes?: string; isInline?: boolean; contentId?: string }
type GraphMessage = { id: string; conversationId?: string; subject?: string; bodyPreview?: string; receivedDateTime?: string; sentDateTime?: string; isRead?: boolean; flag?: { flagStatus?: string }; from?: GraphAddress; toRecipients?: GraphAddress[]; ccRecipients?: GraphAddress[]; bccRecipients?: GraphAddress[]; replyTo?: GraphAddress[]; body?: { content?: string; contentType?: string }; parentFolderId?: string; hasAttachments?: boolean; internetMessageId?: string; attachments?: GraphAttachment[] }
const address = (value?: GraphAddress) => value?.emailAddress?.address ? [{ address: value.emailAddress.address, ...(value.emailAddress.name ? { name: value.emailAddress.name } : {}) }] : []
const addresses = (value?: GraphAddress[]) => (value ?? []).flatMap(address)
function normalize(account: MailAccount, message: GraphMessage, attachments: MailAttachment[] = message.attachments?.map(item => ({ id: `${message.id}:${item.id}`, filename: item.name || item.id, mimeType: item.contentType || 'application/octet-stream', size: item.size || 0, ...(item.contentId ? { contentId: item.contentId } : {}), providerRef: `${message.id}:${item.id}` })) ?? []): MailMessage { return { id: message.id, threadId: message.conversationId ?? message.id, folder: message.parentFolderId ?? 'inbox', subject: message.subject || '(no subject)', from: address(message.from), to: addresses(message.toRecipients), cc: addresses(message.ccRecipients), bcc: addresses(message.bccRecipients), replyTo: addresses(message.replyTo), date: message.sentDateTime ?? message.receivedDateTime ?? new Date().toISOString(), preview: textPreview(message.bodyPreview ?? ''), bodyText: message.body?.contentType === 'text' ? message.body.content ?? '' : (message.body?.content ?? '').replace(/<[^>]+>/g, ' '), ...(message.body?.contentType === 'html' ? { bodyHtml: message.body.content } : {}), isRead: message.isRead !== false, isStarred: message.flag?.flagStatus === 'flagged', attachments, providerRef: message.id } }
class MicrosoftConnection implements MailProviderConnection {
  private token: string
  private readonly refresh?: MailCredentials['refreshAccessToken']
  constructor(private account: MailAccount, credentials: MailCredentials) { this.token = credentials.accessToken!; this.refresh = credentials.refreshAccessToken }
  private async api<T>(path: string, init: RequestInit = {}, signal?: AbortSignal) {
    const request = () => fetchJson<T>(path.startsWith('https://') ? path : 'https://graph.microsoft.com/v1.0' + path, { ...init, signal, headers: { authorization: `Bearer ${this.token}`, ...(init.headers ?? {}) } })
    try { return await request() } catch (error) {
      if ((error as { status?: number }).status !== 401 || !this.refresh) throw error
      const renewed = await this.refresh(); this.token = renewed.accessToken; return request()
    }
  }
  async listFolders(signal?: AbortSignal) { const result = await this.api<{ value: { id: string; displayName: string; unreadItemCount?: number; totalItemCount?: number }[] }>('/me/mailFolders?$top=100', {}, signal); return result.value.map(item => ({ id: item.id, name: item.displayName, unread: item.unreadItemCount ?? 0, ...(item.totalItemCount === undefined ? {} : { total: item.totalItemCount }) })) }
  async search(input: MailSearchRequest, signal?: AbortSignal): Promise<MailSearchResult> {
    const folder = input.folder && input.folder !== 'inbox' ? `/me/mailFolders/${encodeURIComponent(input.folder)}/messages` : '/me/mailFolders/inbox/messages'
    const params = new URLSearchParams({ '$top': String(input.limit ?? 40), '$select': 'id,conversationId,subject,bodyPreview,receivedDateTime,sentDateTime,isRead,flag,from,toRecipients,parentFolderId' })
    if (!input.query?.trim()) params.set('$orderby', 'receivedDateTime desc')
    if (input.query?.trim()) params.set('$search', `"${input.query.trim().replaceAll('"', '\\"')}"`)
    const endpoint = input.cursor?.startsWith('https://') ? input.cursor : `${folder}?${params}`
    const result = await this.api<{ value: GraphMessage[]; '@odata.nextLink'?: string }>(endpoint, input.query?.trim() ? { headers: { ConsistencyLevel: 'eventual' } } : {}, signal)
    const grouped = new Map<string, MailThread>()
    for (const message of result.value) {
      const id = message.conversationId ?? message.id, current = grouped.get(id), participants = address(message.from).concat(addresses(message.toRecipients)), latestAt = message.sentDateTime ?? message.receivedDateTime ?? new Date().toISOString()
      if (current) { current.messageCount++; current.unread ||= message.isRead === false; current.starred ||= message.flag?.flagStatus === 'flagged'; current.participants = [...new Map(current.participants.concat(participants).map(item => [item.address, item])).values()]; if (latestAt > current.latestAt) { current.latestAt = latestAt; current.subject = message.subject || current.subject; current.snippet = message.bodyPreview ?? current.snippet } }
      else grouped.set(id, { id, subject: message.subject || '(no subject)', participants: [...new Map(participants.map(item => [item.address, item])).values()], latestAt, snippet: message.bodyPreview ?? '', messageCount: 1, unread: message.isRead === false, starred: message.flag?.flagStatus === 'flagged', folder: message.parentFolderId ?? input.folder ?? 'inbox', providerRef: id })
    }
    const cursor = result['@odata.nextLink']
    return { threads: [...grouped.values()], ...(cursor ? { cursor } : {}) }
  }
  async readThread(_accountId: string, threadId: string, signal?: AbortSignal) {
    const params = new URLSearchParams({ '$filter': `conversationId eq '${threadId.replaceAll("'", "''")}'`, '$orderby': 'receivedDateTime asc', '$expand': 'attachments' })
    const result = await this.api<{ value: GraphMessage[] }>(`/me/messages?${params}`, {}, signal)
    if (result.value.length) return result.value.map(message => normalize(this.account, message))
    const single = await this.api<GraphMessage>(`/me/messages/${encodeURIComponent(threadId)}?$expand=attachments`, {}, signal).catch(() => undefined)
    return single ? [normalize(this.account, single)] : []
  }
  async listAttachments(accountId: string, threadId: string, signal?: AbortSignal) { return (await this.readThread(accountId, threadId, signal)).flatMap(item => item.attachments) }
  async getAttachment(_accountId: string, attachment: MailAttachment, signal?: AbortSignal) { const [messageId, attachmentId] = attachment.providerRef.split(':'); const result = await this.api<{ contentBytes?: string }>(`/me/messages/${encodeURIComponent(messageId!)}/attachments/${encodeURIComponent(attachmentId!)}`, {}, signal); return new Uint8Array(Buffer.from(result.contentBytes ?? '', 'base64')) }
  private payload(draft: MailDraft) { const recipients = (items: MailAddress[]) => items.map(item => ({ emailAddress: { address: item.address, ...(item.name ? { name: item.name } : {}) } })); return { subject: draft.subject, body: { contentType: draft.bodyHtml ? 'HTML' : 'Text', content: draft.bodyHtml ?? draft.bodyText }, toRecipients: recipients(draft.to), ccRecipients: recipients(draft.cc), bccRecipients: recipients(draft.bcc), ...(draft.attachments.some(item => item.contentBase64) ? { attachments: draft.attachments.filter(item => item.contentBase64).map(item => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: item.filename, contentType: item.mimeType, contentBytes: item.contentBase64 })) } : {}) } }
  async createDraft(_accountId: string, draft: MailDraft, signal?: AbortSignal) { const result = await this.api<GraphMessage>('/me/messages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.payload(draft)) }, signal); return { ...draft, id: result.id, providerRef: result.id, updatedAt: new Date().toISOString() } }
  async updateDraft(_accountId: string, draft: MailDraft, signal?: AbortSignal) { if (!draft.providerRef && !draft.id) return this.createDraft(_accountId, draft, signal); const id = draft.providerRef ?? draft.id!; await this.api(`/me/messages/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.payload(draft)) }, signal); return { ...draft, id, providerRef: id, updatedAt: new Date().toISOString() } }
  async send(_accountId: string, draft: MailDraft, signal?: AbortSignal) { const saved = draft.providerRef || draft.id ? draft : await this.createDraft(_accountId, draft, signal); await this.api(`/me/messages/${encodeURIComponent(saved.providerRef ?? saved.id!)}/send`, { method: 'POST', signal }, signal); return { messageId: saved.providerRef ?? saved.id!, sentCopy: true } }
  async markRead(_accountId: string, threadId: string, read: boolean, signal?: AbortSignal) { for (const message of await this.readThread(_accountId, threadId, signal)) await this.api(`/me/messages/${encodeURIComponent(message.id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ isRead: read }) }, signal) }
  async archive(accountId: string, threadId: string, signal?: AbortSignal) { const archive = (await this.listFolders(signal)).find(folder => folder.name.toLowerCase() === 'archive'); if (!archive?.id) throw new Error('Microsoft Archive folder is unavailable. Use move instead.'); await this.move(accountId, threadId, archive.id, signal) }
  async move(_accountId: string, threadId: string, folder: string, signal?: AbortSignal) { for (const message of await this.readThread(_accountId, threadId, signal)) await this.api(`/me/messages/${encodeURIComponent(message.id)}/move`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationId: folder }) }, signal) }
  async label() { throw new Error('Microsoft Graph does not support Gmail labels.') }
  async close() {}
}
export const microsoftFactory: MailProviderFactory = { async connect(account, credentials) { if (!credentials.accessToken) throw new Error('Microsoft needs an OAuth access token.'); return new MicrosoftConnection(account, credentials) } }
