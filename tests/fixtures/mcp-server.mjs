/** Real SDK server used by runtime and desktop MCP integration scenarios. */
import { appendFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

export function createMcpFixture(record = () => {}, label = 'fixture', beforeList = async () => {}) {
  const server = new Server({ name: 'rove-mcp-fixture', version: '1.0.0' }, { capabilities: { tools: { listChanged: true } } })
  let expanded = false
  const text = value => ({ content: [{ type: 'text', text: value }] })
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    await beforeList()
    return { tools: [
    { name: 'echo', description: 'Return the supplied text from the external service.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, outputSchema: { type: 'object', properties: { text: { type: 'string' }, label: { type: 'string' } }, required: ['text', 'label'] } },
    ...['fail', 'wait', 'catalog', 'crash', 'admin.reset', 'image', ...(expanded ? ['extra'] : [])].map(name => ({ name, description: `Fixture ${name}.`, inputSchema: { type: 'object', properties: {} } })),
    ] }
  })
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const name = request.params.name
    record({ event: 'call', name })
    switch (name) {
      case 'echo': {
        const value = { text: String(request.params.arguments.text), label }
        return { ...text(JSON.stringify(value)), structuredContent: value }
      }
      case 'fail': return { ...text('Fixture upstream failure'), isError: true }
      case 'wait':
        await new Promise(resolve => {
          if (extra.signal.aborted) resolve()
          else extra.signal.addEventListener('abort', resolve, { once: true })
        })
        record({ event: 'cancelled', name })
        return text('Cancelled at the external service')
      case 'catalog':
        expanded = true
        await server.sendToolListChanged()
        return text('Catalog expanded')
      case 'crash':
        setTimeout(() => process.exit(7), 25)
        return text('Process exiting')
      case 'admin.reset': return text('Raw dotted tool name reached the server')
      case 'extra': return text('Discovered after notification')
      case 'image': return { content: [
        { type: 'text', text: 'MCP image evidence' },
        { type: 'image', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', mimeType: 'image/png' },
      ] }
      default: throw new Error(`Unknown fixture tool: ${name}`)
    }
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const record = entry => appendFileSync(process.env.ROVE_MCP_LOG, JSON.stringify({ ...entry, pid: process.pid }) + '\n')
  record({ event: 'started', cwd: process.cwd(), ambientSecret: process.env.ROVE_MCP_TEST_SECRET ?? null, explicit: process.env.FIXTURE_TOKEN ?? null })
  process.on('exit', code => record({ event: 'exit', code }))
  await createMcpFixture(record, process.env.ROVE_MCP_LABEL, async () => {
    const gate = process.env.ROVE_MCP_READY_GATE
    if (!gate) return
    record({ event: 'discovering' })
    while (!existsSync(gate)) await delay(10)
  }).connect(new StdioServerTransport())
}
