import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { TLSSocket } from 'node:tls'
import type { Context } from '@deepseek-ai/cordis'
import WebServer, { type Config as WebServerConfig } from '@deepseek-ai/dsh-host-webserver'
import { documentAccessDenied, documentResourceDenied } from '../shared/document-access.js'
import { documentCollaborationErrors } from '../shared/document-collaboration.js'
import type { LiveTextIdentity, LiveTextRequest } from '../shared/live-text.js'
import type { LiveBlockRequest } from '../shared/live-blocks.js'
import type { DocumentRepository } from './documents.js'

type Access = ReturnType<DocumentRepository['accessScope']>
type Guest = ReturnType<Access['guest']>
interface Session {
  guest: Guest; secretHash: Buffer; grantId: string; path: string; kind: 'native' | 'markdown';
  seen: number; active: number;
}
const maxBody = 2 * 1024 * 1024 + 65536
const hash = (value: string) => createHash('sha256').update(value).digest()
class HttpFailure extends Error { constructor(readonly status: number) { super('Invalid document request.') } }

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []; let size = 0
    const finish = (error?: Error, value?: Record<string, unknown>) => {
      clearTimeout(timer); req.off('data', data); req.off('end', end); req.off('error', fail); req.off('aborted', abort)
      if (error) {
        // An aborted incoming stream can emit its error after `aborted`.
        // Keep a listener until the request closes, even after rejecting intake.
        const ignore = () => {}; req.on('error', ignore); req.once('close', () => req.off('error', ignore))
        req.resume(); reject(error)
      } else resolve(value!)
    }
    const data = (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBody) finish(new HttpFailure(413))
      else chunks.push(chunk)
    }
    const end = () => {
      try {
        const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
        finish(undefined, value)
      } catch { finish(new HttpFailure(400)) }
    }
    const fail = () => finish(new HttpFailure(400)), abort = () => finish(new HttpFailure(400))
    const timer = setTimeout(() => finish(new HttpFailure(408)), 15000); timer.unref()
    req.on('data', data); req.once('end', end); req.once('error', fail); req.once('aborted', abort)
  })
}

/** A document-only carrier. Original scopes own authorization, editor protocol,
 * saving and draining. This owns bounded connection lifetimes, not a new runtime.
 * No workspace routes, attachment paths or static application are registered. */
