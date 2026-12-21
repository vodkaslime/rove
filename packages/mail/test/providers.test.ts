import test from 'node:test'
import assert from 'node:assert/strict'
import { gmailCapabilities, gmailFactory } from '../src/providers/gmail/index.js'
import { microsoftCapabilities, microsoftFactory } from '../src/providers/microsoft/index.js'
import { rawMimeMessage } from '../src/providers/http.js'
import { imapConnectionError, imapFolderRole } from '../src/providers/imap-smtp/index.js'
import type { MailAccount } from '../src/types.js'

const account = (provider: MailAccount['provider']): MailAccount => ({ id: '4f2b4e85-67ee-4e45-9d37-0c7f5b2e6f9a', provider, displayName: 'Inbox', email: 'me@example.com', enabled: true, capabilities: provider === 'gmail' ? gmailCapabilities : microsoftCapabilities, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), oauth: { clientId: 'client', tokenKey: 'rove-mail/account-4f2b4e85-67ee-4e45-9d37-0c7f5b2e6f9a' } })

test('IMAP folder role detection handles QQ and localized mailbox names', () => {
  assert.equal(imapFolderRole('Sent Messages'), '\\Sent')
  assert.equal(imapFolderRole('Sent Mail'), '\\Sent')
  assert.equal(imapFolderRole('已发送'), '\\Sent')
  assert.equal(imapFolderRole('Deleted Messages'), '\\Trash')
  assert.equal(imapFolderRole('Junk'), '\\Junk')
  assert.equal(imapFolderRole('Drafts'), '\\Drafts')
  assert.equal(imapFolderRole('Archive'), '\\Archive')
  assert.equal(imapFolderRole('Custom/已发送邮件'), '\\Sent')
  assert.equal(imapFolderRole('INBOX.Sent Messages'), '\\Sent')
  assert.equal(imapFolderRole('whatever', '\\Sent'), '\\Sent')
  assert.equal(imapFolderRole('whatever', '\\sent'), '\\Sent')
})

test('IMAP authentication errors explain QQ authorization-code setup', () => {
  const error = imapConnectionError('imap.qq.com', { message: 'Command failed', response: 'NO [AUTHENTICATIONFAILED] Login fail' })
  assert.match(error.message, /QQ Mail rejected the IMAP login/)
  assert.match(error.message, /authorization code/)
  assert.match(error.message, /10–15 minute cooldown/)
})

test('Gmail adapter normalizes labels, threads and message bodies', async () => {
  const original = globalThis.fetch
  let listCalls = 0, metadataCalls = 0
  globalThis.fetch = async input => {
    const url = String(input)
    if (url.endsWith('/labels')) return new Response(JSON.stringify({ labels: [{ id: 'INBOX', name: 'INBOX', messagesUnread: 2, messagesTotal: 4 }] }), { status: 200 })
    if (url.includes('/messages?')) { listCalls++; return new Response(JSON.stringify({ messages: [{ id: 'message-1', threadId: 'thread-1', snippet: 'Hello there' }] }), { status: 200 }) }
    if (url.includes('/messages/message-1?format=metadata')) { metadataCalls++; return new Response(JSON.stringify({ id: 'message-1', threadId: 'thread-1', internalDate: '1700000000000', snippet: 'Hello there', labelIds: ['INBOX', 'UNREAD'], payload: { headers: [{ name: 'Subject', value: 'Hello' }, { name: 'From', value: 'Sender <sender@example.com>' }], parts: [{ mimeType: 'text/plain', body: { data: 'SGVsbG8gdGhlcmU' } }] } }), { status: 200 }) }
    if (url.includes('/threads/thread-1')) return new Response(JSON.stringify({ id: 'thread-1', messages: [{ id: 'message-1', threadId: 'thread-1', internalDate: '1700000000000', snippet: 'Hello there', labelIds: ['INBOX', 'UNREAD'], payload: { headers: [{ name: 'Subject', value: 'Hello' }, { name: 'From', value: 'Sender <sender@example.com>' }], parts: [{ mimeType: 'text/plain', body: { data: 'SGVsbG8gdGhlcmU' } }] } }] }), { status: 200 })
    return new Response('{}', { status: 404 })
  }
  try { const connection = await gmailFactory.connect(account('gmail'), { accessToken: 'token' }); assert.deepEqual(await connection.listFolders(), [{ id: 'INBOX', name: 'INBOX', unread: 2, total: 4 }]); const result = await connection.search({ accountId: account('gmail').id, query: 'hello' }); const repeated = await connection.search({ accountId: account('gmail').id, query: 'hello' }); assert.equal(result.threads[0]?.subject, 'Hello'); assert.equal(repeated.threads[0]?.subject, 'Hello'); assert.equal(result.threads[0]?.unread, true); assert.equal(listCalls, 1); assert.equal(metadataCalls, 1); const messages = await connection.readThread(account('gmail').id, 'thread-1'); assert.equal(messages[0]?.bodyText, 'Hello there'); assert.equal(messages[0]?.from[0]?.address, 'sender@example.com'); await connection.close() } finally { globalThis.fetch = original }
})

