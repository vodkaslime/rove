import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js'
import { createMcpFixture } from './fixtures/mcp-server.mjs'

/** External MCP HTTP service retaining SDK sessions for cancellation requests. */
export async function httpMcpFixture() {
  const authorization: Array<string | undefined> = []
  const events: Array<{ event: string; name?: string }> = []
  const sessions = new Map<string, { transport: StreamableHTTPServerTransport; close(): Promise<void> }>()
  const server = createServer((request, response) => {
    authorization.push(request.headers.authorization)
    const handle = async () => {
      let body: unknown
      if (request.method === 'POST') {
        let text = ''; for await (const chunk of request) text += chunk
        body = JSON.parse(text)
      }
      const id = request.headers['mcp-session-id']
      let session = typeof id === 'string' ? sessions.get(id) : undefined
      if (!id && isInitializeRequest(body)) {
        const mcp = createMcpFixture((entry: { event: string; name?: string }) => events.push(entry), 'http')
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: randomUUID,
          onsessioninitialized: id => { sessions.set(id, { transport, close: () => mcp.close() }) },
        })
        mcp.onclose = () => { if (transport.sessionId) sessions.delete(transport.sessionId) }
        await mcp.connect(transport)
        session = { transport, close: () => mcp.close() }
      }
      if (!session) { response.writeHead(400).end('An initialized MCP session is required'); return }
      await session.transport.handleRequest(request, response, body)
    }
    void handle().catch(error => {
      if (!response.headersSent) response.writeHead(500)
      response.end(String(error))
    })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('MCP fixture did not listen')
  return { url: `http://127.0.0.1:${address.port}/mcp`, authorization, events,
    async close() {
      await Promise.all([...sessions.values()].map(session => session.close()))
      await new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()) })
    },
  }
}