export class DocumentCollaborationServer {
  private readonly sessions = new Map<string, Session>()
  private readonly pending = new Set<Promise<void>>()
  private readonly retiring = new Set<Promise<void>>()
  private readonly intakes = new Set<AbortController>()
  private readonly timer: ReturnType<typeof setInterval>
  private closed = false
  constructor(private readonly access: Pick<Access, 'guest'>, private readonly now = Date.now) {
    this.timer = setInterval(() => { void this.sweep() }, 15000); this.timer.unref()
  }
  private retire(id: string) {
    const session = this.sessions.get(id)
    if (!session) return Promise.resolve()
    this.sessions.delete(id)
    const work = session.guest.dispose(); this.retiring.add(work)
    void work.finally(() => this.retiring.delete(work)).catch(() => {})
    return work
  }
  private async sweep() {
    await Promise.allSettled([...this.sessions].filter(([, session]) => !session.active && session.seen < this.now() - 120000).map(([id]) => this.retire(id)))
  }
  async dispose() {
    this.closed = true; clearInterval(this.timer)
    for (const controller of this.intakes) controller.abort()
    await Promise.allSettled([...this.pending])
    await Promise.allSettled([...this.sessions.keys()].map(id => this.retire(id)))
    await Promise.allSettled([...this.retiring])
  }
  handle = (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox")
    if (this.closed || this.pending.size >= 32) {
      res.setHeader('Connection', 'close'); res.writeHead(this.closed ? 503 : 429); res.end(); return Promise.resolve()
    }
    const work = this.request(req, res); this.pending.add(work)
    void work.finally(() => this.pending.delete(work)).catch(() => {})
    return work
  }
  private async upload(req: IncomingMessage, session: Session) {
    const nameHeader = req.headers['x-rove-file-name'], type = req.headers['x-rove-media-type'], length = req.headers['content-length']
    if (typeof nameHeader !== 'string' || typeof type !== 'string' || !length || !/^\d+$/.test(length) || Number(length) > 256 * 1024 * 1024) throw new HttpFailure(400)
    let name: string
    try { name = decodeURIComponent(nameHeader) } catch { throw new HttpFailure(400) }
    const controller = new AbortController(), cancel = () => controller.abort()
    this.intakes.add(controller)
    let idle: ReturnType<typeof setTimeout>
    const received = () => { clearTimeout(idle); idle = setTimeout(cancel, 15000); idle.unref() }
    received()
    const total = setTimeout(cancel, 10 * 60000); total.unref()
    const destroy = () => req.destroy()
    controller.signal.addEventListener('abort', destroy, { once: true })
    req.once('aborted', cancel); req.on('error', cancel)
    // Observe chunks only inside the original backpressured iterator. A data
    // listener here would switch the request to flowing before admission.
    const stream = async function* () { for await (const chunk of req) { received(); yield chunk as Buffer } }
    try { return await session.guest.upload({ name, bytes: Number(length), mediaType: type }, stream(), controller.signal) }
    finally {
      clearTimeout(idle!); clearTimeout(total); req.off('aborted', cancel); req.off('error', cancel)
      controller.signal.removeEventListener('abort', destroy); this.intakes.delete(controller)
    }
  }
  private async request(req: IncomingMessage, res: ServerResponse) {
    let session: Session | undefined, sessionId: string | undefined
    const respond = (status: number, value?: unknown) => {
      if (res.destroyed || res.writableEnded) return
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      if (status >= 400) res.setHeader('Connection', 'close')
      res.writeHead(status); res.end(value === undefined ? undefined : JSON.stringify(value))
    }
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new HttpFailure(405) }
      // No credential in URLs or cookies; no CORS/preflight grant. Browser
      // requests must come from this origin and carry the explicit bearer.
      const origin = req.headers.origin
      const scheme = req.socket instanceof TLSSocket && req.socket.encrypted ? 'https://' : 'http://'
      if (req.headers['sec-fetch-site'] === 'cross-site' || origin !== undefined && origin !== scheme + req.headers.host) throw new HttpFailure(403)
      const route = /^\/collaborate\/(open|([a-f0-9-]{36})\/(open|close|resources\/(?:list|read|upload)|(?:text|blocks)\/(?:join|exchange|leave)))$/.exec(req.url ?? '')
      if (!route) throw new HttpFailure(404)
      const authorization = req.headers.authorization
      if (!authorization || !/^Bearer [a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(authorization)) throw new HttpFailure(401)
      const uploading = route[3] === 'resources/upload'
      if (!(uploading ? req.headers['content-type'] === 'application/octet-stream' : /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) || req.headers['content-encoding']) throw new HttpFailure(415)
      if (req.headers['content-length'] && (!/^\d+$/.test(req.headers['content-length']) || Number(req.headers['content-length']) > (uploading ? 256 * 1024 * 1024 : maxBody))) throw new HttpFailure(413)
      const token = authorization.slice(7), secretHash = hash(token)
      await this.sweep()
      if (route[2]) {
        sessionId = route[2]; const found = this.sessions.get(sessionId)
        if (!found || !timingSafeEqual(found.secretHash, secretHash)) throw new HttpFailure(401)
        // Authenticated close must still cancel a session whose media/live
        // requests occupy every slot. The global request bound still applies.
        if (found.active >= 4 && route[3] !== 'close') throw new HttpFailure(429)
        session = found; session.active++
      }
      const input = uploading ? {} : await body(req)
      if (this.closed) throw new HttpFailure(503)
      let value: unknown
      if (route[1] === 'open') {
        if (Object.keys(input).length) throw new HttpFailure(400)
        const guest = this.access.guest(token)
        try {
          const opened = await guest.open()
          if (this.closed) throw new HttpFailure(503)
          if (this.sessions.size >= 64 || [...this.sessions.values()].filter(row => row.grantId === opened.grant.id).length >= 4) throw new HttpFailure(429)
          sessionId = randomUUID()
          session = { guest, secretHash, grantId: opened.grant.id, path: opened.record.path, kind: opened.kind, seen: this.now(), active: 1 }
          this.sessions.set(sessionId, session)
          value = { session: sessionId, ...opened }
        } catch (error) { await guest.dispose(); throw error }
      } else if (route[3] === 'open') {
        if (Object.keys(input).length) throw new HttpFailure(400)
        value = await session!.guest.open()
      } else if (route[3] === 'close') {
        if (Object.keys(input).length) throw new HttpFailure(400)
        await this.retire(sessionId!); value = null
      } else if (route[3] === 'resources/list') {
        if (Object.keys(input).length) throw new HttpFailure(400)
        value = await session!.guest.resources()
      } else if (route[3] === 'resources/read') {
        if (Object.keys(input).some(key => !['id', 'offset', 'length'].includes(key)) || typeof input.id !== 'string' || !/^[a-f0-9]{64}$/.test(input.id)) throw new HttpFailure(400)
        value = await session!.guest.resource(input.id, input.offset as number, input.length as number)
      } else if (uploading) {
        value = await this.upload(req, session!)
      } else {
        const [kind, method] = route[3]!.split('/')
        if ((kind === 'text') !== (session!.kind === 'markdown')) throw new HttpFailure(400)
        const access = kind === 'text' ? session!.guest.text : await session!.guest.blocks()
        if (method === 'join') {
          if (Object.keys(input).some(key => !['fileVersion', 'role'].includes(key)) || typeof input.fileVersion !== 'string' || !['read', 'write'].includes(input.role as string)) throw new HttpFailure(400)
          value = await access.join(session!.path, input.fileVersion, input.role as 'read' | 'write')
        } else if (method === 'leave') {
          await access.leave(input as unknown as LiveTextIdentity); value = null
        } else value = kind === 'text' ? await session!.guest.text.exchange(input as unknown as LiveTextRequest)
          : await (await session!.guest.blocks()).exchange(input as unknown as LiveBlockRequest)
      }
      if (this.closed) throw new HttpFailure(503)
      if (res.destroyed && route[1] === 'open') await this.retire(sessionId!)
      respond(200, { ok: true, value })
    } catch (error) {
      if (error instanceof HttpFailure) respond(error.status)
      else {
        const message = error instanceof Error && documentCollaborationErrors.has(error.message) ? error.message : documentAccessDenied
        if (message === documentAccessDenied && sessionId && session) await this.retire(sessionId)
        respond(message === documentAccessDenied || message === documentResourceDenied ? 403 : 409, { ok: false, message })
      }
    } finally { if (session) { session.active--; session.seen = this.now() } }
  }
}

