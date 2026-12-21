import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { approveEscalation, validateEscalationArgs } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-user-approval'

interface InputArgs {
  id: string
  text: string
  submit: boolean
  sandbox_permissions?: string
  justification?: string
}

/** Adapt visible-shell input to Harness's existing tool, policy and approval services. */
export function registerTerminalInput(ctx: Context) {
  return ctx.tools.register(defineTool({
    name: 'terminal_input',
    description: 'Send input to a visible user terminal, retaining its current shell, environment and foreground application. Inspect terminal_sessions and terminal_screen first; input may enter an existing command line, REPL or running program. submit appends Enter. Use text "\\u0003" with submit false for Ctrl+C. A sent receipt does not mean the command finished. Visible shells are unconfined: requires Full access, or an explicit approved danger-full-access retry after a policy denial. Cancellation before sending prevents input; cancelling a later Agent turn does not stop a previously sent command.',
    parameters: {
      id: { type: 'string', required: true, description: 'Exact visible terminal ID from terminal_sessions.' },
      text: { type: 'string', required: true, description: 'Input for the current foreground application; at most 65535 characters.' },
      submit: { type: 'boolean', required: true, description: 'Append Enter after the supplied text.' },
      sandbox_permissions: { type: 'string', enum: ['danger-full-access'], description: 'One-shot retry after denial: use the existing unconfined terminal with user approval.' },
      justification: { type: 'string', description: 'Why this input needs the visible user shell; required with sandbox_permissions.' },
    },
    output: { schema: { type: 'json' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args: InputArgs, exec) {
      if (!exec.agent) throw new Error('Visible terminal input requires an Agent owner')
      if (!args.id || args.id.length > 100 || args.text.length > 65535) throw new Error('Invalid terminal input')
      validateEscalationArgs(args.sandbox_permissions, args.justification)
      if (args.sandbox_permissions !== undefined && args.sandbox_permissions !== 'danger-full-access') throw new Error('Visible terminal input requires danger-full-access')
      const owner = exec.agent
      return ctx.terminal.sendInput(args.id, args.text + (args.submit ? '\r' : ''), async () => {
        const policy = ctx.sandboxPolicy.resolve({ session: owner.session })
        if (args.sandbox_permissions !== undefined) {
          const terminal = ctx.terminal.sessionInfo(args.id)
          await approveEscalation({ requestedMode: args.sandbox_permissions, justification: `Use visible terminal "${terminal.name}" (${args.id}): ${args.justification!}`, effectiveMode: policy.mode, subject: 'terminal input' },
            { approver: ctx.get('approval'), agent: owner, toolName: 'terminal_input', callId: exec.callId, signal: exec.signal })
        } else if (policy.mode !== 'danger-full-access') {
          throw new Error(`Visible terminal input is unconfined and cannot run under ${policy.mode}. Use the ordinary Bash tool for confined execution, or retry this input with sandbox_permissions: "danger-full-access" and a justification through the original approval flow. The session permission remains unchanged.`)
        }
      }, exec.signal)
    },
    presentCall: (args: InputArgs) => ({ card: 'generic', kind: 'execute', title: 'Send input to visible terminal',
      rawInput: args.text, content: [{ type: 'text', text: `Terminal: ${args.id}\nAppend Enter: ${args.submit ? 'yes' : 'no'}\n\n${JSON.stringify(args.text)}` }] }),
    presentResult: (_args, result) => ({ card: 'generic', content: result.content }),
  }))
}
