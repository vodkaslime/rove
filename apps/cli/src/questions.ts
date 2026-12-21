import { cliTranslate } from './locale.js'
import type { Context } from '@deepseek-ai/cordis'
import type { Interface } from 'node:readline/promises'
import { stripVTControlCharacters } from 'node:util'
import type {} from '@deepseek-ai/dsh-user-questions'
import { PendingQuestion, planReviewOf } from '@deepseek-ai/dsh-client-ui-user-questions/ui/contract/slots'

interface Draft { selected: string[]; custom: string; skipped: boolean }
interface Presentation { pending: PendingQuestion; drafts: Draft[] }

/** These controls must bypass the command loop while an Agent waits for its answer. */
export const isQuestionCommand = (line: string) => /^\/questions?(?:\s|$)/.test(line.trim())

/** Render and answer Harness's original question carrier through ordinary readline input. */
export function installQuestions(ctx: Context, input: Interface, write: (text: string) => void) {
  const t = cliTranslate(ctx)
  const requests = new Map<string, Presentation>()
  let closed = false
  const show = ({ pending, drafts }: Presentation) => {
    const review = planReviewOf(pending.questions)
    const lines = [`\n${pending.key} · ${review ? t("Plan review") : t("Questions")} · ${pending.sessionId}`]
    for (const [index, question] of pending.questions.entries()) {
      const draft = drafts[index]!
      lines.push(`${index + 1}. ${question.header ? `${question.header}: ` : ''}${question.question}`)
      if (question.detail !== undefined) lines.push(question.detail)
      for (const [option, value] of (question.options ?? []).entries()) {
        lines.push(`   ${option + 1}. ${value.label}${value.description ? ` — ${value.description}` : ''}`)
      }
      if (question.multiSelect) lines.push(t("   Multiple choices allowed; custom text can supplement them."))
      lines.push(t("   Draft: {value1}", { value1: draft.skipped ? t('Skipped') : [draft.selected.join(', '), draft.custom].filter(Boolean).join(' · ') || t('Unanswered') }))
    }
    if (review) {
      lines.push(t("/question {value1} approve — {value2}", { value1: pending.key, value2: review.approve.label }))
      if (review.decline) lines.push(t("/question {value1} refuse [feedback] — {value2}", { value1: pending.key, value2: review.decline.label }))
      lines.push(t("/question {value1} discuss — dismiss the review and stay in Plan mode", { value1: pending.key }))
    } else {
      lines.push(t("/question {value1} choose QUESTION OPTION[,OPTION...]", { value1: pending.key }),
        t("/question {value1} answer QUESTION TEXT", { value1: pending.key }), t("/question {value1} skip QUESTION", { value1: pending.key }),
        t("/question {value1} submit — send all answers", { value1: pending.key }), t("/question {value1} dismiss — dismiss the request", { value1: pending.key }))
    }
    lines.push(t("/questions — show pending requests and drafts"), t("/cancel — cancel the task"), t("/quit — cancel and exit"))
    write(stripVTControlCharacters(lines.join('\n')))
  }
  const noArguments = (value: string, action: string) => { if (value) throw new Error(t("{value1} does not accept additional arguments", { value1: action })) }
  const onLine = (line: string) => {
    if (!isQuestionCommand(line)) return
    const execute = async () => {
      const match = /^\/(questions?)(?:\s+(\S+))?(?:\s+(\S+))?(?:\s+([\s\S]*))?$/.exec(line.trim())!
      const [, command, key, action, text = ''] = match
      if (command === 'questions') {
        if (action) throw new Error(t("Usage: /questions [REQUEST]"))
        if (key) {
          const item = requests.get(key)
          if (!item) throw new Error(t("This question is no longer pending."))
          show(item)
        } else if (!requests.size) write(t("No questions are pending."))
        else for (const item of requests.values()) show(item)
        return
      }
      if (!key || !action) throw new Error(t("Usage: /question REQUEST choose|answer|skip|submit|dismiss|approve|refuse|discuss; use /questions to see the exact commands"))
      const item = requests.get(key)
      if (!item) throw new Error(t("This question is no longer pending."))
      const { pending, drafts } = item
      if (action === 'dismiss' || action === 'discuss') {
        noArguments(text, action)
        await pending.cancel()
      } else if (action === 'approve' || action === 'refuse') {
        const review = planReviewOf(pending.questions)
        if (!review) throw new Error(t("This request is not a single plan review. Use the question choices instead."))
        if (action === 'approve') noArguments(text, action)
        const option = action === 'approve' ? review.approve : review.decline
        if (!option) throw new Error(t("This review has no refusal option. Use discuss to dismiss it."))
        await pending.answer({ answers: [{ id: review.id, selected: [option.label], ...(text.trim() ? { custom: text.trim() } : {}) }] })
      } else if (action === 'submit') {
        noArguments(text, action)
        const missing = drafts.findIndex(draft => !draft.skipped && !draft.selected.length && !draft.custom.trim())
        if (missing >= 0) throw new Error(t("Question {value1} needs an answer or an explicit skip.", { value1: missing + 1 }))
        // Preserve the original composer encoding: custom text replaces a single
        // choice, supplements multiple choices, and skipping retains the item ID.
        await pending.answer({ answers: pending.questions.map((question, index) => {
          const draft = drafts[index]!, custom = draft.custom.trim()
          if (draft.skipped) return { id: question.id, selected: [] }
          return { id: question.id, selected: !custom || question.multiSelect ? draft.selected : [], ...(custom ? { custom } : {}) }
        }) })
      } else if (['choose', 'answer', 'skip'].includes(action)) {
        const part = /^(\d+)(?:\s+([\s\S]*))?$/.exec(text)
        const index = part ? Number(part[1]) - 1 : -1
        const question = pending.questions[index], value = part?.[2] ?? ''
        if (!question) throw new Error(t("Choose a question number between 1 and {value1}.", { value1: pending.questions.length }))
        if (action === 'choose') {
          if (!/^\d+(?:\s*,\s*\d+)*$/.test(value)) throw new Error(t("Choose option numbers separated by commas."))
          const choices = value.split(',').map(value => Number(value.trim()) - 1)
          if (new Set(choices).size !== choices.length || choices.some(index => !question.options?.[index])) throw new Error(t("Choose each offered option at most once, using its number."))
          if (!question.multiSelect && choices.length !== 1) throw new Error(t("This question accepts one choice."))
          drafts[index] = { selected: choices.map(index => question.options![index]!.label), custom: question.multiSelect ? drafts[index]!.custom : '', skipped: false }
        } else if (action === 'answer') {
          if (!value.trim()) throw new Error(t("Enter an answer, or use skip to leave this question unanswered."))
          drafts[index] = { selected: question.multiSelect ? drafts[index]!.selected : [], custom: value.trim(), skipped: false }
        } else {
          noArguments(value, action)
          drafts[index] = { selected: [], custom: '', skipped: true }
        }
        write(t("{value1}: question {value2} updated. Use /question {value3} submit when all answers are ready.", { value1: pending.key, value2: index + 1, value3: pending.key }))
      } else throw new Error(t("Unknown question action. Use /questions to see the available controls."))
    }
    void execute().catch(error => write(error instanceof Error ? error.message : String(error)))
  }
  const onClose = () => {
    closed = true
    for (const { pending } of requests.values()) pending.delegate()
  }
  input.on('line', onLine)
  input.on('close', onClose)
  const off = ctx.on('user-questions/request', async (request, next) => {
    if (closed || !request.agent || !ctx.agent.statusFor(request.agent.id)) return next()
    const pending = new PendingQuestion(request.agent.id, request.questions, request.signal)
    const item = { pending, drafts: request.questions.map(() => ({ selected: [], custom: '', skipped: false })) }
    requests.set(pending.key, item)
    try {
      try { show(item) } catch (error) { pending.abort(error) }
      const answer = await pending.result
      write(t("{value1}: submitted.", { value1: pending.key }))
      return answer
    } catch (error) {
      if (pending.isDelegation(error)) return next()
      write(`${pending.key}: ${error instanceof Error ? error.message : String(error)}`)
      throw error
    } finally { requests.delete(pending.key) }
  })
  const dispose = () => { off(); onClose(); input.off('line', onLine); input.off('close', onClose) }
  ctx.effect(() => dispose)
  return dispose
}
