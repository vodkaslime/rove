import { EditorState, type TransactionSpec } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { documentLink } from '../shared/document-links.js'
import { markdownTechnical } from '../shared/markdown-technical.js'
import { markdownContainerLine } from '../shared/markdown-container-insertion.js'
import { libraryFileId, markdownFile } from '../shared/markdown-library.js'
import { markdownAnchors, markdownGfmTree, validateLibraryLink, type MarkdownNode } from '../shared/markdown-links.js'
import { fileText, rawSourceOffset, replaceRawSource, sourceViewOffset } from './source-text.js'
import type { PassageLink } from './passage-clipboard.js'

const unavailable = 'Place the cursor inside one paragraph or heading to copy its link.'
const ambiguous = 'This passage has an ambiguous identity. Give it a unique block ID first.'

/** Plan a current-file identity through the same parser and anchor enumeration
 * used by navigation. A chooser must never use this to rewrite another file. */
export function markdownPassageLink(state: EditorState, path: string, identify = () => 'rove-' + crypto.randomUUID()): PassageLink & { edit?: TransactionSpec } {
  if (!markdownFile(path)) throw new Error('Save this Markdown document before copying a passage link.')
  const raw = fileText(state), selection = state.selection.main
  if (state.selection.ranges.length !== 1) throw new Error(unavailable)
  const from = rawSourceOffset(raw, selection.from), to = rawSourceOffset(raw, selection.to)
  let passage: MarkdownNode | undefined
  const visit = (node: MarkdownNode) => {
    if (['code', 'inlineCode', 'html', 'definition', 'table'].includes(node.type)) return
    const start = node.position?.start.offset, end = node.position?.end.offset
    if (['paragraph', 'heading'].includes(node.type)) {
      if (start !== undefined && end !== undefined && from >= start && to <= end) passage = node
      return
    }
    node.children?.forEach(visit)
  }
  visit(markdownGfmTree(raw))
  if (!passage || markdownTechnical(raw).some(row => !row.inline && from >= row.from && to <= row.to)) throw new Error(unavailable)
  const start = passage.position!.start.offset!, end = passage.position!.end.offset!
  const anchors = markdownAnchors(raw), matching = anchors.filter(row => row.from === start && row.to >= end || row.markerFrom !== undefined && row.markerFrom >= start && row.markerTo! <= end)
  const existing = matching.find(row => row.anchor.startsWith('^')) ?? matching.find(row => row.title !== undefined)
  const plain = (node: MarkdownNode): string => node.value ?? node.alt ?? (node.children ?? []).map(plain).join('')
  const title = existing?.markerFrom !== undefined ? plain(markdownGfmTree(raw.slice(existing.from, existing.markerFrom))) : plain(passage)
  const label = title.replace(/\s+/g, ' ').trim().slice(0, 160) || path.split('/').at(-1)!
  const result = (anchor: string, edit?: TransactionSpec) => {
    const href = documentLink({ documentId: libraryFileId(path), blockId: anchor })
    validateLibraryLink({ from: path, href })
    return { label, href, ...(edit ? { edit } : {}) }
  }
  if (existing) {
    if (!existing.anchor || anchors.filter(row => row.anchor === existing.anchor).length !== 1) throw new Error(ambiguous)
    return result(existing.anchor)
  }
  if (state.readOnly) throw new Error('Switch to editing to create a passage link.')
  if (passage.type !== 'paragraph') throw new Error(unavailable)
  let id = ''
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = identify()
    if (!/^[\w-]{1,199}$/.test(candidate)) throw new Error('Invalid document link.')
    if (!anchors.some(row => row.anchor === '^' + candidate)) { id = candidate; break }
  }
  if (!id) throw new Error(ambiguous)
  const at = end - (/\s*$/.exec(raw.slice(start, end))?.[0].length ?? 0)
  // Appending after an odd literal backslash would turn it into an escape.
  // A separate marker paragraph preserves that authored character instead.
  const separate = (/\\+$/.exec(raw.slice(start, at))?.[0].length ?? 0) % 2
  const eol = /\r?\n/.exec(raw)?.[0] ?? '\n', continuation = markdownContainerLine(raw, start)?.continuation ?? ''
  const insert = separate ? eol + continuation + eol + continuation + '^' + id : ' ^' + id
  const next = raw.slice(0, at) + insert + raw.slice(at)
  const created = markdownAnchors(next).filter(row => row.anchor === '^' + id)
  if (created.length !== 1 || created[0]!.from !== start) throw new Error(unavailable)
  if (new TextEncoder().encode(next).length > 1048576) throw new Error('Editor content is limited to 1 MiB.')
  return result('^' + id, { changes: { from: sourceViewOffset(raw, at), insert: insert.replace(/\r\n/g, '\n') }, effects: replaceRawSource.of(next),
    selection: state.selection, userEvent: 'input.passage', annotations: isolateHistory.of('full') })
}
