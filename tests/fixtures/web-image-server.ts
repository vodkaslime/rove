import { createServer, request as forwardRequest } from 'node:http'
import { connect, type Socket } from 'node:net'
import { clipboardPng } from './document-clipboard-image.js'

/** Real HTTP bytes through an explicit local forward proxy; no public fixture dependency. */
export async function webImageServer() {
  const bytes = clipboardPng([30, 90, 220]), sockets = new Set<Socket>()
  const requests: { url: string; headers: Record<string, string | string[] | undefined> }[] = []
  const slow = new Set<import('node:http').ServerResponse>()
  const failed = new Set<string>()
  let available = true
  const track = (socket: Socket) => { if (sockets.has(socket)) return; sockets.add(socket); socket.on('error', () => {}); socket.once('close', () => sockets.delete(socket)) }
  const origin = createServer((request, response) => {
    const url = new URL(request.url!, 'http://images.example')
    requests.push({ url: url.href, headers: request.headers })
    if (!available || failed.has(url.pathname)) { response.writeHead(503); response.end(); return }
    if (url.pathname === '/slow') { slow.add(response); response.on('close', () => slow.delete(response)); return }
    if (url.pathname === '/redirect' || url.pathname === '/cross' || url.pathname === '/loop') {
      response.writeHead(302, { location: url.pathname === '/redirect' ? '/picture.png' : url.pathname === '/cross' ? 'http://other.example/picture.png' : '/loop' }); response.end(); return
    }
    if (url.pathname === '/html') { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<h1>Not an image</h1>'); return }
    if (url.pathname === '/large') { response.writeHead(200, { 'content-type': 'image/png', 'content-length': 9 * 1024 * 1024 }); response.end(); return }
    if (url.pathname === '/stream-large') { response.writeHead(200, { 'content-type': 'image/png' }); response.end(Buffer.alloc(8 * 1024 * 1024 + 1)); return }
    response.writeHead(url.pathname === '/partial' ? 206 : 200, { 'content-type': 'image/png' })
    response.end(url.pathname === '/corrupt' ? Buffer.from('broken image') : bytes)
  })
  origin.on('connection', track)
  await new Promise<void>(resolve => origin.listen(0, '127.0.0.1', resolve))
  const port = (origin.address() as { port: number }).port
  const proxy = createServer((request, response) => {
    const url = new URL(request.url!, 'http://invalid.example')
    if (url.origin !== 'http://images.example') { response.writeHead(403); response.end(); return }
    const upstream = forwardRequest({ host: '127.0.0.1', port, path: url.pathname + url.search, headers: request.headers }, incoming => {
      response.writeHead(incoming.statusCode!, incoming.headers); response.flushHeaders(); incoming.pipe(response)
      incoming.on('aborted', () => response.destroy())
    })
    upstream.on('socket', track); upstream.on('error', () => response.destroy())
    response.on('close', () => upstream.destroy()); request.pipe(upstream)
  })
  proxy.on('connection', track)
  proxy.on('connect', (request, client, head) => {
    if (request.url !== 'images.example:80') { client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
    const upstream = connect({ host: '127.0.0.1', port }, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      client.pipe(upstream); upstream.pipe(client)
    })
    track(upstream); client.on('close', () => upstream.destroy()); upstream.on('close', () => client.destroy())
  })
  await new Promise<void>(resolve => proxy.listen(0, '127.0.0.1', resolve))
  return { bytes, requests, proxy: 'http://127.0.0.1:' + (proxy.address() as { port: number }).port,
    available(value: boolean) { available = value }, pending: () => slow.size,
    fail(path: string, value: boolean) { if (value) failed.add(path); else failed.delete(path) },
    releaseSlow() { for (const response of slow) { response.writeHead(200, { 'content-type': 'image/png' }); response.end(bytes) }; slow.clear() },
    async close() { for (const socket of sockets) socket.destroy(); await Promise.all([origin, proxy].map(server => new Promise<void>(resolve => server.close(() => resolve())))) },
  }
}
