import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionFace } from '@deepseek-ai/dsh-api-session-controller/client'
import type { DraftAttachmentId, RoveConversationCarrier } from '@deepseek-ai/dsh-client-ui-conversation/ui/contract/input'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TerminalContext } from '@rove/runtime'
import { useSyncExternalStore } from 'react'
import { parseTerminalContexts } from '../../../runtime/src/terminal-capture.js'
import { TerminalContextCard } from './TerminalContextCard.js'
import { friendlyErrorText } from '../../../../apps/desktop/renderer/src/friendly-error.js'

/** Native evidence and transport only; the original Conversation owns drafts, editor and queue. */
export function installTerminalCaptures(ctx: Context) {
  const t = ctx.locale.bind('rove')
  let active = true
  const captures = new Map<DraftAttachmentId, { owner: SessionId; capture: TerminalContext }>()
  const parseSavedCapture = (id: DraftAttachmentId, data: unknown) => {
    try {
      const capture = parseTerminalContexts([data])[0]!
      if (capture.captureId !== id) throw new Error('Capture identity does not match its draft')
      return capture
    } catch (error) {
      throw new Error(`Saved terminal attachment draft is damaged: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const carrier: RoveConversationCarrier = {
    validateAttachment(id, data) { parseSavedCapture(id, data) },
    restoreAttachment(sessionId, id, data) {
      if (!active) return false
      const capture = parseSavedCapture(id, data)
      captures.set(id, { owner: sessionId, capture })
      return true
    },
    fileUploadSession(sessionId) {
      const binding = ctx.sessions.binding(sessionId)
      if (!binding) throw new Error(t('This conversation is no longer open'))
      const subagent = binding.session.getSnapshot().subagent
      if (!subagent) return sessionId
      if (subagent.address.mode === 'one-shot') throw new Error(t('One-shot subagent records cannot accept files'))
      if (!subagent.parentAvailable) throw new Error(t('The parent conversation is unavailable'))
      return subagent.address.parentSessionId
    },
    hasAttachment: id => captures.has(id),
    releaseAttachment: id => { captures.delete(id) },
    checkCommand(ids) {
      if (ids.some(id => captures.has(id))) throw new Error(t('Remove terminal captures before running a command'))
    },
    async send(session, text, ids, mode, signal, admit) {
      signal.throwIfAborted()
      const subagent = session.getSnapshot().subagent
      if (subagent?.address.mode === 'one-shot') throw new Error(t('One-shot subagent records cannot accept terminal context'))
      if (subagent?.parentAvailable === false) throw new Error(t('The parent conversation is unavailable'))
      if (ids.some(id => captures.has(id) && captures.get(id)!.owner !== session.sessionId)) throw new Error(t('Terminal context belongs to another conversation'))
      const attached = ids.flatMap(id => captures.has(id) ? [captures.get(id)!.capture] : [])
      let submission: ReturnType<SessionFace['beginSubmission']> | undefined
      const native = new Proxy(session, { get(target, key) {
        if (key === 'beginSubmission') return (input: Parameters<SessionFace['beginSubmission']>[0]) => submission = target.beginSubmission(input)
        if (key === 'prompt') return async (...[content, delivery, abort, requestId]: Parameters<SessionFace['prompt']>) => {
          if (subagent && attached.length === 0 && !content.some(part => part.type === 'file')) {
            return target.prompt(content, delivery, abort, requestId)
          }
          try {
            abort?.throwIfAborted()
            await ctx.conversation.markDraftSubmission(ids.filter(id => captures.has(id)), requestId!, text)
            const result = await window.rove.agent.submit(text, target.sessionId, delivery, requestId!, attached, content, subagent?.address)
            if (result.local) submission?.abandon()
            return { ok: true as const, value: { accepted: true as const } }
          } catch (error) { submission?.abandon(); throw error }
        }
        const value = Reflect.get(target, key, target)
        return typeof value === 'function' ? value.bind(target) : value
      } })
      const result = await admit(native, ids.filter(id => !captures.has(id)))
      if (result.kind === 'success') for (const id of ids) {
        if (captures.delete(id)) ctx.conversation.releaseSavedDraft(id)
      }
      return result
    },
  }
  ctx.provide('roveConversation', carrier)
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({ name: 'conversation.hero.brand.mark' },
    withLocale(ctx, () => <span className="eyebrow">ROVE</span>)))
  ctx.effect(() => () => {
    active = false
    for (const owner of new Set([...captures.values()].map(item => item.owner))) {
      const binding = ctx.sessions.binding(owner)
      const conversation = ctx.get('conversation')
      if (!binding || !conversation) continue
      const input = conversation.input.for(binding.ctx)
      input.pruneAttachments(input.state.getSnapshot().attachmentIds.filter(id => !captures.has(id)))
    }
    captures.clear()
  })
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock', id: 'rove-terminal-captures', order: 100,
  }, withLocale(ctx, function TerminalDrafts({ sessionId, useInput, useSession }: PropsRuntime<'conversation.input.dock'>) {
  const { t, locale } = useI18n()
    const input = useInput(state => state)
    const running = useSession(state => state.running)
    const persistence = useSyncExternalStore(ctx.conversation.draftStatus.subscribe, ctx.conversation.draftStatus.getSnapshot)[sessionId]
    const attached = input.attachmentIds.flatMap(id => captures.has(id) ? [captures.get(id)!.capture] : [])
    const remove = (id: string) => {
      const binding = ctx.sessions.binding(sessionId)
      if (binding && ctx.conversation.input.for(binding.ctx).removeAttachment(id as DraftAttachmentId)) {
        captures.delete(id as DraftAttachmentId)
        ctx.conversation.releaseSavedDraft(id as DraftAttachmentId)
      }
    }
    return <>
      {persistence?.error && <div role="alert" className="attachment-draft-error">
        <p>{friendlyErrorText(persistence.error, t)}</p>
        <details><summary>{t("Error details")}</summary><pre>{persistence.error}</pre></details>
        <div className="attachment-draft-actions">
          <button onClick={() => { void ctx.conversation.retryDrafts(sessionId).catch(() => {}) }}>{t("Retry attachment storage")}</button>
          {persistence.error.includes('damaged') && <button onClick={() => { void ctx.conversation.discardDamagedDrafts(sessionId).catch(error => {
            const binding = ctx.sessions.binding(sessionId)
            if (binding) ctx.conversation.input.for(binding.ctx).notify('error', error instanceof Error ? error.message : String(error))
          }) }}>{t("Discard damaged saved attachments")}</button>}
        </div>
      </div>}
      {persistence && !persistence.error && (input.attachmentIds.length > 0 || persistence.restoring) && <p role="status" className="attachment-draft-status">
        {persistence?.restoring ? t("Restoring attachments…") : persistence?.saving ? t("Saving attachments…") : t("Attachments saved on this device")}
      </p>}
      {!running && input.queue.some(row => row.placement === 'queued') && <p className="empty-state">{t("Queued messages are retained. Send a message to resume.")}</p>}
      {attached.length > 0 && <div className="terminal-context-drafts" aria-label={t("Attached terminal context")}>
        <p>{t("Terminal captures · {count}/4 · Sent with your next message", { count: attached.length })}</p>
        {attached.map(capture => <TerminalContextCard key={capture.captureId} capture={capture} onRemove={() => remove(capture.captureId)} />)}
      </div>}
    </>
  })))
  return {
    attach(sessionId: string, capture: TerminalContext) {
      if (!active) throw new Error(t('Terminal attachments are unavailable'))
      const binding = ctx.sessions.binding(sessionId as SessionId)
      if (!binding) throw new Error(t('This conversation is no longer open'))
      const subagent = binding.session.getSnapshot().subagent
      if (subagent?.address.mode === 'one-shot') throw new Error(t('One-shot subagent records cannot accept terminal context'))
      if (subagent?.parentAvailable === false) throw new Error(t('The parent conversation is unavailable'))
      const input = ctx.conversation.input.for(binding.ctx)
      if (input.state.getSnapshot().attachmentIds.filter(id => captures.has(id)).length >= 4) throw new Error(t('Remove a capture before attaching another (maximum four)'))
      const id = capture.captureId as DraftAttachmentId
      captures.set(id, { owner: binding.sessionId, capture })
      if (!input.addAttachments([id])) {
        captures.delete(id)
        throw new Error(t('Wait for the current input action before attaching terminal context'))
      }
      ctx.conversation.saveNativeDraft(binding.sessionId, id, capture)
    },
  }
}
