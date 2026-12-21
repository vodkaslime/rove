import { MapMode, StateEffect, StateField } from '@codemirror/state'
import type { SourceAttachment, SourceReplacement } from '../shared/source-attachments.js'
export { validateSourceAttachments, type SourceAttachment } from '../shared/source-attachments.js'

export const changeSourceAttachment = StateEffect.define<{ id: string; value?: SourceAttachment }>()
export const consumeSourceReplacement = StateEffect.define<SourceReplacement>()
export const sourceAttachments = StateField.define<readonly SourceAttachment[]>({
  create: () => [],
  update(value, transaction) {
    let next = transaction.docChanged ? value.map(item => {
      const at = item.at === null ? null : transaction.changes.mapPos(item.at, 1, MapMode.TrackDel), replace = item.replace
      if (!replace) return { ...item, at }
      const consumed = transaction.effects.some(effect => effect.is(consumeSourceReplacement)
        && effect.value.from === replace.from && effect.value.to === replace.to && effect.value.text === replace.text)
      // A second image replacement cannot become an implicit insertion after
      // another replacement consumes its captured occurrence.
      if (consumed) return { ...item, replace: undefined, at: item.image ? null : transaction.changes.mapPos(replace.to, 1) }
      if (at === null || transaction.changes.touchesRange(replace.from, replace.to)) return { ...item, replace: undefined, at: null }
      const mapped = { ...replace, from: transaction.changes.mapPos(replace.from, 1), to: transaction.changes.mapPos(replace.to, 1) }
      return transaction.newDoc.sliceString(mapped.from, mapped.to) === replace.text
        ? { ...item, at, replace: mapped } : { ...item, replace: undefined, at: null }
    }) : value
    for (const effect of transaction.effects) if (effect.is(changeSourceAttachment)) {
      // Status/receipt updates keep admission order, including durable batches.
      const existing = next.some(item => item.id === effect.value.id)
      next = effect.value.value ? existing ? next.map(item => item.id === effect.value.id ? effect.value.value! : item) : [...next, effect.value.value]
        : next.filter(item => item.id !== effect.value.id)
    }
    return next
  },
})
