import { markdownGfmTree, type MarkdownNode } from './markdown-links.js'
import { markdownContainerLine, markdownContainerInsertion } from './markdown-container-insertion.js'
import { tableCellSource } from './markdown-tables.js'

/** The original queued insertion must not turn a visual cell into new rows. */
export function markdownAttachmentInsertion(text: string, at: number, link: string): string {
  let cell: MarkdownNode | undefined
  const visit = (node: MarkdownNode) => {
    if (cell) return
    if (node.type === 'tableCell' && at >= node.position!.start.offset! && at <= node.position!.end.offset!) cell = node
    if (!cell) node.children?.forEach(visit)
  }
  visit(markdownGfmTree(text))
  if (cell) {
    // Keep adjacent prose and successive queued files readable without adding
    // rows or changing any authored whitespace outside the insertion.
    const start = cell.children?.[0]?.position?.start.offset, end = cell.children?.at(-1)?.position?.end.offset
    const before = start !== undefined && at > start && /\S/.test(text[at - 1]!) ? ' ' : ''
    const after = end !== undefined && at < end && /\S/.test(text[at]!) ? ' ' : ''
    return before + tableCellSource(link) + after
  }
  const container = markdownContainerLine(text, at)
  // Queued receipts map to the end of this insertion. Include its continuation
  // in the actual change, even if the surrounding source has blank lines.
  if (container) return markdownContainerInsertion({ ...container, separate: container.separate && !container.checkbox }, link, true).insert
  return (at && text[at - 1] !== '\n' ? '\n\n' : '') + link + (at < text.length && text[at] !== '\n' ? '\n\n' : '\n')
}
