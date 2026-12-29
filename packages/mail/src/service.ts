import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { Service, type Context } from '@deepseek-ai/cordis'
import { credentialKey, credentialRef } from '@deepseek-ai/dsh-credentials'
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { accountInputSchema, accountPatchSchema, draftSchema, mailDomain, searchSchema, threadSchema } from './schema.js'
import type { MailAccount, MailCapabilities, MailCredentials, MailDraft, MailInfo, MailProviderConnection, MailSnapshot } from './types.js'
import { gmailCapabilities, gmailFactory } from './providers/gmail/index.js'
import { microsoftCapabilities, microsoftFactory } from './providers/microsoft/index.js'
import { imapSmtpCapabilities, imapSmtpFactory } from './providers/imap-smtp/index.js'
import { registerMailTools } from './tools.js'
import { explainGmailError, fetchJson } from './providers/http.js'
import { builtInOAuthClientSecret, builtInOAuthConfig, resolveOAuthClientId } from './oauth-config.js'
import type {} from '@rove/runtime'

declare module '@deepseek-ai/cordis' { interface Context { roveMail: MailService } }
const genericCapabilities = imapSmtpCapabilities
const providerCapabilities: Record<MailAccount['provider'], MailCapabilities> = { 'imap-smtp': genericCapabilities, gmail: gmailCapabilities, microsoft: microsoftCapabilities }
const grantKey = (id: string) => credentialKey('rove-mail', `account-${id}`)
const microsoftScopes = ['openid', 'profile', 'email', 'offline_access', 'User.Read', 'Mail.ReadWrite', 'Mail.Send'].join(' ')
const gmailScopes = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.modify'].join(' ')
const callbackPath = '/rove-mail/oauth/callback'
type OAuthProvider = 'gmail' | 'microsoft'
interface PendingOAuth {
  lease: string
  provider: OAuthProvider
  accountId?: string
  clientId: string
  clientSecret?: string
  tenant?: string
  email?: string
  displayName?: string
  verifier: string
  redirectUri: string
  server: Server
  code: Promise<string>
  resolve: (value: string) => void
  reject: (reason?: unknown) => void
  timer: ReturnType<typeof setTimeout>
}
interface OAuthTokenResponse { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }
function accountView(account: MailAccount): MailAccount {
  return {
    id: account.id,
    provider: account.provider,
    displayName: account.displayName,
    email: account.email,
    enabled: account.enabled,
    capabilities: { ...account.capabilities },
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    ...(account.inbound ? { inbound: { ...account.inbound } } : {}),
    ...(account.outbound ? { outbound: { ...account.outbound } } : {}),
    ...(account.oauth ? { oauth: { ...account.oauth } } : {}),
    ...(account.lastConnectedAt ? { lastConnectedAt: account.lastConnectedAt } : {}),
    ...(account.lastError ? { lastError: account.lastError } : {}),
  }
}
interface Owner { root: string }
interface Connection { accountId: string; provider: MailProviderConnection }

