import type { EditorController, EditorSnapshot } from './controller.js'
import { markdownTransferRange, markdownTransferSelection } from '../shared/markdown-source-transfer.js'
import { rawSourceOffset } from './source-text.js'

export interface MarkdownTransferTarget { format: 'markdown'; documentId: string; path: string; version: string; text: string; range: { from: number; to: number }; expanded?: boolean; check(): void }

function checkMarkdownSelection(editor: EditorController, expected: EditorSnapshot, slot?: number) {
  const current = slot === undefined ? editor.getSnapshot() : editor.getPaneSnapshot(slot)
  if (!current.active || current.reading || current.instanceId !== expected.instanceId || current.documentId !== expected.documentId || current.revision !== expected.revision
    || current.path !== expected.path || current.from !== expected.from || current.to !== expected.to || current.conflict || current.language !== 'markdown')
    throw new Error('The document changed. Preview the transfer again.')
}

/** Drag start is synchronous. Defer file preparation until an admitted drop,
 * retaining the exact selection rather than adopting a later editor snapshot. */
export function captureMarkdownTransfer(editor: EditorController, slot?: number) {
  const expected = slot === undefined ? editor.getSnapshot() : editor.getPaneSnapshot(slot)
  checkMarkdownSelection(editor, expected, slot)
  if (expected.busy) throw new Error('Wait for the current document operation.')
  if (!expected.path || expected.from === expected.to) throw new Error('Select content to transfer to another document.')
  return { path: expected.path, selection: expected, check: () => checkMarkdownSelection(editor, expected, slot), prepare: () => markdownTransferTarget(editor, expected, slot) }
}

/** Selection offsets belong to CodeMirror's LF view; the transfer journal must
 * address the original raw file, including mixed line endings and its BOM. */
export async function markdownTransferTarget(editor: EditorController, expected: EditorSnapshot, slot?: number): Promise<MarkdownTransferTarget> {
  const checkSelection = () => checkMarkdownSelection(editor, expected, slot)
  checkSelection()
  const context = await editor.prepareTransferFile(expected, slot); checkSelection()
  const from = rawSourceOffset(context.text, expected.from), to = rawSourceOffset(context.text, expected.to)
  if (from === to) throw new Error('Select content to transfer to another document.')
  const range = markdownTransferSelection(context.text, { from, to })
  markdownTransferRange(context.text, range)
  return { format: 'markdown', documentId: expected.documentId, path: context.path, version: context.version, text: context.text, range, expanded: from > range.from || to < range.to,
    check() { checkSelection(); const current = editor.transferFile(expected, slot); if (current.version !== context.version || current.text !== context.text) throw new Error('The document changed. Preview the transfer again.') } }
}
