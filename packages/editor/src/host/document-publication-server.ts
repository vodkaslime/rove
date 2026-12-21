import type { IncomingMessage, ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import type { Context } from '@deepseek-ai/cordis'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import { publicationExpired, validatePublicationSettings, type PublicationSettings, type PublicationStatus } from '../shared/document-publication.js'
import { attachmentMediaType } from '../shared/media.js'
import type { DocumentPublications } from './document-publications.js'

export type PublicationListener = (settings: PublicationSettings, handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>) => Promise<{ port: number; dispose(): Promise<void> }>
export function publicationListener(ctx: Context): PublicationListener {
  return async (settings, handler) => {
    const isolated = ctx.isolate('webServer')
    let port: number | undefined
    const fiber = isolated.plugin({ name: 'rove-reading-publication', async apply(scope: Context) {
      await scope.plugin(WebServer, { host: settings.host, port: settings.port })
      await scope.inject(['webServer'], web => {
        port = web.webServer.port
        web.effect(() => web.webServer.register({ kind: 'prefix', path: '/read', handler }))
      })
    } })
    try {
      await fiber
      if (!port) throw new Error('The reading-link server is unavailable.')
      return { port, dispose: () => fiber.dispose() }
    } catch (error) { await fiber.dispose(); throw error }
  }
}
const mime: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8' }
const policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; font-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"
export function documentServerOrigins(host: '127.0.0.1' | '0.0.0.0', port: number) {
  const addresses = ['127.0.0.1']
  if (host === '0.0.0.0') for (const network of Object.values(networkInterfaces())) for (const address of network ?? []) {
    if (address.family === 'IPv4' && !address.internal && !addresses.includes(address.address)) addresses.push(address.address)
  }
  return addresses.map(address => `http://${address}:${port}`)
}

/** Explicit module-owned listener; the original WebServer retains HTTP lifecycle.
 * Settings changes and Disable drain through one owner. Every asset request checks
 * current publication authority, including HEAD, ranges and cached archives. */
export class PublicationServer {
  private listener?: Awaited<ReturnType<PublicationListener>>
  private host?: PublicationSettings['host']
  private closed = false
  private pending: Promise<unknown> = Promise.resolve()
  private state: PublicationStatus = { running: false, origins: [] }
  constructor(private readonly mount: PublicationListener, private readonly read: DocumentPublications['read'], private readonly release: () => void) {}
  status() { return structuredClone(this.state) }
  configure(settings: PublicationSettings) {
    validatePublicationSettings(settings)
    const value = { ...settings }
    const work = this.pending.then(async () => {
      if (this.closed) return this.status()
      if (value.enabled && this.listener && this.host === value.host && (!value.port || this.listener.port === value.port)) return this.status()
      this.state = { running: false, origins: [] }
      const previous = this.listener; this.listener = undefined; await previous?.dispose(); this.release()
      if (!value.enabled || this.closed) return this.status()
      try {
        const listener = await this.mount(value, (req, res) => this.handle(req, res))
        if (this.closed) { await listener.dispose(); return this.status() }
        this.listener = listener; this.host = value.host
        this.state = { running: true, port: listener.port, origins: documentServerOrigins(value.host, listener.port) }
      } catch { this.state = { running: false, origins: [], error: 'The reading-link server could not start. Check the retained port and try again.' } }
      return this.status()
    })
    this.pending = work.catch(() => undefined); return work
  }
  async dispose() {
    this.closed = true; this.state = { running: false, origins: [] }
    await this.pending; const listener = this.listener; this.listener = undefined; await listener?.dispose(); this.release()
  }
  private async handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', policy); res.setHeader('X-Frame-Options', 'DENY')
    const end = (status: number, body = '') => { res.writeHead(status); res.end(req.method === 'HEAD' ? undefined : body) }
    if (!['GET', 'HEAD'].includes(req.method ?? '')) { res.setHeader('Allow', 'GET, HEAD'); res.setHeader('Connection', 'close'); end(405); return }
    if (this.closed || !this.state.running) { end(404); return }
    // Exact ASCII route vocabulary rejects escaped separators, queries, dot paths
    // and arbitrary filenames before reaching the original file authority.
    const match = /^\/read\/([a-f0-9-]{36})\/([\w-]{43})\/(?:(?:([a-f0-9]{64})\/(index\.html|note-[1-9]\d*\.html|site(?:-data)?\.js|site\.css|README\.txt|assets\/file-\d+(?:\.[a-z\d]{1,12})?)))?$/.exec(req.url ?? '')
    if (!match) { end(404); return }
    try {
      const value = await this.read(match[1]!, match[2]!, match[3], match[4])
      if (this.closed || !this.state.running) { end(404); return }
      if (value.redirect) { res.setHeader('Location', value.redirect); end(302); return }
      const bytes = value.bytes!, name = match[4]!, asset = name.startsWith('assets/'), extension = name.split('.').at(-1)!
      const type = asset ? attachmentMediaType(name, '') : mime[extension] ?? 'application/octet-stream'
      res.setHeader('Content-Type', type)
      // An attachment opened as a top-level page cannot become an active origin.
      if (asset) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox; frame-ancestors 'none'")
      if (type === 'application/octet-stream') res.setHeader('Content-Disposition', 'attachment; filename="' + name.split('/').at(-1) + '"')
      res.setHeader('Accept-Ranges', 'bytes')
      let from = 0, to = bytes.length - 1, status = 200
      if (req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
        if (!range || (!range[1] && !range[2])) { res.setHeader('Content-Range', `bytes */${bytes.length}`); end(416); return }
        if (!range[1]) from = Math.max(0, bytes.length - Number(range[2]))
        else { from = Number(range[1]); if (range[2]) to = Math.min(to, Number(range[2])) }
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to || from >= bytes.length) { res.setHeader('Content-Range', `bytes */${bytes.length}`); end(416); return }
        status = 206; res.setHeader('Content-Range', `bytes ${from}-${to}/${bytes.length}`)
      }
      res.setHeader('Content-Length', Math.max(0, to - from + 1)); res.writeHead(status); res.end(req.method === 'HEAD' ? undefined : bytes.subarray(from, to + 1))
    } catch { end(404, publicationExpired) }
  }
}
