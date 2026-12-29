import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { get } from 'node:http'
import { createRoveRuntime } from '../../runtime/dist/index.js'
import { MailService } from '../src/service.js'

function assertLosslessJson(value: unknown, path = 'value') {
  assert.notEqual(value, undefined, `${path} must not be undefined`)
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) return value.forEach((item, index) => assertLosslessJson(item, `${path}[${index}]`))
  for (const [key, item] of Object.entries(value)) assertLosslessJson(item, `${path}.${key}`)
}

test('Mail leases scope tools and snapshots never contain OAuth or password values', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-')), root = join(directory, 'workspace'), dataHome = join(directory, 'data'), runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  await runtime.ctx.plugin(MailService)
  const info = await runtime.ctx.roveMail.open(root)
  const account = await runtime.ctx.roveMail.configure(info.lease, { provider: 'gmail', email: 'me@example.com', displayName: 'Personal', oauth: { clientId: 'client', accessToken: 'private-access-token', refreshToken: 'private-refresh-token' } })
  await runtime.ctx.roveMail.patch(info.lease, { id: account.id, enabled: false })
  assert.equal((await runtime.ctx.roveMail.patch(info.lease, { id: account.id, enabled: true })).enabled, true)
  const snapshot = runtime.ctx.roveMail.snapshot(info.lease)
  assert.equal(snapshot.accounts[0]?.id, account.id)
  assertLosslessJson(account)
  assertLosslessJson(snapshot)
  assert.doesNotMatch(JSON.stringify(snapshot), /private-access-token|private-refresh-token/)
  const call = await runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name: 'mail_accounts', arguments: {}, callId: randomUUID() as any, signal: new AbortController().signal })
  assert.equal(call.isError, false, JSON.stringify(call))
  assert.doesNotMatch(JSON.stringify(call.value), /private-access-token|private-refresh-token/)
  const send = await runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name: 'mail_send', arguments: { accountId: account.id, to: [{ address: 'other@example.com' }], subject: 'Hello', bodyText: 'Body' }, callId: randomUUID() as any, signal: new AbortController().signal })
  assert.equal(send.isError, true, 'mail_send is denied without the original approval channel')
  const markRead = await runtime.ctx.tools.execute({ agent: runtime.ctx.agent.native(), name: 'mail_mark_read', arguments: { accountId: account.id, threadId: 'inbox::1', read: true }, callId: randomUUID() as any, signal: new AbortController().signal })
  assert.equal(markRead.isError, true, 'mail_mark_read is denied without the original approval channel')
  await runtime.ctx.roveMail.close(info.lease)
  assert.equal(runtime.ctx.tools.schemas().some(tool => tool.name === 'mail_accounts'), false)
})

test('provider failures become bounded observations without exposing mailbox content', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-proactive-')), root = join(directory, 'workspace'), dataHome = join(directory, 'data'), runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  await runtime.ctx.plugin(MailService)
  const info = await runtime.ctx.roveMail.open(root)
  const account = await runtime.ctx.roveMail.configure(info.lease, { provider: 'gmail', email: 'me@example.com', displayName: 'Personal', oauth: { clientId: 'client', accessToken: 'access-token' } })
  const events: any[] = [], unsubscribe = runtime.ctx.proactive.subscribe(event => { events.push(event) })
  t.after(unsubscribe)
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 503, message: 'Temporary provider outage' } }), { status: 503 })
  try { await assert.rejects(runtime.ctx.roveMail.folders(info.lease, account.id), /Temporary provider outage|Gmail/) }
  finally { globalThis.fetch = original }
  const event = events.find(item => item.type === 'mail.provider-failed')
  assert.equal(event?.context?.accountId, account.id)
  assert.equal(event?.context?.operation, 'folders')
  assert.equal(event?.context?.body, undefined)
})

test('Gmail OAuth loopback flow exchanges a code and stores the grant on the Host', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-oauth-')), root = join(directory, 'workspace'), dataHome = join(directory, 'data'), runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null })
  const previousSecret = process.env.ROVE_GMAIL_CLIENT_SECRET
  process.env.ROVE_GMAIL_CLIENT_SECRET = 'test-public-client-secret'
  t.after(async () => { if (previousSecret === undefined) delete process.env.ROVE_GMAIL_CLIENT_SECRET; else process.env.ROVE_GMAIL_CLIENT_SECRET = previousSecret; await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  await runtime.ctx.plugin(MailService)
  const info = await runtime.ctx.roveMail.open(root)
  const previous = await runtime.ctx.roveMail.configure(info.lease, { provider: 'gmail', email: 'old@gmail.com', displayName: 'Old account', oauth: { clientId: 'client-id', accessToken: 'old-access', refreshToken: 'old-refresh' } })
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (url === 'https://oauth2.googleapis.com/token') { assert.match(String(init?.body ?? ''), /client_secret=test-public-client-secret/); return new Response(JSON.stringify({ access_token: 'oauth-access', refresh_token: 'oauth-refresh', expires_in: 3600 }), { status: 200 }) }
    if (url.includes('/gmail/v1/users/me/profile')) return new Response(JSON.stringify({ emailAddress: 'me@gmail.com' }), { status: 200 })
    throw new Error(`Unexpected OAuth request ${url}`)
  }
  try {
    const started = await runtime.ctx.roveMail.oauthBegin(info.lease, { provider: 'gmail', accountId: previous.id, clientId: 'client-id', email: 'old@gmail.com' })
    const authorization = new URL(started.url)
    assert.equal(authorization.searchParams.get('scope'), 'openid email https://www.googleapis.com/auth/gmail.modify')
    assert.equal(authorization.searchParams.get('include_granted_scopes'), 'false')
    const completed = runtime.ctx.roveMail.oauthComplete(info.lease, started.state)
    await new Promise<void>((resolve, reject) => {
      const request = get(`${started.redirectUri}?code=auth-code&state=${encodeURIComponent(started.state)}`, response => { response.resume(); response.once('end', resolve) })
      request.once('error', reject)
    })
    const account = await completed
    assert.equal(account.id, previous.id)
    assert.equal(account.email, 'me@gmail.com')
    assert.equal(account.provider, 'gmail')
    assert.doesNotMatch(JSON.stringify(runtime.ctx.roveMail.snapshot(info.lease)), /oauth-access|oauth-refresh/)
  } finally { globalThis.fetch = original; await runtime.ctx.roveMail.close(info.lease) }
})

