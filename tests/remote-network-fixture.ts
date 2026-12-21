import { connect, createServer, type Socket } from 'node:net'

/** A real TCP forward whose connections can disappear while the independent Host keeps running. */
export async function remoteNetworkForward(origin: string) {
  const target = new URL(origin), sockets = new Set<Socket>()
  let available = true, stalling = false
  const stalled = new Set<Socket>()
  const pendingRequests = new Set<Socket>()
  const server = createServer(downstream => {
    if (!available) {
      if (stalling) {
        sockets.add(downstream); stalled.add(downstream)
        downstream.on('error', () => downstream.destroy())
        // Consume request bytes so EOF is observable after cancellation. An
        // idle replacement connection from the HTTP pool is not a pending request.
        downstream.on('data', () => pendingRequests.add(downstream))
        downstream.once('close', () => { sockets.delete(downstream); stalled.delete(downstream); pendingRequests.delete(downstream) })
      } else downstream.destroy()
      return
    }
    const upstream = connect({ host: target.hostname, port: Number(target.port) })
    for (const socket of [downstream, upstream]) {
      sockets.add(socket)
      // The test deliberately interrupts both sides of active HTTP streams.
      socket.on('error', () => { downstream.destroy(); upstream.destroy() })
      socket.once('close', () => { sockets.delete(socket); downstream.destroy(); upstream.destroy() })
    }
    downstream.pipe(upstream).pipe(downstream)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  return {
    loginUrl(input: string) { const url = new URL(input); url.port = String(port); return url.href },
    available(value: boolean) {
      available = value; stalling = false
      for (const socket of stalled) socket.destroy()
      if (!value) for (const socket of sockets) socket.destroy()
    },
    stall() { available = false; stalling = true; for (const socket of sockets) socket.destroy() },
    // A silent outage leaves established HTTP streams open. Consume bytes
    // without forwarding them so no protocol or application call is mocked.
    // Restoring availability closes these incomplete connections.
    freeze() {
      available = false; stalling = true
      for (const socket of sockets) {
        socket.unpipe(); stalled.add(socket)
        socket.on('data', () => pendingRequests.add(socket))
        socket.once('close', () => { stalled.delete(socket); pendingRequests.delete(socket) })
        socket.resume()
      }
    },
    stalled: () => pendingRequests.size,
    async close() { available = false; for (const socket of sockets) socket.destroy(); await new Promise<void>(resolve => server.close(() => resolve())) },
  }
}
