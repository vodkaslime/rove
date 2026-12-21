import type { DocumentBlock } from './document.js'

export const columnGroupType = 'roveColumns'
export const columnType = 'roveColumn'
export const columnTypes = [columnGroupType, columnType]
export const columnWidth = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(100, Math.max(.05, value)) : 1
export const columnGap = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.min(64, Math.max(8, value)) : 24
const paragraph = (): DocumentBlock => ({ id: crypto.randomUUID(), type: 'paragraph', content: [] })
export const emptyColumn = (): DocumentBlock => ({ id: crypto.randomUUID(), type: columnType, props: { width: 1 }, children: [paragraph()] })

export function createColumns(blocks: DocumentBlock[], count = 2): DocumentBlock {
  if (![2, 3, 4].includes(count)) throw new Error('Choose two, three or four columns.')
  const size = Math.max(1, Math.ceil(blocks.length / count))
  return { id: crypto.randomUUID(), type: columnGroupType, props: { gap: 24 }, children: Array.from({ length: count }, (_, index) => ({
    ...emptyColumn(), children: blocks.slice(index * size, (index + 1) * size).length ? structuredClone(blocks.slice(index * size, (index + 1) * size)) : [paragraph()],
  })) }
}

export function columnSiblings(blocks: DocumentBlock[], ids: Set<string>): DocumentBlock[] {
  const visit = (rows: DocumentBlock[]): DocumentBlock[] | undefined => {
    const selected = rows.filter(row => ids.has(row.id))
    if (selected.length === ids.size && selected.length) {
      const first = rows.indexOf(selected[0]!)
      if (rows.slice(first, first + selected.length).some(row => !ids.has(row.id))) throw new Error('Choose adjacent blocks at the same level to arrange in columns.')
      if (selected.some(row => row.type === columnType)) throw new Error('Use the column layout controls to arrange entire columns.')
      return selected
    }
    for (const row of rows) { const found = visit(row.children ?? []); if (found) return found }
  }
  const found = visit(blocks)
  if (!found) throw new Error('Choose adjacent blocks at the same level to arrange in columns.')
  return found
}

export function findColumnGroup(blocks: DocumentBlock[], columnId: string): DocumentBlock | undefined {
  for (const block of blocks) {
    if (block.type === columnGroupType && block.children?.some(child => child.id === columnId)) return block
    const found = findColumnGroup(block.children ?? [], columnId)
    if (found) return found
  }
}

/** Markdown has no column layout. Preserve reading order and every child. */
export function stackColumns(blocks: DocumentBlock[]): DocumentBlock[] {
  return blocks.flatMap(block => columnTypes.includes(block.type) ? stackColumns(block.children ?? []) : [{ ...block, ...(block.children ? { children: stackColumns(block.children) } : {}) }])
}
