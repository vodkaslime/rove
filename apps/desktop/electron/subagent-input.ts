import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-file-upload'
import type { SubagentPromptRequest } from '@deepseek-ai/dsh-subagent'
import type { SessionPromptRequest } from '@deepseek-ai/dsh-api-session-controller/types'
import { resolvePromptFileReceipts } from '@deepseek-ai/dsh-api-session-controller/commands'
import { queueHostSubagentPrompt, steerHostSubagentPrompt } from '@deepseek-ai/dsh-subagent/internal'
import { parseTerminalContexts } from '@rove/runtime'

/** Native evidence uses the original Host adapters; Subagent owns admission and residency. */
export async function submitSubagentInput(ctx: Context, input: unknown, sessionId: unknown, delivery: unknown,
  requestId: unknown, terminalContexts: unknown, content: unknown, address: unknown, signal: AbortSignal,
): Promise<{ accepted: true }> {
  signal.throwIfAborted()
  if (typeof input !== 'string' || input.length > 32000) throw new Error('Enter a message (up to 32000 characters)')
  if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(requestId)) throw new Error('Invalid submission identity')
  const captures = parseTerminalContexts(terminalContexts)
  if (!address || typeof address !== 'object' || !('parentSessionId' in address) || !('childSessionId' in address) || !('mode' in address)) throw new Error('Invalid subagent address')
  const codec = ctx.typert.local.get('subagents/prompt')?.parameters[0]?.codec
  if (codec?.mode !== 'strict') throw new Error('Subagent prompt schema is unavailable')
  const promptCodec = ctx.typert.local.get('session/prompt')?.parameters[0]?.codec
  if (promptCodec?.mode !== 'strict') throw new Error('Prompt content schema is unavailable')
  // The parent stages ordinary file receipts. Child addressing and residency
  // still belong exclusively to the original Subagent delivery adapters.
  const prompt = promptCodec.schema.parse({ sessionId: address.parentSessionId, requestId,
    mode: delivery, content: content ?? [{ type: 'text', text: input }] }) as SessionPromptRequest
  const request = codec.schema.parse({ parentSessionId: address.parentSessionId, childSessionId: address.childSessionId,
    mode: address.mode, requestId, delivery, content: prompt.content.filter(part => part.type !== 'file') }) as SubagentPromptRequest
  if (!request.parentSessionId || !request.childSessionId || sessionId !== request.childSessionId) throw new Error('Invalid subagent address')
  if (!captures.length && !prompt.content.some(part => part.type !== 'text' || part.text.trim())) throw new Error('Enter a message or attach terminal context')
  const parent = ctx.get('agents')?.get(request.parentSessionId)
  if (!parent) throw new Error('The parent conversation is unavailable')
  const subagents = ctx.get('subagents')
  if (!subagents) throw new Error('Subagent conversations are unavailable')
  const resolved = resolvePromptFileReceipts(prompt.content, id => ctx.fileUploads.resolve(parent, id))
  const admitted = resolved.content.every(part => part.type === 'text')
    ? resolved.content.map(part => ({ type: 'text' as const, text: part.text }))
    : await ctx.attachments.admitPromptContent(resolved.content)
  signal.throwIfAborted()
  const deliver = request.delivery === 'steer' ? steerHostSubagentPrompt : queueHostSubagentPrompt
  const binding = resolved.receiptIds.length ? ctx.fileUploads.bindPrompt(parent, resolved.receiptIds, request.requestId) : undefined
  try {
    await deliver(subagents, parent, request.childSessionId, admitted,
      { kind: 'user', rpcId: request.requestId, terminalContexts: captures }, signal)
    binding?.commit()
    // The child inbox now owns durable references. Its canonical events use
    // the child's Session, so finish the parent's original staging lifetime here.
    if (binding) ctx.fileUploads.retirePrompt(parent, request.requestId)
  } finally { binding?.[Symbol.dispose]() }
  return { accepted: true }
}