/** Host-only mail domain. Secrets and provider sockets never cross the Client boundary. */
export class MailService extends Service {
  static inject = ['storageDomain', 'tools', 'credentials', 'proactive']
  private readonly host: Context
  private domain?: Domain<typeof mailDomain>
  private opening?: Promise<Domain<typeof mailDomain>>
  private readonly owners = new Map<string, Owner>()
  private readonly connections = new Map<string, Connection>()
  private readonly connecting = new Map<string, Promise<MailProviderConnection>>()
  private readonly pendingOAuth = new Map<string, PendingOAuth>()
  private undoTools?: () => void
  private undoPolicy?: () => void
  private revision = 0
  private stopped = false
  private tail: Promise<unknown> = Promise.resolve()
  constructor(ctx: Context) { super(ctx, 'roveMail'); this.host = ctx; ctx.effect(() => () => this.dispose()) }
  private serial<T>(run: () => Promise<T>) { const next = this.tail.then(run, run); this.tail = next.catch(() => {}); return next }
  private async ready() { if (this.stopped) throw new Error('Mail has stopped.'); this.opening ??= this.host.storageDomain.open(mailDomain).then(domain => this.domain = domain).catch(error => { this.opening = undefined; throw error }); return this.opening }
  async open(root: string): Promise<MailInfo> {
    await this.ready(); const lease = randomUUID(); this.owners.set(lease, { root })
    try {
      this.undoTools ??= registerMailTools(this.host, this)
      this.undoPolicy ??= this.host.on('tools/pre-execute', async (exec, next) => {
        if (!['mail_send', 'mail_archive', 'mail_move', 'mail_label', 'mail_mark_read'].includes(exec.name)) return next()
        return { kind: 'ask', reason: `Mail operation ${exec.name} changes or sends external email. Review the recipients, message and target before allowing it.` }
      })
    } catch (error) { this.owners.delete(lease); throw error }
    return { lease, root, viewId: 'rove-mail-' + encodeURIComponent(root), snapshot: this.snapshot(lease) }
  }
  async close(lease: string) { this.owners.delete(lease); for (const [state, pending] of this.pendingOAuth) if (pending.lease === lease) { clearTimeout(pending.timer); pending.reject(new Error('Mail view closed.')); pending.server.close(); this.pendingOAuth.delete(state) }; if (!this.owners.size) { this.undoTools?.(); this.undoTools = undefined; this.undoPolicy?.(); this.undoPolicy = undefined; for (const entry of this.connections.values()) await entry.provider.close(); this.connections.clear() } await this.tail }
  forAgent(root?: string) { const found = [...this.owners].find(([, owner]) => owner.root === root); if (!found) throw new Error('Enable Mail in this workspace before using its Agent tools.'); return found[0] }
  private check(lease: string) { if (this.stopped || !this.owners.has(lease)) throw new Error('Enable Mail in this workspace.') }
  private account(id: string) { const account = this.domain!.table('accounts').get(id); if (!account) throw new Error('This mail account is no longer available.'); if (!account.enabled) throw new Error('This mail account is disabled.'); return account }
  snapshot(lease: string): MailSnapshot { this.check(lease); const accounts = [...this.domain!.table('accounts').entries()].map(([, account]) => accountView(account)); return { accounts, capabilities: Object.fromEntries(accounts.map(account => [account.id, account.capabilities])), folders: {}, revision: this.revision } }
  oauthProviders(lease: string) { this.check(lease); return { gmail: builtInOAuthConfig('gmail'), microsoft: builtInOAuthConfig('microsoft') } }
  async folders(lease: string, accountId: string, signal?: AbortSignal) { return this.providerCall(lease, accountId, 'folders', signal, provider => provider.listFolders(signal)) }
  async oauthBegin(lease: string, input: unknown) {
    this.check(lease)
    const value = z.object({ provider: z.enum(['gmail', 'microsoft']), accountId: z.string().uuid().optional(), clientId: z.string().max(512).optional(), clientSecret: z.string().max(4096).optional(), tenant: z.string().max(200).optional(), email: z.string().email().max(512).optional(), displayName: z.string().max(200).optional() }).strict().parse(input)
    if (value.accountId) {
      const existing = this.domain!.table('accounts').get(value.accountId)
      if (!existing || existing.provider !== value.provider) throw new Error('Reconnect must use the existing account provider.')
    }
    const clientId = resolveOAuthClientId(value.provider, value.clientId)
    if (!clientId) throw new Error(`Rove does not have a built-in ${value.provider === 'gmail' ? 'Google' : 'Microsoft'} OAuth client configured yet. Enter a public desktop client ID in Advanced sign-in settings, or use a Rove build with its provider client configured.`)
    const clientSecret = value.clientSecret?.trim() || builtInOAuthClientSecret(value.provider)
    const state = randomBytes(24).toString('base64url'), verifier = randomBytes(48).toString('base64url'), challenge = createHash('sha256').update(verifier).digest('base64url')
    let pending!: PendingOAuth
    const server = createServer((request, response) => {
      const target = new URL(request.url ?? '/', 'http://127.0.0.1')
      if (target.pathname !== callbackPath) { response.writeHead(404).end('Not found'); return }
      if (target.searchParams.get('state') !== state) { response.writeHead(400).end('Invalid OAuth state. Return to Rove and start again.'); return }
      const error = target.searchParams.get('error')
      if (error) {
        const description = target.searchParams.get('error_description') || error
        response.writeHead(400, { 'content-type': 'text/html; charset=utf-8' }).end('<h1>Rove sign-in failed</h1><p>You can close this tab and return to Rove.</p>')
        pending.reject(new Error(`OAuth provider rejected sign-in: ${description}`)); return
      }
      const code = target.searchParams.get('code')
      if (!code) { response.writeHead(400).end('Missing OAuth authorization code.'); return }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<h1>Rove is connected</h1><p>You can close this tab and return to Rove.</p>')
      pending.resolve(code)
    })
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() }) })
    const address = server.address(); if (!address || typeof address === 'string') { server.close(); throw new Error('Could not reserve a local OAuth callback port.') }
    const redirectUri = `http://localhost:${address.port}${callbackPath}`
    const code = new Promise<string>((resolve, reject) => { pending = { lease, ...value, clientId, clientSecret, verifier, redirectUri, server, code: undefined as never, resolve, reject, timer: undefined as never } })
    void code.catch(() => {})
    pending.code = code
    pending.timer = setTimeout(() => { pending.reject(new Error('OAuth sign-in timed out. Start again from Rove.')); this.pendingOAuth.delete(state); pending.server.close() }, 5 * 60_000)
    this.pendingOAuth.set(state, pending)
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: value.provider === 'gmail' ? gmailScopes : microsoftScopes, state, code_challenge: challenge, code_challenge_method: 'S256' })
    if (value.provider === 'gmail') {
      params.set('access_type', 'offline')
      params.set('prompt', 'consent')
      params.set('include_granted_scopes', 'false')
      if (value.email) params.set('login_hint', value.email)
    }
    const endpoint = value.provider === 'gmail' ? 'https://accounts.google.com/o/oauth2/v2/auth' : `https://login.microsoftonline.com/${encodeURIComponent(value.tenant || 'common')}/oauth2/v2.0/authorize`
    return { state, url: `${endpoint}?${params}`, redirectUri, expiresAt: Date.now() + 5 * 60_000 }
  }
  async oauthComplete(lease: string, state: string, signal?: AbortSignal) {
    this.check(lease); if (!this.pendingOAuth.has(state)) throw new Error('This OAuth sign-in is no longer active. Start again from Rove.')
    const pending = this.pendingOAuth.get(state)!; if (pending.lease !== lease) throw new Error('This OAuth sign-in belongs to another workspace.')
    const abort = () => pending.reject(new Error('OAuth sign-in was cancelled.'))
    signal?.addEventListener('abort', abort, { once: true })
    try {
      const code = await pending.code
      const endpoint = pending.provider === 'gmail' ? 'https://oauth2.googleapis.com/token' : `https://login.microsoftonline.com/${encodeURIComponent(pending.tenant || 'common')}/oauth2/v2.0/token`
      const body = new URLSearchParams({ client_id: pending.clientId, code, code_verifier: pending.verifier, grant_type: 'authorization_code', redirect_uri: pending.redirectUri, ...(pending.provider === 'microsoft' ? { scope: microsoftScopes } : {}) })
      if (pending.clientSecret) body.set('client_secret', pending.clientSecret)
      const token = await fetchJson<OAuthTokenResponse>(endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal })
      if (!token.access_token) throw new Error(`OAuth token exchange failed: ${token.error_description || token.error || 'No access token was returned.'}`)
      let email = pending.email, displayName = pending.displayName
      if (pending.provider === 'gmail') {
        let profile: { emailAddress?: string }
        try { profile = await fetchJson<{ emailAddress?: string }>('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { authorization: `Bearer ${token.access_token}` }, signal }) }
        catch (error) { throw explainGmailError(error) }
        email = profile.emailAddress || email
      } else {
        const profile = await fetchJson<{ mail?: string; userPrincipalName?: string; displayName?: string }>('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName', { headers: { authorization: `Bearer ${token.access_token}` }, signal })
        email ||= profile.mail || profile.userPrincipalName; displayName ||= profile.displayName
      }
      if (!email) throw new Error('The provider did not return an email address. Enter it before starting sign-in.')
      return await this.configure(lease, { ...(pending.accountId ? { id: pending.accountId } : {}), provider: pending.provider, email, displayName: displayName || email, oauth: { clientId: pending.clientId, clientSecret: pending.clientSecret, accessToken: token.access_token, refreshToken: token.refresh_token, tenant: pending.tenant, expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000 } })
    } finally {
      signal?.removeEventListener('abort', abort); clearTimeout(pending.timer); this.pendingOAuth.delete(state); pending.server.close()
    }
  }
  oauthCancel(lease: string, state: string) { this.check(lease); const pending = this.pendingOAuth.get(state); if (!pending) return; if (pending.lease !== lease) throw new Error('This OAuth sign-in belongs to another workspace.'); pending.reject(new Error('OAuth sign-in was cancelled.')); clearTimeout(pending.timer); this.pendingOAuth.delete(state); pending.server.close() }
  private secretRef(id: string, suffix: string) { return credentialRef(`ROVE_MAIL_${id.replaceAll('-', '_').toUpperCase()}_${suffix}`) }
  private async resolveCredentials(account: MailAccount, signal?: AbortSignal): Promise<MailCredentials> {
    signal?.throwIfAborted()
    if (account.provider === 'imap-smtp') {
      const inboundRef = account.inbound?.passwordRef, outboundRef = account.outbound?.passwordRef
      if (!inboundRef || !outboundRef) throw new Error('This IMAP/SMTP account has no password references.')
      const [inbound, outbound] = await Promise.all([this.host.credentials.resolve(credentialRef(inboundRef)), this.host.credentials.resolve(credentialRef(outboundRef))])
      if (!inbound?.value || !outbound?.value) throw new Error('The IMAP/SMTP password is not configured.')
      return { username: account.inbound?.username, inboundPassword: inbound.value, outboundPassword: outbound.value }
    }
    if (!account.oauth) throw new Error('This OAuth account is not configured.')
    const record = await this.host.credentials.readRecord(grantKey(account.id))
    const payload = record?.kind === 'grant' && record.payload && typeof record.payload === 'object' ? record.payload as Record<string, unknown> : {}
    let accessToken = typeof payload.accessToken === 'string' ? payload.accessToken : undefined
    const expiresAt = typeof payload.expiresAt === 'number' ? payload.expiresAt : 0
    let refreshToken = typeof payload.refreshToken === 'string' ? payload.refreshToken : undefined
    const clientSecret = account.oauth.clientSecretRef ? (await this.host.credentials.resolve(credentialRef(account.oauth.clientSecretRef)))?.value : undefined
    const refreshAccessToken = refreshToken ? async () => {
      const token = await this.refreshToken(account, refreshToken!, clientSecret)
      if (token.refreshToken) refreshToken = token.refreshToken
      await this.host.credentials.modifyRecord(grantKey(account.id), async () => ({ kind: 'grant', payload: { ...payload, accessToken: token.accessToken, ...(refreshToken ? { refreshToken } : {}), ...(token.expiresAt ? { expiresAt: token.expiresAt } : {}) } } satisfies CredentialRecord))
      return token
    } : undefined
    if (!accessToken || expiresAt && expiresAt < Date.now() + 60_000) {
      if (!refreshToken) throw new Error('The OAuth token is missing or expired. Reconnect this account.')
      const token = await refreshAccessToken!(); accessToken = token.accessToken
    }
    return { accessToken, refreshToken, clientId: account.oauth.clientId, tenant: account.oauth.tenant, ...(refreshAccessToken ? { refreshAccessToken } : {}) }
  }
  private async refreshToken(account: MailAccount, refreshToken: string, clientSecret: string | undefined, signal?: AbortSignal) {
    const endpoint = account.provider === 'gmail' ? 'https://oauth2.googleapis.com/token' : `https://login.microsoftonline.com/${encodeURIComponent(account.oauth?.tenant || 'common')}/oauth2/v2.0/token`
    const body = new URLSearchParams({ client_id: account.oauth!.clientId, refresh_token: refreshToken, grant_type: 'refresh_token', ...(clientSecret ? { client_secret: clientSecret } : {}), ...(account.provider === 'microsoft' ? { scope: microsoftScopes } : {}) })
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body, signal })
    const data = await response.json() as { access_token?: string; expires_in?: number; refresh_token?: string; error_description?: string }
    if (!response.ok || !data.access_token) throw new Error(`OAuth refresh failed: ${data.error_description || response.statusText}`)
    return { accessToken: data.access_token, ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}), expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 }
  }
  private async connection(accountId: string, signal?: AbortSignal) {
    const existing = this.connections.get(accountId); if (existing) return existing.provider
    const pending = this.connecting.get(accountId); if (pending) return pending
    const run = (async () => {
      const account = this.account(accountId), credentials = await this.resolveCredentials(account, signal), factory = account.provider === 'gmail' ? gmailFactory : account.provider === 'microsoft' ? microsoftFactory : imapSmtpFactory
      try {
        const provider = await factory.connect(account, credentials, signal); this.connections.set(accountId, { accountId, provider })
        await this.domain!.table('accounts').put(account.id, { ...account, lastConnectedAt: new Date().toISOString(), lastError: undefined, updatedAt: new Date().toISOString() }); this.revision++
        return provider
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await this.domain!.table('accounts').put(account.id, { ...account, lastError: message.slice(0, 2000), updatedAt: new Date().toISOString() }).catch(() => {})
        throw error
      }
    })()
    this.connecting.set(accountId, run)
    try { return await run } finally { if (this.connecting.get(accountId) === run) this.connecting.delete(accountId) }
  }
  private observeProviderFailure(root: string, accountId: string, operation: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message || /aborted|cancelled|canceled/i.test(message)) return
    const account = this.domain?.table('accounts').get(accountId)
    this.host.proactive.observe({
      type: 'mail.provider-failed',
      source: 'mail',
      summary: 'Mail provider request failed',
      detail: message.slice(0, 800),
      workspaceRoot: root,
      severity: 'error',
      context: { accountId, provider: account?.provider ?? 'unknown', operation },
      dedupKey: `mail.provider-failed:${accountId}:${operation}:${message.slice(0, 240)}`,
    })
  }
  private async providerCall<T>(lease: string, accountId: string, operation: string, signal: AbortSignal | undefined, run: (provider: MailProviderConnection) => Promise<T>): Promise<T> {
    this.check(lease)
    const root = this.owners.get(lease)!.root
    try { return await run(await this.connection(accountId, signal)) }
    catch (error) { if (!signal?.aborted) this.observeProviderFailure(root, accountId, operation, error); throw error }
  }
  async configure(lease: string, input: unknown) {
    this.check(lease); const value = accountInputSchema.parse(input), now = new Date().toISOString(), id = value.id ?? randomUUID(), existing = this.domain!.table('accounts').get(id)
    if (existing && existing.provider !== value.provider) throw new Error('Changing a provider requires a new account.')
    const stored: MailAccount = existing ?? { id, provider: value.provider, displayName: value.displayName || value.email, email: value.email, enabled: true, capabilities: providerCapabilities[value.provider], createdAt: now, updatedAt: now }
    if (value.provider === 'imap-smtp') {
      const inRef = stored.inbound?.passwordRef ?? this.secretRef(id, 'IMAP_PASSWORD'), outRef = stored.outbound?.passwordRef ?? this.secretRef(id, 'SMTP_PASSWORD')
      if (value.inbound!.password) await this.host.credentials.set(credentialRef(inRef), value.inbound!.password)
      if (value.outbound!.password) await this.host.credentials.set(credentialRef(outRef), value.outbound!.password)
      if (!existing && (!value.inbound!.password || !value.outbound!.password)) throw new Error('New IMAP/SMTP accounts need both app passwords.')
      stored.inbound = { protocol: 'imap', host: value.inbound!.host, port: value.inbound!.port, tls: value.inbound!.tls, username: value.inbound!.username, passwordRef: inRef }
      stored.outbound = { protocol: 'smtp', host: value.outbound!.host, port: value.outbound!.port, tls: value.outbound!.tls, username: value.outbound!.username, passwordRef: outRef }; stored.oauth = undefined
    } else {
      const oauthClientId = resolveOAuthClientId(value.provider, value.oauth?.clientId) || existing?.oauth?.clientId
      if (!oauthClientId) throw new Error(`Rove does not have a built-in ${value.provider === 'gmail' ? 'Google' : 'Microsoft'} OAuth client configured yet. Enter a public desktop client ID in Advanced sign-in settings.`)
      const clientSecretRef = value.oauth?.clientSecret ? (stored.oauth?.clientSecretRef ?? this.secretRef(id, 'OAUTH_SECRET')) : stored.oauth?.clientSecretRef
      if (value.oauth?.clientSecret && clientSecretRef) await this.host.credentials.set(credentialRef(clientSecretRef), value.oauth.clientSecret)
      const tokenKey = grantKey(id), oldRecord = await this.host.credentials.readRecord(tokenKey), oldPayload = oldRecord?.kind === 'grant' && oldRecord.payload && typeof oldRecord.payload === 'object' ? oldRecord.payload as Record<string, unknown> : {}
      if (!existing && !value.oauth?.accessToken && !value.oauth?.refreshToken) throw new Error('New OAuth accounts need an access token or refresh token.')
      const expiresAt = value.oauth?.expiresAt ?? (value.oauth?.accessToken ? Date.now() + 55 * 60_000 : typeof oldPayload.expiresAt === 'number' ? oldPayload.expiresAt : undefined)
      await this.host.credentials.modifyRecord(tokenKey, async () => ({ kind: 'grant', payload: { ...oldPayload, ...(value.oauth?.accessToken ? { accessToken: value.oauth.accessToken } : {}), ...(value.oauth?.refreshToken ? { refreshToken: value.oauth.refreshToken } : {}), ...(expiresAt ? { expiresAt } : {}) } } satisfies CredentialRecord))
      stored.oauth = { clientId: oauthClientId, tokenKey: String(tokenKey), ...(clientSecretRef ? { clientSecretRef } : {}), ...(value.oauth?.tenant ? { tenant: value.oauth.tenant } : {}) }; stored.inbound = undefined; stored.outbound = undefined
    }
    stored.displayName = value.displayName.trim() || value.email; stored.email = value.email; stored.enabled = true; stored.capabilities = providerCapabilities[value.provider]; stored.updatedAt = now; await this.connections.get(id)?.provider.close().catch(() => {}); this.connections.delete(id); await this.domain!.table('accounts').put(id, stored); this.revision++; return accountView(stored)
  }
  async patch(lease: string, input: unknown) { this.check(lease); const value = accountPatchSchema.parse(input), account = this.domain!.table('accounts').get(value.id); if (!account) throw new Error('This mail account is no longer available.'); const next = { ...account, ...(value.displayName === undefined ? {} : { displayName: value.displayName }), ...(value.enabled === undefined ? {} : { enabled: value.enabled }), updatedAt: new Date().toISOString() }; if (value.enabled === false) { await this.connections.get(value.id)?.provider.close().catch(() => {}); this.connections.delete(value.id) }; await this.domain!.table('accounts').put(value.id, next); this.revision++; return accountView(next) }
  async remove(lease: string, accountId: string) { this.check(lease); z.string().uuid().parse(accountId); const account = this.domain!.table('accounts').get(accountId); if (!account) return; await this.connections.get(accountId)?.provider.close().catch(() => {}); this.connections.delete(accountId); for (const suffix of ['IMAP_PASSWORD', 'SMTP_PASSWORD', 'OAUTH_SECRET']) await this.host.credentials.unset(this.secretRef(accountId, suffix)).catch(() => {}); await this.host.credentials.deleteRecord(grantKey(accountId)).catch(() => {}); await this.domain!.table('accounts').delete(accountId); this.revision++ }
  async search(lease: string, input: unknown, signal?: AbortSignal) { const value = searchSchema.parse(input); return this.providerCall(lease, value.accountId, 'search', signal, provider => provider.search(value, signal)) }
  async readThread(lease: string, input: unknown, signal?: AbortSignal) { const value = threadSchema.parse(input); return this.providerCall(lease, value.accountId, 'read-thread', signal, provider => provider.readThread(value.accountId, value.threadId, signal)) }
  async attachments(lease: string, input: unknown, signal?: AbortSignal) { const value = threadSchema.parse(input); return this.providerCall(lease, value.accountId, 'attachments', signal, provider => provider.listAttachments(value.accountId, value.threadId, signal)) }
  async attachment(lease: string, accountId: string, attachment: unknown, signal?: AbortSignal) { const parsed = z.object({ id: z.string(), filename: z.string(), mimeType: z.string(), size: z.number(), providerRef: z.string() }).strict().parse(attachment); return this.providerCall(lease, accountId, 'attachment', signal, async provider => ({ filename: parsed.filename, mimeType: parsed.mimeType, data: await provider.getAttachment(accountId, parsed, signal) })) }
  async draft(lease: string, method: 'create' | 'update', input: unknown, signal?: AbortSignal) { const value = draftSchema.parse(input), { accountId, ...draft } = value; return this.providerCall(lease, accountId, `draft-${method}`, signal, provider => method === 'create' ? provider.createDraft(accountId, { ...draft, id: draft.id ?? randomUUID(), updatedAt: new Date().toISOString() } as MailDraft, signal) : provider.updateDraft(accountId, { ...draft, id: draft.id ?? randomUUID(), updatedAt: new Date().toISOString() } as MailDraft, signal)) }
  async send(lease: string, input: unknown, signal?: AbortSignal) { const value = draftSchema.parse(input), { accountId, ...draft } = value; return this.providerCall(lease, accountId, 'send', signal, provider => provider.send(accountId, { ...draft, id: draft.id ?? randomUUID(), updatedAt: new Date().toISOString() } as MailDraft, signal)) }
  async markRead(lease: string, input: unknown, signal?: AbortSignal) { const value = threadSchema.extend({ read: z.boolean() }).parse(input); await this.providerCall(lease, value.accountId, 'mark-read', signal, provider => provider.markRead(value.accountId, value.threadId, value.read, signal)); return { ok: true } }
  async archive(lease: string, input: unknown, signal?: AbortSignal) { const value = threadSchema.parse(input); await this.providerCall(lease, value.accountId, 'archive', signal, provider => provider.archive(value.accountId, value.threadId, signal)); return { ok: true } }
  async move(lease: string, input: unknown, signal?: AbortSignal) { const value = threadSchema.extend({ folder: z.string().min(1).max(500) }).parse(input); await this.providerCall(lease, value.accountId, 'move', signal, provider => provider.move(value.accountId, value.threadId, value.folder, signal)); return { ok: true } }
  async label(lease: string, input: unknown, signal?: AbortSignal) { const value = threadSchema.extend({ label: z.string().min(1).max(200), add: z.boolean() }).parse(input); await this.providerCall(lease, value.accountId, 'label', signal, provider => provider.label(value.accountId, value.threadId, value.label, value.add, signal)); return { ok: true } }
  private async dispose() { this.stopped = true; this.undoTools?.(); this.undoPolicy?.(); for (const pending of this.pendingOAuth.values()) { clearTimeout(pending.timer); pending.reject(new Error('Mail service stopped.')); pending.server.close() }; this.pendingOAuth.clear(); for (const entry of this.connections.values()) await entry.provider.close(); this.connections.clear(); this.connecting.clear(); this.owners.clear(); await this.tail; await this.opening?.then(domain => domain.close()) }
}
