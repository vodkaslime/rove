import { createServer } from 'node:http'
import { respondCompletion } from './model-fixture.js'

export interface Question {
  id: string
  question: string
  header?: string
  options?: Array<{ label: string; description?: string }>
  multi_select?: boolean
}

/** Script tool requests through the actual model adapter; retain model-facing history. */
export async function userQuestionsFixture() {
  const pending: Array<{ name: string; arguments: object }> = []
  const requests: Array<{ messages: Array<{ role: string; content: unknown; tool_call_id?: string }>; tools?: Array<{ function: { name: string } }> }> = []
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk
    const payload = JSON.parse(body)
    requests.push(payload)
    const next = payload.tools?.length ? pending.shift() : undefined
    respondCompletion(response, { choices: [{ message: next
      ? { tool_calls: [{ id: `question-call-${requests.length}`, type: 'function', function: { name: next.name, arguments: JSON.stringify(next.arguments) } }] }
      : { content: 'The question result is recorded.' } }] })
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return {
    requests,
    endpoint: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    ask(questions: Question[]) { pending.push({ name: 'ask_user_question', arguments: { questions } }) },
    call(name: string, args: object) { pending.push({ name, arguments: args }) },
    async close() { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())) },
  }
}

export const projectQuestions: Question[] = [
  { id: 'target', header: 'Target', question: 'Where should this module run?', options: [
    { label: 'Workspace (Recommended)', description: 'Keep it with this project.' }, { label: 'Temporary' },
  ] },
  { id: 'signals', question: 'Which signals should it display?', multi_select: true, options: [{ label: 'CPU' }, { label: 'Memory' }] },
  { id: 'name', question: 'What should the module be called?' },
  { id: 'optional', question: 'Any optional constraints?' },
]
