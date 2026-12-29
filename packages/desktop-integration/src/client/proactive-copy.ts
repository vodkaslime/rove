import type { Translate } from '@rove/runtime/i18n'
import { proactiveEvidence } from '@rove/runtime/proactive-prompt'

/** Translation function shape shared by the proactive conversation surfaces. */
export type ProactiveTranslator = Translate

/** Convert an internal event summary into a short, user-facing description. */
export function formatProactiveSummary(
  summary: unknown,
  t: ProactiveTranslator,
  type?: unknown,
): string {
  const value = typeof summary === 'string' ? summary.trim() : ''
  const eventType = typeof type === 'string' ? type : ''

  const command = value.match(/^(?:Visible shell command failed|Command failed):\s*(.+)$/i)?.[1]?.trim()
  if (command) return t('Command failed: {command}', { command })
  if (eventType === 'mail.provider-failed' || /^Mail provider request failed:/i.test(value)) {
    return t('Mail connection failed')
  }
  if (eventType === 'editor.save-failed' || eventType === 'editor.sync-failed') {
    return t('Editor could not save the document')
  }
  if (eventType === 'editor.document-conflict') return t('Document has conflicting changes')
  if (eventType === 'memo.reminder-due') return t('A memo reminder is due')
  if (eventType === 'media.playback-failed') return t('Media could not start')
  return value || t('A module reported an issue')
}

/** Strip the wire-only lines from an observation before it is shown in chat. */
export function visibleProactiveDetail(content: string, fallback: string): string {
  const lines = proactiveEvidence(content).split(/\r?\n/).filter(line => {
    const trimmed = line.trim()
    return trimmed !== ''
      && !trimmed.startsWith('[Rove proactive event]')
      && !/^Event ID:\s*/i.test(trimmed)
      && !/^Source:\s*/i.test(trimmed)
      && !/^Severity:\s*/i.test(trimmed)
      && !/^Workspace:\s*/i.test(trimmed)
      && !/^Context:\s*/i.test(trimmed)
      && !/^Treat this as an observation\./i.test(trimmed)
  })
  return lines.map(line => line.replace(/^Detail:\s*/i, '')).join('\n').trim() || fallback
}
