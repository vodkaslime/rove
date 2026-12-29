import type { ServerResponse } from 'node:http'

/** Serve a scripted completion through the real OpenAI streaming wire protocol. */
export function respondCompletion(response: ServerResponse, completion: {
  choices: Array<{ message: { content?: string | null; reasoning_content?: string; tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }> } }>
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number }
}) {
  const message = completion.choices[0]!.message
  const chunk = (delta: unknown, finishReason: string | null = null) => `data: ${JSON.stringify({
    id: 'fixture-completion', object: 'chat.completion.chunk', created: 1, model: 'fixture',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`
  response.setHeader('content-type', 'text/event-stream')
  response.end(chunk({ role: 'assistant', ...(message.content ? { content: message.content } : {}),
    ...(message.reasoning_content ? { reasoning_content: message.reasoning_content } : {}),
    ...(message.tool_calls ? { tool_calls: message.tool_calls.map((call, index) => ({ index, ...call })) } : {}) })
    + chunk({}, message.tool_calls?.length ? 'tool_calls' : 'stop')
    + (completion.usage ? `data: ${JSON.stringify({ id: 'fixture-completion', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [], usage: completion.usage })}\n\n` : '')
    + 'data: [DONE]\n\n')
}
