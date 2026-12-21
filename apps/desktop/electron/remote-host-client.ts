import { desktopApplicationVersion, readRemoteHostInfo, type RemoteHostInfo } from './remote-host-info.js'
import type { CredentialProvider, CredentialRef } from '@deepseek-ai/dsh-credentials'

/** Errors that native connection controls can present without exposing login credentials. */
export class RemoteHostConnectionError extends Error {
  constructor(readonly kind: 'address' | 'authentication' | 'connection' | 'version' | 'response', message: string) {
    super(message)
    this.name = 'RemoteHostConnectionError'
  }
}

function loginAddress(input: string): URL {
  let url: URL
  try { url = new URL(input.trim()) }
  catch { throw new RemoteHostConnectionError('address', 'Enter the sign-in URL printed by the Rove Host.') }
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new RemoteHostConnectionError('address', 'Use an SSH-forwarded loopback address or an HTTPS connection.')
  }
  if (url.username || url.password || url.hash || url.pathname !== '/' || !url.searchParams.get('token')
    || [...url.searchParams.keys()].length !== 1) {
    throw new RemoteHostConnectionError('address', 'Enter the complete Rove Host sign-in URL, including its token.')
  }
  return url
}

/**
 * Native HTTP carrier for the existing application dispatch, Gateway and plugin assets.
 * Authentication remains the original Harness token-to-cookie exchange. Disconnecting
 * cancels this carrier's requests; it never stops the Host, releases pages or closes shells.
 */
export class RemoteHostClient {
  readonly #lifetime = new AbortController()
  readonly #cookie: string
  #info?: RemoteHostInfo

