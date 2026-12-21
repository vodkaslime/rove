import { GFM, parser } from '@lezer/markdown'
import { markdownLineStart } from './markdown-indentation.js'

const grammar = parser.configure(GFM)
type SyntaxNode = ReturnType<typeof grammar.parse>['topNode']
const width = (value: string, initial = 0) => [...value].reduce((at, char) => char === '\t' ? at + 4 - at % 4 : at + 1, initial)
export interface MarkdownContainerLine { continuation: string; eol: string; separate: boolean; checkbox: boolean }

/** Read indentation only after the maintained grammar identifies every parent.
 * Completion supplies its incremental tree; explicit insertions parse once, with
 * a harmless content sentinel so an empty final line still has its containers. */
export function markdownContainerLine(source: string, at: number, node?: SyntaxNode): MarkdownContainerLine | null {
  node ??= grammar.parse(source.slice(0, at) + 'x' + source.slice(at)).resolveInner(at, 1)
  const parents: SyntaxNode[] = []
  for (let current: SyntaxNode | null = node; current; current = current.parent)
    if (current.name === 'ListItem' || current.name === 'Blockquote') parents.unshift(current)
  if (!parents.length) return null
  const beginning = markdownLineStart(source, at), leading = source.slice(beginning, at)
  let used = 0, continuation = '', checkbox = false
  for (const parent of parents) {
    if (parent.name === 'Blockquote') {
      const quote = /^[ ]{0,3}>[\t ]?/.exec(leading.slice(used))?.[0]
      if (!quote) return null // Lazy continuations cannot host a new nested block.
      used += quote.length; continuation += quote
    } else {
      const marker = parent.getChild('ListMark')
      if (!marker) return null
      const markerLine = markdownLineStart(source, marker.from)
      const syntax = /^([-+*]|\d{1,9}[.)])[\t ]+/.exec(source.slice(marker.from))?.[0]
      if (!syntax) return null
      if (marker.from >= beginning) {
        const indent = source.slice(beginning + used, marker.from)
        if (!/^[ ]{0,3}$/.test(indent) || marker.from + syntax.length > at) return null
        const start = width(leading.slice(0, used)), end = width(indent + syntax, start)
        continuation += ' '.repeat(end - start); used = marker.from + syntax.length - beginning
      } else {
        const indent = width(source.slice(markerLine, marker.from + syntax.length)) - width(source.slice(markerLine, marker.from))
        const start = width(leading.slice(0, used)); let column = start
        while (used < leading.length && column < start + indent && /[\t ]/.test(leading[used]!)) {
          const char = leading[used++]!; continuation += char; column = width(char, column)
        }
        if (column < start + indent) return null
      }
    }
  }
  let tail = leading.slice(used)
  // A checkbox is content, not indentation. Block insertions keep it in its
  // original paragraph and start below it, preserving checked state.
  const item = parents.at(-1)!
  if (item.name === 'ListItem' && item.from >= beginning && /^\[[ xX]\][\t ]+/.test(tail)) {
    checkbox = true; tail = tail.replace(/^\[[ xX]\][\t ]+/, '')
  }
  if (!/^[\t ]*$/.test(tail) || width(tail, width(continuation)) - width(continuation) > 3) return null
  continuation += tail
  let separate = checkbox
  for (let current: SyntaxNode | null = node; current; current = current.parent)
    if (current.name === 'Paragraph' || current.name === 'Task') { separate ||= current.from < beginning; break }
  return { continuation, separate, checkbox, eol: /\r?\n/.exec(source)?.[0] ?? '\n' }
}

/** The first line already owns its authored marker. Continue later lines using
 * that container, and keep a safe writing position after a closed block. */
export function markdownContainerInsertion(context: MarkdownContainerLine, content: string, closed: boolean, following = '', caret?: number) {
  const eol = context.eol
  // CommonMark requires non-whitespace content after a task marker. A portable
  // space entity preserves an empty checkbox when a block starts below it.
  const before = context.separate ? (context.checkbox ? '&#32;' + eol + context.continuation : '') + eol + context.continuation : ''
  const wrapped = content.replace(/\r?\n/g, ending => ending + context.continuation)
  const boundary = eol + context.continuation + eol + context.continuation
  const reused = closed && following.startsWith(boundary) ? boundary.length : 0
  const after = closed ? reused ? '' : boundary : following ? eol + context.continuation : ''
  const insert = before + wrapped + after
  const position = caret === undefined ? insert.length + reused : before.length + content.slice(0, caret).replace(/\r?\n/g, ending => ending + context.continuation).length
  return { insert, position, contentFrom: before.length, content: wrapped }
}
