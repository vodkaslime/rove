import type { MailAccount, MailAddress, MailAttachment, MailDraft, MailFolder, MailMessage, MailProviderConnection, MailProviderFactory, MailSearchRequest, MailSearchResult, MailThread, MailCredentials, MailCapabilities } from '../../types.js'
import { base64UrlDecode, base64UrlEncode, explainGmailError, fetchJson, rawMimeMessage, textPreview } from '../http.js'

const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
export const gmailCapabilities: MailCapabilities = { serverSearch: true, folders: true, labels: true, drafts: true, sentCopy: true, threadIds: true, pushUpdates: false, attachmentRanges: true }
type GmailLabel = { id: string; name: string; messagesUnread?: number; messagesTotal?: number; type?: string }
type GmailHeader = { name: string; value: string }
type GmailPart = { partId?: string; mimeType?: string; filename?: string; body?: { size?: number; data?: string; attachmentId?: string }; headers?: GmailHeader[]; parts?: GmailPart[] }
type GmailMessage = { id: string; threadId: string; labelIds?: string[]; internalDate?: string; payload?: GmailPart; snippet?: string }
type CacheEntry<T> = { value: T; expiresAt: number }
async function mapConcurrent<T, R>(items: T[], concurrency: number, task: (item: T, index: number) => Promise<R>) {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (true) {
      const index = next++
      if (index >= items.length) return
      results[index] = await task(items[index]!, index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()))
  return results
}
const header = (part: GmailPart | undefined, name: string) => part?.headers?.find(item => item.name.toLowerCase() === name.toLowerCase())?.value ?? ''
const addresses = (value: string): MailAddress[] => value.split(',').flatMap(part => { const match = part.trim().match(/^(.*?)\s*<([^>]+)>$/); const address = (match?.[2] ?? part).trim(); if (!address || !address.includes('@')) return []; return [{ address, ...(match?.[1]?.trim() ? { name: match[1].replace(/^"|"$/g, '') } : {}) }] })
function walkParts(part: GmailPart | undefined): GmailPart[] { return part ? [part, ...(part.parts ?? []).flatMap(walkParts)] : [] }
function bodyFrom(message: GmailMessage) {
  let text = '', html: string | undefined
  for (const part of walkParts(message.payload)) {
    if (!part.body?.data) continue
    const value = new TextDecoder().decode(base64UrlDecode(part.body.data))
    if (part.mimeType === 'text/html') html ??= value
    else if (part.mimeType === 'text/plain' || !part.mimeType) text += value
  }
  if (!text && html) text = html.replace(/<[^>]+>/g, ' ')
  return { text, html }
}
function normalize(account: MailAccount, message: GmailMessage): MailMessage {
  const h = (name: string) => header(message.payload, name), body = bodyFrom(message), labels = message.labelIds ?? []
  const attachments: MailAttachment[] = walkParts(message.payload).filter(part => part.filename && part.body?.attachmentId).map((part, index) => ({ id: `${message.id}:${part.partId ?? index}`, filename: part.filename!, mimeType: part.mimeType ?? 'application/octet-stream', size: part.body?.size ?? 0, providerRef: `${message.id}:${part.body!.attachmentId}` }))
  return { id: message.id, threadId: message.threadId, folder: labels.find(label => label === 'INBOX') ?? labels[0] ?? 'ALL', subject: h('Subject') || '(no subject)', from: addresses(h('From')), to: addresses(h('To')), cc: addresses(h('Cc')), bcc: addresses(h('Bcc')), replyTo: addresses(h('Reply-To')), date: new Date(Number(message.internalDate ?? Date.now())).toISOString(), preview: textPreview(message.snippet ?? body.text), bodyText: body.text, ...(body.html ? { bodyHtml: body.html } : {}), isRead: !labels.includes('UNREAD'), isStarred: labels.includes('STARRED'), attachments, providerRef: message.id }
}
class GmailConnection implements MailProviderConnection {
  private token: string
  private readonly refresh?: MailCredentials['refreshAccessToken']
  // A quota response means the per-user minute window is already exhausted.
  // Keep the UI from turning one error into a refresh storm while that window
  // recovers. Normal requests are still allowed again after one minute.
  private quotaBlockedUntil = 0
  private readonly messageCache = new Map<string, CacheEntry<GmailMessage>>()
  private readonly searchCache = new Map<string, CacheEntry<MailSearchResult>>()
  private readonly searchInFlight = new Map<string, Promise<MailSearchResult>>()
  constructor(private account: MailAccount, credentials: MailCredentials) { this.token = credentials.accessToken!; this.refresh = credentials.refreshAccessToken }
  private async api<T>(path: string, init: RequestInit = {}, signal?: AbortSignal) {
    if (this.quotaBlockedUntil > Date.now()) {
      throw new Error('Gmail is temporarily rate-limiting Rove. Wait about a minute before refreshing; repeated searches are paused to protect the mailbox quota.')
    }
    const request = () => fetchJson<T>(API + path, { ...init, signal, headers: { authorization: `Bearer ${this.token}`, ...(init.headers ?? {}) } })
    try { return await request() } catch (error) {
      if ((error as { status?: number }).status === 401 && this.refresh) {
        const renewed = await this.refresh(); this.token = renewed.accessToken
        try { return await request() } catch (retryError) { throw explainGmailError(retryError) }
      }
      const status = (error as { status?: number }).status
      const message = error instanceof Error ? error.message : String(error)
      if ((status === 403 || status === 429) && /quota exceeded|rate[_ ]limit(?:ed)?|usageLimits|totalQueryCostPerMinutePerUser/i.test(message)) {
        this.quotaBlockedUntil = Date.now() + 60_000
      }
      throw explainGmailError(error)
    }
  }
  private async metadataMessage(messageId: string, signal?: AbortSignal) {
    const cached = this.messageCache.get(messageId)
    if (cached && cached.expiresAt > Date.now()) return cached.value
    const value = await this.api<GmailMessage>(`/messages/${encodeURIComponent(messageId)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`, {}, signal)
    this.messageCache.set(messageId, { value, expiresAt: Date.now() + 60_000 })
    return value
  }
  private invalidate(threadId?: string) {
    if (threadId) for (const [messageId, cached] of this.messageCache) if (cached.value.threadId === threadId) this.messageCache.delete(messageId)
    this.searchCache.clear()
  }
  async listFolders(signal?: AbortSignal) { const result = await this.api<{ labels: GmailLabel[] }>('/labels', {}, signal); return result.labels.map(label => ({ id: label.id, name: label.name, unread: label.messagesUnread ?? 0, ...(label.messagesTotal === undefined ? {} : { total: label.messagesTotal }), ...(label.type ? { kind: label.type } : {}) })) }
  async search(input: MailSearchRequest, signal?: AbortSignal): Promise<MailSearchResult> {
    const limit = input.limit ?? 40, cacheKey = JSON.stringify([input.query?.trim() ?? '', input.folder ?? '', input.cursor ?? '', limit]), cached = this.searchCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) return cached.value
    const inFlight = this.searchInFlight.get(cacheKey)
    if (inFlight) return inFlight
    const run = (async () => {
      // Gmail charges threads.get(metadata) at 40 units because it expands a
      // whole conversation. Listing messages and reading one metadata record
      // per result costs 20 units instead and keeps a 50-row page affordable.
      const params = new URLSearchParams({ maxResults: String(limit) }); if (input.query?.trim()) params.set('q', input.query.trim()); if (input.cursor) params.set('pageToken', input.cursor); if (input.folder && input.folder !== 'ALL') params.set('labelIds', input.folder)
      const result = await this.api<{ messages?: { id: string; threadId: string; snippet?: string }[]; nextPageToken?: string; resultSizeEstimate?: number }>(`/messages?${params}`, {}, signal)
      const messages = await mapConcurrent(result.messages ?? [], 6, async row => {
        const message = await this.metadataMessage(row.id, signal)
        return { ...message, threadId: message.threadId || row.threadId, snippet: message.snippet || row.snippet }
      })
      const grouped = new Map<string, GmailMessage[]>()
      for (const message of messages) { const current = grouped.get(message.threadId); if (current) current.push(message); else grouped.set(message.threadId, [message]) }
      const threads = [...grouped].map(([threadId, items]) => {
        const last = items.reduce<GmailMessage | undefined>((current, item) => !current || Number(item.internalDate ?? 0) > Number(current.internalDate ?? 0) ? item : current, undefined)
        const subject = header(last?.payload, 'Subject') || '(no subject)', participants = items.flatMap(item => addresses(header(item.payload, 'From'))), unread = items.some(item => item.labelIds?.includes('UNREAD'))
        return { id: threadId, subject, participants: [...new Map(participants.map(item => [item.address, item])).values()], latestAt: new Date(Number(last?.internalDate ?? Date.now())).toISOString(), snippet: last?.snippet ?? '', messageCount: items.length, unread, starred: items.some(item => item.labelIds?.includes('STARRED')), folder: items.find(item => item.labelIds?.includes('INBOX')) ? 'INBOX' : items[0]?.labelIds?.[0] ?? 'ALL', providerRef: threadId } satisfies MailThread
      })
      const response = { threads, ...(result.nextPageToken ? { cursor: result.nextPageToken } : {}), ...(result.resultSizeEstimate === undefined ? {} : { total: result.resultSizeEstimate, totalUnit: 'messages' as const }) }
      this.searchCache.set(cacheKey, { value: response, expiresAt: Date.now() + 5_000 })
      while (this.searchCache.size > 24) this.searchCache.delete(this.searchCache.keys().next().value!)
      return response
    })()
    this.searchInFlight.set(cacheKey, run)
    try { return await run } finally { if (this.searchInFlight.get(cacheKey) === run) this.searchInFlight.delete(cacheKey) }
  }
  async readThread(_accountId: string, threadId: string, signal?: AbortSignal) { const result = await this.api<{ messages?: GmailMessage[] }>(`/threads/${encodeURIComponent(threadId)}?format=full`, {}, signal); return (result.messages ?? []).map(message => normalize(this.account, message)) }
  async listAttachments(accountId: string, threadId: string, signal?: AbortSignal) { return (await this.readThread(accountId, threadId, signal)).flatMap(item => item.attachments) }
  async getAttachment(_accountId: string, attachment: MailAttachment, signal?: AbortSignal) { const [messageId, attachmentId] = attachment.providerRef.split(':'); const result = await this.api<{ data?: string }>(`/messages/${encodeURIComponent(messageId!)}/attachments/${encodeURIComponent(attachmentId!)}`, {}, signal); return base64UrlDecode(result.data ?? '') }
  private raw(draft: MailDraft) { return base64UrlEncode(rawMimeMessage(this.account.email, draft)) }
  async createDraft(_accountId: string, draft: MailDraft, signal?: AbortSignal) { const result = await this.api<{ id: string; message?: GmailMessage }>('/drafts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: { raw: this.raw(draft), threadId: draft.threadId } }) }, signal); this.invalidate(); return { ...draft, id: result.id, providerRef: result.id, updatedAt: new Date().toISOString() } }
  async updateDraft(_accountId: string, draft: MailDraft, signal?: AbortSignal) { if (!draft.providerRef && !draft.id) return this.createDraft(_accountId, draft, signal); const id = draft.providerRef ?? draft.id!; await this.api(`/drafts/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: { raw: this.raw(draft), threadId: draft.threadId } }) }, signal); this.invalidate(); return { ...draft, id, providerRef: id, updatedAt: new Date().toISOString() } }
  async send(_accountId: string, draft: MailDraft, signal?: AbortSignal) { const path = draft.id || draft.providerRef ? `/drafts/${encodeURIComponent(draft.providerRef ?? draft.id!)}/send` : '/messages/send'; const result = await this.api<{ id: string; threadId?: string }> (path, { method: 'POST', headers: { 'content-type': 'application/json' }, ...(path === '/messages/send' ? { body: JSON.stringify({ raw: this.raw(draft), ...(draft.threadId ? { threadId: draft.threadId } : {}) }) } : {}) }, signal); this.invalidate(result.threadId); return { messageId: result.id, ...(result.threadId ? { threadId: result.threadId } : {}), sentCopy: true } }
  async markRead(_accountId: string, threadId: string, read: boolean, signal?: AbortSignal) { await this.api(`/threads/${encodeURIComponent(threadId)}/modify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(read ? { removeLabelIds: ['UNREAD'] } : { addLabelIds: ['UNREAD'] }) }, signal); this.invalidate(threadId) }
  async archive(_accountId: string, threadId: string, signal?: AbortSignal) { await this.api(`/threads/${encodeURIComponent(threadId)}/modify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ removeLabelIds: ['INBOX'] }) }, signal); this.invalidate(threadId) }
  async move(_accountId: string, threadId: string, folder: string, signal?: AbortSignal) {
    const id = encodeURIComponent(threadId)
    if (folder === 'TRASH') { await this.api(`/threads/${id}/trash`, { method: 'POST' }, signal); this.invalidate(threadId); return }
    if (folder === 'SPAM') { await this.api(`/threads/${id}/reportSpam`, { method: 'POST' }, signal); this.invalidate(threadId); return }
    const payload = folder === 'INBOX' ? { addLabelIds: ['INBOX'] } : { addLabelIds: [folder], removeLabelIds: ['INBOX'] }
    await this.api(`/threads/${id}/modify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, signal)
    this.invalidate(threadId)
  }
  async label(_accountId: string, threadId: string, label: string, add: boolean, signal?: AbortSignal) { await this.api(`/threads/${encodeURIComponent(threadId)}/modify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(add ? { addLabelIds: [label] } : { removeLabelIds: [label] }) }, signal); this.invalidate(threadId) }
  async close() { this.messageCache.clear(); this.searchCache.clear(); this.searchInFlight.clear() }
}
export const gmailFactory: MailProviderFactory = { async connect(account, credentials) { if (!credentials.accessToken) throw new Error('Gmail needs an OAuth access token.'); return new GmailConnection(account, credentials) } }
