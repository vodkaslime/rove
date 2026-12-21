import { ChangeSet, StateEffect, StateField, Text, type EditorState, type Extension, type Transaction } from '@codemirror/state'
import { invertedEffects } from '@codemirror/commands'
import { diff } from '@codemirror/merge'

export const normalizedSource = (text: string) => text.replace(/\r\n/g, '\n')
export function rawSourceOffset(text: string, position: number) {
  let offset = 0
  for (let index = 0; index < position; index++) offset += text[offset] === '\r' && text[offset + 1] === '\n' ? 2 : 1
  return offset
}
export const sourceViewOffset = (text: string, position: number) => normalizedSource(text.slice(0, position)).length
export const replaceRawSource = StateEffect.define<string>()
const restoreRawSource = StateEffect.define<{ expected: string; text: string }>()

/** CodeMirror offsets are LF-normalized; unchanged file slices retain their exact bytes. */
export function changeRawSource(raw: string, changes: ChangeSet, eol: string): string {
  let cursor = 0, position = 0, end = 0
  const locate = (offset: number) => {
    while (position < offset) { cursor += raw[cursor] === '\r' && raw[cursor + 1] === '\n' ? 2 : 1; position++ }
    return cursor
  }
  const parts: string[] = []
  changes.iterChanges((from, to, _nextFrom, _nextTo, inserted) => {
    parts.push(raw.slice(end, locate(from)), inserted.toString().replace(/\n/g, eol)); end = locate(to)
  })
  parts.push(raw.slice(end)); return parts.join('')
}
function updatedRaw(value: string, transaction: Transaction) {
  const replacement = transaction.effects.find(effect => effect.is(replaceRawSource))
  if (replacement && normalizedSource(replacement.value) === transaction.newDoc.toString()) return replacement.value
  let restored = value, matched = false
  // History groups inverse effects newest first. Only an intact raw chain may
  // restore exact old bytes; outside newline-only changes invalidate that chain.
  for (const effect of transaction.effects) if (effect.is(restoreRawSource)) {
    if (effect.value.expected !== restored) { matched = false; break }
    restored = effect.value.text; matched = true
  }
  if (matched && normalizedSource(restored) === transaction.newDoc.toString()) return restored
  // A peer change invalidates the whole-source equality above, but must not
  // turn an undone LF deletion into CRLF. Rebase exact byte restoration with
  // CodeMirror, and accept it only when it agrees with the original history's
  // independently mapped visible result. Ordinary outside replacements never
  // enter this history-only path.
  if (transaction.isUserEvent('undo') || transaction.isUserEvent('redo')) {
    restored = value
    const changes = (before: string, after: string) => ChangeSet.of(diff(before, after, { scanLimit: 4096 }).map(range => ({
      from: range.fromA, to: range.toA, insert: Text.of(after.slice(range.fromB, range.toB).split('\n')),
    })), before.length)
    let rebased = false
    for (const effect of transaction.effects) if (effect.is(restoreRawSource)) {
      const inverse = changes(effect.value.expected, effect.value.text), peer = changes(effect.value.expected, restored)
      restored = inverse.map(peer).apply(Text.of(restored.split('\n'))).toString(); rebased = true
    }
    if (rebased && normalizedSource(restored) === transaction.newDoc.toString()) return restored
  }
  if (!transaction.docChanged) return value
  return value.includes('\r\n') ? changeRawSource(value, transaction.changes, '\r\n') : transaction.newDoc.toString()
}
export const rawSource = StateField.define<string>({
  create: state => state.doc.toString(),
  update: updatedRaw,
})
export function sourceText(text: string): Extension {
  return [rawSource.init(() => text), invertedEffects.of(transaction => {
    if (!transaction.docChanged && !transaction.effects.some(effect => effect.is(replaceRawSource) || effect.is(restoreRawSource))) return []
    const before = transaction.startState.field(rawSource)
    return [restoreRawSource.of({ expected: updatedRaw(before, transaction), text: before })]
  })]
}
export const fileText = (state: EditorState) => state.field(rawSource)

const sourceSizes = new WeakMap<Text, number>()
const encoder = new TextEncoder()

/** CodeMirror shares immutable text branches. Count UTF-8 only in changed
 * leaves; branch boundaries are line breaks, never split surrogate pairs. */
export function sourceByteLength(doc: Text): number {
  const cached = sourceSizes.get(doc)
  if (cached !== undefined) return cached
  const size = doc.children
    ? doc.children.reduce((sum, child) => sum + sourceByteLength(child), doc.children.length - 1)
    : encoder.encode(doc.toString()).length
  sourceSizes.set(doc, size)
  return size
}

/** Raw source differs from its normalized tree only by the extra CR in CRLF. */
export const fileByteLength = (state: EditorState) => sourceByteLength(state.doc) + fileText(state).length - state.doc.length
