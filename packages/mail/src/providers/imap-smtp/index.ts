import { ImapFlow, type FetchMessageObject } from 'imapflow'
import { simpleParser } from 'mailparser'
import nodemailer, { type Transporter } from 'nodemailer'
import type { MailAccount, MailAddress, MailAttachment, MailDraft, MailFolder, MailMessage, MailProviderConnection, MailProviderFactory, MailSearchRequest, MailSearchResult, MailThread, MailCredentials, MailCapabilities } from '../../types.js'
import { rawMimeMessage, textPreview } from '../http.js'

const caps: MailCapabilities = { serverSearch: true, folders: true, labels: false, drafts: true, sentCopy: true, threadIds: false, pushUpdates: false, attachmentRanges: true }
const addressList = (value: readonly { name?: string | null; address?: string | null }[] | undefined): MailAddress[] => (value ?? []).flatMap(item => item.address ? [{ address: item.address, ...(item.name ? { name: item.name } : {}) }] : [])
const folderAliases: Record<string, string[]> = {
  '\\Sent': ['sent', 'sent items', 'sent messages', 'sent mail', 'sent mails', 'outbox', '已发送', '已发送邮件', '已发邮件', '发件箱'],
  '\\Drafts': ['draft', 'drafts', '草稿', '草稿箱'],
  '\\Trash': ['trash', 'deleted', 'deleted items', 'deleted messages', 'deleted mail', '已删除', '已删除邮件', '已删除邮件箱'],
  '\\Junk': ['junk', 'junk email', 'spam', '垃圾', '垃圾邮件', '垃圾箱'],
  '\\Archive': ['archive', 'archives', '归档'],
}
const normalizeFolderName = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase().replace(/[._-]+/g, ' ').replace(/\\+/g, '/').replace(/\s+/g, ' ')
export function imapFolderRole(path: string, specialUse?: string | null) {
  if (specialUse?.trim()) {
    const value = specialUse.trim()
    return Object.keys(folderAliases).find(role => role.toLocaleLowerCase() === value.toLocaleLowerCase()) ?? value
  }
  const normalized = normalizeFolderName(path), leaf = normalized.split('/').at(-1) ?? normalized
  for (const [role, aliases] of Object.entries(folderAliases)) if (aliases.some(alias => normalized === alias || leaf === alias || normalized.endsWith(`/${alias}`) || normalized.endsWith(` ${alias}`))) return role
  return undefined
}
export function imapConnectionError(host: string, error: unknown) {
  const value = error instanceof Error ? error : new Error(String(error))
  const detail = [value.message, (error as { response?: unknown })?.response, (error as { responseText?: unknown })?.responseText].filter(item => typeof item === 'string').join(' ')
  if (/AUTHENTICATIONFAILED|authentication failed|login fail/i.test(detail)) {
    if (/qq\.com$/i.test(host)) return new Error('QQ Mail rejected the IMAP login. Enable IMAP/SMTP in QQ Mail settings and use the current authorization code, not the web password. After several failed attempts, QQ may require a 10–15 minute cooldown before trying again.')
    return new Error(`The mail server rejected the IMAP login for ${host}. Check that the service is enabled and the current app password or authorization code is correct.`)
  }
  return value
}
// Generic IMAP has no portable conversation identifier. Keep the exact UID in
// the canonical thread key so a search result can always be opened again.
const threadKey = (folder: string, message: FetchMessageObject) => `${folder}::${message.uid}`
function metadata(account: MailAccount, folder: string, message: FetchMessageObject): MailMessage {
  const envelope = message.envelope ?? {}, subject = envelope.subject || '(no subject)', id = `${folder}::${message.uid}`, threadId = threadKey(folder, message)
  return { id, threadId, folder, subject, from: addressList(envelope.from), to: addressList(envelope.to), cc: addressList(envelope.cc), bcc: addressList(envelope.bcc), replyTo: addressList(envelope.replyTo), date: new Date(message.internalDate ?? envelope.date ?? Date.now()).toISOString(), preview: subject, bodyText: '', isRead: message.flags?.has('\\Seen') ?? false, isStarred: message.flags?.has('\\Flagged') ?? false, attachments: [], providerRef: id }
}
class ImapSmtpConnection implements MailProviderConnection {
  constructor(private account: MailAccount, private imap: ImapFlow, private smtp: Transporter) {}
  async listFolders(signal?: AbortSignal) { signal?.throwIfAborted(); const rows = await this.imap.list(); return Promise.all(rows.map(async item => { signal?.throwIfAborted(); const status = await this.imap.status(item.path, { messages: true, unseen: true }).catch(() => false); const summary = status && typeof status === 'object' ? status : undefined; const kind = imapFolderRole(item.path, item.specialUse); return { id: item.path, name: item.path, unread: typeof summary?.unseen === 'number' ? summary.unseen : 0, ...(typeof summary?.messages === 'number' ? { total: summary.messages } : {}), ...(kind ? { kind } : {}) } })) }
  private async scan(folder: string, query: string, limit: number, cursor?: string, signal?: AbortSignal) {
    const lock = await this.imap.getMailboxLock(folder); try {
      signal?.throwIfAborted(); const found = await this.imap.search(query ? { text: query } : { all: true }, { uid: true });
      const before = cursor ? Number(cursor.includes('::') ? cursor.slice(cursor.lastIndexOf('::') + 2) : cursor) : undefined
      let available = (Array.isArray(found) ? found : []).filter(uid => before === undefined || uid < before)
      // QQ's IMAP gateway has historically returned an empty SEARCH result for
      // some special-use folders even when the selected mailbox has messages.
      // The UID-only FETCH is a cheap, provider-neutral fallback: it does not
      // download bodies and lets us keep the normal page/envelope fetch path.
      if (!available.length && !query && imapFolderRole(folder) === '\\Sent' && this.imap.mailbox && this.imap.mailbox.exists > 0) {
        const fallback: number[] = []
        for await (const message of this.imap.fetch('1:*', { uid: true })) if (Number.isInteger(message.uid)) fallback.push(message.uid)
        available = fallback.filter(uid => before === undefined || uid < before)
      }
      const uids = available.slice(-limit).reverse(); const rows: MailMessage[] = []
      for await (const message of this.imap.fetch(uids, { uid: true, envelope: true, flags: true, internalDate: true, size: true, threadId: true, emailId: true }, { uid: true })) rows.push(metadata(this.account, folder, message))
      // IMAP search returns the complete UID set. Keep the count alongside the
      // page so the client can show a real folder total instead of making the
      // unread badge look like a message count.
      return { rows, hasMore: available.length > limit, total: available.length }
    } finally { lock.release() }
  }
  async search(input: MailSearchRequest, signal?: AbortSignal): Promise<MailSearchResult> {
    const folder = input.folder || 'INBOX', limit = input.limit ?? 40, scanned = await this.scan(folder, input.query ?? '', limit, input.cursor, signal), rows = scanned.rows, byThread = new Map<string, MailThread>()
    for (const message of rows) { const current = byThread.get(message.threadId); if (current) { current.messageCount++; current.unread ||= !message.isRead; current.starred ||= message.isStarred; current.participants = [...new Map(current.participants.concat(message.from, message.to).map(item => [item.address, item])).values()] } else byThread.set(message.threadId, { id: message.threadId, subject: message.subject, participants: [...new Map(message.from.concat(message.to).map(item => [item.address, item])).values()], latestAt: message.date, snippet: message.preview, messageCount: 1, unread: !message.isRead, starred: message.isStarred, folder, providerRef: message.threadId }) }
    return { threads: [...byThread.values()], ...(scanned.hasMore && rows.at(-1) ? { cursor: rows.at(-1)!.id } : {}), total: scanned.total }
  }
  private async fetchSource(folder: string, uid: number, signal?: AbortSignal) { const lock = await this.imap.getMailboxLock(folder); try { signal?.throwIfAborted(); const message = await this.imap.fetchOne(uid, { uid: true, source: true, envelope: true, flags: true, internalDate: true, threadId: true, emailId: true }, { uid: true }); if (!message || !message.source) throw new Error('The message is no longer available.'); return { message, parsed: await simpleParser(message.source) } } finally { lock.release() } }
  async readThread(_accountId: string, threadId: string, signal?: AbortSignal) {
    const [folder, rawUid] = threadId.includes('::') ? threadId.split('::') : ['INBOX', threadId], uid = Number(rawUid); if (!folder || !Number.isInteger(uid)) throw new Error('Choose a message from mail_search.')
    const { message, parsed } = await this.fetchSource(folder, uid, signal), result = metadata(this.account, folder, message)
    result.bodyText = parsed.text ?? ''; if (parsed.html) result.bodyHtml = typeof parsed.html === 'string' ? parsed.html : undefined; result.preview = textPreview(result.bodyText || result.subject)
    result.attachments = (parsed.attachments ?? []).map((item, index) => ({ id: `${result.id}:${index}`, filename: item.filename || `attachment-${index + 1}`, mimeType: item.contentType || 'application/octet-stream', size: item.size, ...(item.cid ? { contentId: item.cid } : {}), providerRef: `${result.id}:${index}` }))
    return [result]
  }
  async listAttachments(accountId: string, threadId: string, signal?: AbortSignal) { return (await this.readThread(accountId, threadId, signal)).flatMap(item => item.attachments) }
  async getAttachment(accountId: string, attachment: MailAttachment, signal?: AbortSignal) { const [threadId, rawIndex] = attachment.providerRef.split(/:(?=\d+$)/), index = Number(rawIndex); const message = (await this.readThread(accountId, threadId!, signal))[0]; if (!message) throw new Error('The message is no longer available.'); const { parsed } = await this.fetchSource(message.folder, Number(threadId!.split('::')[1]), signal); const part = parsed.attachments?.[index]; if (!part) throw new Error('The attachment is no longer available.'); return new Uint8Array(part.content) }
  private raw(draft: MailDraft) { const format = (items: MailAddress[]) => items.map(item => item.name ? `"${item.name.replaceAll('"', '')}" <${item.address}>` : item.address).join(', '); return { from: this.account.email, to: format(draft.to), ...(draft.cc.length ? { cc: format(draft.cc) } : {}), ...(draft.bcc.length ? { bcc: format(draft.bcc) } : {}), subject: draft.subject, text: draft.bodyText, ...(draft.bodyHtml ? { html: draft.bodyHtml } : {}), ...(draft.attachments.some(item => item.contentBase64) ? { attachments: draft.attachments.filter(item => item.contentBase64).map(item => ({ filename: item.filename, contentType: item.mimeType, content: Buffer.from(item.contentBase64!, 'base64') })) } : {}) } }
  private rawMime(draft: MailDraft) { return rawMimeMessage(this.account.email, draft) }
  private async sentFolder() { const folders = await this.imap.list(), sent = folders.find(item => imapFolderRole(item.path, item.specialUse) === '\\Sent'); return sent?.path }
  private async appendSent(draft: MailDraft) { const folder = await this.sentFolder(); if (!folder) return; await this.imap.append(folder, Buffer.from(this.rawMime(draft), 'utf8'), [], new Date()) }
  private async deleteDraft(draft: MailDraft) {
    const ref = draft.providerRef ?? draft.id
    if (!ref || !ref.includes('::')) return
    const [folder, rawUid] = ref.split('::'), uid = Number(rawUid)
    if (!folder || !Number.isInteger(uid)) return
    const lock = await this.imap.getMailboxLock(folder)
    try { await this.imap.messageDelete(uid, { uid: true }) } finally { lock.release() }
  }
  private async draftsFolder() { const folders = await this.imap.list(), draft = folders.find(item => imapFolderRole(item.path, item.specialUse) === '\\Drafts'); if (!draft) throw new Error('This IMAP account has no Drafts folder.'); return draft.path }
  async createDraft(_accountId: string, draft: MailDraft, signal?: AbortSignal) { signal?.throwIfAborted(); const folder = await this.draftsFolder(), result = await this.imap.append(folder, Buffer.from(this.rawMime(draft), 'utf8'), ['\\Draft'], new Date()), uid = result && typeof result === 'object' ? result.uid ?? result.seq : undefined; if (!Number.isInteger(uid)) throw new Error('The IMAP server did not return a Draft UID.'); const id = `${folder}::${uid}`; return { ...draft, id, providerRef: id, updatedAt: new Date().toISOString() } }
  async updateDraft(_accountId: string, draft: MailDraft, signal?: AbortSignal) { await this.deleteDraft(draft); return this.createDraft(_accountId, draft, signal) }
  async send(_accountId: string, draft: MailDraft, signal?: AbortSignal) { signal?.throwIfAborted(); await this.deleteDraft(draft); const result = await this.smtp.sendMail(this.raw(draft));
    // QQ SMTP saves a server-side Sent copy when that account option is
    // enabled. Appending the same MIME message again would create duplicates.
    if (/(?:^|\.)qq\.com$/i.test(this.account.outbound?.host ?? '')) return { messageId: result.messageId, sentCopy: true }
    try { await this.appendSent(draft); return { messageId: result.messageId, sentCopy: true } } catch (error) { const message = error instanceof Error ? error.message : String(error); return { messageId: result.messageId, sentCopy: false, sentCopyError: message.slice(0, 500) } }
  }
  private async withUid(threadId: string, operation: (folder: string, uid: number) => Promise<void>) { const [folder, rawUid] = threadId.includes('::') ? threadId.split('::') : ['INBOX', threadId], uid = Number(rawUid); if (!folder || !Number.isInteger(uid)) throw new Error('Choose a message from mail_search.'); await operation(folder, uid) }
  async markRead(_accountId: string, threadId: string, read: boolean, signal?: AbortSignal) { signal?.throwIfAborted(); await this.withUid(threadId, async (folder, uid) => { const lock = await this.imap.getMailboxLock(folder); try { if (read) await this.imap.messageFlagsAdd(uid, ['\\Seen'], { uid: true }); else await this.imap.messageFlagsRemove(uid, ['\\Seen'], { uid: true }) } finally { lock.release() } }) }
  async archive(_accountId: string, threadId: string, signal?: AbortSignal) { await this.move(_accountId, threadId, '\\Archive', signal) }
  async move(_accountId: string, threadId: string, folder: string, signal?: AbortSignal) { signal?.throwIfAborted(); await this.withUid(threadId, async (source, uid) => { const lock = await this.imap.getMailboxLock(source); try { const target = folder.startsWith('\\') ? (await this.imap.list()).find(item => imapFolderRole(item.path, item.specialUse) === folder)?.path : folder; if (!target) throw new Error(`Mail folder ${folder} was not found.`); await this.imap.messageMove(uid, target, { uid: true }) } finally { lock.release() } }) }
  async label() { throw new Error('Generic IMAP accounts do not expose labels.') }
  async close() { await this.imap.logout().catch(() => {}); this.smtp.close() }
}
export const imapSmtpFactory: MailProviderFactory = { async connect(account, credentials, signal) { if (!account.inbound || !account.outbound || (!credentials.inboundPassword && !credentials.password) || (!credentials.outboundPassword && !credentials.password)) throw new Error('IMAP/SMTP account credentials are incomplete.'); const imap = new ImapFlow({ host: account.inbound.host, port: account.inbound.port, secure: account.inbound.tls === 'implicit', doSTARTTLS: account.inbound.tls === 'starttls', auth: { user: account.inbound.username, pass: credentials.inboundPassword ?? credentials.password! }, logger: false, connectionTimeout: 20000, socketTimeout: 60000 }); const connect = imap.connect(); if (signal) { const abort = () => { void imap.logout().catch(() => {}); }; if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true }) } try { await connect } catch (error) { await imap.logout().catch(() => {}); throw imapConnectionError(account.inbound.host, error) } const smtp = nodemailer.createTransport({ host: account.outbound.host, port: account.outbound.port, secure: account.outbound.tls === 'implicit', requireTLS: account.outbound.tls === 'starttls', auth: { user: account.outbound.username, pass: credentials.outboundPassword ?? credentials.password! } }); try { await smtp.verify() } catch (error) { await imap.logout().catch(() => {}); smtp.close(); throw imapConnectionError(account.outbound.host, error) } return new ImapSmtpConnection(account, imap, smtp) } }
export { caps as imapSmtpCapabilities }
