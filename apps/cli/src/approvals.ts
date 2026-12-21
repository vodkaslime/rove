import { cliTranslate } from './locale.js'
import type { Context } from '@deepseek-ai/cordis'
import type { Interface } from 'node:readline/promises'
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'

/** A readline answerer for Harness's original scoped approval waterfall. */
export function installApprovals(ctx: Context, input: Interface, write: (text: string) => void) {
  const t = cliTranslate(ctx)
  const pending = new Map<string, (outcome: ApprovalOutcome) => void>()
  let nextId = 0
  let closed = false
  const onLine = (line: string) => {
    const match = /^\/(allow|reject) (approval-\d+)$/.exec(line.trim())
    if (!match) return
    const answer = pending.get(match[2]!)
    if (!answer) { write(t("This approval is no longer pending.")); return }
    answer(match[1] === 'allow' ? 'allowed-once' : 'rejected')
  }
  const onClose = () => {
    closed = true
    for (const finish of [...pending.values()]) finish('unavailable')
  }
  input.on('line', onLine)
  input.on('close', onClose)
  const off = ctx.on('approval/request', (request, next) => {
    if (closed || !ctx.agent.statusFor(request.agent.id)) return next()
    if (request.signal?.aborted) return Promise.resolve('cancelled')
    const id = `approval-${++nextId}`
    return new Promise<ApprovalOutcome>(resolve => {
      const cancel = () => finish('cancelled')
      const finish = (outcome: ApprovalOutcome) => {
        if (!pending.delete(id)) return
        request.signal?.removeEventListener('abort', cancel)
        write(`${id}: ${outcome}`)
        resolve(outcome)
      }
      pending.set(id, finish)
      request.signal?.addEventListener('abort', cancel, { once: true })
      const call = [...request.agent.session.snapshotEvents()].reverse().find(event => event.type === 'tool/call' && event.data.callId === request.callId)
      write(t("\n{value1} · {value2} · {value3}\n{value4}{value5}\n/allow {value6} — allow once\n/reject {value7} — reject\n/cancel — cancel the task", { value1: id, value2: request.toolName, value3: request.agent.id, value4: request.reason ?? t('This operation requires approval.'), value5: call?.type === 'tool/call' ? `\n${call.data.arguments}` : '', value6: id, value7: id }))
    })
  })
  return () => { off(); onClose(); input.off('line', onLine); input.off('close', onClose) }
}