/** Explicit isolated listener; the original WebServer owns sockets and routes.
 * The module must dispose this listener and its access scope together. */
export async function mountDocumentCollaboration(ctx: Context, access: Pick<Access, 'guest'>, settings: Pick<WebServerConfig, 'host' | 'port' | 'tls'>, now = Date.now, presentation?: Awaited<ReturnType<typeof import('./document-recipient-server.js').documentRecipientPresentation>>) {
  const server = new DocumentCollaborationServer(access, now), isolated = ctx.isolate('webServer')
  let port: number | undefined
  const fiber = isolated.plugin({ name: 'rove-document-collaboration', async apply(scope: Context) {
    scope.effect(() => () => server.dispose())
    await scope.plugin(WebServer, settings)
    await scope.inject(['webServer'], web => {
      port = web.webServer.port
      web.effect(() => web.webServer.register({ kind: 'prefix', path: '/collaborate', handler: server.handle }))
      if (presentation) web.effect(() => web.webServer.register({ kind: 'prefix', path: '/share', handler: presentation }))
    })
  } })
  try {
    await fiber
    if (!port) throw new Error('The document collaboration server is unavailable.')
    return { port, dispose: async () => { await server.dispose(); await fiber.dispose() } }
  } catch (error) { await server.dispose(); await fiber.dispose(); throw error }
}
