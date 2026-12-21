import { markdownGfmTree, type MarkdownNode } from './markdown-links.js'
import { readMarkdownTable, type MarkdownTable, type TableSpan } from './markdown-tables.js'

/** Use the same GFM grammar when carrying widths into disposable rich views. */
export function markdownSourceTables(source: string): MarkdownTable[] {
  const result: MarkdownTable[] = []
  const span = (node: MarkdownNode): TableSpan => ({ from: node.position!.start.offset!, to: node.position!.end.offset! })
  const visit = (node: MarkdownNode) => {
    if (node.type === 'table') {
      const rows = node.children!.map(span), header = rows[0]!, lineStart = source.lastIndexOf('\n', header.from - 1) + 1
      const delimiterStart = source.indexOf('\n', header.to) + 1, end = source.indexOf('\n', delimiterStart)
      if (delimiterStart > 0) {
        const table = readMarkdownTable(source, [header, { from: delimiterStart + header.from - lineStart, to: end < 0 ? source.length : end }, ...rows.slice(1)])
        if (table) result.push(table)
      }
      return
    }
    node.children?.forEach(visit)
  }
  visit(markdownGfmTree(source)); return result
}