  private constructor(readonly origin: string, cookie: string) { this.#cookie = cookie }

  get info(): Readonly<RemoteHostInfo> {
    if (!this.#info) throw new Error('The remote Host connection is not ready.')
    return this.#info
  }

  /** Exchange the original login token, then check the actual Host before admitting application work. */
  static async connect(input: string, options: { signal?: AbortSignal; applicationVersion?: string } = {}): Promise<RemoteHostClient> {
    const url = loginAddress(input)
    options.signal?.throwIfAborted()
    let login: Response
    try { login = await fetch(url, { redirect: 'manual', signal: options.signal }) }
    catch {
      options.signal?.throwIfAborted()
      throw new RemoteHostConnectionError('connection', 'Could not reach the Rove Host. Check its address and SSH connection.')
    }
    await login.body?.cancel()
    if (login.status === 401 || login.status === 403) throw new RemoteHostConnectionError('authentication', 'The Rove Host refused sign-in. Use its current sign-in URL.')
    // Consume only the original session cookie. Do not follow redirects or keep
    // the process token in the connected object, browser storage or diagnostics.
    const cookies = login.headers.getSetCookie().map(value => /^(dsh-auth-[A-Za-z0-9_-]+=[^;\s]+);/.exec(value)?.[1]).filter((value): value is string => value !== undefined)
    if (login.status !== 303 || login.headers.get('location') !== '/' || cookies.length !== 1) {
      throw new RemoteHostConnectionError('response', 'The address did not return a Rove Host sign-in response.')
    }
    const client = new RemoteHostClient(url.origin, cookies[0]!)
    return client.describe(options)
  }

  /** Reconnect using the original in-memory session Cookie, without retaining the login token. */
  reconnect(options: { signal?: AbortSignal } = {}): Promise<RemoteHostClient> {
    return new RemoteHostClient(this.origin, this.#cookie).describe(options)
  }

  /** Only the native credential provider receives authentication; public connection metadata never does. */
  saveAuthentication(credentials: CredentialProvider, ref: CredentialRef): Promise<void> {
    return credentials.set(ref, JSON.stringify({ origin: this.origin, cookie: this.#cookie }))
  }

  /** A saved Cookie is bound to its original authority, including an SSH forward's port. */
  static async restore(origin: string, credentials: CredentialProvider, ref: CredentialRef, options: { signal?: AbortSignal } = {}): Promise<RemoteHostClient> {
    const secret = await credentials.resolve(ref)
    if (!secret) throw new RemoteHostConnectionError('authentication', 'No saved sign-in is available. Enter the current Host sign-in URL.')
    let value: { origin?: unknown; cookie?: unknown }
    try { value = JSON.parse(secret.value) }
    catch { throw new RemoteHostConnectionError('authentication', 'The saved sign-in is unreadable. Enter the current Host sign-in URL.') }
    if (!value || value.origin !== origin || typeof value.cookie !== 'string' || !/^dsh-auth-[A-Za-z0-9_-]+=[^;\s]+$/.test(value.cookie)) {
      throw new RemoteHostConnectionError('authentication', 'The saved sign-in does not match this address. Enter the current Host sign-in URL.')
    }
    // Apply the same address policy before sending any saved credential.
    if (loginAddress(`${origin}/?token=validation`).origin !== origin) throw new RemoteHostConnectionError('address', 'Invalid saved Host address.')
    options.signal?.throwIfAborted()
    return new RemoteHostClient(origin, value.cookie).describe(options)
  }

  private async describe(options: { signal?: AbortSignal; applicationVersion?: string }): Promise<RemoteHostClient> {
    try {
      const response = await this.fetch(new Request('http://rove/invoke', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: options.signal,
        body: JSON.stringify({ channel: 'rove:host:describe', args: [] }),
      }))
      if (!response.ok) {
        await response.body?.cancel()
        throw new RemoteHostConnectionError('response', 'The server does not support this Rove desktop connection.')
      }
      const result: unknown = await response.json()
      const info = readRemoteHostInfo(result && typeof result === 'object' ? Reflect.get(result, 'result') : undefined)
      const expected = options.applicationVersion ?? desktopApplicationVersion
      if (info.applicationVersion !== expected) {
        throw new RemoteHostConnectionError('version', `The remote Host runs Rove ${info.applicationVersion}; this desktop requires ${expected}. Update both to the same release.`)
      }
      options.signal?.throwIfAborted()
      this.#info = Object.freeze(info)
      return this
    } catch (error) {
      this.disconnect()
      throw error
    }
  }

  /** Forward one native carrier request without retrying an operation or buffering its response. */
  async fetch(request: Request): Promise<Response> {
    const source = new URL(request.url)
    if (source.origin !== 'http://rove' || source.username || source.password || source.hash) {
      throw new RemoteHostConnectionError('address', 'The remote carrier requires an application-relative request.')
    }
    const path = source.pathname === '/invoke' ? '/api/rove/invoke' : source.pathname === '/events' ? '/api/rove/events' : source.pathname
    const target = new URL(this.origin)
    target.pathname = path
    target.search = source.search
    const headers = new Headers(request.headers)
    for (const name of ['host', 'authorization', 'cookie', 'origin', 'referer', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest']) headers.delete(name)
    headers.set('cookie', this.#cookie)
    headers.set('origin', this.origin)
    const signal = AbortSignal.any([request.signal, this.#lifetime.signal])
    signal.throwIfAborted()
    let response: Response
    try {
      response = await fetch(target, {
        method: request.method, headers, signal, redirect: 'manual',
        ...(request.body ? { body: request.body, duplex: 'half' as const } : {}),
      })
    } catch {
      signal.throwIfAborted()
      throw new RemoteHostConnectionError('connection', 'The Rove Host connection was interrupted. Reconnect before continuing.')
    }
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel()
      throw new RemoteHostConnectionError('authentication', 'The Rove Host refused this connection. Sign in again to continue.')
    }
    if (response.status >= 300 && response.status < 400 && response.status !== 304) {
      await response.body?.cancel()
      throw new RemoteHostConnectionError('response', 'The Rove Host redirected an application request. Reconnect using its current address.')
    }
    return response
  }

  /** Detach native delivery without changing remote plugin, Agent or terminal ownership. */
  disconnect(): void { this.#lifetime.abort() }

  /** Stop only the authenticated process whose description the caller reviewed. */
  async stop(signal?: AbortSignal): Promise<void> {
    if (!this.info.stopSupported) throw new Error('This Host does not support remote shutdown.')
    const response = await this.fetch(new Request('http://rove/api/rove/stop', { method: 'POST', signal,
      headers: { 'x-rove-host-instance': this.info.instanceId } }))
    if (!response.ok) { await response.body?.cancel(); throw new Error(`The Host refused shutdown (${response.status}). Reconnect to check its current process.`) }
    const result = await response.json() as { instanceId?: unknown; stopping?: unknown }
    if (result.instanceId !== this.info.instanceId || result.stopping !== true) throw new Error('The Host did not acknowledge shutdown.')
  }
}
