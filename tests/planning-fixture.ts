import { createServer, type ServerResponse } from 'node:http'
import { respondCompletion } from './model-fixture.js'

export interface PlanningRequest {
  messages: Array<{ role: string; content?: unknown; tool_call_id?: string; tool_calls?: Array<{ function: { name: string; arguments: string } }> }>
  tools?: Array<{ function: { name: string } }>
}

export function planningReply(response: ServerResponse, text = 'Planning step finished.') {
  respondCompletion(response, { choices: [{ message: { content: text } }] })
}

export function planningTool(response: ServerResponse, name: string, args: object, reasoning?: string) {
  const id = `planning-${crypto.randomUUID()}`
  respondCompletion(response, { choices: [{ message: { ...(reasoning ? { reasoning_content: reasoning } : {}), tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] })
  return id
}

/** Keep scripted tool decisions separate from the original compaction model call. */
export function planningCompaction(body: PlanningRequest, response: ServerResponse): boolean {
  if (!JSON.stringify(body.messages.at(-1)).includes('acting as a compaction engine')) return false
  planningReply(response, 'The user is inspecting live plugin APIs and creating a workspace capability. Continue the current task using the latest request and exact tool results. Previously inspected capabilities remain discoverable through the original inspection tools.')
  return true
}

/** Real model transport with explicit scripted decisions; held responses test human controls. */
export async function planningFixture() {
  const requests: PlanningRequest[] = []
  const allRequests: PlanningRequest[] = []
  let respond = (_body: PlanningRequest, response: ServerResponse) => planningReply(response)
  const server = createServer(async (request, response) => {
    let text = ''; for await (const chunk of request) text += chunk
    const body = JSON.parse(text) as PlanningRequest
    allRequests.push(body)
    if (body.tools?.length) { requests.push(body); respond(body, response) }
    else planningReply(response)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return {
    requests,
    allRequests,
    endpoint: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    respond(next: typeof respond) { respond = next },
    call(name: string, args: object) {
      let called = false
      respond = (_body, response) => {
        if (called) planningReply(response)
        else { called = true; planningTool(response, name, args) }
      }
    },
    async close() { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())) },
  }
}

export const reviewPlan = '# Workspace monitor\n\nRead the existing terminal output, create a monitoring module, then verify updates and stop cleanup.'
