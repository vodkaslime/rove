import type { Context } from '@deepseek-ai/cordis'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-client-connection'

/** Connection details for an explicitly started loopback Host listener. */
export interface RemoteHostAddress {
  origin: string
  /** Original Harness process-token URL. Treat it as a credential. */
  loginUrl: string
}

/**
 * Expose existing application operations through Harness's authenticated HTTP carrier.
 * The caller owns the runtime; disposing it closes the listener and its routes.
 */
export async function mountRemoteHostTransport(
  ctx: Context,
  dispatch: (request: Request) => Promise<Response>,
  port: number,
  lifecycle?: { instanceId: string; stop(): Promise<void> },
): Promise<RemoteHostAddress> {
  if (ctx.get('webServer')) throw new Error('Remote Host startup requires its own HTTP listener. Disable plugin development first.')
  let address: RemoteHostAddress | undefined
  await ctx.plugin({
    name: 'rove-remote-host-transport',
    inject: ['connection'],
    async apply(scope: Context) {
      await scope.plugin(WebServer, { host: '127.0.0.1', port })
      await scope.inject(['connection', 'webServer'], web => {
        for (const [path, method] of [['invoke', 'POST'], ['events', 'GET'], ['module-export', 'POST']] as const) {
          web.connection.fetch.register({
            path: `/api/rove/${path}`, methods: [method], requestBody: 'buffered',
            fetch: request => dispatch(new Request(new URL(`/${path}`, request.url), request)),
          })
        }
        web.effect(() => web.webServer.register({
          kind: 'exact', path: '/',
          handler(request, response) {
            if (!web.connection.authorizeIndex(request, response)) return
            response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
            response.end('Rove Host is ready.\n')
          },
        }), 'rove-remote-host: original Connection login')
        if (lifecycle) web.effect(() => web.webServer.register({
          kind: 'exact', path: '/api/rove/stop',
          handler(request, response) {
            const rejection = web.connection.requestRejection(request)
            if (rejection !== undefined) { response.writeHead(rejection, { connection: 'close' }); response.end(); return }
            if (request.method !== 'POST') { response.writeHead(405, { allow: 'POST', connection: 'close' }); response.end(); return }
            if (request.headers['x-rove-host-instance'] !== lifecycle.instanceId) { response.writeHead(409, { connection: 'close' }); response.end('The Host process changed.'); return }
            if (request.headers['transfer-encoding'] || request.headers['content-length'] && request.headers['content-length'] !== '0') {
              response.writeHead(400, { connection: 'close' }); response.end('This operation has no request body.'); return
            }
            response.once('finish', () => { void lifecycle.stop().catch(error => console.error('Remote Host shutdown:', error)) })
            response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', connection: 'close' })
            response.end(JSON.stringify({ instanceId: lifecycle.instanceId, stopping: true }))
          },
        }), 'rove-remote-host: authenticated process shutdown')
        const origin = `http://127.0.0.1:${web.webServer.port}`
        address = { origin, loginUrl: web.connection.authenticatedUrl(origin) }
      })
    },
  })
  if (!address) throw new Error('Remote Host transport did not activate')
  return address
}
