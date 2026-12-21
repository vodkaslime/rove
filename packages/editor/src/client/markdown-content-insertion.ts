import { EditorState, Text, type TransactionSpec } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { fileText, normalizedSource, rawSourceOffset, replaceRawSource } from './source-text.js'
import { markdownContainerLine, markdownContainerInsertion } from '../shared/markdown-container-insertion.js'
import { markdownWebCards, markdownWebSource, type MarkdownWebDetails, type MarkdownWebTarget } from '../shared/markdown-web.js'

function requireRange(state: EditorState, from: number, to: number) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || from > to || to > state.doc.length)
    throw new Error('Invalid editor change.')
}

function continuationPosition(from: number, insert: string, following: string) {
  const inserted = normalizedSource(insert), after = normalizedSource(following)
  const trailing = /\n*$/.exec(inserted)![0].length, available = /^\n*/.exec(after)![0].length
  return from + inserted.length + Math.min(available, Math.max(0, 2 - trailing))
}

/** Prepare ordinary source through the original byte/history owner. Dialogs
 * validate their captured destination before invoking these transformations. */
export function markdownWebEdit(state: EditorState, target: MarkdownWebTarget, value: MarkdownWebDetails): TransactionSpec {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  requireRange(state, target.from, target.to)
  const source = fileText(state), from = rawSourceOffset(source, target.from), to = rawSourceOffset(source, target.to)
  const eol = /\r?\n/.exec(source)?.[0] ?? '\n', card = markdownWebSource(value).replace(/\n/g, eol)
  const prefix = from > (source.startsWith('\ufeff') ? 1 : 0) && !/(?:\r?\n){2}$/.test(source.slice(0, from)) ? /\r?\n$/.test(source.slice(0, from)) ? eol : eol + eol : ''
  const suffix = !/^(?:\r?\n){2}/.test(source.slice(to)) ? /^\r?\n/.test(source.slice(to)) ? eol : eol + eol : ''
  const container = markdownContainerLine(source, from)
  const nested = container ? markdownContainerInsertion(container, card, true, source.slice(to)) : undefined
  const insert = nested?.insert ?? prefix + card + suffix, raw = source.slice(0, from) + insert + source.slice(to)
  if (!markdownWebCards(raw).some(item => item.from === from + (nested?.contentFrom ?? prefix.length) && item.source === (nested?.content ?? card))) throw new Error('The link card changed. Open it again before applying changes.')
  if (new TextEncoder().encode(raw).length > 1024 * 1024) throw new Error('Editor content is limited to 1 MiB.')
  const before = state.doc.toString(), next = normalizedSource(raw)
  let changedFrom = 0, changedTo = before.length, changedEnd = next.length
  while (changedFrom < changedTo && changedFrom < changedEnd && before[changedFrom] === next[changedFrom]) changedFrom++
  while (changedTo > changedFrom && changedEnd > changedFrom && before[changedTo - 1] === next[changedEnd - 1]) { changedTo--; changedEnd-- }
  return { changes: { from: changedFrom, to: changedTo, insert: Text.of(next.slice(changedFrom, changedEnd).split('\n')) },
    effects: replaceRawSource.of(raw), selection: { anchor: nested ? target.from + normalizedSource((insert + source.slice(to)).slice(0, nested.position)).length : continuationPosition(target.from, insert, source.slice(to)) },
    annotations: isolateHistory.of('full'), userEvent: 'input.web' }
}

export function markdownFragmentEdit(state: EditorState, from: number, to: number, text: string, block = /[\r\n]/.test(text)): TransactionSpec {
  if (state.readOnly) throw new Error('Switch to editing to change this document.')
  requireRange(state, from, to)
  if (typeof text !== 'string' || text.includes('\0')) throw new Error('Expected UTF-8 text up to 1 MiB.')
  const raw = fileText(state), start = rawSourceOffset(raw, from), end = rawSourceOffset(raw, to), eol = /\r?\n/.exec(raw)?.[0] ?? '\n'
  const breaksBefore = /\n*$/.exec(normalizedSource(raw.slice(0, start)))![0].length + /^\n*/.exec(normalizedSource(text))![0].length
  const breaksAfter = /\n*$/.exec(normalizedSource(text))![0].length + /^\n*/.exec(normalizedSource(raw.slice(end)))![0].length
  const before = block && start > (raw.startsWith('\ufeff') ? 1 : 0) ? eol.repeat(Math.max(0, 2 - breaksBefore)) : ''
  // Leave an ordinary editable paragraph after a block fragment, including EOF
  // tables and code. Otherwise the next keystroke can corrupt its closing line.
  const after = block ? eol.repeat(Math.max(0, 2 - breaksAfter)) : ''
  const container = block ? markdownContainerLine(raw, start) : null
  const nested = container ? markdownContainerInsertion(container, text, true, raw.slice(end)) : undefined
  const insert = nested?.insert ?? before + text + after, next = raw.slice(0, start) + insert + raw.slice(end)
  if (new TextEncoder().encode(next).length > 1024 * 1024) throw new Error('Editor content is limited to 1 MiB.')
  return { changes: { from, to, insert: Text.of(normalizedSource(insert).split('\n')) }, effects: replaceRawSource.of(next),
    selection: { anchor: nested ? from + normalizedSource((insert + raw.slice(end)).slice(0, nested.position)).length : block ? continuationPosition(from, insert, raw.slice(end)) : from + normalizedSource(insert).length }, userEvent: 'input.fragment', annotations: isolateHistory.of('full') }
}
