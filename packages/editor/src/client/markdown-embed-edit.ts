import { type EditorState, type TransactionSpec } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { markdownLinkTarget, markdownLinkTransaction, type MarkdownLinkTarget, type MarkdownLinkValue } from './markdown-link-edit.js'
import { markdownFragmentEdit } from './markdown-content-insertion.js'
import { fileText } from './source-text.js'
import { documentEmbedHref } from '../shared/markdown-links.js'
import { markdownContainerLine } from '../shared/markdown-container-insertion.js'
import { validSourceReplacement, type SourceReplacement } from '../shared/source-attachments.js'

const changed = 'The embedded reference changed. Open it again before applying changes.'
const invalid = 'Place the cursor on an empty line or in a document embed.'
export interface MarkdownEmbedTarget extends MarkdownLinkTarget { replacement?: SourceReplacement }

/** The original link grammar owns labels, Wiki syntax and occurrence edits.
 * Only document embeds are admitted; insertion uses original block boundaries. */
export function markdownEmbedTarget(state: EditorState, at?: number, replace?: SourceReplacement): MarkdownEmbedTarget {
  const source = state.doc.toString()
  if (replace && (!validSourceReplacement(replace, source.length) || source.slice(replace.from, replace.to) !== replace.text)) throw new Error(changed)
  // The slash receipt includes permitted indentation and trailing spaces. Parse
  // its actual prose range, but consume the complete receipt on successful insert.
  const selected = replace ? { anchor: replace.from + /^ */.exec(replace.text)![0].length, head: replace.to - / *$/.exec(replace.text)![0].length }
    : at === undefined ? state.selection : { anchor: at }
  const targetState = state.update({ selection: selected, filter: false }).state
  let target: MarkdownLinkTarget
  try { target = markdownLinkTarget(targetState, true) } catch { throw new Error(invalid) }
  if (!target.existing) {
    const line = state.doc.lineAt(target.from), before = line.text.slice(0, target.from - line.from), after = line.text.slice(target.to - line.from)
    if (state.doc.lineAt(target.to).number !== line.number || after.trim()
      || (!replace && target.from !== target.to) || (!replace && line.text.trim())
      || before.trim() && !markdownContainerLine(source, target.from)) throw new Error(invalid)
    return { ...target, label: '', ...(replace ? { replacement: replace } : {}) }
  }
  return target
}

export function markdownEmbedEdit(state: EditorState, target: MarkdownEmbedTarget, value: MarkdownLinkValue): TransactionSpec {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  if (!target.embed) throw new Error(changed)
  const { replacement, ...linkTarget } = target
  if (replacement && (!validSourceReplacement(replacement, state.doc.length) || state.doc.sliceString(replacement.from, replacement.to) !== replacement.text)) throw new Error(changed)
  // Widget forms capture an occurrence even when the primary caret is elsewhere.
  const selected = state.update({ selection: { anchor: target.from, head: target.to }, filter: false }).state
  const current = markdownLinkTarget(selected, true)
  if (JSON.stringify({ ...current, ...(!current.existing ? { label: '' } : {}) }) !== JSON.stringify(linkTarget)) throw new Error(changed)
  if (value.remove) {
    if (!target.existing) throw new Error(invalid)
    return { changes: { from: target.from, to: target.to, insert: '' }, selection: { anchor: target.from },
      annotations: isolateHistory.of('full'), userEvent: 'input.embed' }
  }
  const href = value.href.trim()
  if (!href || !documentEmbedHref(href, value.wiki)) throw new Error('Choose a local document or passage to embed.')
  const spec = markdownLinkTransaction(selected, current, value), transaction = selected.update(spec)
  if (new TextEncoder().encode(fileText(transaction.state)).length > 1024 * 1024) throw new Error('Editor content is limited to 1 MiB.')
  if (target.existing) return spec
  const end = transaction.changes.mapPos(target.to, 1), syntax = transaction.state.doc.sliceString(target.from, end)
  return markdownFragmentEdit(state, replacement?.from ?? target.from, replacement?.to ?? target.to, syntax, true)
}
