import type { DocumentBlock, Json } from './document.js'

/** Ordinary GFM has column alignment, but no cell spans or per-cell alignment. */
export function tableMarkdownLoss(block: DocumentBlock): boolean {
  if (block.type !== 'table' || !block.content || Array.isArray(block.content) || typeof block.content !== 'object' || !Array.isArray(block.content.rows)) return false
  const rows = block.content.rows.flatMap(row => row && typeof row === 'object' && !Array.isArray(row) && Array.isArray(row.cells) ? [row.cells] : [])
  const props = (cell: Json) => cell && !Array.isArray(cell) && typeof cell === 'object' && cell.props && !Array.isArray(cell.props) && typeof cell.props === 'object' ? cell.props : {}
  if (rows.some(row => row.some(cell => Number(props(cell).colspan ?? 1) > 1 || Number(props(cell).rowspan ?? 1) > 1 || props(cell).textAlignment === 'justify'))) return true
  return (rows[0] ?? []).some((cell, column) => rows.some(row => (props(row[column] ?? null).textAlignment || 'left') !== (props(cell).textAlignment || 'left')))
}