test('Gmail OAuth has no client ID until the build configures one', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-oauth-default-')), root = join(directory, 'workspace'), dataHome = join(directory, 'data'), runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null })
  const previous = process.env.ROVE_GMAIL_CLIENT_ID
  t.after(async () => { if (previous === undefined) delete process.env.ROVE_GMAIL_CLIENT_ID; else process.env.ROVE_GMAIL_CLIENT_ID = previous; await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  delete process.env.ROVE_GMAIL_CLIENT_ID
  await runtime.ctx.plugin(MailService)
  const info = await runtime.ctx.roveMail.open(root)
  const config = runtime.ctx.roveMail.oauthProviders(info.lease)
  assert.equal(config.gmail?.clientId, undefined)
  await runtime.ctx.roveMail.close(info.lease)
})

test('OAuth uses an environment-provided public client ID when the UI does not supply one', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-oauth-config-')), root = join(directory, 'workspace'), dataHome = join(directory, 'data'), runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null })
  const previous = process.env.ROVE_GMAIL_CLIENT_ID
  t.after(async () => { if (previous === undefined) delete process.env.ROVE_GMAIL_CLIENT_ID; else process.env.ROVE_GMAIL_CLIENT_ID = previous; await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  process.env.ROVE_GMAIL_CLIENT_ID = 'rove-public-client.apps.googleusercontent.com'
  await runtime.ctx.plugin(MailService)
  const info = await runtime.ctx.roveMail.open(root)
  const started = await runtime.ctx.roveMail.oauthBegin(info.lease, { provider: 'gmail' })
  assert.match(started.url, /client_id=rove-public-client\.apps\.googleusercontent\.com/)
  await runtime.ctx.roveMail.oauthCancel(info.lease, started.state)
})

test('Microsoft OAuth loopback flow discovers the Graph profile and stores a refreshable grant', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'rove-mail-ms-oauth-')), root = join(directory, 'workspace'), dataHome = join(directory, 'data'), runtime = await createRoveRuntime({ rootDir: root, dataHome, profile: null })
  t.after(async () => { await runtime.dispose(); await rm(directory, { recursive: true, force: true }) })
  await runtime.ctx.plugin(MailService)
  const info = await runtime.ctx.roveMail.open(root)
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (url.includes('login.microsoftonline.com') && url.endsWith('/oauth2/v2.0/token')) {
      const body = String(init?.body ?? '')
      assert.match(body, /grant_type=authorization_code/)
      assert.match(body, /code_verifier=/)
      return new Response(JSON.stringify({ access_token: 'ms-access', refresh_token: 'ms-refresh', expires_in: 3600 }), { status: 200 })
    }
    if (url === 'https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName') return new Response(JSON.stringify({ mail: 'me@contoso.com', displayName: 'Microsoft User' }), { status: 200 })
    throw new Error(`Unexpected OAuth request ${url}`)
  }
  try {
    const started = await runtime.ctx.roveMail.oauthBegin(info.lease, { provider: 'microsoft', clientId: 'client-id', tenant: 'common' })
    assert.match(started.url, /login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize/)
    const completed = runtime.ctx.roveMail.oauthComplete(info.lease, started.state)
    await new Promise<void>((resolve, reject) => {
      const request = get(`${started.redirectUri}?code=auth-code&state=${encodeURIComponent(started.state)}`, response => { response.resume(); response.once('end', resolve) })
      request.once('error', reject)
    })
    const account = await completed
    assert.equal(account.email, 'me@contoso.com')
    assert.equal(account.displayName, 'Microsoft User')
    assert.equal(account.provider, 'microsoft')
    assert.doesNotMatch(JSON.stringify(runtime.ctx.roveMail.snapshot(info.lease)), /ms-access|ms-refresh/)
  } finally { globalThis.fetch = original; await runtime.ctx.roveMail.close(info.lease) }
})
