/** Offsets address the LF-normalized source buffer. Edits never serialize the
 * surrounding document; the existing source-text field retains original EOLs. */
export interface TableSpan { from: number; to: number }
export interface MarkdownTableCell extends TableSpan { contentFrom: number; contentTo: number; text: string; raw: string }
export interface MarkdownTableRow extends TableSpan { lineFrom: number; prefix: string; raw: string; leading: boolean; trailing: boolean; cells: MarkdownTableCell[] }
export interface MarkdownTable extends TableSpan { raw: string; rows: MarkdownTableRow[]; columns: number }
export interface TableEdit extends TableSpan { insert: string }
export type TableAlignment = 'default' | 'left' | 'center' | 'right'

/** Delimiter dash lengths are relative column weights, remaining ordinary GFM. */
export function tableColumnWeights(table: MarkdownTable): number[] {
  return Array.from({ length: table.columns }, (_, column) => table.rows[1]!.cells[column]?.text.replace(/:/g, '').length || 3)
}

/** Keep source reasonably compact while retaining approximately one-percent
 * precision. Each column keeps at least three delimiter dashes. */
export function tableWidthWeights(widths: readonly number[]): number[] {
  if (!widths.length || widths.some(width => !Number.isFinite(width) || width <= 0)) return []
  const total = Math.max(100, widths.length * 6), sum = widths.reduce((a, b) => a + b, 0)
  const result = widths.map(width => Math.max(3, Math.round(width / sum * total)))
  return result
}

export function setTableColumnWeights(table: MarkdownTable, widths: readonly number[]): TableEdit[] {
  if (widths.length !== table.columns || widths.some(width => !Number.isSafeInteger(width) || width < 3 || width > 10000)) return []
  const delimiter = table.rows[1]!, cells = expandedCells(delimiter, table.columns, true)
  const changes: TableEdit[] = []
  widths.forEach((width, column) => {
    const cell = delimiter.cells[column], alignment = tableAlignment(table, column)
    const insert = (alignment === 'left' || alignment === 'center' ? ':' : '') + '-'.repeat(width) + (alignment === 'right' || alignment === 'center' ? ':' : '')
    if (cell) { if (cell.text !== insert) changes.push({ from: cell.contentFrom, to: cell.contentTo, insert }) }
    cells[column] = cell ? cell.raw.slice(0, cell.contentFrom - cell.from) + insert + cell.raw.slice(cell.contentTo - cell.from) : ' ' + insert + ' '
  })
  if (delimiter.cells.length < table.columns) {
    const header = table.rows[0]!
    return [{ from: header.from, to: header.to, insert: renderRow(header, expandedCells(header, table.columns, false)) }, { from: delimiter.from, to: delimiter.to, insert: renderRow(delimiter, cells) }]
  }
  return changes
}

export function resizeTableColumn(table: MarkdownTable, column: number, percent: number): TableEdit[] {
  if (table.columns < 2 || column < 0 || column >= table.columns || !Number.isFinite(percent) || percent <= 0 || percent >= 100) return []
  const weights = tableColumnWeights(table), rest = weights.reduce((a, b, index) => a + (index === column ? 0 : b), 0)
  return setTableColumnWeights(table, tableWidthWeights(weights.map((weight, index) => index === column ? percent : weight / rest * (100 - percent))))
}

function row(source: string, span: TableSpan): MarkdownTableRow {
  const raw = source.slice(span.from, span.to), pipes: number[] = []
  let slash = 0
  for (let at = 0; at < raw.length; at++) {
    if (raw[at] === '|' && slash % 2 === 0) pipes.push(at)
    slash = raw[at] === '\\' ? slash + 1 : 0
  }
  const leading = pipes.length > 0 && !raw.slice(0, pipes[0]).trim(), trailing = pipes.length > 0 && !raw.slice(pipes.at(-1)! + 1).trim()
  const bounds = [-1, ...pipes, raw.length], cells: MarkdownTableCell[] = []
  for (let index = leading ? 1 : 0; index < bounds.length - 1 - (trailing ? 1 : 0); index++) {
    const from = span.from + bounds[index]! + 1, to = span.from + bounds[index + 1]!, raw = source.slice(from, to)
    const start = /^\s*/.exec(raw)![0].length, end = raw.trimEnd().length
    cells.push({ from, to, contentFrom: from + start, contentTo: from + Math.max(start, end), text: raw.trim(), raw })
  }
  const lineFrom = source.lastIndexOf('\n', span.from - 1) + 1
  return { ...span, lineFrom, prefix: source.slice(lineFrom, span.from), raw, leading, trailing, cells }
}