test('Microsoft adapter maps Graph folders and messages to the same canonical thread contract', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async input => {
    const url = String(input)
    if (url.includes('/messages?')) return new Response(JSON.stringify({ value: [{ id: 'message-1', conversationId: 'conversation-1', subject: 'Graph hello', bodyPreview: 'Preview', receivedDateTime: '2024-01-01T00:00:00Z', isRead: false, from: { emailAddress: { address: 'sender@example.com', name: 'Sender' } }, toRecipients: [{ emailAddress: { address: 'me@example.com' } }] }] }), { status: 200 })
    if (url.includes('/mailFolders')) return new Response(JSON.stringify({ value: [{ id: 'inbox-id', displayName: 'Inbox', unreadItemCount: 1, totalItemCount: 3 }] }), { status: 200 })
    return new Response('{}', { status: 404 })
  }
  try { const connection = await microsoftFactory.connect(account('microsoft'), { accessToken: 'token' }); const folders = await connection.listFolders(); assert.equal(folders[0]?.id, 'inbox-id'); const result = await connection.search({ accountId: account('microsoft').id, query: 'hello' }); assert.equal(result.threads[0]?.id, 'conversation-1'); assert.equal(result.threads[0]?.unread, true); await connection.close() } finally { globalThis.fetch = original }
})

test('OAuth providers refresh an expired access token once and retry the request', async () => {
  const original = globalThis.fetch, seen: string[] = []
  globalThis.fetch = async (input, init) => {
    seen.push(String((init?.headers as Record<string, string> | undefined)?.authorization ?? ''))
    if (seen.length === 1) return new Response(JSON.stringify({ error: 'invalid_token' }), { status: 401 })
    return new Response(JSON.stringify({ labels: [] }), { status: 200 })
  }
  let refreshed = 0
  try {
    const connection = await gmailFactory.connect(account('gmail'), { accessToken: 'expired', refreshAccessToken: async () => { refreshed++; return { accessToken: 'fresh' } } })
    await connection.listFolders()
    assert.equal(refreshed, 1)
    assert.deepEqual(seen, ['Bearer expired', 'Bearer fresh'])
  } finally { globalThis.fetch = original }
})

test('Gmail scope failures explain how to reconnect the account', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 403, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED', details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }), { status: 403 })
  try {
    const connection = await gmailFactory.connect(account('gmail'), { accessToken: 'limited' })
    await assert.rejects(() => connection.listFolders(), /Gmail authorization is missing mail access.*sign in with Google again/)
  } finally { globalThis.fetch = original }
})

test('Gmail quota failures back off instead of retrying every refresh', async () => {
  const original = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return new Response(JSON.stringify({ error: { code: 403, message: "Quota exceeded for quota metric 'Total Query Cost'", status: 'PERMISSION_DENIED' } }), { status: 403 })
  }
  try {
    const connection = await gmailFactory.connect(account('gmail'), { accessToken: 'token' })
    await assert.rejects(() => connection.listFolders(), /temporarily rate-limiting Rove/)
    await assert.rejects(() => connection.listFolders(), /temporarily rate-limiting Rove/)
    assert.equal(calls, 1)
    await connection.close()
  } finally { globalThis.fetch = original }
})

test('outgoing MIME uses real CRLF separators and preserves attachments', () => {
  const raw = rawMimeMessage('me@example.com', { to: [{ address: 'other@example.com' }], cc: [], bcc: [], subject: 'Hello', bodyText: 'Body', attachments: [{ filename: 'note.txt', mimeType: 'text/plain', contentBase64: 'SGVsbG8=' }] })
  assert.match(raw, /\r\n\r\n/)
  assert.doesNotMatch(raw, /\\r\\n/)
  assert.match(raw, /Content-Disposition: attachment; filename="note.txt"/)
  assert.match(raw, /SGVsbG8=/)
})
