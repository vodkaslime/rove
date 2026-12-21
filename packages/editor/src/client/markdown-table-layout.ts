import { markdownSourceTables } from '../shared/markdown-table-layout.js'
import { alignTableColumn, setTableColumnWeights, tableAlignment, tableColumnWeights, tableWidthWeights, type TableAlignment } from '../shared/markdown-tables.js'

/** The existing block parser understands colwidth. Add only numeric values
 * derived from the same source table, never authored HTML or a remote resource. */
export function importMarkdownTableLayout(container: HTMLElement, source: string) {
  const tables = markdownSourceTables(source), elements = [...container.querySelectorAll('table')]
  if (tables.length !== elements.length) return
  tables.forEach((table, index) => {
    const weights = tableColumnWeights(table), total = weights.reduce((a, b) => a + b, 0), element = elements[index]!
    if (element.rows[0]?.cells.length !== weights.length) return
    const pixels = weights.map(weight => Math.max(40, Math.round(weight / total * 720)))
    for (const row of element.rows) for (let column = 0; column < row.cells.length; column++) {
      const cell = row.cells[column]!, alignment = tableAlignment(table, column)
      cell.dataset.textAlignment = alignment === 'default' ? 'left' : alignment
      if (!weights.every(value => value === weights[0])) cell.setAttribute('colwidth', String(pixels[column]!))
    }
  })
}

/** Carry maintained cell properties into ordinary HTML consumers and back into
 * the original importer. Never copy arbitrary authored style text. */
export function tableHTMLAlignment(container: ParentNode) {
  for (const cell of container.querySelectorAll<HTMLElement>('td,th')) {
    const alignment = cell.dataset.textAlignment || cell.style.textAlign || cell.getAttribute('align') || 'left'
    if (['left', 'center', 'right', 'justify'].includes(alignment)) {
      cell.dataset.textAlignment = alignment; cell.style.textAlign = alignment
      if (alignment !== 'justify') cell.setAttribute('align', alignment)
    }
  }
}

/** The original parser reads colwidth from the first row. Restore it from an
 * ordinary pixel colgroup without depending on mounted geometry or layout. */
export function importHTMLTableLayout(container: ParentNode) {
  tableHTMLAlignment(container)
  for (const table of container.querySelectorAll('table')) {
    const columns = [...table.querySelectorAll<HTMLTableColElement>(':scope > colgroup > col')], cells = [...(table.rows[0]?.cells ?? [])]
    const widths = columns.map(column => {
      const value = column.style.width || column.getAttribute('width') || ''
      return /^(?:\d+(?:\.\d+)?)(?:px)?$/.test(value) && column.span === 1 ? Number.parseFloat(value) : NaN
    })
    if (!widths.length || widths.some(width => !Number.isFinite(width) || width < 1 || width > 10000) || cells.reduce((sum, cell) => sum + cell.colSpan, 0) !== widths.length) continue
    let column = 0
    for (const cell of cells) {
      cell.setAttribute('colwidth', widths.slice(column, column + cell.colSpan).map(Math.round).join(',')); column += cell.colSpan
    }
  }
}

/** Keep the maintained HTML-to-Markdown serializer; restore only its ordinary
 * delimiter weights after it drops presentation attributes. */
export function exportMarkdownTableLayout(source: string, container: HTMLElement): string {
  const tables = markdownSourceTables(source), elements = [...container.querySelectorAll('table')]
  if (tables.length !== elements.length) return source
  const changes = tables.flatMap((table, index) => {
    const columns = [...elements[index]!.querySelectorAll(':scope > colgroup > col')]
    const widths = columns.map(column => Number.parseFloat((column as HTMLElement).style.width))
    // The serializer pads delimiters to source length, including long image
    // URLs. That padding is not an authored column width. Use equal columns
    // unless the original HTML carries a complete explicit colgroup.
    const explicit = widths.length === table.columns && widths.every(value => Number.isFinite(value) && value > 0)
    return setTableColumnWeights(table, explicit ? tableWidthWeights(widths) : Array.from({ length: table.columns }, () => 3))
  })
  for (const change of changes.sort((a, b) => b.from - a.from)) source = source.slice(0, change.from) + change.insert + source.slice(change.to)
  // Width changes shift offsets. Resolve the same ordinary tables again before
  // applying alignment colons through the original table planner.
  const alignments = markdownSourceTables(source).flatMap((table, index) => {
    const rows = [...elements[index]!.rows]
    if (rows.some(row => row.cells.length !== table.columns || [...row.cells].some(cell => cell.colSpan !== 1 || cell.rowSpan !== 1))) return []
    return Array.from({ length: table.columns }, (_, column) => {
      const values = rows.map(row => row.cells[column]!.dataset.textAlignment || row.cells[column]!.style.textAlign || row.cells[column]!.getAttribute('align') || 'left')
      const value = values[0]!
      return values.every(item => item === value) && ['left', 'center', 'right'].includes(value) ? alignTableColumn(table, column, value as TableAlignment) : []
    }).flat()
  })
  for (const change of alignments.sort((a, b) => b.from - a.from)) source = source.slice(0, change.from) + change.insert + source.slice(change.to)
  return source
}
