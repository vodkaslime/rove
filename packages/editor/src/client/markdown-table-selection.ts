import { markdownTree, type MarkdownNode } from '../shared/markdown-links.js'
import { tableCellSource } from '../shared/markdown-tables.js'

/** A textarea is a view of one cell, not a second document. These boundaries
 * project its UTF-16 selection into the original source/transaction owner. */
export function tableInputOffsets(value: string): number[] {
  const offsets = [0]
  let slash = 0, size = 0
  for (let at = 0; at < value.length; at++) {
    const character = value[at]!
    size += character === '\n' ? 4 : character === '|' && slash % 2 === 0 ? 2 : 1
    slash = character === '\\' ? slash + 1 : 0
    offsets.push(size)
  }
  return offsets
}

export function tableCellInput(source: string): { value: string; offsets: number[] } {
  const breaks = new Map<number, number>()
  if (/<br\s*\/?\s*>/i.test(source)) {
    // Prefix prevents a standalone tag or list-like cell becoming block syntax.
    const visit = (node: MarkdownNode) => {
      if (node.type === 'html' && /^<br\s*\/?\s*>$/i.test(node.value ?? ''))
        breaks.set(node.position!.start.offset! - 2, node.position!.end.offset! - 2)
      node.children?.forEach(visit)
    }
    visit(markdownTree('x ' + source))
  }
  let value = ''
  const offsets = [0]
  for (let at = 0; at < source.length;) {
    const end = breaks.get(at)
    if (end !== undefined) { value += '\n'; at = end }
    else if (source[at] === '\\' && source[at + 1] === '|') { value += '|'; at += 2 }
    else { value += source[at]; at++ }
    offsets.push(at)
  }
  return { value, offsets }
}

export function tableInputPosition(offsets: readonly number[], source: number) {
  let index = 0
  while (index < offsets.length - 1 && offsets[index]! < source) index++
  return index
}

/** Retain authored break tags and escapes outside the edited text. Re-encode
 * only when a changed backslash boundary would otherwise expose a table pipe. */
export function tableCellChange(source: string, before: { value: string; offsets: number[] }, value: string) {
  let from = 0, oldEnd = before.value.length, end = value.length
  while (from < oldEnd && from < end && before.value[from] === value[from]) from++
  while (oldEnd > from && end > from && before.value[oldEnd - 1] === value[end - 1]) { oldEnd--; end-- }
  const encoded = tableCellSource(value), offsets = tableInputOffsets(value)
  const start = before.offsets[from]!, finish = before.offsets[oldEnd]!, inserted = encoded.slice(offsets[from], offsets[end])
  const next = source.slice(0, start) + inserted + source.slice(finish)
  if (tableCellSource(next) !== next) return { source: encoded, offsets }
  return { source: next, offsets: [
    ...before.offsets.slice(0, from),
    ...offsets.slice(from, end + 1).map(offset => start + offset - offsets[from]!),
    ...before.offsets.slice(oldEnd + 1).map(offset => offset + start + inserted.length - finish),
  ] }
}