/** Spans come from the maintained GFM parser, excluding fences and HTML. */
export function readMarkdownTable(source: string, spans: TableSpan[]): MarkdownTable | undefined {
  if (spans.length < 2) return
  const rows = spans.map(span => row(source, span)), header = rows[0]!, delimiter = rows[1]!
  if (!header.cells.length || delimiter.cells.length !== header.cells.length || delimiter.cells.some(cell => !/^:?-+:?$/.test(cell.text))) return
  const from = header.lineFrom, to = rows.at(-1)!.to
  return { from, to, raw: source.slice(from, to), rows, columns: Math.max(...rows.map(row => row.cells.length)) }
}
export function tableAlignment(table: MarkdownTable, column: number): TableAlignment {
  const text = table.rows[1]!.cells[column]?.text ?? ''
  return text.startsWith(':') ? text.endsWith(':') ? 'center' : 'left' : text.endsWith(':') ? 'right' : 'default'
}
export function tableCellSource(value: string): string {
  let slash = 0, result = ''
  for (const character of value.replace(/\r?\n/g, '<br>')) {
    if (character === '|' && slash % 2 === 0) result += '\\'
    result += character; slash = character === '\\' ? slash + 1 : 0
  }
  return result
}
function renderRow(row: MarkdownTableRow, cells: string[]) {
  const start = row.leading ? row.raw.slice(0, row.cells[0]!.from - row.from) : ''
  const end = row.trailing ? row.raw.slice(row.cells.at(-1)!.to - row.from) : cells.length === 1 && !row.leading ? '|' : ''
  return start + cells.join('|') + end
}
function expandedCells(row: MarkdownTableRow, columns: number, delimiter: boolean) {
  return Array.from({ length: Math.max(columns, row.cells.length) }, (_, index) => row.cells[index]?.raw ?? (delimiter ? ' --- ' : ' '))
}
export function editTableCell(table: MarkdownTable, rowIndex: number, column: number, value: string): TableEdit[] {
  const row = table.rows[rowIndex], cell = row?.cells[column], insert = tableCellSource(value)
  if (!row || rowIndex === 1 || column < 0 || column >= table.columns) return []
  if (cell) return cell.text === insert ? [] : [{ from: cell.contentFrom, to: cell.contentTo, insert }]
  const cells = expandedCells(row, column + 1, false); cells[column] = ' ' + insert + ' '
  const edits = [{ from: row.from, to: row.to, insert: renderRow(row, cells) }]
  if (rowIndex === 0) { const delimiter = table.rows[1]!; edits.push({ from: delimiter.from, to: delimiter.to, insert: renderRow(delimiter, expandedCells(delimiter, cells.length, true)) }) }
  return edits
}
export function alignTableColumn(table: MarkdownTable, column: number, alignment: TableAlignment): TableEdit[] {
  const row = table.rows[1]!, cell = row.cells[column]
  if (column < 0 || column >= table.columns) return []
  const dashes = cell?.text.replace(/:/g, '') ?? '---', insert = (alignment === 'left' || alignment === 'center' ? ':' : '') + dashes + (alignment === 'right' || alignment === 'center' ? ':' : '')
  if (!cell) {
    const header = table.rows[0]!, cells = expandedCells(row, table.columns, true); cells[column] = ' ' + insert + ' '
    return [{ from: header.from, to: header.to, insert: renderRow(header, expandedCells(header, table.columns, false)) }, { from: row.from, to: row.to, insert: renderRow(row, cells) }]
  }
  return [{ from: cell.contentFrom, to: cell.contentTo, insert }]
}
export function tableColumn(table: MarkdownTable, column: number, operation: 'before' | 'after' | 'delete' | 'left' | 'right'): TableEdit[] {
  if (column < 0 || column >= table.columns || operation === 'delete' && table.columns === 1) return []
  const target = column + (operation === 'left' ? -1 : 1)
  if ((operation === 'left' || operation === 'right') && (target < 0 || target >= table.columns)) return []
  return table.rows.map((row, index) => {
    const cells = expandedCells(row, table.columns, index === 1)
    if (operation === 'before' || operation === 'after') cells.splice(column + (operation === 'after' ? 1 : 0), 0, index === 1 ? ' --- ' : ' ')
    else if (operation === 'delete') cells.splice(column, 1)
    else [cells[column], cells[target]] = [cells[target]!, cells[column]!]
    return { from: row.from, to: row.to, insert: renderRow(row, cells) }
  })
}
export function tableRow(table: MarkdownTable, rowIndex: number, operation: 'before' | 'after' | 'delete' | 'up' | 'down'): TableEdit[] {
  const row = table.rows[rowIndex]
  if (!row || rowIndex === 1 || operation === 'delete' && rowIndex === 0) return []
  if (operation === 'up' || operation === 'down') {
    const other = table.rows[rowIndex + (operation === 'up' ? -1 : 1)]
    if (rowIndex < 2 || !other || rowIndex === 2 && operation === 'up') return []
    return [{ from: row.from, to: row.to, insert: other.raw }, { from: other.from, to: other.to, insert: row.raw }].sort((a, b) => a.from - b.from)
  }
  if (operation === 'delete') return [{ from: table.rows[rowIndex - 1]!.to, to: row.to, insert: '' }]
  const model = table.rows[2] ?? table.rows[1]!, text = model.prefix + renderRow(model, Array.from({ length: table.columns }, () => ' '))
  const at = rowIndex === 0 ? table.rows[1]!.to : operation === 'before' ? table.rows[rowIndex - 1]!.to : row.to
  return [{ from: at, to: at, insert: '\n' + text }]
}

