import { withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import { useCallback, useSyncExternalStore } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-approval/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'

/** The original approval panel owns decisions; this app seat shows its exact logged operation. */
export function installApprovalDetails(ctx: Context) {
  const { commandOf } = ctx.chatPresentation
  ctx.slots.inject('conversation.approval.detail', () => ctx.slots.register({ name: 'conversation.approval.detail', priority: -10 },
    withLocale(ctx, function ApprovalDetails({ sessionId, callId }: PropsRuntime<'conversation.approval.detail'>) {
      const source = ctx.sessions.binding(sessionId)!.eventSource
      const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source])
      const snapshot = useCallback(() => source.getSnapshot(), [source])
      const events = useSyncExternalStore(subscribe, snapshot)
      const entry = [...events.entries].reverse().find(row => row.event.type === 'tool/call' && row.event.data.callId === callId)
      if (!entry || entry.event.type !== 'tool/call') return null
      const raw = entry.event.data.arguments
      const command = commandOf({ callId, argsRaw: raw })
      if (command !== undefined) return <pre className="approval-operation">{command}</pre>
      try {
        const args = JSON.parse(raw) as Record<string, unknown>
        if (typeof args.file_path === 'string') return <>
          <strong>{args.file_path}</strong>
          {typeof args.content === 'string' && <pre className="approval-operation">{args.content}</pre>}
          {typeof args.old_string === 'string' && <pre className="approval-operation">{args.old_string}</pre>}
          {typeof args.new_string === 'string' && <pre className="approval-operation">{args.new_string}</pre>}
        </>
        return <pre className="approval-operation">{JSON.stringify(args, null, 2)}</pre>
      } catch { return <pre className="approval-operation">{raw}</pre> }
    })))
}
