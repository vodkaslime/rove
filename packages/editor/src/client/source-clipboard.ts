import type { EditorState } from '@codemirror/state'
import { normalizedSource, rawSource, rawSourceOffset } from './source-text.js'

/** Preserve authored separators for explicit source selections. CodeMirror
 * retains ownership of clipboard events, cut transactions and line-wise copy.
 * A drag or another output filter may supply different text; leave it alone. */
export function sourceClipboardText(text: string, state: EditorState) {
  const ranges = state.selection.ranges.filter(range => !range.empty), raw = state.field(rawSource, false)
  if (!ranges.length || raw === undefined || normalizedSource(text) !== ranges.map(range => state.doc.sliceString(range.from, range.to)).join('\n')) return text
  return ranges.map(range => raw.slice(rawSourceOffset(raw, range.from), rawSourceOffset(raw, range.to))).join(raw.includes('\r\n') ? '\r\n' : '\n')
}
