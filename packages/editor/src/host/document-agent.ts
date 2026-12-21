import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { validateAgentRequest, validateAgentResult, type DocumentAgentRequest, type DocumentAgentResult, type DocumentAgentPoll } from '../shared/document-agent.js'

interface Pending { owner: object; root: string; request: DocumentAgentRequest; expires: number; result?: DocumentAgentResult }
/** A short-lived domain mailbox over existing Client-to-Host RPC and original Tools. */
export class DocumentAgentRequests {
  private readonly entries = new Map<string, Pending>()
  constructor(private readonly now = Date.now) {}
  private prune() { for (const [id, entry] of this.entries) if (entry.expires < this.now()) this.entries.delete(id) }
  scope(root: string) {
    const owner = {}; let live = true
    const check = (id: string) => {
      this.prune()
      const entry = this.entries.get(id)
      if (!live || !entry || entry.owner !== owner) throw new Error('This selection request expired or its editor stopped. Select the text again.')
      return entry
    }
    return {
      begin: (request: DocumentAgentRequest) => {
        this.prune(); validateAgentRequest(request)
        if (!live) throw new Error('The editor has stopped.')
        if (this.entries.has(request.id)) throw new Error('This selection request already exists.')
        if (this.entries.size >= 64) throw new Error('Finish or dismiss pending selection requests before adding more.')
        this.entries.set(request.id, { owner, root, request: structuredClone(request), expires: this.now() + 30 * 60 * 1000 })
        return { id: request.id }
      },
      poll: (id: string): DocumentAgentPoll => { const entry = check(id); return entry.result ? { phase: 'ready', result: structuredClone(entry.result) } : { phase: 'waiting' } },
      forget: (id: string) => { check(id); this.entries.delete(id); return { forgotten: true } },
      dispose: () => { live = false; for (const [id, entry] of this.entries) if (entry.owner === owner) this.entries.delete(id) },
    }
  }
  submit(value: DocumentAgentResult, sessionId: string, root: string) {
    this.prune()
    const entry = value && this.entries.get(value.requestId)
    if (!entry || entry.root !== root || entry.request.sessionId !== sessionId) throw new Error('This selection request expired or does not belong to this conversation.')
    validateAgentResult(entry.request, value)
    if (entry.result && JSON.stringify(entry.result) !== JSON.stringify(value)) throw new Error('This selection request already has a response.')
    entry.result = structuredClone(value)
    return { requestId: value.requestId, status: 'ready-for-editor-review', applied: false }
  }
}
export function registerDocumentAgentTool(ctx: Context, requests: DocumentAgentRequests) {
  return ctx.tools.register(defineTool({
    name: 'document_selection_result',
    description: 'Return a requested editor selection rewrite, translation, summary or explanation for user review. Only use a requestId supplied by an explicit editor selection request in this conversation. This tool never changes a document or file. Send every selected part ID exactly once for edits, or no replacements for an explanation.',
    parameters: {
      requestId: { type: 'string', required: true, description: 'Exact editor selection request ID.' },
      summary: { type: 'string', required: true, description: 'Brief human-readable description, up to 1000 characters.' },
      replacements: { type: 'array', required: true, description: 'Replacements, one for each original part ID: plain text for native documents, authored Markdown for an explicit Markdown source request. Empty for explain.', items: { type: 'object', additionalProperties: false, properties: { id: { type: 'string', required: true }, text: { type: 'string', required: true } } } },
      explanation: { type: 'string', required: true, description: 'Explanation text for an explain action; otherwise empty or a brief optional note.' },
    },
    output: { schema: { type: 'json' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      if (!exec.agent?.session.header.cwd) throw new Error('A document selection response requires its conversation owner.')
      return requests.submit(args, exec.agent.id, exec.agent.session.header.cwd)
    },
    presentCall: args => ({ card: 'generic', kind: 'other', title: 'Suggest document changes', content: [{ type: 'text', text: args.summary }] }),
    presentResult: (_args, result) => ({ card: 'generic', content: result.content }),
  }))
}