/** A paste is one undoable source change. Existing cell bytes and unrelated rows
 * remain unchanged; new columns/rows are explicit consequences of the matrix. */
export function pasteTableCells(table: MarkdownTable, rowIndex: number, column: number, matrix: string[][]): TableEdit[] {
  if (rowIndex === 1 || !table.rows[rowIndex] || column < 0 || column >= table.columns || !matrix.length || matrix.length > 100 || matrix.some(row => !row.length || row.length > 100)) return []
  const visualRow = rowIndex === 0 ? 0 : rowIndex - 1, columns = Math.max(table.columns, column + Math.max(...matrix.map(row => row.length)))
  const count = Math.max(table.rows.length, visualRow + matrix.length + 1), changes: TableEdit[] = [], added: string[] = []
  for (let index = 0; index < count; index++) {
    const original = table.rows[index], model = original ?? table.rows.at(-1)!, cells = original ? expandedCells(original, columns, index === 1) : Array.from({ length: columns }, () => ' ')
    const incoming = index === 1 ? undefined : matrix[(index === 0 ? 0 : index - 1) - visualRow]
    incoming?.forEach((value, offset) => { const old = cells[column + offset]!, padding = /^(\s*)(.*?)(\s*)$/.exec(old)!; cells[column + offset] = padding[1] + tableCellSource(value) + padding[3] })
    const text = renderRow(model, cells)
    if (!original) added.push(model.prefix + text)
    else if (original.raw !== text) changes.push({ from: original.from, to: original.to, insert: text })
  }
  if (added.length) changes.push({ from: table.to, to: table.to, insert: '\n' + added.join('\n') })
  return changes
}
